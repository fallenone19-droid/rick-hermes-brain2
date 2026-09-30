/**
 * Roadmap #10 Slice-1 — USER/OPS chat thread lifecycle.
 *
 * Separate planes: transcript storage (this module) ≠ archive search ≠
 * memory extraction ≠ retrieval. Slice-1 only: New Chat + archive + sessions.
 *
 * Security: client never authorizes a write target via threadId or tenant_bind_key.
 */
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
  CHAT_REQUEST_NOT_ACCEPTED_YET,
  CHAT_STALE_THREAD,
  getChatRequestByClientId,
  tenantBindKeyFromOpts,
  validateClientRequestId,
} from "./chat-request-lifecycle.js";

export {
  CHAT_COORDINATION_ID_CONFLICT,
  CHAT_COORDINATION_ID_INVALID,
  CHAT_EXPECTED_THREAD_REQUIRED,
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
  ATTACHMENTS: "NO",
  ARCHIVED_REACTIVATE: "NO",
  NEW_CHAT_GRANTS_AUTHORITY: false,
});

function ensureSchema() {
  if (getSchemaVersion() < CHAT_THREADS_SCHEMA_VERSION) {
    throw new Error(
      `CHAT_THREADS_SCHEMA_REQUIRED: need migration v${CHAT_THREADS_SCHEMA_VERSION}`,
    );
  }
}

