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
import { AUTO_CONTINUE_WINDOWS, EXTENSION, autoContinueWindows, checkpointPrompt, closeCheckpoint, extendPlanBudget, isKeepGoing, noteResume, openCheckpoint, resumeBlock, saveCheckpoint } from "../lib/job-checkpoint.js";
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

describe("review fixes 12-27 (unit): which plan a checkpoint attaches, and what a second stop keeps", () => {
  let dir;
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-ckpt2-")); process.env.CONTROL_CENTER_DATA_DIR = dir; });
  afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); delete process.env.CONTROL_CENTER_DATA_DIR; });

  it("an old open plan from other work is not attached; a plan whose folder holds a changed file is; plan() in this message attaches the newest", () => {
    runPlanTool({ action: "create", title: "Old plumber site", folder: "/work/plumber", steps: ["hero", "services"] }, "t");
    const cp1 = saveCheckpoint("thr_a", { tenantBindKey: "t", why: "repeat", request: "quick fix in the lawn site", changes: [{ path: "index.html", file: "/work/lawn/index.html", kind: "edited", added: 1, removed: 1 }] });
    assert.equal(cp1.planId, null, "the plumber plan has nothing to do with the lawn file"); assert.equal(cp1.folder, "/work/lawn");
    const cp2 = saveCheckpoint("thr_b", { tenantBindKey: "t", why: "limit", request: "finish the plumber site", changes: [{ path: "C:\\work\\plumber\\index.html", file: "/work/plumber/index.html", kind: "created", added: 9, removed: 0 }] });
    assert.match(cp2.planId, /^pl_/); assert.equal(cp2.folder, "/work/plumber");
    const cp3 = saveCheckpoint("thr_c", { tenantBindKey: "t", why: "limit", request: "something", changes: [], touchedPlan: true });
    assert.match(cp3.planId, /^pl_/, "plan() was used this message: the newest open plan is the one");
    assert.equal(saveCheckpoint("thr_d", { tenantBindKey: "t", why: "stopped", request: "x", changes: [] }).planId, null);
  });
  it("a resumed turn that stops again keeps the original ask, every file so far and the resume count", () => {
    saveCheckpoint("thr_1", { tenantBindKey: "t", why: "limit", rounds: 150, request: "build me a lawn-care site with booking", changes: [{ path: "/l/a.html", kind: "created", added: 5, removed: 0 }, { path: "/l/b.css", kind: "created", added: 3, removed: 0 }] });
    noteResume("thr_1");
    const cp = saveCheckpoint("thr_1", { tenantBindKey: "t", why: "limit", rounds: 150, request: "keep going", changes: [{ path: "/l/a.html", kind: "edited", added: 2, removed: 1 }, { path: "/l/c.js", kind: "created", added: 40, removed: 0 }] });
    assert.equal(cp.request, "build me a lawn-care site with booking"); assert.equal(cp.lastRequest, "keep going"); assert.equal(cp.resumed, 1);
    assert.deepEqual(cp.files.map((f) => `${f.path}:${f.kind}`), ["/l/b.css:created", "/l/a.html:edited", "/l/c.js:created"]);
    assert.match(resumeBlock(cp), /What Michael asked for then: "build me a lawn-care site with booking"/);
    assert.match(resumeBlock(cp), /Files you changed so far: .*\/l\/c\.js/);
    closeCheckpoint("thr_1");
    const fresh = saveCheckpoint("thr_1", { tenantBindKey: "t", why: "limit", request: "a new job", changes: [] });
    assert.equal(fresh.request, "a new job"); assert.equal(fresh.resumed, 0); assert.deepEqual(fresh.files, [], "a closed checkpoint is not carried forward");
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

  it("a checkpoint prompt answered in words only gets one nudge; words again end the window as a stop with a checkpoint, not as a finished reply", async () => {
    let step = 0; let wordsOnly = 0;
    globalThis.fetch = async (_u, init) => {
      const body = JSON.parse(init.body); sent.push(body);
      if (!body.tools) return reply({ content: "Stopped: five files; the rest is left." });
      const lastUser = [...body.messages].reverse().find((m) => m.role === "user");
      if (/^Checkpoint from the chat system|^Checkpoint noted/.test(lastUser.content)) { wordsOnly += 1; return reply({ content: "Done: f1-f5. Left: the rest. Next: f6." }); }
      step += 1;
      return reply({ content: "", tool_calls: [call(`c${step}`, "write_file", { path: path.join(files, `f${step}.txt`), content: `file ${step}\n` })] });
    };
    const result = await send("write the files");
    assert.equal(wordsOnly, 2, "the checkpoint prompt, then one nudge");
    assert.match(sent.at(-1).messages.at(-1).content, /^Checkpoint noted .*continue the work with your tools/);
    assert.equal(sent.at(-1).tools !== undefined, true, "the nudge turn still had tools; no wrap-up turn ran");
    assert.match(result.reply.content, /^Done: f1-f5\. Left: the rest\./, "the model's own four lines are the reply");
    const cp = openCheckpoint(threadId());
    assert.ok(cp, "a checkpoint is saved, not closed as finished");
    assert.deepEqual({ why: cp.why, rounds: cp.rounds, windows: cp.windows, files: cp.files.length }, { why: "limit", rounds: 5, windows: 1, files: 5 });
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

  it("review fixes (12-27): a plain answer with no tool leaves the checkpoint open; a model server failure after tools saves one with why=error", async () => {
    writerThatNeverStops(() => reply({ content: "Stopped at twenty." }));
    await send("build the thing");
    assert.ok(openCheckpoint(threadId()));
    globalThis.fetch = async (_u, init) => { sent.push(JSON.parse(init.body)); return reply({ content: "About 14 files are left, mostly the index page." }); };
    await send("what is left?");
    assert.ok(openCheckpoint(threadId()), "a question answered without tools does not close the unfinished build");
    // the provider dies after two tool steps: the stop text goes out and the checkpoint says error
    let step = 0;
    globalThis.fetch = async (_u, init) => {
      const body = JSON.parse(init.body);
      step += 1;
      if (step > 2) throw Object.assign(new Error("socket hang up"), { name: "FetchError" });
      return reply({ content: "", tool_calls: [call(`e${step}`, "write_file", { path: path.join(files, `e${step}.txt`), content: "x\n" })] });
    };
    const r = await send("keep going");
    assert.match(r.reply.content, /I stopped before finishing: the model server stopped answering/);
    const cp = openCheckpoint(threadId());
    assert.equal(cp.why, "error"); assert.equal(cp.rounds, 2); assert.equal(cp.turnFiles, 2); assert.equal(cp.files.length, 22, "the 20 files of the first stop are kept with the 2 new ones");
  });

  it("the next message carries the RESUME block from the file; keep going marks it; a finished turn closes it", async () => {
    writerThatNeverStops(() => reply({ content: "Done: f1 to f20. Left: the index page." }));
    await send("build the thing");
    assert.ok(openCheckpoint(threadId()));
    sent = [];
    let wrote = false;
    globalThis.fetch = async (_u, init) => {
      const body = JSON.parse(init.body); sent.push(body);
      if (!wrote && body.tools) { wrote = true; return reply({ content: "", tool_calls: [call("idx", "write_file", { path: path.join(files, "index.html"), content: "<h1>hi</h1>\n" })] }); }
      return reply({ content: "The index page is there now. All done." });
    };
    const r = await send("keep going");
    const resume = sent[0].messages.find((m) => m.role === "system" && /^RESUME/.test(m.content));
    assert.ok(resume, "the RESUME block is in front of the model");
    assert.match(resume.content, /What Michael asked for then: "build the thing"/);
    assert.match(resume.content, /Left: the index page\./);
    assert.match(resume.content, /Michael has now said to keep going/);
    assert.match(resume.content, new RegExp(`Files you changed so far: .*f20\\.txt \\(created, \\+1 −0\\)`));
    assert.match(r.reply.content, /All done/);
    assert.equal(openCheckpoint(threadId()), null, "a turn that did work and finished on its own closes the checkpoint");
    sent = [];
    await send("what time is it");
    assert.ok(!sent[0].messages.some((m) => /^RESUME/.test(m.content)), "no checkpoint, no block");
  });
});
