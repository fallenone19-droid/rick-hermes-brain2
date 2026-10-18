/**
 * Roadmap #10 Slice-1 Repair-13 — tenant-bind identity coercion closure
 * after Supervisor REQUEST_CHANGES on Repair-12 COMPLETE SHA efe50d03…
 *
 * FAILURE_CLASS=TENANT_BIND_IDENTITY_COERCION_IN_WRITE_AUTHORITY
 *
 * MERGED=NO. No Slice-2 / #11. Canonical PR #376.
 */
import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { closeDb, runMigrations, getDbInternal } from "../lib/db.js";
import {
  LEGACY_PRIMARY_THREAD_ID,
  LEGACY_TENANT_BIND_KEY,
  OPS_THREAD_ID,
  THREAD_KIND_OPS,
  THREAD_KIND_USER,
  THREAD_STATUS_ACTIVE,
  CHAT_IDENTITY_TYPE_INVALID,
  CHAT_THREAD_TENANT_MISMATCH,
  CHAT_THREAD_ARCHIVED_READONLY,
  CHAT_THREAD_WALLS,
  normalizeTenantBindKey,
  isLegacyTenantBindKey,
  opsThreadIdForBind,
  observationStorageScopeForBind,
  assertThreadTenantMatch,
  assertThreadWritable,
  resolveActiveUserThread,
  resolveOrCreateOpsThread,
  performNewChat,
  countThreadMessages,
  chatTenantIsolationMode,
} from "../lib/chat-threads.js";
import {
  assertChatRequestAuthorizesArchivedAssistantWrite,
  authorizeChatRequestObservation,
  claimOrGetChatRequest,
  computeMessageBindHash,
  mintClientRequestId,
  tryBeginChatRequestExecution,
} from "../lib/chat-request-lifecycle.js";
import { insertChatMessage } from "../lib/rick-chat.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const GENERATOR = path.join(
  ROOT,
  "scripts/generate-rick-chat-ux-lifecycle-browser.mjs",
);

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
  return { clientRequestId, running };
}

describe("Repair-13 ACTIVE USER tenant-bind typed identity", () => {
  let DATA_DIR;
  beforeEach(() => {
    DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "cc-r13-act-"));
    process.env.CONTROL_CENTER_DATA_DIR = DATA_DIR;
    delete process.env.OLLAMA_API_KEY;
    closeDb();
    runMigrations();
  });
  afterEach(() => {
    closeDb();
    if (DATA_DIR) fs.rmSync(DATA_DIR, { recursive: true, force: true });
  });

  it("T01: ACTIVE USER callerBindKey array → rejected; no message inserted", () => {
    const bound = resolveActiveUserThread("BOUND:tenant-a");
    assert.equal(bound.tenant_bind_key, "BOUND:tenant-a");
    const before = countThreadMessages(bound.thread_id);
    assert.throws(
      () =>
        assertThreadWritable(bound.thread_id, {
          callerBindKey: ["BOUND:tenant-a"],
        }),
      (e) => e && e.code === CHAT_IDENTITY_TYPE_INVALID,
    );
    assert.throws(
      () =>
        insertChatMessage(bound.thread_id, "user", "array-bind", null, {
          callerBindKey: ["BOUND:tenant-a"],
        }),
      (e) => e && e.code === CHAT_IDENTITY_TYPE_INVALID,
    );
    assert.equal(countThreadMessages(bound.thread_id), before);
  });

  it("T02: ACTIVE USER boxed String bind → rejected; no message", () => {
    const bound = resolveActiveUserThread("BOUND:tenant-a");
    const before = countThreadMessages(bound.thread_id);
    assert.throws(
      () =>
        assertThreadWritable(bound.thread_id, {
          callerBindKey: Object("BOUND:tenant-a"),
        }),
      (e) => e && e.code === CHAT_IDENTITY_TYPE_INVALID,
    );
    assert.throws(
      () =>
        insertChatMessage(bound.thread_id, "user", "boxed-bind", null, {
          callerBindKey: Object("BOUND:tenant-a"),
        }),
      (e) => e && e.code === CHAT_IDENTITY_TYPE_INVALID,
    );
    assert.equal(countThreadMessages(bound.thread_id), before);
  });

  it("T03: ACTIVE USER custom toString object → rejected; no message", () => {
    const bound = resolveActiveUserThread("BOUND:tenant-a");
    const before = countThreadMessages(bound.thread_id);
    const fake = {
      toString() {
        return "BOUND:tenant-a";
      },
    };
    assert.throws(
      () =>
        assertThreadWritable(bound.thread_id, { callerBindKey: fake }),
      (e) => e && e.code === CHAT_IDENTITY_TYPE_INVALID,
    );
    assert.throws(
      () =>
        insertChatMessage(bound.thread_id, "user", "tostring-bind", null, {
          callerBindKey: fake,
        }),
      (e) => e && e.code === CHAT_IDENTITY_TYPE_INVALID,
    );
    assert.equal(countThreadMessages(bound.thread_id), before);
  });

  it("T04: legitimate primitive-string bind succeeds", () => {
    const bound = resolveActiveUserThread("BOUND:tenant-a");
    const thr = assertThreadWritable(bound.thread_id, {
      callerBindKey: "BOUND:tenant-a",
    });
    assert.equal(thr.thread_id, bound.thread_id);
    const before = countThreadMessages(bound.thread_id);
    insertChatMessage(bound.thread_id, "user", "ok-bind", null, {
      callerBindKey: "BOUND:tenant-a",
    });
    assert.equal(countThreadMessages(bound.thread_id), before + 1);
  });

  it("T05: cross-tenant primitive bind still fails", () => {
    const a = resolveActiveUserThread("BOUND:tenant-a");
    assert.throws(
      () =>
        assertThreadWritable(a.thread_id, { callerBindKey: "BOUND:tenant-b" }),
      (e) => e && e.code === CHAT_THREAD_TENANT_MISMATCH,
    );
  });
});

