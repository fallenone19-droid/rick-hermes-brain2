/**
 * Live reply streaming + reply formatting for Rick Chat.
 * Real bus, real provider-stream parser, real client parser (loaded in a vm).
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import http from "node:http";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { withTestServer, httpRequest, login, extractCsrf, extractActiveThreadId } from "./helpers.js";
import { closeDb, runMigrations } from "../lib/db.js";
import { sendRickChat } from "../lib/rick-chat.js";
import { resolveCallerTenantBindKey } from "../lib/chat-threads.js";
import {
  openChatStream,
  pushChatStream,
  endChatStream,
  subscribeChatStream,
  readProviderSse,
} from "../lib/chat-stream.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function sseBody(chunks) {
  const enc = new TextEncoder();
  return new ReadableStream({
    start(c) {
      for (const ch of chunks) c.enqueue(enc.encode(ch));
      c.close();
    },
  });
}

describe("chat stream bus", () => {
  it("sends typed text to its owner, a late joiner gets a snapshot, the end closes it", () => {
    openChatStream("r1", "tenantA");
    pushChatStream("r1", "Hel");
    const got = [];
    subscribeChatStream("r1", "tenantA", (e) => got.push(e));
    pushChatStream("r1", "lo");
    endChatStream("r1");
    assert.deepEqual(got.map((e) => e.type), ["snapshot", "delta", "end"]);
    assert.equal(got[0].text, "Hel");
    assert.equal(got[1].delta, "lo");
  });

  it("another tenant gets nothing, same as not found", () => {
    openChatStream("r2", "tenantA");
    pushChatStream("r2", "secret");
    const got = [];
    subscribeChatStream("r2", "tenantB", (e) => got.push(e));
    pushChatStream("r2", "more");
    assert.deepEqual(got, [{ type: "end", aborted: true }]);
    endChatStream("r2");
  });

  it("a subscriber that arrives before the reply starts is attached when it opens", () => {
    const got = [];
    subscribeChatStream("r3", "tenantA", (e) => got.push(e));
    openChatStream("r3", "tenantA");
    pushChatStream("r3", "hi");
    endChatStream("r3");
    assert.deepEqual(got.map((e) => e.type), ["delta", "end"]);
  });
});

describe("provider stream parser", () => {
  it("collects deltas even when a line is split across chunks, ignores junk and DONE", async () => {
    const seen = [];
    const full = await readProviderSse(
      sseBody([
        'data: {"choices":[{"delta":{"content":"Hel"}}]}\n\n: keep-alive\n\ndata: {"choices":[{"del',
        'ta":{"content":"lo"}}]}\n\ndata: not json\n\ndata: [DONE]\n\n',
      ]),
      (d) => seen.push(d),
    );
    assert.equal(full, "Hello");
    assert.deepEqual(seen, ["Hel", "lo"]);
  });
});

describe("reply formatting (client)", () => {
  const ctx = { window: {}, document: undefined };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, "public/rick-chat-stream.js"), "utf8"), ctx);
  const raw = ctx.window.RickChatFormat;
  const F = {
    parseBlocks: (x) => JSON.parse(JSON.stringify(raw.parseBlocks(x))),
    parseInline: (x) => JSON.parse(JSON.stringify(raw.parseInline(x))),
    parseAttachments: (x) => JSON.parse(JSON.stringify(raw.parseAttachments(x))),
  };

  it("finds code blocks, lists and headings", () => {
    const b = F.parseBlocks("Intro\n\n```bash\nls -la\n```\n- one\n- two\n1. a\n# Title");
    assert.deepEqual(b.map((x) => x.type), ["p", "code", "ul", "ol", "h"]);
    assert.equal(b[1].text, "ls -la");
    assert.equal(b[1].lang, "bash");
    assert.deepEqual(b[2].items, ["one", "two"]);
  });

  it("links only for http(s); script-ish links stay plain text", () => {
    const ok = F.parseInline("see [docs](https://example.com/a) and `x` and **y**");
    assert.deepEqual(ok.map((p) => p.t), ["text", "a", "text", "code", "text", "b"]);
    const bad = F.parseInline("[x](javascript:alert(1))");
    assert.ok(bad.every((p) => p.t === "text"));
  });

  it("never uses innerHTML", () => {
    assert.doesNotMatch(fs.readFileSync(path.join(ROOT, "public/rick-chat-stream.js"), "utf8").replace(/\/\*[\s\S]*?\*\//, ""), /innerHTML|outerHTML|insertAdjacentHTML/);
  });

  it("parseAttachments strips a file token from the text and returns it separately, whoever wrote the message", () => {
    const parsed = F.parseAttachments("Here's the build\n[[file:cf_abc123def456abc123def456|calculator.zip]]");
    assert.equal(parsed.text, "Here's the build");
    assert.deepEqual(parsed.files, [{ id: "cf_abc123def456abc123def456", name: "calculator.zip" }]);
  });

  it("a message with no file token is left exactly as it was", () => {
    assert.deepEqual(F.parseAttachments("just an ordinary reply"), { text: "just an ordinary reply", files: [] });
  });

  // formatFinished (assistant bubbles) must strip file tokens via parseAttachments too, same as formatUser —
  // otherwise a build result Rick attaches a file to would show the raw [[file:...]] token on screen.
  it("formatFinished also calls parseAttachments, not just formatUser", () => {
    const src = fs.readFileSync(path.join(ROOT, "public/rick-chat-stream.js"), "utf8");
    const body = src.slice(src.indexOf("function formatFinished"), src.indexOf("function formatFinished") + 700);
    assert.match(body, /parseAttachments\(/);
  });
});

/**
 * Rick's Control Center is plain http (including over Tailscale, never localhost for Michael),
 * so navigator.clipboard is undefined there (it needs a secure context) — the real bug report
 * this covers was "the copy button does nothing / gives an error" on exactly that setup.
 */
