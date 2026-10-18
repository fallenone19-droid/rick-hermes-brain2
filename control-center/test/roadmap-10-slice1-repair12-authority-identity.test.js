/**
 * Roadmap #10 Slice-1 Repair-12 — whole-class identity coercion closure
 * after Supervisor REQUEST_CHANGES on Repair-11 COMPLETE SHA a70d2522…
 *
 * A/B: archived-completion authority mint + consume
 * C: exported lifecycle identity helpers
 *
 * MERGED=NO. No Slice-2 / #11. Canonical PR clarified in handoff.
 */
import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { closeDb, runMigrations } from "../lib/db.js";
import {
  LEGACY_PRIMARY_THREAD_ID,
  LEGACY_TENANT_BIND_KEY,
  THREAD_STATUS_ARCHIVED,
  CHAT_IDENTITY_TYPE_INVALID,
  CHAT_THREAD_ARCHIVED_READONLY,
  CHAT_THREAD_WALLS,
  performNewChat,
  assertThreadWritable,
  getChatThreadById,
  countThreadMessages,
} from "../lib/chat-threads.js";
import {
  assertChatRequestAuthorizesArchivedAssistantWrite,
  claimOrGetChatRequest,
  computeMessageBindHash,
  isMintedItem6ArchivedCompletionProof,
  mintClientRequestId,
  requirePrimitiveStringIdentity,
  transitionChatRequest,
  tryBeginChatRequestExecution,
  CHAT_REQUEST_NOT_IN_FLIGHT,
  CHAT_REQUEST_NOT_FOUND,
  CHAT_IDENTITY_TYPE_INVALID as LIFE_IDENTITY_INVALID,
} from "../lib/chat-request-lifecycle.js";
import { insertChatMessage } from "../lib/rick-chat.js";
import * as Lib from "../lib/rick-chat-ux-lifecycle.js";
import {
  loadPublicRickChatLifecycle,
  memoryStorage,
} from "./helpers-public-ux-vm.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const GENERATOR = path.join(
  ROOT,
  "scripts/generate-rick-chat-ux-lifecycle-browser.mjs",
);

function creq(tag) {
  return (`creq_r12_${tag}_abcdefghijklmnop`).slice(0, 28);
}

function bindRunningRequest(threadId, message, tenantBindKey = LEGACY_TENANT_BIND_KEY) {
  const clientRequestId = mintClientRequestId();
  const hash = computeMessageBindHash({ threadId, message, tenantBindKey });
  const claim = claimOrGetChatRequest({
    clientRequestId,
    threadId,
    messageBindHash: hash,
    tenantBindKey,
    insertUserMessage: () => insertChatMessage(threadId, "user", message),
  });
  const running = tryBeginChatRequestExecution(claim.row);
  assert.ok(running);
  assert.equal(running.state, "RUNNING");
  return { clientRequestId, running };
}

function loadBrowserLife(storage) {
  Lib.setObservationStorageScope("legacy");
  return loadPublicRickChatLifecycle({
    loadUx: false,
    storage: storage || memoryStorage(),
    activeThreadId: "thr_a",
    attachNodeWriters: false,
  });
}