describe("Repair-13 OPS tenant-bind typed identity", () => {
  let DATA_DIR;
  beforeEach(() => {
    DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "cc-r13-ops-"));
    process.env.CONTROL_CENTER_DATA_DIR = DATA_DIR;
    delete process.env.OLLAMA_API_KEY;
    closeDb();
    runMigrations();
  });
  afterEach(() => {
    closeDb();
    if (DATA_DIR) fs.rmSync(DATA_DIR, { recursive: true, force: true });
  });

  it("O01: OPS allowOps + array bind → rejected; no OPS message", () => {
    const ops = resolveOrCreateOpsThread("BOUND:ops-a");
    assert.equal(ops.thread_kind, THREAD_KIND_OPS);
    const before = countThreadMessages(ops.thread_id);
    assert.throws(
      () =>
        assertThreadWritable(ops.thread_id, {
          allowOps: true,
          callerBindKey: ["BOUND:ops-a"],
        }),
      (e) => e && e.code === CHAT_IDENTITY_TYPE_INVALID,
    );
    assert.throws(
      () =>
        insertChatMessage(ops.thread_id, "assistant", "ops-array", null, {
          allowOps: true,
          callerBindKey: ["BOUND:ops-a"],
        }),
      (e) => e && e.code === CHAT_IDENTITY_TYPE_INVALID,
    );
    assert.equal(countThreadMessages(ops.thread_id), before);
  });

  it("O02: OPS allowOps + boxed/custom bind → rejected", () => {
    const ops = resolveOrCreateOpsThread("BOUND:ops-b");
    const before = countThreadMessages(ops.thread_id);
    assert.throws(
      () =>
        assertThreadWritable(ops.thread_id, {
          allowOps: true,
          callerBindKey: Object("BOUND:ops-b"),
        }),
      (e) => e && e.code === CHAT_IDENTITY_TYPE_INVALID,
    );
    assert.throws(
      () =>
        assertThreadWritable(ops.thread_id, {
          allowOps: true,
          callerBindKey: {
            toString() {
              return "BOUND:ops-b";
            },
          },
        }),
      (e) => e && e.code === CHAT_IDENTITY_TYPE_INVALID,
    );
    assert.equal(countThreadMessages(ops.thread_id), before);
  });

  it("O03: OPS allowOps + primitive bind succeeds", () => {
    const ops = resolveOrCreateOpsThread("BOUND:ops-c");
    const thr = assertThreadWritable(ops.thread_id, {
      allowOps: true,
      callerBindKey: "BOUND:ops-c",
    });
    assert.equal(thr.thread_id, ops.thread_id);
    const before = countThreadMessages(ops.thread_id);
    insertChatMessage(ops.thread_id, "assistant", "ops-ok", null, {
      allowOps: true,
      callerBindKey: "BOUND:ops-c",
    });
    assert.equal(countThreadMessages(ops.thread_id), before + 1);
  });
});

