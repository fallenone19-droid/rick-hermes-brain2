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
import { sendRickChat, parseChatBuildIntent, createJobFromChatBuild } from "../lib/rick-chat.js";
import { listJobs, listJobNotes, findLatestJobForSourceThread } from "../lib/chat-jobs.js";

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
});

describe("Chat → Jobs auto-lane send path (real database + real git repo)", () => {
  let dir;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-auto-lane-"));
    process.env.CONTROL_CENTER_DATA_DIR = dir;
    process.env.OLLAMA_API_KEY = "test-key-not-real";
    closeDb();
    runMigrations();
  });
  afterEach(() => {
    closeDb();
    fs.rmSync(dir, { recursive: true, force: true });
    delete process.env.CONTROL_CENTER_DATA_DIR;
    delete process.env.OLLAMA_API_KEY;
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

    const notes = listJobNotes(jobs[0].jobId, BIND);
    assert.equal(notes.length, 1);
    assert.equal(notes[0].role, "build-request");
    assert.match(notes[0].content, /build me a calculator app/);

    assert.match(result.reply.content, /Calculator app/);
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
});
