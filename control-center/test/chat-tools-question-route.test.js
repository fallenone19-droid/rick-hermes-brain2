/**
 * "Can you use your tools?" through the real chat send route with a scripted model. A question about what Rick
 * himself can do (tools, shell, access) is answered by the model that holds the tools; every other diagnostics
 * question keeps its read-only probe. Nothing here needs the sandbox program, so nothing here is skipped.
 */
import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { closeDb, runMigrations } from "../lib/db.js";
import { LEGACY_TENANT_BIND_KEY, resolveActiveUserThread } from "../lib/chat-threads.js";
import { classifyChatRouteIntent, sendRickChat } from "../lib/rick-chat.js";
import { TO_MODEL, TO_PROBE } from "./chat-tools-question-phrases.js";
import { READ_ONLY_ROUTE_NOTE, formatStructuredFieldReply, isLocalDiagnosticIntent, isOwnToolsQuestion } from "../lib/local-diagnostics/chat.js";

const reply = (message) => ({ ok: true, status: 200, headers: { get: () => "application/json" }, text: async () => "", json: async () => ({ choices: [{ message }] }) });

describe("questions about Rick's own tools", () => {
  let dir;
  let origFetch;
  let sent;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-tools-question-"));
    Object.assign(process.env, { CONTROL_CENTER_DATA_DIR: dir, OLLAMA_API_KEY: "test-key-not-real", RICK_CLARIFY_FIRST: "0" });
    closeDb();
    runMigrations();
    origFetch = globalThis.fetch;
    sent = [];
    globalThis.fetch = async (_u, init) => {
      sent.push(JSON.parse(init.body));
      return reply({ content: "Yes. I can run commands and read and write files here." });
    };
  });
  afterEach(() => {
    globalThis.fetch = origFetch;
    closeDb();
    fs.rmSync(dir, { recursive: true, force: true });
    for (const k of ["OLLAMA_API_KEY", "RICK_CLARIFY_FIRST"]) delete process.env[k];
  });

  const send = (message) =>
    sendRickChat({ message, clientRequestId: `creq_tq_${Math.random().toString(36).slice(2)}`, expectedThreadId: resolveActiveUserThread(LEGACY_TENANT_BIND_KEY).thread_id, tenantOpts: {} });

  it("each one goes to the model with the real tools offered, never to the old fixed read-only list", async () => {
    for (const q of TO_MODEL) {
      const before = sent.length;
      const result = await send(q);
      assert.equal(sent.length, before + 1, `the model was not asked: ${q}`);
      assert.ok(sent.at(-1).tools.some((t) => t.function.name === "run_shell"), q);
      assert.match(result.reply.content, /I can run commands/, q);
      assert.doesNotMatch(result.reply.content, /ARBITRARY_SHELL = NO/, q);
      assert.equal(isOwnToolsQuestion(q), true, q);
      assert.notEqual(classifyChatRouteIntent(q).tentativeRouteKind, "localDiagnostics", q);
    }
  });

  it("every other diagnostics question keeps its read-only probe, and that reply says its limits are the route's, not Rick's", async () => {
    for (const q of TO_PROBE) {
      assert.equal(isOwnToolsQuestion(q), false, q);
      assert.equal(isLocalDiagnosticIntent(q), true, q);
      assert.equal(classifyChatRouteIntent(q).tentativeRouteKind, "localDiagnostics", q);
    }
    for (const q of ["check your status", "can you run a diagnostic with your tools"]) {
      const result = await send(q);
      assert.equal(sent.length, 0, `the model was asked: ${q}`);
      assert.match(result.reply.content, /Local read-only diagnostics \(Stage 1\) just ran/, q);
      assert.match(result.reply.content, /ARBITRARY_SHELL = NO/, q);
      assert.ok(result.reply.content.includes(READ_ONLY_ROUTE_NOTE), q);
    }
    // the other Stage 1 replies (a repo probe, a field report) carry the same note under the same line
    for (const q of ["what is the canonical repo HEAD commit", "what is the canonical runtime manifest commit"]) {
      const result = await send(q);
      assert.equal(sent.length, 0, `the model was asked: ${q}`);
      if (/ARBITRARY_SHELL = NO · WRITE\/REPAIR = NO/.test(result.reply.content)) assert.ok(result.reply.content.includes(READ_ONLY_ROUTE_NOTE), q);
    }
    // the field report (Stage 1.1) ends with the same line and the same note
    const fields = formatStructuredFieldReply({ fields: {}, evidence: { "git.head": "ldiag_test" }, invokedTools: ["git.head"] }, "what is the canonical repo HEAD commit").split("\n");
    assert.match(fields.at(-2), /^ARBITRARY_SHELL = NO · WRITE\/REPAIR = NO/);
    assert.equal(fields.at(-1), READ_ONLY_ROUTE_NOTE);
    assert.match(READ_ONLY_ROUTE_NOTE, /read-only diagnostics route only/);
    assert.match(READ_ONLY_ROUTE_NOTE, /chat tools .* are separate/);
  });
});