describe("Repair-13 ARCHIVED retains Repair-12 protections", () => {
  let DATA_DIR;
  beforeEach(() => {
    DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "cc-r13-arch-"));
    process.env.CONTROL_CENTER_DATA_DIR = DATA_DIR;
    delete process.env.OLLAMA_API_KEY;
    closeDb();
    runMigrations();
  });
  afterEach(() => {
    closeDb();
    if (DATA_DIR) fs.rmSync(DATA_DIR, { recursive: true, force: true });
  });

  it("A01: forged proof + array callerBind still fail closed", () => {
    insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "user", "arch-seed");
    const { running } = bindRunningRequest(LEGACY_PRIMARY_THREAD_ID, "arch-msg");
    performNewChat({ tenantBindKey: LEGACY_TENANT_BIND_KEY });
    const forged = {
      kind: "ITEM6_ARCHIVED_COMPLETION",
      chatRequestId: running.request_id,
      threadId: LEGACY_PRIMARY_THREAD_ID,
      tenantBindKey: LEGACY_TENANT_BIND_KEY,
      state: "RUNNING",
    };
    assert.throws(
      () =>
        assertThreadWritable(LEGACY_PRIMARY_THREAD_ID, {
          role: "assistant",
          callerBindKey: LEGACY_TENANT_BIND_KEY,
          item6CompletionAuth: forged,
        }),
      (e) => e && e.code === CHAT_THREAD_ARCHIVED_READONLY,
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

  it("A02: minted proof with primitive bind still authorizes", () => {
    insertChatMessage(LEGACY_PRIMARY_THREAD_ID, "user", "arch-ok");
    const { running } = bindRunningRequest(LEGACY_PRIMARY_THREAD_ID, "arch-ok-msg");
    performNewChat({ tenantBindKey: LEGACY_TENANT_BIND_KEY });
    const proof = assertChatRequestAuthorizesArchivedAssistantWrite({
      chatRequestId: running.request_id,
      threadId: LEGACY_PRIMARY_THREAD_ID,
      tenantBindKey: LEGACY_TENANT_BIND_KEY,
    });
    const thr = assertThreadWritable(LEGACY_PRIMARY_THREAD_ID, {
      role: "assistant",
      callerBindKey: LEGACY_TENANT_BIND_KEY,
      item6CompletionAuth: proof,
    });
    assert.equal(thr.status, "ARCHIVED");
  });
});

