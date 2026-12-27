/**
 * Job checkpoints and resume (lib/job-checkpoint.js, 2026-12-27): a turn that stops short leaves a checkpoint; the next
 * message in that chat gets a RESUME block built from it; "keep going" extends the plan budget; only the step window
 * running out continues by itself (bounded), with a written checkpoint between windows; a normal finish closes it.
 */
import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { closeDb, runMigrations } from "../lib/db.js";
import { LEGACY_TENANT_BIND_KEY, resolveActiveUserThread } from "../lib/chat-threads.js";
import { sendRickChat } from "../lib/rick-chat.js";
import { wrapUpInstruction } from "../lib/chat-tool-rounds.js";
import { AUTO_CONTINUE_WINDOWS, EXTENSION, autoContinueWindows, checkpointPrompt, closeCheckpoint, extendPlanBudget, isKeepGoing, openCheckpoint, resumeBlock, saveCheckpoint } from "../lib/job-checkpoint.js";
import { DEFAULT_BUDGET, runPlanTool, getPlan } from "../lib/build-plan.js";

const reply = (message, ok = true) => ({ ok, status: ok ? 200 : 500, headers: { get: () => "application/json" }, text: async () => "provider down", json: async () => ({ choices: [{ message }] }) });
const call = (id, name, args) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });

describe("checkpoint file, words and budget (unit)", () => {
  let dir;
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-ckpt-")); process.env.CONTROL_CENTER_DATA_DIR = dir; });
  afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); delete process.env.CONTROL_CENTER_DATA_DIR; delete process.env.CHAT_AUTO_CONTINUE; });

  it("isKeepGoing hears the usual words and nothing else", () => {
    for (const t of ["keep going", "Keep going!", "ok keep going", "yes, continue", "carry on", "go on", "resume", "finish it", "finish the site", "pick up where you left off", "Continue please"]) assert.ok(isKeepGoing(t), t);
    for (const t of ["", "build me a plumber site", "what is left?", "continue the story about a dragon".slice(0, 8) + "x", "keep the old photo", "going out, back later"]) assert.ok(!isKeepGoing(t), t);
  });
  it("save, open, resume block, close", () => {
    assert.equal(openCheckpoint("thr_1"), null);
    const cp = saveCheckpoint("thr_1", { tenantBindKey: "t", why: "limit", rounds: 150, windows: 3, request: "build me a plumber site for Louisville", changes: [{ path: "/p/index.html", kind: "edited", added: 3, removed: 1 }, { path: "/p/test.js", kind: "created", added: 40, removed: 0 }], steps: [{ name: "run_tests", args: { folder: "/p" } }, { name: "write_file", args: { path: "/p/index.html" } }], summary: "Done: hero, services. Left: quote form endpoint, phone photo.", doneNote: "DONE CHECK: tests passed · Inspector C (invented form action)", job: { jobId: "job_9", name: "Plumber site", repoPath: "/p" } });
    assert.equal(cp.folder, "/p"); assert.equal(cp.jobId, "job_9"); assert.deepEqual(cp.lastSteps, ["run_tests: /p", "write_file: /p/index.html"]);
    assert.ok(fs.existsSync(path.join(dir, "checkpoints", "thr_1.json")));
    const again = openCheckpoint("thr_1");
    assert.equal(again.why, "limit");
    const block = resumeBlock(again, { keepGoing: true, extended: { minutes: 60, steps: 200 } });
    assert.match(block, /^RESUME \(from the chat system, not from Michael/);
    assert.match(block, /STOPPED BEFORE FINISHING: the step window of that message ran out, after 150 tool steps and 3 automatic continuations\./);
    assert.match(block, /What Michael asked for then: "build me a plumber site for Louisville"/);
    assert.match(block, /Job: Plumber site \(job_9\)\./); assert.match(block, /Folder: \/p\./);
    assert.match(block, /\/p\/index\.html \(edited, \+3 −1\); \/p\/test\.js \(created, \+40 −0\)/);
    assert.match(block, /Left: quote form endpoint, phone photo\./); assert.match(block, /DONE CHECK under that reply said: DONE CHECK: tests passed/);
    assert.match(block, /Michael has now said to keep going: that is his yes\./); assert.match(block, /extended by 60 minutes and 200 steps/);
    const quiet = resumeBlock(again, { keepGoing: false });
    assert.match(quiet, /If Michael's new message is about this same work, carry on/); assert.doesNotMatch(quiet, /his yes/);
    assert.equal(closeCheckpoint("thr_1", "finished"), true); assert.equal(closeCheckpoint("thr_1"), false); assert.equal(openCheckpoint("thr_1"), null);
    assert.equal(resumeBlock(null), "");
  });
  it("keep going extends an open plan's budget; a closed or missing plan is left alone", () => {
    const made = runPlanTool({ action: "create", title: "Plumber site", folder: "/p", steps: ["hero", "services"] }, "t");
    const id = /pl_[a-z0-9]+/.exec(JSON.stringify(made))[0];
    const r = extendPlanBudget(id);
    assert.deepEqual({ m: r.budget.minutes, s: r.budget.steps, times: r.times }, { m: DEFAULT_BUDGET.minutes + EXTENSION.minutes, s: DEFAULT_BUDGET.steps + EXTENSION.steps, times: 1 });
    assert.equal(getPlan(id).extended, 1);
    assert.equal(extendPlanBudget("pl_nothere"), null); assert.equal(extendPlanBudget(null), null);
    assert.equal(autoContinueWindows({}), AUTO_CONTINUE_WINDOWS); assert.equal(autoContinueWindows({ CHAT_AUTO_CONTINUE: "0" }), 0); assert.equal(autoContinueWindows({ CHAT_AUTO_CONTINUE: "7" }), 7); assert.equal(autoContinueWindows({ CHAT_AUTO_CONTINUE: "99" }), 10);
    assert.match(checkpointPrompt(2, 3, 300), /automatic continuation 2 of 3/);
  });
});

