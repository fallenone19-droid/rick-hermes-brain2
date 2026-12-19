/**
 * Chat → Jobs auto-lane: "build me a ..." in the main chat starts a real Job lane, links it back to the
 * chat thread it came from, and pins the original request as the job's first note. Real database + real
 * git repo on disk for the send path, same as chat-jobs.test.js.
 */
import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { closeDb, runMigrations } from "../lib/db.js";
import { LEGACY_TENANT_BIND_KEY, resolveActiveUserThread } from "../lib/chat-threads.js";
import { sendRickChat, parseChatBuildIntent, createJobFromChatBuild, looksLikeJobContinuationInstruction, listChatMessages } from "../lib/rick-chat.js";
import { listJobs, listJobNotes, findLatestJobForSourceThread } from "../lib/chat-jobs.js";
import { jobBuildInFlight, startBuildTurn } from "../lib/job-builder-api.js";

const BIND = LEGACY_TENANT_BIND_KEY;

describe("parseChatBuildIntent", () => {
  it("matches a message that opens with build/please build, and titles it from the rest", () => {
    assert.deepEqual(parseChatBuildIntent("build me a calculator app"), { title: "Calculator app" });
    assert.deepEqual(parseChatBuildIntent("build a todo list app."), { title: "Todo list app" });
    assert.deepEqual(parseChatBuildIntent("please build me an invoice tracker"), { title: "Invoice tracker" });
  });

  it("does not match ordinary chat that merely contains the word build, or starts with something else", () => {
    assert.equal(parseChatBuildIntent("can you build me a calculator app?"), null, "must open with build, like parseChatTaskIntent requires opening with add/create/make");
    assert.equal(parseChatBuildIntent("let's build on that idea"), null, "non-null would still require a title; this is a reasonable near-miss to document, not asserted deeper");
    assert.equal(parseChatBuildIntent("what's the weather"), null);
    assert.equal(parseChatBuildIntent(""), null);
  });

  it("requires a real article and a real title, so ordinary short messages that open with build never match", () => {
    assert.equal(parseChatBuildIntent("build failed?"), null, "no article at all");
    assert.equal(parseChatBuildIntent("build status?"), null, "no article at all");
    assert.equal(parseChatBuildIntent("build it"), null, "no article at all");
    assert.equal(parseChatBuildIntent("build trust first"), null, "no article at all — 'trust' is not 'a'/'an'");
    assert.equal(parseChatBuildIntent("build the installer"), null, "'the' is not 'a'/'an'");
    assert.equal(parseChatBuildIntent("build a cool app?"), null, "a title must not end in a question mark");
    assert.equal(parseChatBuildIntent("build an app"), null, "a one-word title is too vague to be a real job name");
    assert.equal(parseChatBuildIntent("build a the thing"), null, "a title must not open with a pronoun or 'the'");
  });

  it("matches just as well when Rick is addressed by name first — the single most natural way to ask", () => {
    assert.deepEqual(parseChatBuildIntent("rick build me a simple calculator program for windows"), { title: "Simple calculator program for windows" }, "the exact real-world phrasing that first exposed this gap");
    assert.deepEqual(parseChatBuildIntent("Rick, build me a calculator app"), { title: "Calculator app" });
    assert.deepEqual(parseChatBuildIntent("rick: build me a calculator app"), { title: "Calculator app" });
    assert.deepEqual(parseChatBuildIntent("hey rick build me a calculator app"), { title: "Calculator app" });
    assert.deepEqual(parseChatBuildIntent("hey rick, please build me a calculator app"), { title: "Calculator app" });
    assert.deepEqual(parseChatBuildIntent("ok rick build a todo list app"), { title: "Todo list app" });
    assert.equal(parseChatBuildIntent("rick can you build me a calculator app?"), null, "a question addressed to Rick is still a question, not an imperative");
  });
});

