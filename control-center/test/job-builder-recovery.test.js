/**
 * A restart cuts a build off: the person must be told, once, in the job and in its chat, instead of waiting forever.
 */
import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { closeDb, runMigrations } from "../lib/db.js";
import { LEGACY_TENANT_BIND_KEY } from "../lib/chat-threads.js";
import { addJobNote, archiveJob, createJob as createChatJob, listJobNotes } from "../lib/chat-jobs.js";
import { INTERRUPTED_BUILD_MESSAGE, recoverInterruptedBuilds } from "../lib/job-builder-api.js";

const BIND = LEGACY_TENANT_BIND_KEY;

describe("recoverInterruptedBuilds", () => {
  let dir;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-recover-"));
    process.env.CONTROL_CENTER_DATA_DIR = dir;
    closeDb();
    runMigrations();
  });
  afterEach(() => {
    closeDb();
    fs.rmSync(dir, { recursive: true, force: true });
    delete process.env.CONTROL_CENTER_DATA_DIR;
  });

  const job = (name, thread = null) => createChatJob(BIND, name, { sourceChatThreadId: thread });

  it("closes out a job whose last build note is a request with no result, tells its chat, and does it only once", () => {
    const j = job("Todo app", "thread-1");
    addJobNote(j.jobId, BIND, "build me a todo app", { role: "build-request" });
    const posted = [];
    assert.equal(recoverInterruptedBuilds({ post: (job, bind, content) => posted.push({ id: job.jobId, thread: job.sourceChatThreadId, bind, content }) }), 1);
    assert.deepEqual(posted, [{ id: j.jobId, thread: "thread-1", bind: BIND, content: INTERRUPTED_BUILD_MESSAGE }]);
    const notes = listJobNotes(j.jobId, BIND);
    assert.equal(notes.at(-1).role, "build-result");
    assert.match(notes.at(-1).content, /did not finish/);
    assert.equal(recoverInterruptedBuilds({ post: () => assert.fail("second start must not repeat the message") }), 0);
  });

  it("leaves alone: jobs that finished, jobs waiting on the person's answer to Rick's questions, jobs with only plain notes, archived jobs", () => {
    const done = job("Done");
    addJobNote(done.jobId, BIND, "build it", { role: "build-request" });
    addJobNote(done.jobId, BIND, "Built.", { role: "build-result" });
    const asking = job("Asking");
    addJobNote(asking.jobId, BIND, "Started from chat: build me an app", { role: "build-request" });
    addJobNote(asking.jobId, BIND, "1. Who is it for?", { role: "clarify-questions" });
    const plain = job("Plain");
    addJobNote(plain.jobId, BIND, "remember the logo", { role: "note" });
    const gone = job("Gone");
    addJobNote(gone.jobId, BIND, "build it", { role: "build-request" });
    archiveJob(gone.jobId, BIND);
    assert.equal(recoverInterruptedBuilds({ post: () => assert.fail("nothing to recover") }), 0);
  });

  it("a plain note written after the request does not hide the interruption", () => {
    const j = job("Notes after");
    addJobNote(j.jobId, BIND, "build it", { role: "build-request" });
    addJobNote(j.jobId, BIND, "also use blue", { role: "note" });
    assert.equal(recoverInterruptedBuilds(), 1);
  });

  it("a failing chat post never loses the job note", () => {
    const j = job("Chat gone", "t");
    addJobNote(j.jobId, BIND, "build it", { role: "build-request" });
    assert.equal(recoverInterruptedBuilds({ post: () => { throw new Error("thread archived"); } }), 1);
    assert.equal(listJobNotes(j.jobId, BIND).at(-1).role, "build-result");
  });
});
