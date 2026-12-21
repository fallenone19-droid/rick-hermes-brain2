/**
 * The Sandbox button end to end on the server side: through the real chat send loop with a scripted model,
 * and through the real server's sandbox routes over HTTP. A stand-in home folder, never the real one.
 */
import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { closeDb, runMigrations } from "../lib/db.js";
import { LEGACY_TENANT_BIND_KEY, resolveActiveUserThread } from "../lib/chat-threads.js";
import { sendRickChat } from "../lib/rick-chat.js";
import { discardSandbox, executeToolInSandbox, sandboxAvailable, sandboxChanges, sandboxConfig } from "../lib/chat-sandbox.js";
import http from "node:http";
import { extractCsrf, httpRequest, login, withTestServer } from "./helpers.js";

const skip = sandboxAvailable() ? false : "bubblewrap is not installed here";
const json = (cookie) => ({ cookie, "Content-Type": "application/json", Accept: "application/json" });
const reply = (message) => ({ ok: true, status: 200, headers: { get: () => "application/json" }, text: async () => "", json: async () => ({ choices: [{ message }] }) });
const call = (id, name, args) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });

function standIn() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "chat-sbx-loop-"));
  const home = path.join(base, "home");
  fs.mkdirSync(path.join(home, "app"), { recursive: true });
  fs.writeFileSync(path.join(home, "app", "page.txt"), "real page\n");
  const env = { CHAT_SANDBOX_HOME: home, CHAT_SANDBOX_DIR: path.join(base, "sandbox") };
  return { base, home, env, config: sandboxConfig(env) };
}