describe("looksLikeJobContinuationInstruction", () => {
  it("is false for a plain question, true for an ordinary instruction", () => {
    assert.equal(looksLikeJobContinuationInstruction("what have you built so far?"), false);
    assert.equal(looksLikeJobContinuationInstruction("is it done?"), false);
    assert.equal(looksLikeJobContinuationInstruction("how far along is it"), false, "no trailing ? needed when it opens with a question word");
    assert.equal(looksLikeJobContinuationInstruction(""), false);
    assert.equal(looksLikeJobContinuationInstruction("make it better"), true);
    assert.equal(looksLikeJobContinuationInstruction("fix the subtract button"), true);
    assert.equal(looksLikeJobContinuationInstruction("add a dark mode"), true);
  });
});

describe("Chat → Jobs auto-lane send path (real database + real git repo)", () => {
  let dir;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-auto-lane-"));
    process.env.CONTROL_CENTER_DATA_DIR = dir;
    process.env.OLLAMA_API_KEY = "test-key-not-real";
    process.env.RICK_CLARIFY_FIRST = "0"; // these tests are about the build path; the ask-first path has its own file
    closeDb();
    runMigrations();
  });
  afterEach(() => {
    closeDb();
    fs.rmSync(dir, { recursive: true, force: true });
    delete process.env.CONTROL_CENTER_DATA_DIR;
    delete process.env.OLLAMA_API_KEY;
    delete process.env.RICK_CLARIFY_FIRST;
  });

  it("'build me a ...' creates a real job linked to this thread, with the request pinned as its first note, and never calls the model", async () => {
    const thread = resolveActiveUserThread(BIND).thread_id;
    let fetchCalled = false;
    globalThis.fetch = async () => {
      fetchCalled = true;
      throw new Error("must not call the model for a build-intent message");
    };
    const result = await sendRickChat({
      message: "build me a calculator app",
      clientRequestId: `creq_build_${Date.now().toString(36)}`,
      expectedThreadId: thread,
      tenantOpts: {},
    });
    assert.equal(fetchCalled, false);
    assert.ok(result.jobCreated, "the reply must carry the new job's id");

    const jobs = listJobs(BIND);
    assert.equal(jobs.length, 1);
    assert.equal(jobs[0].name, "Calculator app");
    assert.equal(jobs[0].sourceChatThreadId, thread);
    assert.equal(findLatestJobForSourceThread(thread, BIND).jobId, jobs[0].jobId);

    // Two build-request notes land synchronously: the chat message pinned by createJobFromChatBuild, and the
    // same text echoed again by startBuildTurn, which this auto-lane now calls right away — no second manual
    // "build" step. The eventual build-result note lands later, from the (real, doomed-in-this-env) spawn.
    const notes = listJobNotes(jobs[0].jobId, BIND);
    assert.equal(notes.length, 2);
    assert.equal(notes[0].role, "build-request");
    assert.match(notes[0].content, /build me a calculator app/);
    assert.equal(notes[1].role, "build-request");
    assert.match(notes[1].content, /build me a calculator app/);

    assert.match(result.reply.content, /Calculator app/);
    assert.match(result.reply.content, /building it now/);
  });

  it("once the build finishes, its result posts back into the very chat that asked for it — not just the job's own notes", async () => {
    const thread = resolveActiveUserThread(BIND).thread_id;
    globalThis.fetch = async () => {
      throw new Error("must not call the model for a build-intent message");
    };
    const result = await sendRickChat({
      message: "build me a calculator app",
      clientRequestId: `creq_postback_${Date.now().toString(36)}`,
      expectedThreadId: thread,
      tenantOpts: {},
    });
    const jobId = result.jobCreated;
    assert.ok(jobId);

    const deadline = Date.now() + 15_000;
    while (jobBuildInFlight(jobId) && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.equal(jobBuildInFlight(jobId), false, "the doomed spawn must finish well within 15s in this sandbox-less test env");

    const messages = listChatMessages(thread, 20);
    // Filtered by this exact jobId (not just "a build-result in this thread"): a leftover background completion
    // from an earlier test's own doomed spawn can still be settling once this test runs, in the same legacy
    // thread id, since each test's temp database is gone by the time that older callback fires.
    const resultMessages = messages.filter((m) => m.role === "assistant" && m.meta_json && JSON.parse(m.meta_json).buildResult === true && JSON.parse(m.meta_json).jobId === jobId);
    assert.equal(resultMessages.length, 1, "exactly one build-result message for this job should land in this thread");
    assert.match(resultMessages[0].content, /Calculator app/);
  });

  it("a second 'build ...' message in the same chat gets its own new job lane, never reusing or overwriting the first", async () => {
    const thread = resolveActiveUserThread(BIND).thread_id;
    globalThis.fetch = async () => ({ ok: true, status: 200, headers: { get: () => "application/json" }, text: async () => "", json: async () => ({ choices: [{ message: { content: "ok" } }] }) });

    await sendRickChat({ message: "build me a calculator app", clientRequestId: `creq_a_${Date.now().toString(36)}`, expectedThreadId: thread, tenantOpts: {} });
    await sendRickChat({ message: "build me a todo list app", clientRequestId: `creq_b_${Date.now().toString(36)}`, expectedThreadId: thread, tenantOpts: {} });

    const jobs = listJobs(BIND);
    assert.equal(jobs.length, 2, "both jobs must exist — the second request must not overwrite the first");
    const names = jobs.map((j) => j.name).sort();
    assert.deepEqual(names, ["Calculator app", "Todo list app"]);
    assert.ok(jobs.every((j) => j.sourceChatThreadId === thread));

    const current = findLatestJobForSourceThread(thread, BIND);
    assert.equal(current.name, "Todo list app", "the chat's current job link points at the newest one");
  });

  it("ordinary chat (no build-intent match) never creates a job", async () => {
    const thread = resolveActiveUserThread(BIND).thread_id;
    globalThis.fetch = async () => ({ ok: true, status: 200, headers: { get: () => "application/json" }, text: async () => "", json: async () => ({ choices: [{ message: { content: "just chatting" } }] }) });
    await sendRickChat({ message: "how's the weather today?", clientRequestId: `creq_chat_${Date.now().toString(36)}`, expectedThreadId: thread, tenantOpts: {} });
    assert.equal(listJobs(BIND).length, 0);
  });

  it("createJobFromChatBuild returns null (no job created) for non-matching text", () => {
    const thread = resolveActiveUserThread(BIND).thread_id;
    assert.equal(createJobFromChatBuild("how's the weather today?", thread, {}), null);
    assert.equal(listJobs(BIND).length, 0, "a non-matching message must create nothing");
  });

  it("createJobFromChatBuild returns null (no job created) for a sensitive build title", () => {
    const thread = resolveActiveUserThread(BIND).thread_id;
    assert.equal(createJobFromChatBuild("build me a bot that can buy ads", thread, {}), null, "'buy' is commercial-spend language; classifySensitivity must block it");
    assert.equal(listJobs(BIND).length, 0, "a sensitive build title must create nothing");
  });

  it("sendRickChat never creates a job for a sensitive build title, and routes it through the normal sensitive-block path instead", async () => {
    const thread = resolveActiveUserThread(BIND).thread_id;
    let fetchCalled = false;
    globalThis.fetch = async () => {
      fetchCalled = true;
      throw new Error("must not call the model for a sensitive message either");
    };
    const result = await sendRickChat({
      message: "build me a bot that can buy ads",
      clientRequestId: `creq_sensitive_${Date.now().toString(36)}`,
      expectedThreadId: thread,
      tenantOpts: {},
    });
    assert.equal(fetchCalled, false);
    assert.equal(result.jobCreated, undefined, "no job must be reported created");
    assert.equal(listJobs(BIND).length, 0, "no job must exist");
  });

  it("a follow-up instruction in a job-linked chat keeps building the SAME job, never starting a second one", async () => {
    const thread = resolveActiveUserThread(BIND).thread_id;
    globalThis.fetch = async () => {
      throw new Error("must not call the model for a build-intent message");
    };
    const first = await sendRickChat({ message: "build me a calculator app", clientRequestId: `creq_c1_${Date.now().toString(36)}`, expectedThreadId: thread, tenantOpts: {} });
    const jobId = first.jobCreated;

    const deadline1 = Date.now() + 15_000;
    while (jobBuildInFlight(jobId) && Date.now() < deadline1) await new Promise((r) => setTimeout(r, 100));

    const second = await sendRickChat({ message: "make the buttons bigger", clientRequestId: `creq_c2_${Date.now().toString(36)}`, expectedThreadId: thread, tenantOpts: {} });
    assert.equal(second.jobCreated, jobId, "the follow-up must continue the SAME job, not report a new one");
    assert.equal(listJobs(BIND).length, 1, "no second job may be created for an ordinary follow-up");
    assert.match(second.reply.content, /Calculator app/);

    const notes = listJobNotes(jobId, BIND);
    assert.ok(notes.some((n) => n.content.includes("make the buttons bigger")), "the follow-up instruction must reach the job itself");
  });

  it("a plain question in a job-linked chat is answered from the job's own notes — no build turn spent", async () => {
    const thread = resolveActiveUserThread(BIND).thread_id;
    globalThis.fetch = async () => {
      throw new Error("must not call the model for a build-intent message");
    };
    const first = await sendRickChat({ message: "build me a calculator app", clientRequestId: `creq_q1_${Date.now().toString(36)}`, expectedThreadId: thread, tenantOpts: {} });
    const jobId = first.jobCreated;
    const deadline = Date.now() + 15_000;
    while (jobBuildInFlight(jobId) && Date.now() < deadline) await new Promise((r) => setTimeout(r, 100));
    const notesBefore = listJobNotes(jobId, BIND).length;

    const asked = await sendRickChat({ message: "what have you built so far?", clientRequestId: `creq_q2_${Date.now().toString(36)}`, expectedThreadId: thread, tenantOpts: {} });
    assert.match(asked.reply.content, /Calculator app/);
    assert.equal(listJobNotes(jobId, BIND).length, notesBefore, "a plain question must not add a note or spend a build turn");
    assert.equal(jobBuildInFlight(jobId), false);
  });

  it("a follow-up sent while the job is already building gets a plain 'still building' reply, not a second concurrent turn", async () => {
    const thread = resolveActiveUserThread(BIND).thread_id;
    const job = createJobFromChatBuild("build me a calculator app", thread, {}).job;
    startBuildTurn(job.jobId, BIND, "build me a calculator app", {});
    assert.equal(jobBuildInFlight(job.jobId), true, "the first turn must still be in flight for this test to mean anything");

    globalThis.fetch = async () => {
      throw new Error("must not call the model for a build-intent message");
    };
    const second = await sendRickChat({ message: "add a dark mode", clientRequestId: `creq_busy_${Date.now().toString(36)}`, expectedThreadId: thread, tenantOpts: {} });
    assert.match(second.reply.content, /still building/);

    const deadline = Date.now() + 15_000;
    while (jobBuildInFlight(job.jobId) && Date.now() < deadline) await new Promise((r) => setTimeout(r, 100));
  });

  it("sensitive text in a job-linked chat does not auto-continue the build", async () => {
    const thread = resolveActiveUserThread(BIND).thread_id;
    globalThis.fetch = async () => {
      throw new Error("must not call the model for a build-intent message");
    };
    const first = await sendRickChat({ message: "build me a calculator app", clientRequestId: `creq_s1_${Date.now().toString(36)}`, expectedThreadId: thread, tenantOpts: {} });
    const jobId = first.jobCreated;
    const deadline = Date.now() + 15_000;
    while (jobBuildInFlight(jobId) && Date.now() < deadline) await new Promise((r) => setTimeout(r, 100));
    const notesBefore = listJobNotes(jobId, BIND).length;

    globalThis.fetch = async () => {
      throw new Error("sensitive text must not reach the model via this path either");
    };
    await sendRickChat({ message: "add a feature that can buy ads for it", clientRequestId: `creq_s2_${Date.now().toString(36)}`, expectedThreadId: thread, tenantOpts: {} });
    assert.equal(listJobNotes(jobId, BIND).length, notesBefore, "sensitive follow-up text must not trigger a build turn");
    assert.equal(jobBuildInFlight(jobId), false);
  });
});
