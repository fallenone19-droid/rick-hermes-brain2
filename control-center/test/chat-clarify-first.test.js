/**
 * Ask first (Michael, 2026-12-19): "build me a ..." posts Rick's questions in the chat and waits; the next message is the answer
 * and the build starts with request + questions + answer. A stub stands in for the real run.mjs so no model is called.
 */
import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { closeDb, runMigrations } from "../lib/db.js";
import { LEGACY_TENANT_BIND_KEY, resolveActiveUserThread } from "../lib/chat-threads.js";
import { sendRickChat, listChatMessages } from "../lib/rick-chat.js";
import { listJobNotes } from "../lib/chat-jobs.js";
import { jobBuildInFlight, pendingClarification, __setBuildScriptForTest } from "../lib/job-builder-api.js";

const BIND = LEGACY_TENANT_BIND_KEY;
const STUB = `
import fs from "node:fs";
const a = process.argv.slice(2);
if (a.includes("--clarify")) {
  const qs = JSON.parse(process.env.STUB_QUESTIONS || "[]");
  console.log(JSON.stringify({ ok: true, clarify: { questions: qs, note: qs.map((q, i) => (i + 1) + ". " + q).join("\\n"), message: qs.length ? "Before I build it:\\n" + qs.join("\\n") : "" } }));
} else {
  fs.appendFileSync(process.env.STUB_LOG, JSON.stringify(a) + "\\n");
  console.log(JSON.stringify({ ok: false, detail: "stub build" }));
}
`;

async function waitIdle(jobId) {
  const end = Date.now() + 15_000;
  while (jobBuildInFlight(jobId) && Date.now() < end) await new Promise((r) => setTimeout(r, 50));
}
async function waitFor(fn) {
  const end = Date.now() + 15_000;
  while (!fn() && Date.now() < end) await new Promise((r) => setTimeout(r, 50));
}

describe("ask first, then build", () => {
  let dir;
  let log;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-clarify-"));
    process.env.CONTROL_CENTER_DATA_DIR = dir;
    process.env.OLLAMA_API_KEY = "test-key-not-real";
    log = path.join(dir, "builds.log");
    process.env.STUB_LOG = log;
    process.env.STUB_QUESTIONS = JSON.stringify(["Who will use it?", "Must it save the list?", "Any colours you like?"]);
    const stub = path.join(dir, "stub.mjs");
    fs.writeFileSync(stub, STUB);
    __setBuildScriptForTest(stub);
    closeDb();
    runMigrations();
  });
  afterEach(() => {
    __setBuildScriptForTest(null);
    closeDb();
    fs.rmSync(dir, { recursive: true, force: true });
    for (const k of ["CONTROL_CENTER_DATA_DIR", "OLLAMA_API_KEY", "STUB_LOG", "STUB_QUESTIONS", "RICK_CLARIFY_FIRST"]) delete process.env[k];
  });

  const send = (message, thread, tag) => sendRickChat({ message, clientRequestId: `creq_${tag}_${Date.now().toString(36)}`, expectedThreadId: thread, tenantOpts: {} });
  const builds = () => (fs.existsSync(log) ? fs.readFileSync(log, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);

  it("posts the questions in the chat and does NOT build yet", async () => {
    const thread = resolveActiveUserThread(BIND).thread_id;
    const r = await send("build me a todo list app", thread, "q1");
    const jobId = r.jobCreated;
    assert.match(r.reply.content, /questions/);
    await waitFor(() => pendingClarification(jobId, BIND));
    await waitIdle(jobId);
    const pending = pendingClarification(jobId, BIND);
    assert.ok(pending, "the questions are saved on the job and wait for an answer");
    assert.equal(pending.request, "build me a todo list app");
    assert.equal(pending.questions.length, 3);
    assert.equal(builds().length, 0, "nothing is built before the answer");
    const posted = listChatMessages(thread, 20).map((m) => m.content).join("\n");
    assert.match(posted, /Who will use it\?/);
  });

  it("the next message is the answer: the build starts with request, questions and answer together", async () => {
    const thread = resolveActiveUserThread(BIND).thread_id;
    const r = await send("build me a todo list app", thread, "q2");
    const jobId = r.jobCreated;
    await waitFor(() => pendingClarification(jobId, BIND));
    const a = await send("1 my kids, 2 yes please?", thread, "q2a");
    assert.match(a.reply.content, /building/i, "an answer that ends in ? is still the answer");
    await waitFor(() => builds().length === 1);
    const args = builds()[0];
    assert.equal(args[args.indexOf("--instruction") + 1], "1 my kids, 2 yes please?");
    const clarified = JSON.parse(args[args.indexOf("--clarified") + 1]);
    assert.equal(clarified.request, "build me a todo list app");
    assert.equal(clarified.questions.length, 3);
    await waitIdle(jobId);
    assert.equal(pendingClarification(jobId, BIND), null, "once answered it is no longer pending");
    assert.ok(listJobNotes(jobId, BIND).some((n) => n.role === "build-request" && /my kids/.test(n.content)));
  });

  it("no questions (model unreachable, or told not to ask): the build starts straight away, as before", async () => {
    process.env.STUB_QUESTIONS = "[]";
    const thread = resolveActiveUserThread(BIND).thread_id;
    const r = await send("build me a todo list app, no questions", thread, "q3");
    await waitFor(() => builds().length === 1);
    assert.equal(builds().length, 1);
    assert.equal(builds()[0].includes("--clarified"), false);
    assert.equal(pendingClarification(r.jobCreated, BIND), null);
  });

  it("RICK_CLARIFY_FIRST=0 turns it off: the first message builds, no questions", async () => {
    process.env.RICK_CLARIFY_FIRST = "0";
    const thread = resolveActiveUserThread(BIND).thread_id;
    await send("build me a todo list app", thread, "q4");
    await waitFor(() => builds().length === 1);
    assert.equal(builds().length, 1);
  });

  it("a later change to a project that is already built is NOT asked about", async () => {
    process.env.STUB_QUESTIONS = "[]";
    const thread = resolveActiveUserThread(BIND).thread_id;
    const r = await send("build me a todo list app", thread, "q5");
    await waitFor(() => builds().length === 1);
    await waitIdle(r.jobCreated);
    process.env.STUB_QUESTIONS = JSON.stringify(["Should never be asked?", "Nor this one?", "Nor this?"]);
    await send("make the buttons bigger", thread, "q5b");
    await waitFor(() => builds().length === 2);
    assert.equal(builds().length, 2);
    assert.equal(pendingClarification(r.jobCreated, BIND), null);
  });
});