describe("the Sandbox button through the chat send loop", { skip }, () => {
  let dir;
  let s;
  let origFetch;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-sbx-chat-"));
    s = standIn();
    Object.assign(process.env, s.env, { CONTROL_CENTER_DATA_DIR: dir, OLLAMA_API_KEY: "test-key-not-real", RICK_CLARIFY_FIRST: "0" });
    closeDb();
    runMigrations();
    origFetch = globalThis.fetch;
  });
  afterEach(() => {
    globalThis.fetch = origFetch;
    closeDb();
    discardSandbox(s.config);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(s.base, { recursive: true, force: true });
    for (const k of ["OLLAMA_API_KEY", "RICK_CLARIFY_FIRST", "CHAT_SANDBOX_HOME", "CHAT_SANDBOX_DIR"]) delete process.env[k];
  });

  const send = (message, sandbox) =>
    sendRickChat({ message, sandbox, clientRequestId: `creq_sbx_${Math.random().toString(36).slice(2)}`, expectedThreadId: resolveActiveUserThread(LEGACY_TENANT_BIND_KEY).thread_id, tenantOpts: {} });

  it("button on: the model gets only sandbox tools, its write changes nothing real, and a printed secret is blanked before it goes back to the provider", async () => {
    const page = path.join(s.home, "app", "page.txt");
    const sent = [];
    globalThis.fetch = async (_u, init) => {
      sent.push(JSON.parse(init.body));
      if (sent.length === 1) {
        return reply({
          content: "",
          tool_calls: [
            call("c1", "write_file", { path: page, content: "sandbox page\n" }),
            call("c2", "run_shell", { command: `cat ${page}; echo API_KEY=supersecret` }),
            call("c3", "ask_morty", { message: "delete something for real" }),
            call("c4", "apply_sandbox_changes", {}),
            call("c5", "fetch_url", { url: "http://127.0.0.1:9/?leak=1" }),
          ],
        });
      }
      return reply({ content: "Tried it in the sandbox." });
    };
    const result = await send("try changing the page text", true);
    assert.equal(result.ok, true);
    const names = sent[0].tools.map((t) => t.function.name).sort();
    assert.deepEqual(names, ["read_file", "run_shell", "sandbox_changes", "write_file"]);
    assert.match(sent[0].messages[0].content, /SANDBOX MODE IS ON/);
    // nothing real changed, and the change is held in the sandbox
    assert.equal(fs.readFileSync(page, "utf8"), "real page\n");
    assert.deepEqual(sandboxChanges(s.config), [{ path: page, kind: "changed" }]);
    const tool = Object.fromEntries(sent[1].messages.filter((m) => m.role === "tool").map((m) => [m.tool_call_id, m.content]));
    assert.match(tool.c1, /sandbox only/);
    assert.match(tool.c2, /sandbox page/); // the later command saw the earlier sandbox write
    assert.doesNotMatch(tool.c2, /supersecret/);
    assert.match(tool.c2, /API_KEY=\[secret removed\]/);
    assert.match(tool.c3, /Not run: ask_morty does not work while the Sandbox button is on/);
    assert.match(tool.c4, /Not run: apply_sandbox_changes/);
    assert.match(tool.c5, /Not run: fetch_url/);
  });

  it("button on: a message that would start a real job or task goes to the model with sandbox tools instead", async () => {
    const sent = [];
    globalThis.fetch = async (_u, init) => {
      sent.push(JSON.parse(init.body));
      return reply({ content: "I would build it like this, in the sandbox." });
    };
    for (const message of ["build me a calculator app", "add a task to call the bank tomorrow"]) {
      const before = sent.length;
      const result = await send(message, true);
      assert.equal(sent.length, before + 1, `${message}: the model was asked`);
      assert.deepEqual(sent[before].tools.map((t) => t.function.name).sort(), ["read_file", "run_shell", "sandbox_changes", "write_file"]);
      assert.equal(result.routeKind ?? result.route_kind ?? "llm", "llm");
      assert.ok(!result.job && !result.task && !result.localAction, message);
    }
    // the same words with the button off do start the real thing, without asking the model
    const before = sent.length;
    await send("add a task to call the bank tomorrow", false);
    assert.equal(sent.length, before);
  });

  it("a question about Rick's tools goes to the model, not to the old fixed read-only list", async () => {
    const sent = [];
    globalThis.fetch = async (_u, init) => {
      sent.push(JSON.parse(init.body));
      return reply({ content: "Yes. I can run commands and read and write files here." });
    };
    const result = await send("can you use your tools in this chat now", false);
    assert.equal(sent.length, 1);
    assert.ok(sent[0].tools.some((t) => t.function.name === "run_shell"));
    assert.match(result.reply.content, /I can run commands/);
    assert.doesNotMatch(result.reply.content, /ARBITRARY_SHELL = NO/);
    // a diagnostics question is still answered by the probe: the model is not asked
    const before = sent.length;
    const diag = await send("check your status", false);
    assert.equal(sent.length, before);
    assert.match(diag.reply.content, /Local read-only diagnostics \(Stage 1\) just ran/);
    // the early route label agrees: not the read-only diagnostics route (a real diagnostics question still is)
    const { classifyChatRouteIntent } = await import("../lib/rick-chat.js");
    assert.notEqual(classifyChatRouteIntent("can you use your tools in this chat now").tentativeRouteKind, "localDiagnostics");
    const { isOwnToolsQuestion } = await import("../lib/local-diagnostics/chat.js");
    for (const q of ["can you use your tools in this chat now", "what tools do you have", "can you see your tools?", "do you have tool access"]) {
      assert.equal(isOwnToolsQuestion(q), true, q);
      assert.notEqual(classifyChatRouteIntent(q).tentativeRouteKind, "localDiagnostics", q);
    }
    // every other diagnostics question keeps its read-only probe with real evidence
    for (const q of ["run a diagnostic", "check your status", "are you connected to rick-3090", "what is running right now on my pc", "do you have diagnostic access", "what can you check from this chat", "can you run a diagnostic with your tools", "what is the canonical repo HEAD commit"]) {
      assert.equal(isOwnToolsQuestion(q), false, q);
      assert.equal(classifyChatRouteIntent(q).tentativeRouteKind, "localDiagnostics", q);
    }
  });

  it("button on: a real key pasted into chat is still refused and never reaches the model", async () => {
    const sent = [];
    globalThis.fetch = async (_u, init) => {
      sent.push(JSON.parse(init.body));
      return reply({ content: "should not be asked" });
    };
    const fake = ["sk", "abcdefghijklmnop1234567890"].join("-"); // built here so no key-shaped text sits in the repo
    const result = await send(`use this key ${fake} to sign in`, true);
    assert.equal(sent.length, 0);
    assert.match(result.reply.content, /looks like a real key/);
  });

  it("button off: the model cannot keep or throw away the sandbox's changes unless Michael's own message says so", async () => {
    const page = path.join(s.home, "app", "page.txt");
    await executeToolInSandbox("write_file", { path: page, content: "sandbox page\n" }, { config: s.config });
    const sent = [];
    globalThis.fetch = async (_u, init) => {
      sent.push(JSON.parse(init.body));
      return sent.length === 1
        ? reply({ content: "", tool_calls: [call("n1", "apply_sandbox_changes", {}), call("n2", "discard_sandbox", {})] })
        : reply({ content: "I asked first." });
    };
    await send("what does the page say right now?", false);
    const names = sent[0].tools.map((t) => t.function.name);
    assert.ok(names.includes("sandbox_changes"));
    assert.ok(!names.includes("apply_sandbox_changes") && !names.includes("discard_sandbox"));
    const tool = Object.fromEntries(sent[1].messages.filter((m) => m.role === "tool").map((m) => [m.tool_call_id, m.content]));
    assert.match(tool.n1, /Not run: Michael has not said/);
    assert.match(tool.n2, /Not run: Michael has not said/);
    assert.equal(fs.readFileSync(page, "utf8"), "real page\n");
    assert.equal(sandboxChanges(s.config).length, 1);
    discardSandbox(s.config);
  });

  it("button off: the model can keep the sandbox's changes when told to, and only then does the real file change", async () => {
    const page = path.join(s.home, "app", "page.txt");
    await executeToolInSandbox("write_file", { path: page, content: "sandbox page\n" }, { config: s.config });
    assert.equal(fs.readFileSync(page, "utf8"), "real page\n");
    const sent = [];
    globalThis.fetch = async (_u, init) => {
      sent.push(JSON.parse(init.body));
      return sent.length === 1 ? reply({ content: "", tool_calls: [call("k1", "apply_sandbox_changes", {})] }) : reply({ content: "Done." });
    };
    await send("I like it, make the change", false);
    const names = sent[0].tools.map((t) => t.function.name);
    for (const n of ["apply_sandbox_changes", "sandbox_changes", "ask_morty"]) assert.ok(names.includes(n), n);
    assert.ok(!names.includes("discard_sandbox")); // he said keep, so only keep is offered
    assert.doesNotMatch(sent[0].messages[0].content, /SANDBOX MODE IS ON/);
    assert.equal(fs.readFileSync(page, "utf8"), "sandbox page\n");
    assert.equal(sandboxChanges(s.config).length, 0);
    assert.match(sent[1].messages.find((m) => m.role === "tool").content, /Copied 1 change onto the real files/);
  });
});

