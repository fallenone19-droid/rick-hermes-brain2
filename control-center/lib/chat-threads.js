/**
 * Roadmap #10 Slice-1 — USER/OPS chat thread lifecycle.
 *
 * Separate planes: transcript storage (this module) ≠ archive search ≠
 * memory extraction ≠ retrieval. Slice-1 only: New Chat + archive + sessions.
 *
 * Security: client never authorizes a write target via threadId or tenant_bind_key.
 */
import { createHash } from "node:crypto";
import {
  getDbInternal,
  getSchemaVersion,
  withUserStateTransaction,
} from "./db.js";
import { newId } from "./security.js";
import { writeAudit } from "./audit.js";
import {
  CHAT_COORDINATION_ID_CONFLICT,
  CHAT_COORDINATION_ID_INVALID,
  CHAT_EXPECTED_THREAD_REQUIRED,
  CHAT_IDENTITY_TYPE_INVALID,
  CHAT_REQUEST_NOT_ACCEPTED_YET,
  CHAT_STALE_THREAD,
  assertChatRequestAuthorizesArchivedAssistantWrite,
  getChatRequestByClientId,
  isMintedItem6ArchivedCompletionProof,
  requirePrimitiveStringIdentity,
  tenantBindKeyFromOpts,
  validateClientRequestId,
} from "./chat-request-lifecycle.js";

export {
  CHAT_COORDINATION_ID_CONFLICT,
  CHAT_COORDINATION_ID_INVALID,
  CHAT_EXPECTED_THREAD_REQUIRED,
  CHAT_IDENTITY_TYPE_INVALID,
  CHAT_REQUEST_NOT_ACCEPTED_YET,
  CHAT_STALE_THREAD,
};

export const CHAT_THREADS_SCHEMA_VERSION = 10;

export const LEGACY_PRIMARY_THREAD_ID = "cc_chat_primary";
export const OPS_THREAD_ID = "cc_chat_ops";

export const THREAD_KIND_USER = "USER";
export const THREAD_KIND_OPS = "OPS";

export const THREAD_STATUS_ACTIVE = "ACTIVE";
export const THREAD_STATUS_ARCHIVED = "ARCHIVED";

export const ARCHIVED_REASON_NEW_CHAT = "NEW_CHAT";

export const LEGACY_TENANT_BIND_KEY = "LEGACY_UNBOUND:";

export const CHAT_THREAD_ARCHIVED_READONLY = "CHAT_THREAD_ARCHIVED_READONLY";
export const CHAT_THREAD_TENANT_MISMATCH = "CHAT_THREAD_TENANT_MISMATCH";
export const CHAT_THREAD_NOT_FOUND = "CHAT_THREAD_NOT_FOUND";
export const CHAT_THREAD_NOT_USER = "CHAT_THREAD_NOT_USER";
export const CHAT_THREAD_OPS_PROTECTED = "CHAT_THREAD_OPS_PROTECTED";
export const CHAT_THREAD_STATUS_INVALID = "CHAT_THREAD_STATUS_INVALID";
export const CHAT_THREAD_CREATE_CONTEXT_REQUIRED =
  "CHAT_THREAD_CREATE_CONTEXT_REQUIRED";

/** Bounded Sessions rail / list API. */
export const USER_THREAD_LIST_LIMIT = 40;

/** Max title / snippet chars for Sessions rail (pre-escape). */
export const THREAD_TITLE_MAX = 80;
export const THREAD_SNIPPET_MAX = 96;

export const CHAT_THREAD_WALLS = Object.freeze({
  BUSINESS_OPERATIONS_GATE: "CLOSED",
  LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
  AUTHORITY_EXPANSION: "NO",
  HOURLY_UNATTENDED_POLLING: "OFF",
  ROADMAP_ITEM_4: "PARKED",
  ROADMAP_ITEM_11: "NOT_STARTED",
  MEMORY_EXTRACTION: "NO",
  MEMORY_RETRIEVAL: "NO",
  // Files in chat (Michael 2026-10-17): allow-listed types only, checked content, owner-only (lib/chat-files.js).
  ATTACHMENTS: "SAFE_TYPES_OWNER_ONLY",
  // An archived chat becomes writable again only through continueUserThread: a signed-in click on "keep talking" (Michael,
  // 2027-01-01). Opening a chat, and every other function here, still never reactivates one.
  ARCHIVED_REACTIVATE: "OWNER_CONTINUE_ONLY",
  NEW_CHAT_GRANTS_AUTHORITY: false,
});

function ensureSchema() {
  if (getSchemaVersion() < CHAT_THREADS_SCHEMA_VERSION) {
    throw new Error(
      `CHAT_THREADS_SCHEMA_REQUIRED: need migration v${CHAT_THREADS_SCHEMA_VERSION}`,
    );
  }
}

/**
 * Canonical tenant-bind normalizer (Repair-13).
 *
 * Contract: authority-sensitive helpers accept primitive strings only.
 * - null / undefined / "" → canonical LEGACY_TENANT_BIND_KEY (`LEGACY_UNBOUND:`)
 * - non-string (array/object/boxed/number/boolean) → throw CHAT_IDENTITY_TYPE_INVALID
 * - never String()-coerce arbitrary values into a bind key
 *
 * Trusted construction boundary: resolveCallerTenantBindKey / tenantBindKeyFromOpts
 * (server session) mint primitive strings; authority checks consume those only.
 *
 * @param {unknown} key
 * @returns {string}
 */
export function normalizeTenantBindKey(key) {
  if (key == null || key === "") return LEGACY_TENANT_BIND_KEY;
  if (typeof key !== "string") {
    const err = new Error(CHAT_IDENTITY_TYPE_INVALID);
    err.code = CHAT_IDENTITY_TYPE_INVALID;
    err.errorCode = CHAT_IDENTITY_TYPE_INVALID;
    err.detail = "tenantBindKey_not_string";
    err.retriable = false;
    throw err;
  }
  return key;
}

/**
 * Legacy shared-tenant domain (Repair-13).
 *
 * ONLY the exact canonical sentinel `LEGACY_UNBOUND:` is legacy.
 * Prefix matching (`startsWith("LEGACY_UNBOUND")`) is forbidden — a
 * tenant-controlled suffix must not collapse into the shared OPS/storage scope.
 *
 * Non-string inputs are never legacy (fail closed / false).
 *
 * @param {unknown} key
 * @returns {boolean}
 */
export function isLegacyTenantBindKey(key) {
  try {
    const bind = normalizeTenantBindKey(key);
    return bind === LEGACY_TENANT_BIND_KEY;
  } catch {
    return false;
  }
}