describe("Repair-12 A/B archived-completion typed identity authority", () => {
  let DATA_DIR;
  beforeEach(() => {
    DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "cc-r12-auth-"));
    process.env.CONTROL_CENTER_DATA_DIR = DATA_DIR;
    delete process.env.OLLAMA_API_KEY;
    closeDb();
    runMigrations();
  });
  afterEach(() => {
    closeDb();
    if (DATA_DIR) fs.rmSync(DATA_DIR, { recursive: true, force: true });
  });

  it("A01: [realRequestId] → NO authority proof", () => {
    insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "user", "a01");
    const { running } = bindRunningRequest(LEGACY_PRIMARY_THREAD_ID, "a01-msg");
    performNewChat({ tenantBindKey: LEGACY_TENANT_BIND_KEY });
    assert.equal(
      getChatThreadById(LEGACY_PRIMARY_THREAD_ID).status,
      THREAD_STATUS_ARCHIVED,
    );
    assert.throws(
      () =>
        assertChatRequestAuthorizesArchivedAssistantWrite({
          chatRequestId: [running.request_id],
          threadId: LEGACY_PRIMARY_THREAD_ID,
          tenantBindKey: LEGACY_TENANT_BIND_KEY,
        }),
      (e) => e && e.code === CHAT_IDENTITY_TYPE_INVALID,
    );
  });

  it("A02: [realThreadId] → NO authority proof", () => {
    insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "user", "a02");
    const { running } = bindRunningRequest(LEGACY_PRIMARY_THREAD_ID, "a02-msg");
    performNewChat({ tenantBindKey: LEGACY_TENANT_BIND_KEY });
    assert.throws(
      () =>
        assertChatRequestAuthorizesArchivedAssistantWrite({
          chatRequestId: running.request_id,
          threadId: [LEGACY_PRIMARY_THREAD_ID],
          tenantBindKey: LEGACY_TENANT_BIND_KEY,
        }),
      (e) => e && e.code === CHAT_IDENTITY_TYPE_INVALID,
    );
  });

  it("A03: [realTenantBindKey] → NO authority proof", () => {
    insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "user", "a03");
    const { running } = bindRunningRequest(LEGACY_PRIMARY_THREAD_ID, "a03-msg");
    performNewChat({ tenantBindKey: LEGACY_TENANT_BIND_KEY });
    assert.throws(
      () =>
        assertChatRequestAuthorizesArchivedAssistantWrite({
          chatRequestId: running.request_id,
          threadId: LEGACY_PRIMARY_THREAD_ID,
          tenantBindKey: [LEGACY_TENANT_BIND_KEY],
        }),
      (e) => e && e.code === CHAT_IDENTITY_TYPE_INVALID,
    );
  });

  it("A04: object/custom toString equivalents → NO authority proof", () => {
    insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "user", "a04");
    const { running } = bindRunningRequest(LEGACY_PRIMARY_THREAD_ID, "a04-msg");
    performNewChat({ tenantBindKey: LEGACY_TENANT_BIND_KEY });
    const boxed = {
      toString() {
        return running.request_id;
      },
      valueOf() {
        return running.request_id;
      },
    };
    assert.throws(
      () =>
        assertChatRequestAuthorizesArchivedAssistantWrite({
          chatRequestId: boxed,
          threadId: LEGACY_PRIMARY_THREAD_ID,
          tenantBindKey: LEGACY_TENANT_BIND_KEY,
        }),
      (e) => e && e.code === CHAT_IDENTITY_TYPE_INVALID,
    );
    assert.throws(
      () =>
        assertChatRequestAuthorizesArchivedAssistantWrite({
          chatRequestId: running.request_id,
          threadId: Object(LEGACY_PRIMARY_THREAD_ID),
          tenantBindKey: LEGACY_TENANT_BIND_KEY,
        }),
      (e) => e && e.code === CHAT_IDENTITY_TYPE_INVALID,
    );
    assert.throws(
      () =>
        assertChatRequestAuthorizesArchivedAssistantWrite({
          chatRequestId: running.request_id,
          threadId: LEGACY_PRIMARY_THREAD_ID,
          tenantBindKey: 42,
        }),
      (e) => e && e.code === CHAT_IDENTITY_TYPE_INVALID,
    );
    assert.throws(
      () =>
        assertChatRequestAuthorizesArchivedAssistantWrite({
          chatRequestId: running.request_id,
          threadId: LEGACY_PRIMARY_THREAD_ID,
          tenantBindKey: true,
        }),
      (e) => e && e.code === CHAT_IDENTITY_TYPE_INVALID,
    );
  });

  it("A05: forged plain ITEM6_ARCHIVED_COMPLETION object cannot authorize", () => {
    insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "user", "a05");
    const { running } = bindRunningRequest(LEGACY_PRIMARY_THREAD_ID, "a05-msg");
    performNewChat({ tenantBindKey: LEGACY_TENANT_BIND_KEY });
    const forged = {
      kind: "ITEM6_ARCHIVED_COMPLETION",
      chatRequestId: running.request_id,
      clientRequestId: "creq_forged_abcdefghij",
      threadId: LEGACY_PRIMARY_THREAD_ID,
      tenantBindKey: LEGACY_TENANT_BIND_KEY,
      state: "RUNNING",
    };
    assert.equal(isMintedItem6ArchivedCompletionProof(forged), false);
    assert.throws(
      () =>
        assertThreadWritable(LEGACY_PRIMARY_THREAD_ID, {
          role: "assistant",
          callerBindKey: LEGACY_TENANT_BIND_KEY,
          item6CompletionAuth: forged,
        }),
      (e) => e && e.code === CHAT_THREAD_ARCHIVED_READONLY,
    );
    const before = countThreadMessages(LEGACY_PRIMARY_THREAD_ID);
    assert.throws(
      () =>
        insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "assistant", "forged-write"),
      (e) => e && e.code === CHAT_THREAD_ARCHIVED_READONLY,
    );
    assert.equal(countThreadMessages(LEGACY_PRIMARY_THREAD_ID), before);
  });

  it("A06: legitimate primitive-string RUNNING proof still succeeds", () => {
    insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "user", "a06");
    const { running } = bindRunningRequest(LEGACY_PRIMARY_THREAD_ID, "a06-msg");
    performNewChat({ tenantBindKey: LEGACY_TENANT_BIND_KEY });
    const proof = assertChatRequestAuthorizesArchivedAssistantWrite({
      chatRequestId: running.request_id,
      threadId: LEGACY_PRIMARY_THREAD_ID,
      tenantBindKey: LEGACY_TENANT_BIND_KEY,
    });
    assert.equal(proof.kind, "ITEM6_ARCHIVED_COMPLETION");
    assert.equal(proof.chatRequestId, running.request_id);
    assert.equal(isMintedItem6ArchivedCompletionProof(proof), true);
    const thr = assertThreadWritable(LEGACY_PRIMARY_THREAD_ID, {
      role: "assistant",
      callerBindKey: LEGACY_TENANT_BIND_KEY,
      item6CompletionAuth: proof,
    });
    assert.equal(thr.thread_id, LEGACY_PRIMARY_THREAD_ID);
    assert.equal(thr.status, THREAD_STATUS_ARCHIVED);
  });

  it("A07: terminal/QUEUED/UNKNOWN/nonexistent cannot authorize", () => {
    insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "user", "a07");
    const { running } = bindRunningRequest(LEGACY_PRIMARY_THREAD_ID, "a07-msg");
    transitionChatRequest(running, "COMPLETED", {});
    performNewChat({ tenantBindKey: LEGACY_TENANT_BIND_KEY });
    assert.throws(
      () =>
        assertChatRequestAuthorizesArchivedAssistantWrite({
          chatRequestId: running.request_id,
          threadId: LEGACY_PRIMARY_THREAD_ID,
          tenantBindKey: LEGACY_TENANT_BIND_KEY,
        }),
      (e) => e && e.code === CHAT_REQUEST_NOT_IN_FLIGHT,
    );
    assert.throws(
      () =>
        assertChatRequestAuthorizesArchivedAssistantWrite({
          chatRequestId: "creq_missing_zzzzzzzzzz",
          threadId: LEGACY_PRIMARY_THREAD_ID,
          tenantBindKey: LEGACY_TENANT_BIND_KEY,
        }),
      (e) => e && e.code === CHAT_REQUEST_NOT_FOUND,
    );
  });

  it("A08: requirePrimitiveStringIdentity rejects non-strings", () => {
    assert.equal(requirePrimitiveStringIdentity(["x"], "f").ok, false);
    assert.equal(requirePrimitiveStringIdentity({ a: 1 }, "f").ok, false);
    assert.equal(requirePrimitiveStringIdentity(Object("x"), "f").ok, false);
    assert.equal(requirePrimitiveStringIdentity(1, "f").ok, false);
    assert.equal(requirePrimitiveStringIdentity(null, "f").ok, false);
    assert.equal(requirePrimitiveStringIdentity("ok", "f").ok, true);
    assert.equal(LIFE_IDENTITY_INVALID, CHAT_IDENTITY_TYPE_INVALID);
  });
});