describe("the chat loop: automatic windows, the checkpoint on a stop, the resume on the next message", () => {
  let dir; let files; let origFetch; let sent;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-ckpt-loop-"));
    files = fs.mkdtempSync(path.join(os.tmpdir(), "cc-ckpt-files-"));
    Object.assign(process.env, { CONTROL_CENTER_DATA_DIR: dir, OLLAMA_API_KEY: "test-key-not-real", RICK_CLARIFY_FIRST: "0", CHAT_MAX_TOOL_ROUNDS: "5", CHAT_DONE_GATE: "0" });
    closeDb(); runMigrations();
    origFetch = globalThis.fetch; sent = [];
  });
  afterEach(() => {
    globalThis.fetch = origFetch; closeDb();
    fs.rmSync(dir, { recursive: true, force: true }); fs.rmSync(files, { recursive: true, force: true });
    for (const k of ["OLLAMA_API_KEY", "RICK_CLARIFY_FIRST", "CHAT_MAX_TOOL_ROUNDS", "CHAT_AUTO_CONTINUE", "CHAT_DONE_GATE"]) delete process.env[k];
  });
  const threadId = () => resolveActiveUserThread(LEGACY_TENANT_BIND_KEY).thread_id;
  const send = (message) => sendRickChat({ message, clientRequestId: `creq_ck_${Math.random().toString(36).slice(2)}`, expectedThreadId: threadId(), tenantOpts: {} });
  /** A model that writes a new file every step and never answers on its own; `lastTurn` is what it says when the tools are taken away. */
  const writerThatNeverStops = (lastTurn) => {
    let step = 0;
    globalThis.fetch = async (_u, init) => {
      const body = JSON.parse(init.body); sent.push(body);
      if (!body.tools) return lastTurn(body);
      step += 1;
      return reply({ content: "", tool_calls: [call(`c${step}`, "write_file", { path: path.join(files, `f${step}.txt`), content: `file ${step}\n` })] });
    };
  };

  it("real work at the window's end continues by itself, three times, with a written checkpoint between windows; then a checkpoint is saved", async () => {
    writerThatNeverStops(() => reply({ content: "Finished: twenty files. Not done: the rest." }));
    const result = await send("write all the files");
    assert.equal(sent.length, 5 * (AUTO_CONTINUE_WINDOWS + 1) + 1, "4 windows of 5 steps, then the last turn");
    const last = sent.at(-1);
    assert.equal(last.tools, undefined);
    assert.equal(last.messages.at(-1).content, wrapUpInstruction("limit", 20));
    const checkpoints = last.messages.filter((m) => m.role === "user" && /^Checkpoint from the chat system/.test(m.content));
    assert.equal(checkpoints.length, AUTO_CONTINUE_WINDOWS);
    assert.match(checkpoints[0].content, /used 5 tool steps.*continuation 1 of 3/);
    assert.match(result.reply.content, /^Finished: twenty files\./);
    assert.equal(fs.readdirSync(files).length, 20);
    const cp = openCheckpoint(threadId());
    assert.deepEqual({ why: cp.why, rounds: cp.rounds, windows: cp.windows, files: cp.files.length, request: cp.request }, { why: "limit", rounds: 20, windows: 3, files: 20, request: "write all the files" });
    assert.match(cp.summary, /^Finished: twenty files/);
    assert.equal(cp.folder, files);
  });

  it("no real work (only reading) does not continue by itself; with the windows turned off neither does writing", async () => {
    let step = 0;
    globalThis.fetch = async (_u, init) => {
      const body = JSON.parse(init.body); sent.push(body);
      if (!body.tools) return reply({ content: "Read five files; nothing written." });
      step += 1; fs.writeFileSync(path.join(files, `r${step}.txt`), "x");
      return reply({ content: "", tool_calls: [call(`c${step}`, "read_file", { path: path.join(files, `r${step}.txt`) })] });
    };
    await send("read things");
    assert.equal(sent.length, 6);
    assert.equal(openCheckpoint(threadId()).why, "limit");
    sent = []; process.env.CHAT_AUTO_CONTINUE = "0";
    writerThatNeverStops(() => reply({ content: "Stopped at five." }));
    await send("keep going");
    assert.equal(sent.length, 6, "five steps and the last turn, no automatic window");
  });

  it("the next message carries the RESUME block from the file; keep going marks it; a finished turn closes it", async () => {
    writerThatNeverStops(() => reply({ content: "Done: f1 to f20. Left: the index page." }));
    await send("build the thing");
    assert.ok(openCheckpoint(threadId()));
    sent = [];
    globalThis.fetch = async (_u, init) => { const body = JSON.parse(init.body); sent.push(body); return reply({ content: "The index page is there now. All done." }); };
    const r = await send("keep going");
    const resume = sent[0].messages.find((m) => m.role === "system" && /^RESUME/.test(m.content));
    assert.ok(resume, "the RESUME block is in front of the model");
    assert.match(resume.content, /What Michael asked for then: "build the thing"/);
    assert.match(resume.content, /Left: the index page\./);
    assert.match(resume.content, /Michael has now said to keep going/);
    assert.match(resume.content, new RegExp(`Files you changed in that turn: .*f20\\.txt \\(created, \\+1 −0\\)`));
    assert.match(r.reply.content, /All done/);
    assert.equal(openCheckpoint(threadId()), null, "a turn that finished on its own closes the checkpoint");
    sent = [];
    await send("what time is it");
    assert.ok(!sent[0].messages.some((m) => /^RESUME/.test(m.content)), "no checkpoint, no block");
  });
});