describe("copy button (client)", () => {
  function makeCopyCtx(navigatorStub, execCommandResult) {
    const created = [];
    const fakeDoc = {
      body: { appendChild() {}, removeChild() {} },
      createElement(tag) {
        const el = { tag, value: "", style: {}, setAttribute() {}, select() {}, setSelectionRange() {} };
        created.push(el);
        return el;
      },
      execCommand() {
        if (execCommandResult === "throw") throw new Error("no selection to copy");
        return execCommandResult;
      },
    };
    const ctx = { window: {}, document: fakeDoc, navigator: navigatorStub, setTimeout: () => {} };
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, "public/rick-chat-stream.js"), "utf8"), ctx);
    return { raw: ctx.window.RickChatFormat, created };
  }
  function makeBtn() {
    const attrs = {};
    return {
      textContent: "Copy reply",
      getAttribute: (k) => attrs[k],
      setAttribute: (k, v) => { attrs[k] = v; },
    };
  }

  it("legacyCopy makes a real textarea with the text, copies via execCommand, and cleans up", () => {
    const { raw, created } = makeCopyCtx(undefined, true);
    assert.equal(raw.legacyCopy("hello world"), true);
    assert.equal(created.length, 1);
    assert.equal(created[0].value, "hello world");
  });

  it("legacyCopy returns false when execCommand fails or throws", () => {
    assert.equal(makeCopyCtx(undefined, false).raw.legacyCopy("x"), false);
    assert.equal(makeCopyCtx(undefined, "throw").raw.legacyCopy("x"), false);
  });

  it("no navigator.clipboard at all (Rick's actual http/Tailscale setup): falls straight to legacyCopy and still copies", () => {
    const { raw } = makeCopyCtx({}, true);
    const btn = makeBtn();
    raw.copyText("some reply text", btn);
    assert.equal(btn.textContent, "Copied");
  });

  it("navigator.clipboard present and resolves: uses it, never touches the DOM fallback", async () => {
    const { raw, created } = makeCopyCtx({ clipboard: { writeText: () => Promise.resolve() } }, true);
    const btn = makeBtn();
    raw.copyText("x", btn);
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(btn.textContent, "Copied");
    assert.equal(created.length, 0, "the modern path succeeded; legacyCopy must never run");
  });

  it("navigator.clipboard present but rejects (e.g. permission denied): falls back to legacyCopy", async () => {
    const { raw } = makeCopyCtx({ clipboard: { writeText: () => Promise.reject(new Error("denied")) } }, true);
    const btn = makeBtn();
    raw.copyText("x", btn);
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(btn.textContent, "Copied");
  });
});


function sseResponse(chunks) {
  return new Response(sseBody(chunks), { status: 200, headers: { "content-type": "text/event-stream" } });
}
const chunk = (t) => `data: ${JSON.stringify({ choices: [{ delta: { content: t } }] })}\n\n`;