describe("Repair-12 C exported lifecycle identity helpers", () => {
  beforeEach(() => {
    Lib.setObservationStorageScope("legacy");
  });
  afterEach(() => {
    Lib.setObservationStorageScope("legacy");
  });

  it("C01: getDetachedObservation array id ≠ primitive string id", () => {
    const { Life, storage } = loadBrowserLife();
    const id = creq("c01");
    assert.equal(
      Life.persistActiveRequest(storage, {
        clientRequestId: id,
        threadId: "thr_a",
        state: "RUNNING",
      }).ok,
      true,
    );
    // Seed detached via Node writer attached path — use Lib for upsert.
    assert.equal(
      Lib.upsertDetachedObservation(storage, {
        clientRequestId: id,
        threadId: "thr_a",
        state: "RUNNING",
        staged: false,
        stagingToken: null,
        requestId: null,
        pollingStopped: false,
        updatedAt: null,
      }).ok,
      true,
    );
    assert.ok(Life.getDetachedObservation(storage, id));
    assert.equal(Life.getDetachedObservation(storage, [id]), null);
    assert.equal(Life.getDetachedObservation(storage, { toString: () => id }), null);
  });

  it("C02: statusBelongsToActiveSend rejects array/object identities", () => {
    const { Life } = loadBrowserLife();
    const id = creq("c02");
    assert.equal(Life.statusBelongsToActiveSend(id, id), true);
    assert.equal(Life.statusBelongsToActiveSend([id], id), false);
    assert.equal(Life.statusBelongsToActiveSend(id, [id]), false);
    assert.equal(
      Life.statusBelongsToActiveSend({ toString: () => id }, id),
      false,
    );
  });

  it("C03: decideDetachedObservationUi ignores non-string activeThreadId", () => {
    const { Life } = loadBrowserLife();
    const ui = Life.decideDetachedObservationUi({
      observation: {
        clientRequestId: creq("c03"),
        threadId: "thr_a",
        state: "RUNNING",
      },
      activeThreadId: ["thr_a"],
      statusData: { state: "RUNNING", clientRequestId: creq("c03") },
    });
    assert.equal(ui.activeThreadId, null);
    assert.equal(ui.sameThread, false);
  });

  it("C04: statusObservationUrl rejects non-string keys", () => {
    const { Life } = loadBrowserLife();
    const id = creq("c04");
    assert.match(Life.statusObservationUrl(id), /^\/api\/chat\/request\//);
    assert.equal(Life.statusObservationUrl([id]), null);
    assert.equal(Life.statusObservationUrl({ toString: () => id }), null);
  });
});

describe("Repair-12 freshness / walls / PR walls", () => {
  it("GENERATED_BROWSER_CURRENT=PASS", () => {
    const r = spawnSync(process.execPath, [GENERATOR, "--check"], {
      cwd: ROOT,
      encoding: "utf8",
    });
    assert.equal(r.status, 0, r.stdout + r.stderr);
  });

  it("API_VERSION === 12", () => {
    assert.equal(Lib.RICK_CHAT_LIFECYCLE_API_VERSION, 12);
    const { Life } = loadBrowserLife();
    assert.equal(Life.RICK_CHAT_LIFECYCLE_API_VERSION, 12);
    assert.equal(Life.assertLifecycleCapabilities(Life).ok, true);
  });

  it("authority walls unchanged", () => {
    assert.equal(CHAT_THREAD_WALLS.BUSINESS_OPERATIONS_GATE, "CLOSED");
    assert.equal(CHAT_THREAD_WALLS.LIVE_AUTHORITY_DECISION_D, "NOT_AUTHORIZED");
    assert.equal(CHAT_THREAD_WALLS.ROADMAP_ITEM_11, "NOT_STARTED");
    assert.equal(CHAT_THREAD_WALLS.MEMORY_EXTRACTION, "NO");
    assert.equal(CHAT_THREAD_WALLS.ATTACHMENTS, "SAFE_TYPES_OWNER_ONLY");
  });
});