export function normalizeTenantBindKey(key) {
  if (key == null || key === "") return LEGACY_TENANT_BIND_KEY;
  return String(key);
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
  if (!threadId) return null;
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
 * @param {object} thread
 * @param {string} callerBindKey
 */
export function assertThreadTenantMatch(thread, callerBindKey) {
  if (!thread) {
    const err = new Error(CHAT_THREAD_NOT_FOUND);
    err.code = CHAT_THREAD_NOT_FOUND;
    throw err;
  }
  const stored = normalizeTenantBindKey(thread.tenant_bind_key);
  const caller = normalizeTenantBindKey(callerBindKey);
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
  const thread = getChatThreadById(threadId);
  if (!thread) {
    const err = new Error(CHAT_THREAD_NOT_FOUND);
    err.code = CHAT_THREAD_NOT_FOUND;
    throw err;
  }
  if (String(thread.thread_kind) === THREAD_KIND_OPS) {
    if (opts.allowOps === true) {
      if (opts.callerBindKey != null) {
        assertThreadTenantMatch(thread, opts.callerBindKey);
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
    const role = String(opts.role || "");
    const proof = opts.item6CompletionAuth;
    if (
      role === "assistant" &&
      proof &&
      proof.kind === "ITEM6_ARCHIVED_COMPLETION" &&
      String(proof.threadId) === String(threadId) &&
      String(proof.chatRequestId || "")
    ) {
      // Archived completion requires an explicit tenant bind (no omit bypass).
      const bind = opts.callerBindKey;
      if (bind == null) {
        const err = new Error(CHAT_THREAD_TENANT_MISMATCH);
        err.code = CHAT_THREAD_TENANT_MISMATCH;
        throw err;
      }
      assertThreadTenantMatch(thread, bind);
      if (normalizeTenantBindKey(proof.tenantBindKey) !== normalizeTenantBindKey(bind)) {
        const err = new Error(CHAT_THREAD_TENANT_MISMATCH);
        err.code = CHAT_THREAD_TENANT_MISMATCH;
        throw err;
      }
      return thread;
    }
    const err = new Error(CHAT_THREAD_ARCHIVED_READONLY);
    err.code = CHAT_THREAD_ARCHIVED_READONLY;
    throw err;
  }
  if (opts.callerBindKey != null) {
    assertThreadTenantMatch(thread, opts.callerBindKey);
  }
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
 * @param {string} [tenantBindKey]
 */
export function resolveOrCreateOpsThread(
  tenantBindKey = LEGACY_TENANT_BIND_KEY,
) {
  ensureSchema();
  const bind = normalizeTenantBindKey(tenantBindKey);
  let row = getChatThreadById(OPS_THREAD_ID);
  if (!row) {
    row = insertThreadRow({
      thread_id: OPS_THREAD_ID,
      status: THREAD_STATUS_ACTIVE,
      thread_kind: THREAD_KIND_OPS,
      title: "Control Center OPS diagnostics",
      tenant_bind_key: bind,
    });
    return row;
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
        OPS_THREAD_ID,
      );
    row = getChatThreadById(OPS_THREAD_ID);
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
  if (String(thread.status) === THREAD_STATUS_ARCHIVED) {
    const err = new Error(CHAT_THREAD_ARCHIVED_READONLY);
    err.code = CHAT_THREAD_ARCHIVED_READONLY;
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
  if (String(thread.thread_kind) === THREAD_KIND_OPS || threadId === OPS_THREAD_ID) {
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
 * @param {string} tenantBindKey
 * @param {{ title?: string|null, audit?: boolean, auditOpts?: object }} [opts]
 */
export function createUserThread(tenantBindKey, opts = {}) {
  ensureSchema();
  const bind = normalizeTenantBindKey(tenantBindKey);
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
      detail: `kind=USER|bind=${bind}`,
      ip: opts.auditOpts?.ip || "",
      tenantContext: opts.auditOpts?.tenantContext,
      allowLegacyUnbound: opts.auditOpts?.allowLegacyUnbound,
    });
  }
  return row;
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
 * Resolve the authorized ACTIVE USER write target for a tenant bind key.
 * Recovers missing pointers; never returns OPS; never returns ARCHIVED.
 * @param {string} [tenantBindKey]
 */
export function resolveActiveUserThread(
  tenantBindKey = LEGACY_TENANT_BIND_KEY,
) {
  ensureSchema();
  const bind = normalizeTenantBindKey(tenantBindKey);
  ensureLegacyPrimaryUserThread(bind);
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

  // Repair-9: recovery is transactional and leaves durable audit evidence.
  return withUserStateTransaction(() => {
    // Re-check pointer inside txn — another writer may have healed.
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
      const primary = ensureLegacyPrimaryUserThread(bind);
      if (String(primary.status) === THREAD_STATUS_ARCHIVED) {
        // createUserThread must be paired with setActiveUserPointer in this txn.
        candidate = createUserThread(bind, {
          title: null,
          audit: true,
          auditOpts: { actor: "system" },
        });
      } else {
        candidate = primary;
      }
    }

    setActiveUserPointer(bind, candidate.thread_id, {
      audit: true,
      auditOpts: { actor: "system" },
    });
    healStrayActiveUserThreads(bind, candidate.thread_id, {
      auditOpts: { actor: "system" },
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

  const expectedRaw =
    opts.expectedThreadId != null && String(opts.expectedThreadId).trim()
      ? String(opts.expectedThreadId).trim()
      : null;
  const requireExpected =
    opts.requireExpectedThreadId === true || opts.userFacingNewChat === true;

  const rawCoordA =
    opts.coordinatingClientRequestId != null &&
    String(opts.coordinatingClientRequestId).trim()
      ? String(opts.coordinatingClientRequestId).trim()
      : null;
  const rawCoordB =
    opts.activeClientRequestId != null &&
    String(opts.activeClientRequestId).trim()
      ? String(opts.activeClientRequestId).trim()
      : null;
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
    });
    // Invariant: new thread row exists with zero messages before pointer flip completes.
    if (countThreadMessages(created.thread_id) !== 0) {
      throw new Error("CHAT_NEW_CHAT_INVARIANT: new thread not empty");
    }
    setActiveUserPointer(bind, created.thread_id, {
      audit: true,
      auditOpts,
    });
    healStrayActiveUserThreads(bind, created.thread_id);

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
      tenantBindKey: r.tenant_bind_key,
      messageCount: countThreadMessages(r.thread_id),
      isActiveWriteTarget: isActivePtr && r.status === THREAD_STATUS_ACTIVE,
      writable: r.status === THREAD_STATUS_ACTIVE && isActivePtr,
    };
  });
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
  if (bind === LEGACY_TENANT_BIND_KEY || bind.startsWith("LEGACY_UNBOUND")) {
    return "LEGACY_SHARED_UNSCOPED";
  }
  if (bind.startsWith("BOUND:")) return "BOUND_TENANT_BIND_KEY";
  return "TENANT_BIND_KEY";
}