describe("sendRickChat with a streaming provider", () => {
  it("shows the typed text to its owner, then saves exactly the joined reply", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-stream-"));
    process.env.CONTROL_CENTER_DATA_DIR = dir;
    process.env.OLLAMA_API_KEY = "test-key-not-real";
    closeDb();
    runMigrations();
    const origFetch = globalThis.fetch;
    let sentStream = null;
    globalThis.fetch = async (_url, init) => {
      sentStream = JSON.parse(init.body).stream;
      return sseResponse([chunk("Hel"), chunk("lo "), chunk("there"), "data: [DONE]\n\n"]);
    };
    try {
      const id = `creq_stream_${Date.now().toString(36)}`;
      const seen = [];
      subscribeChatStream(id, resolveCallerTenantBindKey({}), (e) => seen.push(e));
      const out = await sendRickChat({ message: "Say hello in an ordinary chat reply", clientRequestId: id, tenantOpts: {} });
      assert.equal(sentStream, true);
      const typed = seen.filter((e) => e.type === "delta").map((e) => e.delta).join("");
      assert.equal(typed, "Hello there");
      assert.equal(seen.at(-1).type, "end");
      const text = typeof out.reply === "string" ? out.reply : out.reply?.content;
      assert.equal(text, "Hello there");
    } finally {
      globalThis.fetch = origFetch;
      closeDb();
      fs.rmSync(dir, { recursive: true, force: true });
      delete process.env.OLLAMA_API_KEY;
    }
  });
});

describe("GET /api/chat/stream over HTTP", () => {
  it("owner receives the typing while the reply is made; the stranger gets nothing; the reply is the joined text", async () => {
    const provider = http.createServer((req, res) => {
      req.resume();
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(chunk("Hel"));
      setTimeout(() => {
        res.write(chunk("lo"));
        res.end("data: [DONE]\n\n");
      }, 700);
    });
    await new Promise((r) => provider.listen(0, "127.0.0.1", r));
    const pport = provider.address().port;
    try {
      await withTestServer(
        async ({ base }) => {
          const anon = await httpRequest(base, "GET", "/api/chat/stream/whatever");
          assert.ok(anon.status === 401 || anon.status === 302 || anon.status === 403, `anon status ${anon.status}`);

          const { cookie } = await login(base);
          const page = await httpRequest(base, "GET", "/chat", { headers: { cookie } });
          const csrf = extractCsrf(page.body);
          const expectedThreadId = extractActiveThreadId(page.body);
          const id = `creq_http_${Date.now().toString(36)}`;

          const events = [];
          const streamDone = new Promise((resolve) => {
            http
              .get(new URL(`/api/chat/stream/${id}`, base), { headers: { cookie } }, (res) => {
                assert.match(String(res.headers["content-type"]), /text\/event-stream/);
                let buf = "";
                res.on("data", (c) => {
                  buf += c;
                  let i;
                  while ((i = buf.indexOf("\n\n")) >= 0) {
                    const line = buf.slice(0, i);
                    buf = buf.slice(i + 2);
                    if (line.startsWith("data: ")) events.push(JSON.parse(line.slice(6)));
                  }
                });
                res.on("end", resolve);
              });
          });
          const sent = await httpRequest(base, "POST", "/api/chat", {
            headers: { cookie, "Content-Type": "application/json", Accept: "application/json" },
            body: JSON.stringify({ csrf, expectedThreadId, clientRequestId: id, message: "Say hello in an ordinary chat reply" }),
          });
          await streamDone;
          assert.equal(sent.status, 200);
          const typed = events.filter((e) => e.type === "snapshot" || e.type === "delta");
          assert.ok(typed.length >= 1, "owner saw typing");
          const all = events.map((e) => e.text || e.delta || "").join("");
          assert.equal(all, "Hello");
          assert.equal(events.at(-1).type, "end");
          assert.equal(events.at(-1).aborted, false);
          const reply = sent.json?.reply;
          assert.equal(typeof reply === "string" ? reply : reply?.content, "Hello");
        },
        {
          serverEnv: {
            OLLAMA_API_KEY: "test-key-not-real",
            RICK_CC_TEST_MODE: "1",
            RICK_CHAT_TEST_PROVIDER_BASE: `http://127.0.0.1:${pport}/v1`,
          },
        },
      );
    } finally {
      provider.close();
    }
  });
});

describe("wiring that tests cannot show", () => {
  it("the page script is on the chat page and the provider base override is test-only", () => {
    assert.match(fs.readFileSync(path.join(ROOT, "lib/layout.js"), "utf8"), /rick-chat-stream\.js/);
    const chat = fs.readFileSync(path.join(ROOT, "lib/rick-chat.js"), "utf8");
    assert.match(chat, /RICK_CC_TEST_MODE === "1"/);
  });

  it("a last data line without a newline is still read, and the cap holds for subscribers", async () => {
    const got = await readProviderSse(sseBody(['data: {"choices":[{"delta":{"content":"ab"}}]}']), () => {});
    assert.equal(got, "ab");
    openChatStream("cap1", "t");
    const seen = [];
    subscribeChatStream("cap1", "t", (e) => seen.push(e));
    pushChatStream("cap1", "x".repeat(70_000));
    assert.equal(seen[0].delta.length, 64_000);
    endChatStream("cap1");
  });
});