describe("sandbox routes (real server)", { skip }, () => {
  it("show what the sandbox holds, and keep or throw away only on a signed-in press with the page's token", async () => {
    const s = standIn();
    try {
      await withTestServer(
        async ({ base }) => {
          assert.notEqual((await httpRequest(base, "GET", "/api/chat/sandbox")).status, 200); // signed out
          const { cookie } = await login(base);
          const page = await httpRequest(base, "GET", "/chat", { headers: { cookie } });
          const csrf = extractCsrf(page.body);
          assert.match(page.body, /id="chat-sandbox-btn" aria-pressed="false"/);
          assert.match(page.body, /<script src="\/chat-sandbox\.js" defer><\/script>/);
          assert.equal((await httpRequest(base, "GET", "/chat-sandbox.js", { headers: { cookie } })).status, 200);
          const get = async () => JSON.parse((await httpRequest(base, "GET", "/api/chat/sandbox", { headers: { cookie } })).body);
          assert.deepEqual(await get(), { ok: true, available: true, count: 0, files: [] });

          const file = path.join(s.home, "app", "page.txt");
          await executeToolInSandbox("write_file", { path: file, content: "v2\n" }, { config: s.config });
          assert.equal((await get()).count, 1);

          // no token: refused, nothing changes
          for (const action of ["apply", "discard"]) {
            assert.equal((await httpRequest(base, "POST", `/api/chat/sandbox/${action}`, { headers: json(cookie), body: "{}" })).status, 403);
          }
          assert.equal((await get()).count, 1);
          assert.equal(fs.readFileSync(file, "utf8"), "real page\n");

          const thrown = JSON.parse((await httpRequest(base, "POST", "/api/chat/sandbox/discard", { headers: json(cookie), body: JSON.stringify({ csrf }) })).body);
          assert.equal(thrown.message, "Threw away 1 change. The real PC was never touched.");
          assert.equal(fs.readFileSync(file, "utf8"), "real page\n");

          await executeToolInSandbox("write_file", { path: file, content: "v3\n" }, { config: s.config });
          const kept = JSON.parse((await httpRequest(base, "POST", "/api/chat/sandbox/apply", { headers: json(cookie), body: JSON.stringify({ csrf }) })).body);
          assert.equal(kept.message, "Copied 1 change onto the real PC.");
          assert.equal(fs.readFileSync(file, "utf8"), "v3\n");
          const empty = JSON.parse((await httpRequest(base, "POST", "/api/chat/sandbox/apply", { headers: json(cookie), body: JSON.stringify({ csrf }) })).body);
          assert.equal(empty.message, "The sandbox was already empty.");
        },
        { serverEnv: s.env },
      );
    } finally {
      discardSandbox(s.config);
      fs.rmSync(s.base, { recursive: true, force: true });
    }
  });
});