/**
 * Deterministic OPS thread id for a tenant bind.
 * LEGACY (exact `LEGACY_UNBOUND:`) keeps the fixed global `cc_chat_ops`.
 * All other primitive-string binds (including `LEGACY_UNBOUND:<suffix>`) get
 * isolated SHA-256 ids so they never collide on the legacy singleton.
 *
 * Repair-11: BOUND ids use SHA-256 of the full bind key (truncated hex).
 * Repair-13: non-string binds fail closed via normalizeTenantBindKey.
 *
 * @param {string} [tenantBindKey]
 */
export function opsThreadIdForBind(tenantBindKey = LEGACY_TENANT_BIND_KEY) {
  const bind = normalizeTenantBindKey(tenantBindKey);
  if (isLegacyTenantBindKey(bind)) return OPS_THREAD_ID;
  const digest = createHash("sha256").update(bind, "utf8").digest("hex").slice(0, 32);
  return `cc_ops_${digest}`;
}

/**
 * Browser observation storage scope for a tenant bind (Repair-11/13).
 * Exact LEGACY sentinel → "legacy" (unscoped historical keys).
 * All other primitive-string binds → short hex digest.
 * Non-string binds fail closed via normalizeTenantBindKey.
 *
 * @param {string} [tenantBindKey]
 * @returns {string}
 */
export function observationStorageScopeForBind(
  tenantBindKey = LEGACY_TENANT_BIND_KEY,
) {
  const bind = normalizeTenantBindKey(tenantBindKey);
  if (isLegacyTenantBindKey(bind)) return "legacy";
  return createHash("sha256").update(`obs:${bind}`, "utf8").digest("hex").slice(0, 24);
}

/**
 * Optional request identity fields — null/empty → null; non-strings fail closed.
 * Never String(object/array). Required fields use requirePrimitiveStringIdentity.
 * @returns {{ ok: true, value: string|null } | { ok: false, code: string, reason: string }}
 */
export function requireStringIdentity(raw, fieldName) {
  if (raw == null) return { ok: true, value: null };
  if (typeof raw !== "string") {
    return {
      ok: false,
      code: CHAT_IDENTITY_TYPE_INVALID,
      reason: `${fieldName}_not_string`,
    };
  }
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: null };
  return { ok: true, value: trimmed };
}

/**
 * Resolve bind key from trusted server tenantOpts only — never from body/query.
 * @param {object} [tenantOpts]
 */
export function resolveCallerTenantBindKey(tenantOpts = {}) {
  return normalizeTenantBindKey(tenantBindKeyFromOpts(tenantOpts || {}));
}

export function getChatThreadById(threadId) {
  ensureSchema();
  // Repair-12: never look up with coerced object/array identities.
  if (typeof threadId !== "string" || !threadId) return null;
  return (
    getDbInternal()
      .prepare("SELECT * FROM chat_threads WHERE thread_id = ?")
      .get(threadId) || null
  );
}

export function countThreadMessages(threadId) {
  ensureSchema();
  const row = getDbInternal()
    .prepare(
      "SELECT COUNT(*) AS n FROM chat_messages WHERE thread_id = ?",
    )
    .get(threadId);
  return Number(row?.n) || 0;
}

/** Fresh empty = USER + ACTIVE + zero messages (no user-visible content). */
export function isFreshEmptyUserThread(thread) {
  if (!thread) return false;
  if (String(thread.thread_kind) !== THREAD_KIND_USER) return false;
  if (String(thread.status) !== THREAD_STATUS_ACTIVE) return false;
  return countThreadMessages(thread.thread_id) === 0;
}

/**
 * Compare stored thread tenant bind with caller bind (Repair-13).
 * callerBindKey MUST be a primitive string — arrays/objects/boxed never authorize.
 *
 * @param {object} thread
 * @param {string} callerBindKey
 */
export function assertThreadTenantMatch(thread, callerBindKey) {
  if (!thread) {
    const err = new Error(CHAT_THREAD_NOT_FOUND);
    err.code = CHAT_THREAD_NOT_FOUND;
    throw err;
  }
  const callerCheck = requirePrimitiveStringIdentity(
    callerBindKey,
    "callerBindKey",
  );
  if (!callerCheck.ok) {
    const err = new Error(CHAT_IDENTITY_TYPE_INVALID);
    err.code = CHAT_IDENTITY_TYPE_INVALID;
    err.errorCode = CHAT_IDENTITY_TYPE_INVALID;
    err.detail = callerCheck.reason;
    err.retriable = false;
    throw err;
  }
  const stored = normalizeTenantBindKey(thread.tenant_bind_key);
  const caller = normalizeTenantBindKey(callerCheck.value);
  if (stored !== caller) {
    const err = new Error(CHAT_THREAD_TENANT_MISMATCH);
    err.code = CHAT_THREAD_TENANT_MISMATCH;
    throw err;
  }
}

/**
 * Reject unauthorized writes.
 * - OPS: only with allowOps (session-open).
 * - ARCHIVED USER: fail closed by default. The ONLY exception is a verified
 *   Item #6 ITEM6_ARCHIVED_COMPLETION proof (RUNNING request bound to this
 *   exact thread + tenant). role=assistant alone is never enough.
 * @param {string} threadId
 * @param {{
 *   allowOps?: boolean,
 *   item6CompletionAuth?: {
 *     kind: string,
 *     chatRequestId: string,
 *     threadId: string,
 *     tenantBindKey: string,
 *   },
 *   callerBindKey?: string,
 *   role?: string,
 * }} [opts]
 */