describe("Repair-13 exported tenant helpers + LEGACY domain", () => {
  it("H01: normalizeTenantBindKey rejects array/object/boxed/number", () => {
    assert.throws(
      () => normalizeTenantBindKey(["BOUND:a"]),
      (e) => e && e.code === CHAT_IDENTITY_TYPE_INVALID,
    );
    assert.throws(
      () => normalizeTenantBindKey(Object("BOUND:a")),
      (e) => e && e.code === CHAT_IDENTITY_TYPE_INVALID,
    );
    assert.throws(
      () => normalizeTenantBindKey({ toString: () => "BOUND:a" }),
      (e) => e && e.code === CHAT_IDENTITY_TYPE_INVALID,
    );
    assert.throws(
      () => normalizeTenantBindKey(1),
      (e) => e && e.code === CHAT_IDENTITY_TYPE_INVALID,
    );
    assert.throws(
      () => normalizeTenantBindKey(true),
      (e) => e && e.code === CHAT_IDENTITY_TYPE_INVALID,
    );
    assert.equal(normalizeTenantBindKey(null), LEGACY_TENANT_BIND_KEY);
    assert.equal(normalizeTenantBindKey(""), LEGACY_TENANT_BIND_KEY);
    assert.equal(normalizeTenantBindKey("BOUND:a"), "BOUND:a");
  });

  it("H02: assertThreadTenantMatch rejects non-string caller", () => {
    const bound = {
      thread_id: "thr_x",
      tenant_bind_key: "BOUND:tenant-a",
    };
    assert.throws(
      () => assertThreadTenantMatch(bound, ["BOUND:tenant-a"]),
      (e) => e && e.code === CHAT_IDENTITY_TYPE_INVALID,
    );
  });

  it("H03: opsThreadIdForBind / observationStorageScopeForBind reject non-string", () => {
    assert.throws(
      () => opsThreadIdForBind(["BOUND:a"]),
      (e) => e && e.code === CHAT_IDENTITY_TYPE_INVALID,
    );
    assert.throws(
      () => observationStorageScopeForBind(["BOUND:a"]),
      (e) => e && e.code === CHAT_IDENTITY_TYPE_INVALID,
    );
  });

  it("H04: LEGACY domain is exact sentinel only — suffix does not share OPS/scope", () => {
    assert.equal(isLegacyTenantBindKey(LEGACY_TENANT_BIND_KEY), true);
    assert.equal(isLegacyTenantBindKey(null), true);
    assert.equal(isLegacyTenantBindKey(""), true);
    assert.equal(isLegacyTenantBindKey("LEGACY_UNBOUND:x"), false);
    assert.equal(isLegacyTenantBindKey("LEGACY_UNBOUND"), false);
    assert.equal(isLegacyTenantBindKey(["LEGACY_UNBOUND:"]), false);
    assert.equal(opsThreadIdForBind(LEGACY_TENANT_BIND_KEY), OPS_THREAD_ID);
    assert.notEqual(opsThreadIdForBind("LEGACY_UNBOUND:x"), OPS_THREAD_ID);
    assert.equal(observationStorageScopeForBind(LEGACY_TENANT_BIND_KEY), "legacy");
    assert.notEqual(observationStorageScopeForBind("LEGACY_UNBOUND:x"), "legacy");
    assert.equal(
      chatTenantIsolationMode(LEGACY_TENANT_BIND_KEY),
      "LEGACY_SHARED_UNSCOPED",
    );
    assert.notEqual(
      chatTenantIsolationMode("LEGACY_UNBOUND:x"),
      "LEGACY_SHARED_UNSCOPED",
    );
  });

  it("H05: helpers cannot convert non-string into another tenant authority", () => {
    const real = "BOUND:victim";
    assert.throws(() => normalizeTenantBindKey([real]), (e) => e && e.code === CHAT_IDENTITY_TYPE_INVALID);
    assert.throws(() => opsThreadIdForBind([real]), (e) => e && e.code === CHAT_IDENTITY_TYPE_INVALID);
    // Primitive path remains distinct and stable.
    assert.equal(opsThreadIdForBind(real), opsThreadIdForBind("BOUND:victim"));
    assert.notEqual(opsThreadIdForBind(real), opsThreadIdForBind("BOUND:other"));
  });

  it("H06: observation authorize rejects array/boxed/custom bind (no String coerce)", () => {
    const row = { tenant_bind_key: "BOUND:tenant-a" };
    assert.equal(
      authorizeChatRequestObservation(row, "BOUND:tenant-a").ok,
      true,
    );
    assert.equal(
      authorizeChatRequestObservation(row, ["BOUND:tenant-a"]).ok,
      false,
    );
    assert.equal(
      authorizeChatRequestObservation(row, ["BOUND:tenant-a"]).code,
      CHAT_IDENTITY_TYPE_INVALID,
    );
    assert.equal(
      authorizeChatRequestObservation(row, Object("BOUND:tenant-a")).ok,
      false,
    );
    assert.equal(
      authorizeChatRequestObservation(row, {
        toString: () => "BOUND:tenant-a",
      }).ok,
      false,
    );
    assert.equal(
      authorizeChatRequestObservation(row, "BOUND:tenant-b").ok,
      false,
    );
  });
});

describe("Repair-13 freshness / walls", () => {
  it("GENERATED_BROWSER_CURRENT=PASS", () => {
    const r = spawnSync(process.execPath, [GENERATOR, "--check"], {
      cwd: ROOT,
      encoding: "utf8",
    });
    assert.equal(r.status, 0, r.stdout + r.stderr);
  });

  it("authority walls unchanged", () => {
    assert.equal(CHAT_THREAD_WALLS.BUSINESS_OPERATIONS_GATE, "CLOSED");
    assert.equal(CHAT_THREAD_WALLS.LIVE_AUTHORITY_DECISION_D, "NOT_AUTHORIZED");
    assert.equal(CHAT_THREAD_WALLS.ROADMAP_ITEM_11, "NOT_STARTED");
    assert.equal(CHAT_THREAD_WALLS.MEMORY_EXTRACTION, "NO");
    assert.equal(CHAT_THREAD_WALLS.ATTACHMENTS, "SAFE_TYPES_OWNER_ONLY");
  });
});
