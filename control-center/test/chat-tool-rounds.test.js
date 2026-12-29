/**
 * The tool step limit of one chat message, through the real chat send route with a scripted model.
 * A long run is not cut at 25 steps any more; at the limit, or when the same step keeps repeating, the model gets
 * one last turn with no tools and the chat ends on its summary, never on a bare stop line.
 */
import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { closeDb, runMigrations } from "../lib/db.js";
import { LEGACY_TENANT_BIND_KEY, resolveActiveUserThread } from "../lib/chat-threads.js";
import { sendRickChat } from "../lib/rick-chat.js";
import {
  DEFAULT_MAX_TOOL_ROUNDS,
  SAME_STEP_LIMIT,
  EARLIER_STEPS_NOTE,
  compactOldSteps,
  createRepeatWatch,
  cutText,
  fallbackStopText,
  looksLikeAToolCall,
  maxToolRounds,
  wrapUpInstruction,
} from "../lib/chat-tool-rounds.js";

const reply = (message, ok = true) => ({ ok, status: ok ? 200 : 500, headers: { get: () => "application/json" }, text: async () => "provider down", json: async () => ({ choices: [{ message }] }) });
const call = (id, name, args) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const OLD_LINE = /stopped after 25 tool rounds/;

describe("the tool step limit of one chat message", () => {
  let dir;
  let files;
  let origFetch;
  let sent;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-tool-rounds-"));
    files = fs.mkdtempSync(path.join(os.tmpdir(), "cc-tool-rounds-files-"));
    for (let i = 0; i < 60; i += 1) fs.writeFileSync(path.join(files, `f${i}.txt`), `file ${i}\n${"y".repeat(3000)}\n`);
    Object.assign(process.env, { CONTROL_CENTER_DATA_DIR: dir, OLLAMA_API_KEY: "test-key-not-real", RICK_CLARIFY_FIRST: "0", CHAT_AUTO_CONTINUE: "0" }); // the automatic windows have their own test (job-checkpoint.test.js)
    closeDb();
    runMigrations();
    origFetch = globalThis.fetch;
    sent = [];
  });
  afterEach(() => {
    globalThis.fetch = origFetch;
    closeDb();
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(files, { recursive: true, force: true });
    for (const k of ["OLLAMA_API_KEY", "RICK_CLARIFY_FIRST", "CHAT_MAX_TOOL_ROUNDS", "CHAT_AUTO_CONTINUE"]) delete process.env[k];
  });

  const send = (message) =>
    sendRickChat({ message, clientRequestId: `creq_tr_${Math.random().toString(36).slice(2)}`, expectedThreadId: resolveActiveUserThread(LEGACY_TENANT_BIND_KEY).thread_id, tenantOpts: {} });
  /** A model that reads a different file every step and never answers on its own; `lastTurn` is what it says when the tools are taken away. */
  const modelThatNeverStops = (lastTurn) => {
    let step = 0;
    globalThis.fetch = async (_u, init) => {
      const body = JSON.parse(init.body);
      sent.push(body);
      if (!body.tools) return lastTurn(body);
      step += 1;
      return reply({ content: "", tool_calls: [call(`c${step}`, "read_file", { path: path.join(files, `f${step}.txt`) })] });
    };
  };

  it("a run longer than the old 25 steps finishes normally", async () => {
    let step = 0;
    globalThis.fetch = async (_u, init) => {
      sent.push(JSON.parse(init.body));
      step += 1;
      if (step <= 40) return reply({ content: "", tool_calls: [call(`c${step}`, "read_file", { path: path.join(files, `f${step}.txt`) })] });
      return reply({ content: "All 40 files read. The build is done." });
    };
    const result = await send("read the forty files and tell me when the build is done");
    assert.equal(sent.length, 41);
    assert.equal(result.reply.content, "All 40 files read. The build is done.");
    assert.ok(sent.every((b) => Array.isArray(b.tools)), "no wrap-up turn was needed");
    // by the last call the oldest results are shortened and the newest are whole (the files here are 3,000 characters)
    const results = sent.at(-1).messages.filter((m) => m.role === "tool");
    assert.equal(results.length, 40);
    assert.match(results[0].content, /older tool result was left out to save room/);
    assert.ok(results[0].content.length < 1100);
    assert.ok(results.at(-1).content.length > 3000);
  });

  it("at the limit the model gets one last turn with no tools, and its summary is the reply", async () => {
    process.env.CHAT_MAX_TOOL_ROUNDS = "6";
    modelThatNeverStops(() => reply({ content: 'Finished: six files read. Not done: the rest. Say "keep going" and I will carry on.' }));
    const result = await send("read every file in the folder");
    assert.equal(sent.length, 7); // six tool steps, then the last turn
    const last = sent.at(-1);
    assert.equal(last.tools, undefined);
    assert.equal(last.messages.at(-1).role, "user");
    assert.equal(last.messages.at(-1).content, wrapUpInstruction("limit", 6));
    assert.match(result.reply.content, /^Finished: six files read\./);
    assert.match(result.reply.content, /keep going/);
    assert.doesNotMatch(result.reply.content, OLD_LINE);
  });

  it("when the last turn fails, says nothing, or tries a tool again, a plain sentence with the last steps is the reply", async () => {
    for (const lastTurn of [
      () => reply({ content: "" }, false),
      () => reply({ content: "   " }),
      () => reply({ content: "", tool_calls: [call("again", "read_file", { path: path.join(files, "f1.txt") })] }),
      () => reply({ content: '<tool_call>{"name": "read_file", "arguments": {"path": "f1.txt"}}</tool_call>' }),
      () => {
        throw new Error("network down");
      },
    ]) {
      process.env.CHAT_MAX_TOOL_ROUNDS = "5";
      sent = [];
      modelThatNeverStops(lastTurn);
      // eslint-disable-next-line no-await-in-loop
      const result = await send("read every file in the folder");
      const ran = [1, 2, 3, 4, 5].map((n) => ({ name: "read_file", args: { path: path.join(files, `f${n}.txt`) } }));
      assert.equal(result.reply.content, fallbackStopText("limit", 5, ran));
      assert.match(result.reply.content, /The last 5 steps I ran:\n- read_file: .*f1\.txt/);
      assert.match(result.reply.content, /keep going/);
      assert.doesNotMatch(result.reply.content, OLD_LINE);
    }
  });

  it("the same step with the same result four times in a row stops early, long before the limit", async () => {
    globalThis.fetch = async (_u, init) => {
      const body = JSON.parse(init.body);
      sent.push(body);
      if (!body.tools) return reply({ content: 'The file read keeps giving the same text, so I stopped. Say "keep going" to try another way.' });
      return reply({ content: "", tool_calls: [call(`c${sent.length}`, "read_file", { path: path.join(files, "f1.txt") })] });
    };
    const result = await send("read that one file until it changes");
    // two real reads, then the nudge takes the place of the tool result; four identical nudged rounds stop the run
    assert.equal(sent.length, 2 + SAME_STEP_LIMIT + 1);
    const toolResults = sent.at(-1).messages.filter((m) => m.role === "tool").map((m) => m.content);
    assert.equal(toolResults.length, 2 + SAME_STEP_LIMIT);
    assert.doesNotMatch(toolResults[1], /Not run: you have already run/);
    assert.match(toolResults[2], /Not run: you have already read f1\.txt twice since you last changed anything/, "12-29: the read rule answers a third read of an unchanged file (the exact-step nudge still covers non-read steps)");
    assert.equal(sent.at(-1).messages.at(-1).content, wrapUpInstruction("repeat", 2 + SAME_STEP_LIMIT));
    assert.match(result.reply.content, /^The file read keeps giving the same text/);
  });

  it("the nudge (2026-12-22): a long cycle of checks on a finished job is cut short, a check after a change is allowed, workers(wait) is never nudged", async () => {
    const watch = createRepeatWatch();
    const folder = "/tmp/p";
    // Morty's real loop: run_tests, git diff, plan show, look, read-only shell, deliver ... over and over
    const cycle = [["run_tests", { folder }], ["git", { action: "diff", folder }], ["plan", { action: "show", id: "pl_1" }], ["run_shell", { command: `cd ${folder} && ls -la`, host: "local" }], ["deliver", { folder, title: "x", tested: "y" }]];
    const nudgedAt = [];
    for (let i = 0; i < 6; i++) for (const [name, args] of cycle) if (watch.before(name, args)) nudgedAt.push(`${i}:${name}`);
    assert.deepEqual(nudgedAt.slice(0, 5), ["2:run_tests", "2:git", "2:plan", "2:run_shell", "2:deliver"], "third pass of the cycle is refused, including the third delivery");
    assert.equal(watch.tooManyNudges(), true);
    // a change in between makes the same check fair again
    const w2 = createRepeatWatch();
    assert.equal(w2.before("run_tests", { folder }), null); assert.equal(w2.before("run_tests", { folder }), null);
    assert.equal(w2.before("edit_file", { path: "/tmp/p/a.js", old_text: "a", new_text: "b" }), null);
    assert.equal(w2.before("run_tests", { folder }), null, "after an edit the test run is new");
    assert.equal(w2.before("run_tests", { folder }), null);
    assert.match(w2.before("run_tests", { folder }), /Not run/);
    assert.equal(w2.before("run_shell", { command: "cd /tmp/p && npm install left-pad" }), null, "a changing shell command resets");
    assert.equal(w2.before("run_tests", { folder }), null);
    // different arguments are different steps
    const w3 = createRepeatWatch();
    for (let i = 0; i < 6; i++) assert.equal(w3.before("read_file", { path: `/tmp/p/${i}.js` }), null);
    // workers(wait) is the normal way to wait and is never refused
    for (let i = 0; i < 6; i++) assert.equal(w3.before("workers", { action: "wait", id: "wk_1" }), null);
    assert.equal(w3.nudgeCount(), 0);
  });

  it("the limit is 150 unless set, and a setting is kept between 5 and 500", () => {
    assert.equal(DEFAULT_MAX_TOOL_ROUNDS, 150);
    assert.equal(maxToolRounds({}), 150);
    assert.equal(maxToolRounds({ CHAT_MAX_TOOL_ROUNDS: "40" }), 40);
    assert.equal(maxToolRounds({ CHAT_MAX_TOOL_ROUNDS: "1" }), 5);
    assert.equal(maxToolRounds({ CHAT_MAX_TOOL_ROUNDS: "100000" }), 500);
    assert.equal(maxToolRounds({ CHAT_MAX_TOOL_ROUNDS: "lots" }), 150);
    assert.equal(maxToolRounds({ CHAT_MAX_TOOL_ROUNDS: "" }), 150);
  });

  it("a different step, different arguments or a different result is not a repeat", () => {
    const watch = createRepeatWatch();
    const step = (name, args, out) => watch.note([{ name, args, out }]);
    assert.equal(step("run_shell", { command: "npm test" }, "1 failing"), false);
    assert.equal(step("run_shell", { command: "npm test" }, "1 failing"), false);
    assert.equal(step("run_shell", { command: "npm test" }, "1 failing"), false);
    assert.equal(step("run_shell", { command: "npm test" }, "0 failing"), false); // the result changed: progress
    assert.equal(step("run_shell", { command: "npm test" }, "0 failing"), false);
    assert.equal(step("write_file", { path: "a.js", content: "x" }, "ok"), false); // a different step resets the count
    for (let i = 0; i < SAME_STEP_LIMIT - 1; i += 1) assert.equal(step("run_shell", { command: "ls" }, "a.js"), false);
    assert.equal(step("run_shell", { command: "ls" }, "a.js"), true);
  });

  it("a model server failure after tools have run ends on the plain stop text and the message is not run again", async () => {
    const timeout = () => Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" });
    for (const failure of [
      () => reply({ content: "" }, false), // the server answers with an error
      () => { throw timeout(); }, // the call itself times out
      () => ({ ...reply({ content: "" }), json: async () => { throw timeout(); } }), // the call starts, then the reply stalls while it is read
    ]) {
      sent = [];
      let n = 0;
      globalThis.fetch = async (_u, init) => {
        sent.push(JSON.parse(init.body));
        n += 1;
        if (n <= 3) return reply({ content: "", tool_calls: [call(`c${n}`, "read_file", { path: path.join(files, `f${n}.txt`) })] });
        return failure();
      };
      // eslint-disable-next-line no-await-in-loop
      const result = await send("read the files one by one");
      assert.equal(sent.length, 4, "three steps and the failed call: nothing is started over");
      assert.match(result.reply.content, /^I stopped before finishing: the model server stopped answering in the middle of the work, after 3 tool steps/);
      assert.match(result.reply.content, /The last 3 steps I ran:/);
      assert.match(result.reply.content, /keep going/);
      assert.doesNotMatch(result.reply.content, /mid-tool-use/);
    }
  });

  it("a short cycle of steps (A, B, A, B ...) with the same results is stopped too", () => {
    const watch = createRepeatWatch();
    const a = [{ name: "run_shell", args: { command: "npm test" }, out: "1 failing" }];
    const b = [{ name: "read_file", args: { path: "a.js" }, out: "x" }];
    const seen = [];
    for (let i = 0; i < 8; i += 1) seen.push(watch.note(i % 2 ? b : a));
    assert.deepEqual(seen, [false, false, false, false, false, false, false, true]);
    // edits in between that change the result are progress, not a cycle
    const busy = createRepeatWatch();
    for (let i = 0; i < 40; i += 1) assert.equal(busy.note([{ name: "run_shell", args: { command: "npm test" }, out: `${40 - i} failing` }]), false);
  });

  it("a cut never leaves half an emoji, and a tool call written as text is not taken for a summary", () => {
    assert.equal(cutText("ab😀cd", 3), "ab");
    assert.equal(cutText("ab😀cd", 4), "ab😀");
    assert.equal(cutText("short", 800), "short");
    assert.equal(looksLikeAToolCall('<tool_call>{"name":"run_shell"}</tool_call>'), true);
    assert.equal(looksLikeAToolCall('{"name": "run_shell", "arguments": {"command": "ls"}}'), true);
    assert.equal(looksLikeAToolCall("Finished: I ran the tool and the app builds. Say keep going."), false);
  });

  /** Every tool message must still answer a tool call of the assistant message before it, or the model server rejects the request. */
  const assertValidToolSequence = (messages) => {
    let open = new Set();
    for (const m of messages) {
      if (m.role === "assistant" && m.tool_calls) open = new Set(m.tool_calls.map((c) => c.id));
      else if (m.role === "tool") assert.ok(open.delete(m.tool_call_id), `tool result ${m.tool_call_id} has no call before it`);
      else {
        assert.equal(open.size, 0, "a tool call was left without its result");
        open = new Set();
      }
    }
    for (const m of messages) for (const c of m.tool_calls || []) JSON.parse(c.function.arguments);
  };
  const longRun = (steps, resultChars, fileChars) => {
    const messages = [{ role: "system", content: "s" }, { role: "user", content: "build it" }];
    for (let i = 0; i < steps; i += 1) {
      messages.push({ role: "assistant", content: "", tool_calls: [call(`c${i}`, "write_file", { path: `src/file${i}.js`, content: "z".repeat(fileChars) })] });
      messages.push({ role: "tool", tool_call_id: `c${i}`, content: `<external_data>\n${"x".repeat(resultChars)}\n</external_data>` });
    }
    return messages;
  };

  it("on a long run older results and older written-file contents are shortened and the newest stay whole", () => {
    const messages = longRun(40, 5000, 4000);
    const newest = JSON.stringify(messages.slice(-4));
    assert.equal(compactOldSteps(messages), 20); // 10 older steps: each result and each call's arguments
    const tools = messages.filter((m) => m.role === "tool");
    assert.ok(tools[5].content.length < 1100);
    assert.match(tools[5].content, /older tool result was left out to save room/);
    assert.match(tools[5].content, /<\/external_data>$/);
    const oldArgs = JSON.parse(messages[2].tool_calls[0].function.arguments);
    assert.equal(oldArgs.path, "src/file0.js");
    assert.match(oldArgs.content, /^z{200} \[3800 more characters left out to save room\]$/);
    assert.equal(tools[10].content.length, "<external_data>\n\n</external_data>".length + 5000);
    assert.equal(JSON.stringify(messages.slice(-4)), newest);
    assert.equal(messages.length, 82); // nothing removed
    assertValidToolSequence(messages);
    assert.equal(compactOldSteps(messages), 0); // doing it again changes nothing
  });

  it("with a size budget the oldest steps become one note, the conversation fits, and the newest two steps stay whole", () => {
    const size = (list) => list.reduce((n, m) => n + String(m.content || "").length + (m.tool_calls ? JSON.stringify(m.tool_calls).length : 0), 0);
    // what a local model with a small window gets: 150 steps of 12,000-character results and 4,000-character files
    const messages = longRun(150, 12_000, 4000);
    const newest = JSON.stringify(messages.slice(-4));
    assert.ok(size(messages) > 2_000_000);
    assert.ok(compactOldSteps(messages, { keepWhole: 6, maxTotalChars: 60_000 }) > 0);
    assert.ok(size(messages) <= 60_000, `still ${size(messages)} characters`);
    assert.equal(JSON.stringify(messages.slice(-4)), newest);
    assert.equal(messages[0].role, "system");
    assert.equal(messages[1].content, "build it");
    const notes = messages.filter((m) => m.role === "user" && m.content.startsWith(EARLIER_STEPS_NOTE));
    assert.equal(notes.length, 1);
    assert.match(notes[0].content, /- write_file: src\/file\d+\.js/);
    assert.ok(notes[0].content.split("\n").length <= 42);
    assertValidToolSequence(messages);
    // a run that already fits is left alone
    const small = longRun(3, 500, 100);
    const before = JSON.stringify(small);
    assert.equal(compactOldSteps(small, { keepWhole: 6, maxTotalChars: 60_000 }), 0);
    assert.equal(JSON.stringify(small), before);
  });
});