export function assertThreadWritable(threadId, opts = {}) {
  ensureSchema();
  // Repair-12: threadId identity must be a primitive string before any compare.
  const thrIdCheck = requirePrimitiveStringIdentity(threadId, "threadId");
  if (!thrIdCheck.ok) {
    const err = new Error(CHAT_IDENTITY_TYPE_INVALID);
    err.code = CHAT_IDENTITY_TYPE_INVALID;
    err.detail = thrIdCheck.reason;
    throw err;
  }
  const threadIdStr = thrIdCheck.value;
  const thread = getChatThreadById(threadIdStr);
  if (!thread) {
    const err = new Error(CHAT_THREAD_NOT_FOUND);
    err.code = CHAT_THREAD_NOT_FOUND;
    throw err;
  }
  if (String(thread.thread_kind) === THREAD_KIND_OPS) {
    if (opts.allowOps === true) {
      // Repair-10/13: OPS writes require explicit primitive-string caller bind.
      if (opts.callerBindKey == null) {
        const err = new Error(CHAT_THREAD_TENANT_MISMATCH);
        err.code = CHAT_THREAD_TENANT_MISMATCH;
        throw err;
      }
      // assertThreadTenantMatch enforces primitive-string callerBindKey.
      assertThreadTenantMatch(thread, opts.callerBindKey);
      if (String(thread.status) !== THREAD_STATUS_ACTIVE) {
        const err = new Error(CHAT_THREAD_STATUS_INVALID);
        err.code = CHAT_THREAD_STATUS_INVALID;
        throw err;
      }
      return thread;
    }
    const err = new Error(CHAT_THREAD_OPS_PROTECTED);
    err.code = CHAT_THREAD_OPS_PROTECTED;
    throw err;
  }
  if (String(thread.thread_kind) !== THREAD_KIND_USER) {
    const err = new Error(CHAT_THREAD_NOT_USER);
    err.code = CHAT_THREAD_NOT_USER;
    throw err;
  }
  if (String(thread.status) === THREAD_STATUS_ARCHIVED) {
    const role = opts.role;
    const proof = opts.item6CompletionAuth;
    if (role === "assistant" && proof) {
      // Repair-12: forged plain objects cannot authorize. Require a minted
      // proof (WeakSet) AND independently revalidate durable RUNNING state.
      if (!isMintedItem6ArchivedCompletionProof(proof)) {
        const err = new Error(CHAT_THREAD_ARCHIVED_READONLY);
        err.code = CHAT_THREAD_ARCHIVED_READONLY;
        err.detail = "item6_proof_not_minted";
        throw err;
      }
      if (proof.kind !== "ITEM6_ARCHIVED_COMPLETION") {
        const err = new Error(CHAT_THREAD_ARCHIVED_READONLY);
        err.code = CHAT_THREAD_ARCHIVED_READONLY;
        throw err;
      }
      const bind = opts.callerBindKey;
      if (bind == null) {
        const err = new Error(CHAT_THREAD_TENANT_MISMATCH);
        err.code = CHAT_THREAD_TENANT_MISMATCH;
        throw err;
      }
      const bindCheck = requirePrimitiveStringIdentity(bind, "callerBindKey");
      if (!bindCheck.ok) {
        const err = new Error(CHAT_IDENTITY_TYPE_INVALID);
        err.code = CHAT_IDENTITY_TYPE_INVALID;
        err.detail = bindCheck.reason;
        throw err;
      }
      // Exact primitive-string proof fields — no String() coercion equality.
      if (
        typeof proof.threadId !== "string" ||
        typeof proof.chatRequestId !== "string" ||
        typeof proof.tenantBindKey !== "string" ||
        proof.threadId !== threadIdStr ||
        proof.tenantBindKey !== bindCheck.value
      ) {
        const err = new Error(CHAT_THREAD_ARCHIVED_READONLY);
        err.code = CHAT_THREAD_ARCHIVED_READONLY;
        err.detail = "item6_proof_identity_mismatch";
        throw err;
      }
      assertThreadTenantMatch(thread, bindCheck.value);
      // Independently revalidate durable RUNNING request (shape alone ≠ authority).
      const verified = assertChatRequestAuthorizesArchivedAssistantWrite({
        chatRequestId: proof.chatRequestId,
        threadId: proof.threadId,
        tenantBindKey: proof.tenantBindKey,
      });
      if (
        verified.threadId !== threadIdStr ||
        verified.chatRequestId !== proof.chatRequestId ||
        verified.tenantBindKey !== bindCheck.value
      ) {
        const err = new Error(CHAT_THREAD_ARCHIVED_READONLY);
        err.code = CHAT_THREAD_ARCHIVED_READONLY;
        throw err;
      }
      return thread;
    }
    const err = new Error(CHAT_THREAD_ARCHIVED_READONLY);
    err.code = CHAT_THREAD_ARCHIVED_READONLY;
    throw err;
  }
  // Repair-10: only EXACTLY ACTIVE USER is writable (unknown/future fail closed).
  if (String(thread.status) !== THREAD_STATUS_ACTIVE) {
    const err = new Error(CHAT_THREAD_STATUS_INVALID);
    err.code = CHAT_THREAD_STATUS_INVALID;
    throw err;
  }
  // Repair-10 Class 6 / Repair-13: BOUND threads require explicit primitive-string
  // callerBindKey. Exact LEGACY sentinel omit → treat as LEGACY (tests / legacy).
  // Arrays/objects/boxed binds fail closed in assertThreadTenantMatch.
  if (opts.callerBindKey == null) {
    if (!isLegacyTenantBindKey(thread.tenant_bind_key)) {
      const err = new Error(CHAT_THREAD_TENANT_MISMATCH);
      err.code = CHAT_THREAD_TENANT_MISMATCH;
      throw err;
    }
    assertThreadTenantMatch(thread, LEGACY_TENANT_BIND_KEY);
    return thread;
  }
  assertThreadTenantMatch(thread, opts.callerBindKey);
  return thread;
}