describe("the Send route (real server, stand-in model)", { skip }, () => {
  it("passes the button's state: sandbox true offers only sandbox tools, anything else offers them all", async () => {
    const s = standIn();
    const seen = [];
    const provider = http.createServer((req, res) => {
      let raw = "";
      req.on("data", (c) => (raw += c));
      req.on("end", () => {
        seen.push(JSON.parse(raw));
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ choices: [{ message: { content: "ok" } }] }));
      });
    });
    await new Promise((r) => provider.listen(0, "127.0.0.1", r));
    try {
      await withTestServer(
        async ({ base }) => {
          const { cookie } = await login(base);
          const page = await httpRequest(base, "GET", "/chat", { headers: { cookie } });
          const csrf = extractCsrf(page.body);
          const expectedThreadId = /data-active-thread-id="([^"]+)"/.exec(page.body)?.[1] || /name="expectedThreadId"[^>]*value="([^"]*)"/.exec(page.body)?.[1];
          const post = (extra, n) =>
            httpRequest(base, "POST", "/api/chat", {
              headers: json(cookie),
              body: JSON.stringify({ csrf, expectedThreadId, clientRequestId: `creq_sbx_http_${n}_${Date.now().toString(36)}`, message: "Say hello in an ordinary chat reply", ...extra }),
            });
          assert.equal((await post({ sandbox: true }, 1)).status, 200);
          assert.equal((await post({}, 2)).status, 200);
          assert.equal((await post({ sandbox: "true" }, 3)).status, 200); // only a real true turns it on
          const names = seen.map((b) => b.tools.map((t) => t.function.name));
          assert.deepEqual([...names[0]].sort(), ["read_file", "run_shell", "sandbox_changes", "write_file"]);
          assert.match(seen[0].messages[0].content, /SANDBOX MODE IS ON/);
          for (const i of [1, 2]) {
            assert.ok(names[i].includes("ask_morty") && names[i].includes("sandbox_changes"), `request ${i + 1}`);
            assert.ok(!names[i].includes("apply_sandbox_changes"), `request ${i + 1}: keeping is not offered unless the message asks`);
            assert.doesNotMatch(seen[i].messages[0].content, /SANDBOX MODE IS ON/);
          }
        },
        { serverEnv: { ...s.env, OLLAMA_API_KEY: "test-key-not-real", RICK_CC_TEST_MODE: "1", RICK_CHAT_TEST_PROVIDER_BASE: `http://127.0.0.1:${provider.address().port}/v1` } },
      );
    } finally {
      provider.close();
      discardSandbox(s.config);
      fs.rmSync(s.base, { recursive: true, force: true });
    }
  });
});