function insertThreadRow(fields) {
  const now = fields.created_at || new Date().toISOString();
  getDbInternal()
    .prepare(
      `INSERT INTO chat_threads (
         thread_id, created_at, updated_at, status, thread_kind, title,
         archived_at, archived_reason, tenant_bind_key
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      fields.thread_id,
      now,
      fields.updated_at || now,
      fields.status,
      fields.thread_kind,
      fields.title ?? null,
      fields.archived_at ?? null,
      fields.archived_reason ?? null,
      normalizeTenantBindKey(fields.tenant_bind_key),
    );
  return getChatThreadById(fields.thread_id);
}

/**
 * Ensure legacy primary USER thread exists (never rename).
 * @param {string} [tenantBindKey]
 */
export function ensureLegacyPrimaryUserThread(
  tenantBindKey = LEGACY_TENANT_BIND_KEY,
) {
  ensureSchema();
  const bind = normalizeTenantBindKey(tenantBindKey);
  let row = getChatThreadById(LEGACY_PRIMARY_THREAD_ID);
  if (!row) {
    row = insertThreadRow({
      thread_id: LEGACY_PRIMARY_THREAD_ID,
      status: THREAD_STATUS_ACTIVE,
      thread_kind: THREAD_KIND_USER,
      title: "Primary chat (legacy)",
      tenant_bind_key: bind,
    });
  } else if (String(row.thread_kind) !== THREAD_KIND_USER) {
    // Never demote OPS; primary must stay USER.
    getDbInternal()
      .prepare(
        `UPDATE chat_threads SET thread_kind = ? WHERE thread_id = ?`,
      )
      .run(THREAD_KIND_USER, LEGACY_PRIMARY_THREAD_ID);
    row = getChatThreadById(LEGACY_PRIMARY_THREAD_ID);
  }
  return row;
}

/**
 * Server-owned OPS diagnostics thread. Never a USER active pointer target.
 * BOUND tenants use a deterministic per-bind OPS id (Repair-10 Class 6).
 * @param {string} [tenantBindKey]
 */
export function resolveOrCreateOpsThread(
  tenantBindKey = LEGACY_TENANT_BIND_KEY,
) {
  ensureSchema();
  const bind = normalizeTenantBindKey(tenantBindKey);
  const opsId = opsThreadIdForBind(bind);
  let row = getChatThreadById(opsId);
  if (!row) {
    row = insertThreadRow({
      thread_id: opsId,
      status: THREAD_STATUS_ACTIVE,
      thread_kind: THREAD_KIND_OPS,
      title: "Control Center OPS diagnostics",
      tenant_bind_key: bind,
    });
    return row;
  }
  // Never rebind historical ownership by guessing — if bind mismatches, mint
  // is impossible for fixed LEGACY id; for BOUND we already use unique ids.
  if (normalizeTenantBindKey(row.tenant_bind_key) !== bind) {
    const err = new Error(CHAT_THREAD_TENANT_MISMATCH);
    err.code = CHAT_THREAD_TENANT_MISMATCH;
    throw err;
  }
  if (String(row.thread_kind) !== THREAD_KIND_OPS) {
    getDbInternal()
      .prepare(
        `UPDATE chat_threads
         SET thread_kind = ?, title = COALESCE(NULLIF(TRIM(title), ''), ?)
         WHERE thread_id = ?`,
      )
      .run(
        THREAD_KIND_OPS,
        "Control Center OPS diagnostics",
        opsId,
      );
    row = getChatThreadById(opsId);
  }
  if (String(row.status) !== THREAD_STATUS_ACTIVE) {
    const err = new Error(CHAT_THREAD_STATUS_INVALID);
    err.code = CHAT_THREAD_STATUS_INVALID;
    throw err;
  }
  return row;
}

export function getActiveUserPointer(tenantBindKey) {
  ensureSchema();
  const bind = normalizeTenantBindKey(tenantBindKey);
  return (
    getDbInternal()
      .prepare(
        "SELECT * FROM chat_active_pointers WHERE tenant_bind_key = ?",
      )
      .get(bind) || null
  );
}

/**
 * Set active USER pointer. Refuses OPS / ARCHIVED / wrong tenant.
 * @param {string} tenantBindKey
 * @param {string} threadId
 * @param {{ audit?: boolean, auditOpts?: object }} [opts]
 */
export function setActiveUserPointer(tenantBindKey, threadId, opts = {}) {
  ensureSchema();
  const bind = normalizeTenantBindKey(tenantBindKey);
  const thread = getChatThreadById(threadId);
  if (!thread) {
    const err = new Error(CHAT_THREAD_NOT_FOUND);
    err.code = CHAT_THREAD_NOT_FOUND;
    throw err;
  }
  assertThreadTenantMatch(thread, bind);
  if (String(thread.thread_kind) !== THREAD_KIND_USER) {
    const err = new Error(CHAT_THREAD_NOT_USER);
    err.code = CHAT_THREAD_NOT_USER;
    throw err;
  }
  // Repair-10: pointer target must be EXACTLY ACTIVE (not merely non-ARCHIVED).
  if (String(thread.status) !== THREAD_STATUS_ACTIVE) {
    const err = new Error(
      String(thread.status) === THREAD_STATUS_ARCHIVED
        ? CHAT_THREAD_ARCHIVED_READONLY
        : CHAT_THREAD_STATUS_INVALID,
    );
    err.code =
      String(thread.status) === THREAD_STATUS_ARCHIVED
        ? CHAT_THREAD_ARCHIVED_READONLY
        : CHAT_THREAD_STATUS_INVALID;
    throw err;
  }
  const now = new Date().toISOString();
  getDbInternal()
    .prepare(
      `INSERT INTO chat_active_pointers (tenant_bind_key, thread_id, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(tenant_bind_key) DO UPDATE SET
         thread_id = excluded.thread_id,
         updated_at = excluded.updated_at`,
    )
    .run(bind, threadId, now);
  if (opts.audit !== false) {
    writeAudit({
      actor: opts.auditOpts?.actor || "michael",
      action: "CHAT_ACTIVE_SET",
      target: threadId,
      detail: `bind=${bind}|kind=USER`,
      ip: opts.auditOpts?.ip || "",
      tenantContext: opts.auditOpts?.tenantContext,
      allowLegacyUnbound: opts.auditOpts?.allowLegacyUnbound,
    });
  }
  // Repair-10: pointer mutation cannot leave sibling ACTIVE USER rows.
  if (opts.healStrays !== false) {
    healStrayActiveUserThreads(bind, threadId, {
      auditOpts: opts.auditOpts,
    });
  }
  return getActiveUserPointer(bind);
}

/**
 * Archive a USER thread. Never archives OPS. Never deletes messages.
 * @param {string} threadId
 * @param {string} reason
 * @param {string} tenantBindKey
 * @param {{ audit?: boolean, auditOpts?: object }} [opts]
 */
export function archiveUserThread(threadId, reason, tenantBindKey, opts = {}) {
  ensureSchema();
  const bind = normalizeTenantBindKey(tenantBindKey);
  const thread = getChatThreadById(threadId);
  if (!thread) {
    const err = new Error(CHAT_THREAD_NOT_FOUND);
    err.code = CHAT_THREAD_NOT_FOUND;
    throw err;
  }
  if (
    String(thread.thread_kind) === THREAD_KIND_OPS ||
    threadId === OPS_THREAD_ID ||
    String(threadId).startsWith("cc_ops_")
  ) {
    const err = new Error(CHAT_THREAD_OPS_PROTECTED);
    err.code = CHAT_THREAD_OPS_PROTECTED;
    throw err;
  }
  assertThreadTenantMatch(thread, bind);
  if (String(thread.status) === THREAD_STATUS_ARCHIVED) {
    return thread;
  }
  const now = new Date().toISOString();
  getDbInternal()
    .prepare(
      `UPDATE chat_threads
       SET status = ?, archived_at = ?, archived_reason = ?, updated_at = ?
       WHERE thread_id = ?`,
    )
    .run(
      THREAD_STATUS_ARCHIVED,
      now,
      String(reason || ARCHIVED_REASON_NEW_CHAT).slice(0, 64),
      now,
      threadId,
    );
  // Repair-10: archive of pointer target must not leave a stale authoritative pointer.
  const ptr = getActiveUserPointer(bind);
  if (ptr?.thread_id === threadId) {
    getDbInternal()
      .prepare(`DELETE FROM chat_active_pointers WHERE tenant_bind_key = ?`)
      .run(bind);
    if (opts.audit !== false) {
      writeAudit({
        actor: opts.auditOpts?.actor || "michael",
        action: "CHAT_ACTIVE_CLEARED",
        target: threadId,
        detail: `reason=archive_pointer_target|bind=${bind}`,
        ip: opts.auditOpts?.ip || "",
        tenantContext: opts.auditOpts?.tenantContext,
        allowLegacyUnbound: opts.auditOpts?.allowLegacyUnbound,
      });
    }
  }
  const archived = getChatThreadById(threadId);
  if (opts.audit !== false) {
    writeAudit({
      actor: opts.auditOpts?.actor || "michael",
      action: "CHAT_THREAD_ARCHIVED",
      target: threadId,
      detail: `reason=${reason || ARCHIVED_REASON_NEW_CHAT}|bind=${bind}`,
      ip: opts.auditOpts?.ip || "",
      tenantContext: opts.auditOpts?.tenantContext,
      allowLegacyUnbound: opts.auditOpts?.allowLegacyUnbound,
    });
  }
  return archived;
}

/**
 * Mint a new USER thread id BEFORE any message can attach.
 *
 * Repair-10: ordinary callers cannot leave an orphan ACTIVE.
 * - Default: create + setActiveUserPointer + heal strays (one ACTIVE).
 * - `forNewChat: true`: mint only inside an outer txn (performNewChat);
 *   pointer attach is the caller's responsibility in that same txn.
 *
 * @param {string} tenantBindKey
 * @param {{
 *   title?: string|null,
 *   audit?: boolean,
 *   auditOpts?: object,
 *   forNewChat?: boolean,
 *   _inTxn?: boolean,
 * }} [opts]
 */
export function createUserThread(tenantBindKey, opts = {}) {
  ensureSchema();
  const bind = normalizeTenantBindKey(tenantBindKey);

  const mintRow = () => {
    const threadId = newId("cc_thr");
    const row = insertThreadRow({
      thread_id: threadId,
      status: THREAD_STATUS_ACTIVE,
      thread_kind: THREAD_KIND_USER,
      title: opts.title ?? null,
      tenant_bind_key: bind,
    });
    if (opts.audit !== false) {
      writeAudit({
        actor: opts.auditOpts?.actor || "michael",
        action: "CHAT_THREAD_CREATED",
        target: threadId,
        detail: `kind=USER|bind=${bind}|forNewChat=${opts.forNewChat === true ? "1" : "0"}`,
        ip: opts.auditOpts?.ip || "",
        tenantContext: opts.auditOpts?.tenantContext,
        allowLegacyUnbound: opts.auditOpts?.allowLegacyUnbound,
      });
    }
    return row;
  };

  if (opts.forNewChat === true) {
    // performNewChat supplies the surrounding transaction + pointer attach.
    return mintRow();
  }

  const attach = () => {
    // Ordinary create cannot mint a second ACTIVE while a *valid* ACTIVE
    // pointer already exists. Stale pointers (ARCHIVED / OPS / missing /
    // wrong bind) are cleared so recovery may mint + attach safely.
    const existingPtr = getActiveUserPointer(bind);
    if (existingPtr?.thread_id) {
      const pointed = getChatThreadById(existingPtr.thread_id);
      const validActive =
        pointed &&
        String(pointed.thread_kind) === THREAD_KIND_USER &&
        String(pointed.status) === THREAD_STATUS_ACTIVE &&
        normalizeTenantBindKey(pointed.tenant_bind_key) === bind;
      if (validActive) {
        const err = new Error(CHAT_THREAD_CREATE_CONTEXT_REQUIRED);
        err.code = CHAT_THREAD_CREATE_CONTEXT_REQUIRED;
        err.detail =
          "createUserThread requires forNewChat inside performNewChat when an ACTIVE pointer already exists";
        throw err;
      }
      getDbInternal()
        .prepare(`DELETE FROM chat_active_pointers WHERE tenant_bind_key = ?`)
        .run(bind);
    }
    const row = mintRow();
    setActiveUserPointer(bind, row.thread_id, {
      audit: opts.audit,
      auditOpts: opts.auditOpts,
      healStrays: true,
    });
    return getChatThreadById(row.thread_id);
  };

  if (opts._inTxn === true) return attach();
  return withUserStateTransaction(attach);
}

/**
 * Heal stray ACTIVE USER threads that are not the pointer target.
 * @param {string} tenantBindKey
 * @param {string} keepThreadId
 */
function healStrayActiveUserThreads(tenantBindKey, keepThreadId, opts = {}) {
  const bind = normalizeTenantBindKey(tenantBindKey);
  const strays = getDbInternal()
    .prepare(
      `SELECT thread_id FROM chat_threads
       WHERE tenant_bind_key = ?
         AND thread_kind = ?
         AND status = ?
         AND thread_id != ?`,
    )
    .all(bind, THREAD_KIND_USER, THREAD_STATUS_ACTIVE, keepThreadId);
  // Repair-9: every heal archive emits CHAT_THREAD_ARCHIVED via archiveUserThread.
  for (const s of strays) {
    archiveUserThread(s.thread_id, "HEAL_STRAY_ACTIVE", bind, {
      audit: true,
      auditOpts: {
        ...(opts.auditOpts || {}),
        actor: opts.auditOpts?.actor || "system",
      },
    });
  }
}

/**
 * Page-load ensure: mint/recover ACTIVE USER thread when missing.
 * Same authority as resolveActiveUserThread — never OPS, never archive.
 * Used by GET /chat SSR and POST /api/chat/ensure-active so the browser
 * always has a durable thread id (fixes missing_thread_provenance).
 * @param {string} [tenantBindKey]
 */
export function ensureActiveUserThreadForPageLoad(
  tenantBindKey = LEGACY_TENANT_BIND_KEY,
) {
  return resolveActiveUserThread(tenantBindKey);
}

/**
 * Resolve the authorized ACTIVE USER write target for a tenant bind key.
 * Recovers missing pointers; never returns OPS; never returns ARCHIVED.
 * @param {string} [tenantBindKey]
 */
export function resolveActiveUserThread(
  tenantBindKey = LEGACY_TENANT_BIND_KEY,
) {
  ensureSchema();
  const bind = normalizeTenantBindKey(tenantBindKey);
  // LEGACY only: ensure global primary exists. BOUND must never steal it.
  if (isLegacyTenantBindKey(bind)) {
    ensureLegacyPrimaryUserThread(bind);
  }
  resolveOrCreateOpsThread(bind);

  const ptr = getActiveUserPointer(bind);
  if (ptr?.thread_id) {
    const t = getChatThreadById(ptr.thread_id);
    if (
      t &&
      String(t.thread_kind) === THREAD_KIND_USER &&
      String(t.status) === THREAD_STATUS_ACTIVE &&
      normalizeTenantBindKey(t.tenant_bind_key) === bind
    ) {
      healStrayActiveUserThreads(bind, t.thread_id);
      return t;
    }
  }

  // Repair-9/10: recovery is transactional and leaves durable audit evidence.
  return withUserStateTransaction(() => {
    const ptr2 = getActiveUserPointer(bind);
    if (ptr2?.thread_id) {
      const t2 = getChatThreadById(ptr2.thread_id);
      if (
        t2 &&
        String(t2.thread_kind) === THREAD_KIND_USER &&
        String(t2.status) === THREAD_STATUS_ACTIVE &&
        normalizeTenantBindKey(t2.tenant_bind_key) === bind
      ) {
        healStrayActiveUserThreads(bind, t2.thread_id);
        return t2;
      }
    }

    let candidate = getDbInternal()
      .prepare(
        `SELECT * FROM chat_threads
         WHERE tenant_bind_key = ?
           AND thread_kind = ?
           AND status = ?
         ORDER BY updated_at DESC, thread_id DESC
         LIMIT 1`,
      )
      .get(bind, THREAD_KIND_USER, THREAD_STATUS_ACTIVE);

    if (!candidate) {
      if (isLegacyTenantBindKey(bind)) {
        const primary = ensureLegacyPrimaryUserThread(bind);
        // Repair-10: only EXACTLY ACTIVE + matching bind may be reused.
        if (
          String(primary.status) === THREAD_STATUS_ACTIVE &&
          normalizeTenantBindKey(primary.tenant_bind_key) === bind
        ) {
          candidate = primary;
        } else {
          candidate = createUserThread(bind, {
            title: null,
            audit: true,
            auditOpts: { actor: "system" },
            _inTxn: true,
          });
          return getChatThreadById(candidate.thread_id);
        }
      } else {
        // BOUND bootstrap: mint a tenant-owned USER; never reuse LEGACY primary.
        candidate = createUserThread(bind, {
          title: null,
          audit: true,
          auditOpts: { actor: "system" },
          _inTxn: true,
        });
        return getChatThreadById(candidate.thread_id);
      }
    }

    setActiveUserPointer(bind, candidate.thread_id, {
      audit: true,
      auditOpts: { actor: "system" },
      healStrays: true,
    });
    return getChatThreadById(candidate.thread_id);
  });
}

/**
 * Atomic New Chat lifecycle (Decision 1).
 *
 * Repair-3/4 linearization:
 * - expectedThreadId is COMPARE-ONLY (displayed thread) — never selects archive target.
 * - coordinatingClientRequestId is readiness hint only — never selects archive target.
 * Server always archives the trusted ACTIVE USER pointer when checks pass.
 *
 * @param {{
 *   tenantBindKey?: string,
 *   tenantOpts?: object,
 *   auditOpts?: object,
 *   coordinatingClientRequestId?: string|null,
 *   activeClientRequestId?: string|null,
 *   expectedThreadId?: string|null,
 *   requireExpectedThreadId?: boolean,
 *   userFacingNewChat?: boolean,
 *   threadId?: string,
 * }} [opts]
 */
export function performNewChat(opts = {}) {
  ensureSchema();
  const bind = normalizeTenantBindKey(
    opts.tenantBindKey ?? resolveCallerTenantBindKey(opts.tenantOpts || {}),
  );
  const auditOpts = opts.auditOpts || {};
  // SECURITY: client threadId never selects archive/create target.
  void opts.threadId;

  // Repair-10: typed string identities — never String(object/array).
  const expectedCheck = requireStringIdentity(
    opts.expectedThreadId,
    "expectedThreadId",
  );
  if (!expectedCheck.ok) {
    const err = new Error(CHAT_IDENTITY_TYPE_INVALID);
    err.code = CHAT_IDENTITY_TYPE_INVALID;
    err.retriable = false;
    err.detail = expectedCheck.reason;
    throw err;
  }
  const expectedRaw = expectedCheck.value;
  const requireExpected =
    opts.requireExpectedThreadId === true || opts.userFacingNewChat === true;

  const coordACheck = requireStringIdentity(
    opts.coordinatingClientRequestId,
    "coordinatingClientRequestId",
  );
  const coordBCheck = requireStringIdentity(
    opts.activeClientRequestId,
    "activeClientRequestId",
  );
  if (!coordACheck.ok || !coordBCheck.ok) {
    const err = new Error(CHAT_IDENTITY_TYPE_INVALID);
    err.code = CHAT_IDENTITY_TYPE_INVALID;
    err.retriable = false;
    err.detail = (!coordACheck.ok && coordACheck.reason) || coordBCheck.reason;
    throw err;
  }
  const rawCoordA = coordACheck.value;
  const rawCoordB = coordBCheck.value;
  // Repair-5: conflicting aliases fail closed — never silently pick one.
  if (rawCoordA && rawCoordB && rawCoordA !== rawCoordB) {
    const err = new Error(CHAT_COORDINATION_ID_CONFLICT);
    err.code = CHAT_COORDINATION_ID_CONFLICT;
    err.retriable = false;
    throw err;
  }
  const rawCoord = rawCoordA || rawCoordB || null;
  let coordinatingClientRequestId = null;
  if (rawCoord) {
    const idCheck = validateClientRequestId(rawCoord);
    if (!idCheck.ok) {
      // Repair-5: INVALID EXPLICIT coordination ≠ absent coordination.
      const err = new Error(CHAT_COORDINATION_ID_INVALID);
      err.code = CHAT_COORDINATION_ID_INVALID;
      err.retriable = false;
      err.detail = idCheck.error;
      throw err;
    }
    coordinatingClientRequestId = idCheck.id;
  }

  return withUserStateTransaction(() => {
    const current = resolveActiveUserThread(bind);

    // Repair-4: stale-tab guard — displayed thread must match trusted ACTIVE.
    if (requireExpected && !expectedRaw) {
      const err = new Error(CHAT_EXPECTED_THREAD_REQUIRED);
      err.code = CHAT_EXPECTED_THREAD_REQUIRED;
      err.retriable = false;
      err.activeThreadId = current.thread_id;
      throw err;
    }
    if (expectedRaw && expectedRaw !== current.thread_id) {
      const err = new Error(CHAT_STALE_THREAD);
      err.code = CHAT_STALE_THREAD;
      err.retriable = false;
      err.expectedThreadId = expectedRaw;
      err.activeThreadId = current.thread_id;
      throw err;
    }

    if (coordinatingClientRequestId) {
      const row = getChatRequestByClientId(coordinatingClientRequestId);
      if (!row) {
        const err = new Error(CHAT_REQUEST_NOT_ACCEPTED_YET);
        err.code = CHAT_REQUEST_NOT_ACCEPTED_YET;
        err.retriable = true;
        err.clientRequestId = coordinatingClientRequestId;
        err.activeThreadId = current.thread_id;
        throw err;
      }
      const rowBind = normalizeTenantBindKey(row.tenant_bind_key);
      if (row.thread_id !== current.thread_id || rowBind !== bind) {
        // Durable row exists but is not bound to this ACTIVE USER — do not
        // archive under a confused coordination hint; fail closed typed.
        const err = new Error(CHAT_STALE_THREAD);
        err.code = CHAT_STALE_THREAD;
        err.retriable = false;
        err.clientRequestId = coordinatingClientRequestId;
        err.activeThreadId = current.thread_id;
        err.requestThreadId = row.thread_id;
        throw err;
      }
      // N10: when both expected + coordinating supplied, both already agree
      // with trusted ACTIVE (expected===current and row.thread===current).
      if (expectedRaw && row.thread_id !== expectedRaw) {
        const err = new Error(CHAT_STALE_THREAD);
        err.code = CHAT_STALE_THREAD;
        err.retriable = false;
        err.clientRequestId = coordinatingClientRequestId;
        err.expectedThreadId = expectedRaw;
        err.requestThreadId = row.thread_id;
        err.activeThreadId = current.thread_id;
        throw err;
      }
      // Case A: RA durably accepted on A — New Chat may proceed; RA stays on A.
    }

    if (isFreshEmptyUserThread(current)) {
      return {
        ok: true,
        noop: true,
        reason: "already_fresh_empty",
        threadId: current.thread_id,
        thread: current,
        archivedThreadId: null,
        createdThreadId: null,
      };
    }

    // Archive → mint → pointer, same transaction. Mint BEFORE any message attach.
    const archived = archiveUserThread(
      current.thread_id,
      ARCHIVED_REASON_NEW_CHAT,
      bind,
      { audit: true, auditOpts },
    );
    const created = createUserThread(bind, {
      title: null,
      audit: true,
      auditOpts,
      forNewChat: true,
    });
    // Invariant: new thread row exists with zero messages before pointer flip completes.
    if (countThreadMessages(created.thread_id) !== 0) {
      throw new Error("CHAT_NEW_CHAT_INVARIANT: new thread not empty");
    }
    setActiveUserPointer(bind, created.thread_id, {
      audit: true,
      auditOpts,
      healStrays: true,
    });

    const active = getChatThreadById(created.thread_id);
    return {
      ok: true,
      noop: false,
      reason: "created",
      threadId: active.thread_id,
      thread: active,
      archivedThreadId: archived.thread_id,
      createdThreadId: created.thread_id,
    };
  });
}

export const CHAT_CONTINUE_BUSY = "CHAT_CONTINUE_BUSY";
export const CHAT_THREAD_IN_TRASH = "CHAT_THREAD_IN_TRASH";

/**
 * Keep talking in an older chat: it becomes the one current chat, and the chat that was current is archived, in one
 * transaction (the mirror image of performNewChat). Refused while either chat still has an answer on its way, when the
 * page's idea of the current chat is out of date, and for trashed, OPS or another tenant's threads. An unused new chat
 * that this leaves behind goes to the trash, so the list does not fill up with empty ones.
 */
export function continueUserThread(opts = {}) {
  ensureSchema();
  const bind = normalizeTenantBindKey(opts.tenantBindKey ?? resolveCallerTenantBindKey(opts.tenantOpts || {}));
  const auditOpts = opts.auditOpts || {};
  const fail = (code, extra = {}) => { const err = new Error(code); err.code = code; Object.assign(err, extra); throw err; };
  const target = requireStringIdentity(opts.threadId, "threadId"), expected = requireStringIdentity(opts.expectedThreadId, "expectedThreadId");
  if (!target.ok || !expected.ok) fail(CHAT_IDENTITY_TYPE_INVALID);
  if (!target.value) fail(CHAT_THREAD_NOT_FOUND);
  if (!expected.value) fail(CHAT_EXPECTED_THREAD_REQUIRED);
  return withUserStateTransaction(() => {
    const db = getDbInternal();
    const current = resolveActiveUserThread(bind);
    if (expected.value !== current.thread_id) fail(CHAT_STALE_THREAD, { activeThreadId: current.thread_id });
    const thread = getChatThreadById(target.value);
    if (!thread) fail(CHAT_THREAD_NOT_FOUND);
    assertThreadTenantMatch(thread, bind);
    if (String(thread.thread_kind) !== THREAD_KIND_USER) fail(CHAT_THREAD_NOT_USER);
    if (thread.thread_id === current.thread_id) return { ok: true, noop: true, threadId: current.thread_id, archivedThreadId: null };
    if (thread.trashed_at) fail(CHAT_THREAD_IN_TRASH);
    if (String(thread.status) !== THREAD_STATUS_ARCHIVED) fail(CHAT_THREAD_STATUS_INVALID);
    const busy = db.prepare("SELECT COUNT(*) AS n FROM chat_requests WHERE thread_id IN (?, ?) AND terminal_at IS NULL").get(current.thread_id, thread.thread_id);
    if (Number(busy?.n) > 0) fail(CHAT_CONTINUE_BUSY);
    const unused = isFreshEmptyUserThread(current);
    archiveUserThread(current.thread_id, "CONTINUED_OTHER_CHAT", bind, { audit: true, auditOpts });
    const now = new Date().toISOString();
    if (unused) db.prepare("UPDATE chat_threads SET trashed_at = ? WHERE thread_id = ?").run(now, current.thread_id);
    db.prepare("UPDATE chat_threads SET status = ?, archived_at = NULL, archived_reason = NULL, shelved_at = NULL, updated_at = ? WHERE thread_id = ?").run(THREAD_STATUS_ACTIVE, now, thread.thread_id);
    setActiveUserPointer(bind, thread.thread_id, { audit: true, auditOpts, healStrays: true });
    writeAudit({ actor: auditOpts.actor || "michael", action: "CHAT_THREAD_CONTINUED", target: thread.thread_id, detail: `archived=${current.thread_id}|bind=${bind}`, ip: auditOpts.ip || "", tenantContext: auditOpts.tenantContext, allowLegacyUnbound: auditOpts.allowLegacyUnbound });
    return { ok: true, noop: false, threadId: thread.thread_id, archivedThreadId: current.thread_id };
  });
}

function deriveTitle(threadId, storedTitle) {
  if (storedTitle && String(storedTitle).trim()) {
    return String(storedTitle).trim().slice(0, THREAD_TITLE_MAX);
  }
  const firstUser = getDbInternal()
    .prepare(
      `SELECT content FROM chat_messages
       WHERE thread_id = ? AND role = 'user'
       ORDER BY created_at ASC, message_id ASC
       LIMIT 1`,
    )
    .get(threadId);
  if (firstUser?.content) {
    return String(firstUser.content).trim().slice(0, THREAD_TITLE_MAX);
  }
  if (threadId === LEGACY_PRIMARY_THREAD_ID) return "Primary chat (legacy)";
  return "Untitled chat";
}

function deriveSnippet(threadId) {
  const last = getDbInternal()
    .prepare(
      `SELECT content, role FROM chat_messages
       WHERE thread_id = ?
       ORDER BY created_at DESC, message_id DESC
       LIMIT 1`,
    )
    .get(threadId);
  if (!last?.content) return "";
  return String(last.content).trim().slice(0, THREAD_SNIPPET_MAX);
}

/**
 * List USER threads for Sessions rail. OPS excluded.
 * @param {string} [tenantBindKey]
 * @param {number} [limit]
 */
export function listUserThreads(
  tenantBindKey = LEGACY_TENANT_BIND_KEY,
  limit = USER_THREAD_LIST_LIMIT,
) {
  ensureSchema();
  const bind = normalizeTenantBindKey(tenantBindKey);
  const lim = Math.max(1, Math.min(Number(limit) || USER_THREAD_LIST_LIMIT, 100));
  const activePtr = getActiveUserPointer(bind);
  const rows = getDbInternal()
    .prepare(
      `SELECT * FROM chat_threads
       WHERE tenant_bind_key = ?
         AND thread_kind = ?
       ORDER BY
         CASE WHEN status = 'ACTIVE' THEN 0 ELSE 1 END ASC,
         COALESCE(archived_at, updated_at) DESC,
         thread_id DESC
       LIMIT ?`,
    )
    .all(bind, THREAD_KIND_USER, lim);

  return rows.map((r) => {
    const isActivePtr = activePtr?.thread_id === r.thread_id;
    return {
      threadId: r.thread_id,
      status: r.status,
      threadKind: r.thread_kind,
      title: deriveTitle(r.thread_id, r.title),
      snippet: deriveSnippet(r.thread_id),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      archivedAt: r.archived_at,
      archivedReason: r.archived_reason,
      shelvedAt: r.shelved_at || null,
      trashedAt: r.trashed_at || null,
      tenantBindKey: r.tenant_bind_key,
      messageCount: countThreadMessages(r.thread_id),
      isActiveWriteTarget: isActivePtr && r.status === THREAD_STATUS_ACTIVE,
      writable: r.status === THREAD_STATUS_ACTIVE && isActivePtr,
    };
  });
}

/**
 * Roadmap #10 Slice-2 (first increment): open a USER thread read-only.
 * ARCHIVED or ACTIVE may be viewed; never mutates active pointer; never
 * reactivates archived; never grants write. Search/FTS/memory stay out of scope.
 *
 * @param {string} threadId
 * @param {object} [tenantOpts]
 * @param {{ limit?: number }} [opts]
 * @returns {{
 *   thread: object,
 *   messages: object[],
 *   readOnly: true,
 *   archivedBanner: boolean,
 *   activePointerUnchanged: true,
 *   writable: false,
 *   walls: typeof CHAT_THREAD_WALLS,
 * }}
 */
export function openUserThreadReadOnly(threadId, tenantOpts = {}, opts = {}) {
  ensureSchema();
  if (typeof threadId !== "string" || !threadId) {
    const err = new Error(CHAT_THREAD_NOT_FOUND);
    err.code = CHAT_THREAD_NOT_FOUND;
    err.errorCode = CHAT_THREAD_NOT_FOUND;
    throw err;
  }
  const callerBind = resolveCallerTenantBindKey(tenantOpts);
  const activeBefore = getActiveUserPointer(callerBind)?.thread_id || null;
  const thread = getChatThreadById(threadId);
  if (!thread) {
    const err = new Error(CHAT_THREAD_NOT_FOUND);
    err.code = CHAT_THREAD_NOT_FOUND;
    err.errorCode = CHAT_THREAD_NOT_FOUND;
    throw err;
  }
  if (String(thread.thread_kind) !== THREAD_KIND_USER) {
    const err = new Error(CHAT_THREAD_NOT_USER);
    err.code = CHAT_THREAD_NOT_USER;
    err.errorCode = CHAT_THREAD_NOT_USER;
    throw err;
  }
  assertThreadTenantMatch(thread, callerBind);

  const lim = Math.max(1, Math.min(Number(opts.limit) || 200, 500));
  const newestFirst = getDbInternal()
    .prepare(
      `SELECT message_id, thread_id, role, content, created_at
       FROM chat_messages
       WHERE thread_id = ?
       ORDER BY created_at DESC, message_id DESC
       LIMIT ?`,
    )
    .all(thread.thread_id, lim);
  const messages = newestFirst.slice().reverse().map((m) => ({
    messageId: m.message_id,
    threadId: m.thread_id,
    role: m.role,
    content: m.content,
    createdAt: m.created_at,
  }));

  const activeAfter = getActiveUserPointer(callerBind)?.thread_id || null;
  if (activeBefore !== activeAfter) {
    const err = new Error("CHAT_THREAD_ACTIVE_POINTER_MUTATED");
    err.code = "CHAT_THREAD_ACTIVE_POINTER_MUTATED";
    throw err;
  }

  const archived = String(thread.status) === THREAD_STATUS_ARCHIVED;
  return {
    thread: {
      threadId: thread.thread_id,
      status: thread.status,
      threadKind: thread.thread_kind,
      title: deriveTitle(thread.thread_id, thread.title),
      archivedAt: thread.archived_at,
      archivedReason: thread.archived_reason,
      messageCount: countThreadMessages(thread.thread_id),
    },
    messages,
    readOnly: true,
    archivedBanner: archived,
    activePointerUnchanged: true,
    writable: false,
    walls: CHAT_THREAD_WALLS,
  };
}

/**
 * Serialize thread for API/UI (no secrets).
 * @param {object} row listUserThreads item or DB row
 */
export function serializeUserThread(row) {
  if (!row) return null;
  if (row.threadId) return row;
  return {
    threadId: row.thread_id,
    status: row.status,
    threadKind: row.thread_kind,
    title: deriveTitle(row.thread_id, row.title),
    snippet: deriveSnippet(row.thread_id),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    archivedAt: row.archived_at,
    archivedReason: row.archived_reason,
    tenantBindKey: row.tenant_bind_key,
    messageCount: countThreadMessages(row.thread_id),
  };
}

/**
 * Honest isolation mode label for UI/tests.
 * @param {string} tenantBindKey
 */
export function chatTenantIsolationMode(tenantBindKey) {
  const bind = normalizeTenantBindKey(tenantBindKey);
  // Repair-13: only exact LEGACY_UNBOUND: is shared-unscoped legacy.
  if (bind === LEGACY_TENANT_BIND_KEY) {
    return "LEGACY_SHARED_UNSCOPED";
  }
  if (bind.startsWith("BOUND:")) return "BOUND_TENANT_BIND_KEY";
  return "TENANT_BIND_KEY";
}
