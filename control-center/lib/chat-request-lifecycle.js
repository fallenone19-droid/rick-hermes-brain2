/**
 * Roadmap Item #6 — durable chat request lifecycle / idempotency / safe retry.
 *
 * Fail-closed: atomic claim on client_request_id; UNKNOWN ≠ FAILED;
 * Stage 2A / approvals / mutations never auto-retry.
 */
import { createHash, randomBytes } from "node:crypto";
import { getDbInternal, getSchemaVersion } from "./db.js";
import { newId } from "./security.js";
import { writeAudit } from "./audit.js";

/** @typedef {'QUEUED'|'RUNNING'|'COMPLETED'|'FAILED'|'TIMED_OUT'|'UNKNOWN'} ChatRequestState */

export const CHAT_REQUEST_STATES = Object.freeze([
  "QUEUED",
  "RUNNING",
  "COMPLETED",
  "FAILED",
  "TIMED_OUT",
  "UNKNOWN",
]);

export const CHAT_REQUEST_SCHEMA_VERSION = 8;

export const CLIENT_REQUEST_ID_MAX_LEN = 128;
export const CLIENT_REQUEST_ID_MIN_LEN = 8;
/** Modern /api/chat clientRequestId format. */
export const CLIENT_REQUEST_ID_RE = /^[A-Za-z0-9._:-]{8,128}$/;

export const RETRY_CLASS_NONE = "NONE";
export const RETRY_CLASS_READ_ONLY_BOUNDED = "READ_ONLY_BOUNDED";

/** Max automatic retries after the original attempt (total attempts = 1 + this). */
export const CHAT_REQUEST_MAX_AUTO_RETRIES = 1;
/** Base backoff for read-only retry (ms). */
export const CHAT_REQUEST_RETRY_BACKOFF_MS = 400;

export const ROUTE_CLASS = Object.freeze({
  LLM_PROVIDER_READ_ONLY: "LLM_PROVIDER_READ_ONLY",
  STAGE1_DIAGNOSTIC_READ_ONLY: "STAGE1_DIAGNOSTIC_READ_ONLY",
  STAGE2A_LOCAL_ACTION: "STAGE2A_LOCAL_ACTION",
  TASK_CREATION_OR_MUTATION: "TASK_CREATION_OR_MUTATION",
  OPPORTUNITY_PATH: "OPPORTUNITY_PATH",
  MULTI_AGENT_PATH: "MULTI_AGENT_PATH",
  APPROVAL_OR_SENSITIVE_PATH: "APPROVAL_OR_SENSITIVE_PATH",
  LOCAL_REPORT_READ_ONLY: "LOCAL_REPORT_READ_ONLY",
  OTHER: "OTHER",
});

/** Valid state transitions (from → Set<to>). */
const TRANSITIONS = Object.freeze({
  QUEUED: new Set(["RUNNING", "FAILED", "UNKNOWN"]),
  RUNNING: new Set(["COMPLETED", "FAILED", "TIMED_OUT", "UNKNOWN"]),
  COMPLETED: new Set(),
  FAILED: new Set(),
  TIMED_OUT: new Set(),
  UNKNOWN: new Set(),
});

export const CHAT_REQUEST_BIND_CONFLICT = "CHAT_REQUEST_BIND_CONFLICT";
/**
 * Compare-only expectedThreadId mismatch — ACTIVE USER moved (e.g. New Chat)
 * before this send was durably claimed. Fail closed before claim/execution.
 * Alias surface: ACTIVE_THREAD_CHANGED.
 */
export const CHAT_STALE_THREAD = "CHAT_STALE_THREAD";
export const CHAT_ACTIVE_THREAD_CHANGED = "ACTIVE_THREAD_CHANGED";
/**
 * New Chat coordination: client reported a nonterminal active clientRequestId
 * that is not yet durably accepted / not bound to the current ACTIVE USER.
 * Retriable — do not archive/create yet; do not mint a second request.
 */
export const CHAT_REQUEST_NOT_ACCEPTED_YET = "CHAT_REQUEST_NOT_ACCEPTED_YET";
/**
 * User-facing send/New Chat omitted compare-only expectedThreadId while
 * multi-thread schema is active. Fail closed — omission must not disable
 * concurrency protection.
 */
export const CHAT_EXPECTED_THREAD_REQUIRED = "CHAT_EXPECTED_THREAD_REQUIRED";
/**
 * Non-empty coordinatingClientRequestId / activeClientRequestId failed
 * validateClientRequestId. Fail closed — never treat as absent coordination.
 */
export const CHAT_COORDINATION_ID_INVALID = "CHAT_COORDINATION_ID_INVALID";
/**
 * Both coordinatingClientRequestId and activeClientRequestId supplied and
 * disagree after trim. Fail closed — never silently pick one.
 */
export const CHAT_COORDINATION_ID_CONFLICT = "CHAT_COORDINATION_ID_CONFLICT";
/**
 * Request/thread/tenant identities must be primitive strings — never
 * String(object/array/boxed). Repair-11/12 whole-class identity boundary.
 */
export const CHAT_IDENTITY_TYPE_INVALID = "CHAT_IDENTITY_TYPE_INVALID";

/**
 * Required primitive-string identity. Rejects null/empty/object/array/boxed.
 * @param {unknown} raw
 * @param {string} fieldName
 * @returns {{ ok: true, value: string } | { ok: false, code: string, reason: string }}
 */
export function requirePrimitiveStringIdentity(raw, fieldName) {
  // typeof null === "object"; boxed String is also "object" — both fail closed.
  if (typeof raw !== "string") {
    return {
      ok: false,
      code: CHAT_IDENTITY_TYPE_INVALID,
      reason: `${fieldName}_not_string`,
    };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      ok: false,
      code: CHAT_IDENTITY_TYPE_INVALID,
      reason: `${fieldName}_empty`,
    };
  }
  return { ok: true, value: trimmed };
}

/** WeakSet of minted Item #6 archived-completion proofs (cannot forge by shape). */
const _mintedItem6ArchivedCompletionProofs = new WeakSet();

/**
 * @param {object|null|undefined} proof
 * @returns {boolean}
 */
export function isMintedItem6ArchivedCompletionProof(proof) {
  return !!(proof && typeof proof === "object" && _mintedItem6ArchivedCompletionProofs.has(proof));
}

function ensureLifecycleSchema() {
  if (getSchemaVersion() < CHAT_REQUEST_SCHEMA_VERSION) {
    throw new Error(
      `CHAT_REQUEST_SCHEMA_REQUIRED: need migration v${CHAT_REQUEST_SCHEMA_VERSION}`,
    );
  }
}

/**
 * Typed clientRequestId validator — never String(object/array).
 * Type failures use CHAT_IDENTITY_TYPE_INVALID; shape failures use
 * CHAT_REQUEST_ID_INVALID.
 *
 * @param {unknown} raw
 * @returns {{ ok: true, id: string } | { ok: false, error: string, code: string }}
 */
export function validateClientRequestId(raw) {
  if (raw == null || raw === "") {
    return {
      ok: false,
      error: "clientRequestId required",
      code: "CHAT_REQUEST_ID_INVALID",
    };
  }
  // Repair-11: preserve original type — never coerce objects/arrays via String().
  if (typeof raw !== "string") {
    return {
      ok: false,
      error: "clientRequestId not string",
      code: "CHAT_IDENTITY_TYPE_INVALID",
    };
  }
  const id = raw.trim();
  if (!id) {
    return {
      ok: false,
      error: "clientRequestId required",
      code: "CHAT_REQUEST_ID_INVALID",
    };
  }
  if (id.length < CLIENT_REQUEST_ID_MIN_LEN || id.length > CLIENT_REQUEST_ID_MAX_LEN) {
    return {
      ok: false,
      error: "clientRequestId length invalid",
      code: "CHAT_REQUEST_ID_INVALID",
    };
  }
  if (!CLIENT_REQUEST_ID_RE.test(id)) {
    return {
      ok: false,
      error: "clientRequestId format invalid",
      code: "CHAT_REQUEST_ID_INVALID",
    };
  }
  return { ok: true, id };
}

/** Mint legacy-compatible client request id (server-side only). */
export function mintClientRequestId() {
  return `creq_${Date.now().toString(36)}_${randomBytes(8).toString("hex")}`;
}

/**
 * Normalize message for bind hash (trim; collapse internal whitespace runs).
 * @param {string} message
 */
export function normalizeMessageForBind(message) {
  return String(message || "")
    .trim()
    .replace(/\s+/g, " ");
}

/**
 * Immutable bind hash for a logical request.
 * @param {{ threadId: string, message: string, tenantBindKey?: string }} opts
 */
export function computeMessageBindHash(opts) {
  const threadId = String(opts.threadId || "");
  const tenant = String(opts.tenantBindKey ?? "");
  const msg = normalizeMessageForBind(opts.message);
  return createHash("sha256")
    .update(`v1|${threadId}|${tenant}|${msg}`, "utf8")
    .digest("hex");
}

/**
 * @param {string} tenantId
 * @param {string} [binding]
 */
export function tenantBindKeyFromOpts(tenantOpts = {}) {
  const ctx = tenantOpts.tenantContext || null;
  const tenantId =
    (ctx && ctx.tenantId) ||
    tenantOpts.tenantId ||
    "";
  const binding =
    (ctx && ctx.binding) ||
    tenantOpts.binding ||
    (tenantId ? "BOUND" : "LEGACY_UNBOUND");
  return `${binding}:${tenantId || ""}`;
}

/**
 * Map route class → retry class. Default NONE; only proven read-only get bounded retry.
 * @param {string} routeClass
 */
export function retryClassForRouteClass(routeClass) {
  if (
    routeClass === ROUTE_CLASS.LLM_PROVIDER_READ_ONLY ||
    routeClass === ROUTE_CLASS.STAGE1_DIAGNOSTIC_READ_ONLY
  ) {
    return RETRY_CLASS_READ_ONLY_BOUNDED;
  }
  return RETRY_CLASS_NONE;
}

/**
 * @param {ChatRequestState} from
 * @param {ChatRequestState} to
 */
export function assertValidChatRequestTransition(from, to) {
  const allowed = TRANSITIONS[from];
  if (!allowed || !allowed.has(to)) {
    throw new Error(`CHAT_REQUEST_INVALID_TRANSITION: ${from} -> ${to}`);
  }
}

/**
 * @param {string} requestId
 */
export function getChatRequestById(requestId) {
  ensureLifecycleSchema();
  // Repair-12: never String()-coerce lookup identities.
  if (typeof requestId !== "string" || !requestId) return null;
  return getDbInternal()
    .prepare("SELECT * FROM chat_requests WHERE request_id = ?")
    .get(requestId);
}

/**
 * @param {string} clientRequestId
 */
export function getChatRequestByClientId(clientRequestId) {
  ensureLifecycleSchema();
  if (typeof clientRequestId !== "string" || !clientRequestId) return null;
  return getDbInternal()
    .prepare("SELECT * FROM chat_requests WHERE client_request_id = ?")
    .get(clientRequestId);
}

/**
 * @param {object} row
 * @param {ChatRequestState} to
 * @param {object} [extra]
 */
export function transitionChatRequest(row, to, extra = {}) {
  ensureLifecycleSchema();
  const from = row.state;
  assertValidChatRequestTransition(from, to);
  const now = new Date().toISOString();
  const terminal = ["COMPLETED", "FAILED", "TIMED_OUT", "UNKNOWN"].includes(to)
    ? now
    : row.terminal_at;
  getDbInternal()
    .prepare(
      `UPDATE chat_requests SET
        state = ?,
        updated_at = ?,
        terminal_at = ?,
        last_error_code = COALESCE(?, last_error_code),
        last_error = COALESCE(?, last_error),
        route_kind = COALESCE(?, route_kind),
        route_class = COALESCE(?, route_class),
        retry_class = COALESCE(?, retry_class),
        assistant_message_id = COALESCE(?, assistant_message_id),
        attempt_count = COALESCE(?, attempt_count),
        lact_request_id = COALESCE(?, lact_request_id)
      WHERE request_id = ? AND state = ?`,
    )
    .run(
      to,
      now,
      terminal,
      extra.last_error_code ?? null,
      extra.last_error ?? null,
      extra.route_kind ?? null,
      extra.route_class ?? null,
      extra.retry_class ?? null,
      extra.assistant_message_id ?? null,
      extra.attempt_count ?? null,
      extra.lact_request_id ?? null,
      row.request_id,
      from,
    );
  const updated = getChatRequestById(row.request_id);
  if (!updated || updated.state !== to) {
    throw new Error(`CHAT_REQUEST_TRANSITION_RACE: ${from} -> ${to}`);
  }
  writeAudit({
    actor: "system",
    action: "CHAT_REQUEST_STATE",
    target: row.request_id,
    detail: `${from}->${to}|client=${row.client_request_id}|attempts=${updated.attempt_count}|route=${updated.route_kind || "-"}`,
  });
  return updated;
}

/**
 * Patch metadata without state change (route classification, lact correlate).
 * @param {string} requestId
 * @param {object} fields
 */
export function patchChatRequestMeta(requestId, fields = {}) {
  ensureLifecycleSchema();
  const now = new Date().toISOString();
  getDbInternal()
    .prepare(
      `UPDATE chat_requests SET
        updated_at = ?,
        route_kind = COALESCE(?, route_kind),
        route_class = COALESCE(?, route_class),
        retry_class = COALESCE(?, retry_class),
        lact_request_id = COALESCE(?, lact_request_id),
        attempt_count = COALESCE(?, attempt_count)
      WHERE request_id = ?`,
    )
    .run(
      now,
      fields.route_kind ?? null,
      fields.route_class ?? null,
      fields.retry_class ?? null,
      fields.lact_request_id ?? null,
      fields.attempt_count ?? null,
      requestId,
    );
  return getChatRequestById(requestId);
}

/**
 * Atomic claim: exactly one executor per client_request_id.
 *
 * @param {{
 *   clientRequestId: string,
 *   threadId: string,
 *   messageBindHash: string,
 *   tenantBindKey: string,
 *   insertUserMessage: () => { message_id: string },
 * }} opts
 * @returns {{
 *   role: 'executor'|'observer',
 *   row: object,
 *   bindConflict?: boolean,
 *   errorCode?: string,
 * }}
 */
export function claimOrGetChatRequest(opts) {
  ensureLifecycleSchema();
  const clientRequestId = opts.clientRequestId;
  const threadId = opts.threadId;
  const messageBindHash = opts.messageBindHash;
  const tenantBindKey = String(opts.tenantBindKey ?? "");
  const db = getDbInternal();

  db.exec("BEGIN IMMEDIATE");
  try {
    const existing = db
      .prepare("SELECT * FROM chat_requests WHERE client_request_id = ?")
      .get(clientRequestId);

    if (existing) {
      if (
        existing.message_bind_hash !== messageBindHash ||
        existing.thread_id !== threadId ||
        String(existing.tenant_bind_key ?? "") !== tenantBindKey
      ) {
        db.exec("COMMIT");
        return {
          role: "observer",
          row: existing,
          bindConflict: true,
          errorCode: CHAT_REQUEST_BIND_CONFLICT,
        };
      }
      db.exec("COMMIT");
      return { role: "observer", row: existing };
    }

    // BEGIN IMMEDIATE serializes writers — SELECT-miss then INSERT is atomic.
    const userMsg = opts.insertUserMessage();
    const requestId = newId("creq");
    const now = new Date().toISOString();
    try {
      db.prepare(
        `INSERT INTO chat_requests (
          request_id, client_request_id, thread_id, user_message_id,
          assistant_message_id, route_kind, state, attempt_count,
          created_at, updated_at, terminal_at, last_error_code, last_error,
          message_bind_hash, retry_class, tenant_bind_key, route_class, lact_request_id
        ) VALUES (?, ?, ?, ?, NULL, NULL, 'QUEUED', 0, ?, ?, NULL, NULL, NULL, ?, 'NONE', ?, NULL, NULL)`,
      ).run(
        requestId,
        clientRequestId,
        threadId,
        userMsg.message_id,
        now,
        now,
        messageBindHash,
        tenantBindKey,
      );
    } catch (e) {
      // Extremely rare unique collision — roll back orphan user row via ROLLBACK.
      db.exec("ROLLBACK");
      const raced = db
        .prepare("SELECT * FROM chat_requests WHERE client_request_id = ?")
        .get(clientRequestId);
      if (raced) {
        if (
          raced.message_bind_hash !== messageBindHash ||
          raced.thread_id !== threadId ||
          String(raced.tenant_bind_key ?? "") !== tenantBindKey
        ) {
          return {
            role: "observer",
            row: raced,
            bindConflict: true,
            errorCode: CHAT_REQUEST_BIND_CONFLICT,
          };
        }
        return { role: "observer", row: raced };
      }
      throw e;
    }

    const row = db
      .prepare("SELECT * FROM chat_requests WHERE request_id = ?")
      .get(requestId);
    db.exec("COMMIT");
    writeAudit({
      actor: "system",
      action: "CHAT_REQUEST_CLAIMED",
      target: requestId,
      detail: `client=${clientRequestId}|thread=${threadId}|state=QUEUED`,
    });
    return { role: "executor", row };
  } catch (e) {
    try {
      db.exec("ROLLBACK");
    } catch {
      /* */
    }
    throw e;
  }
}

/**
 * Claim QUEUED → RUNNING. Returns null if lost race (another executor).
 * @param {object} row
 */
export function tryBeginChatRequestExecution(row) {
  if (row.state !== "QUEUED") return null;
  try {
    return transitionChatRequest(row, "RUNNING", { attempt_count: Number(row.attempt_count || 0) + 1 });
  } catch {
    return null;
  }
}

/** Error: archived assistant write without a RUNNING Item #6 request proof. */
export const CHAT_REQUEST_NOT_IN_FLIGHT = "CHAT_REQUEST_NOT_IN_FLIGHT";
export const CHAT_REQUEST_THREAD_MISMATCH = "CHAT_REQUEST_THREAD_MISMATCH";
export const CHAT_REQUEST_NOT_FOUND = "CHAT_REQUEST_NOT_FOUND";

/**
 * Narrow authority proof for appending an assistant completion to an ARCHIVED
 * USER thread. Requires a durable Item #6 chat_requests row that is already
 * RUNNING on that exact thread + tenant bind. Role=assistant alone is never enough.
 *
 * @param {{
 *   chatRequestId: string,
 *   threadId: string,
 *   tenantBindKey: string,
 * }} opts
 * @returns {{
 *   kind: 'ITEM6_ARCHIVED_COMPLETION',
 *   chatRequestId: string,
 *   clientRequestId: string,
 *   threadId: string,
 *   tenantBindKey: string,
 *   state: string,
 * }}
 */
export function assertChatRequestAuthorizesArchivedAssistantWrite(opts) {
  ensureLifecycleSchema();
  // Repair-12: typed identities BEFORE lookup — never String(object/array).
  const idCheck = requirePrimitiveStringIdentity(
    opts && opts.chatRequestId,
    "chatRequestId",
  );
  const thrCheck = requirePrimitiveStringIdentity(
    opts && opts.threadId,
    "threadId",
  );
  const tenCheck = requirePrimitiveStringIdentity(
    opts && opts.tenantBindKey,
    "tenantBindKey",
  );
  if (!idCheck.ok || !thrCheck.ok || !tenCheck.ok) {
    const err = new Error(CHAT_IDENTITY_TYPE_INVALID);
    err.code = CHAT_IDENTITY_TYPE_INVALID;
    err.errorCode = CHAT_IDENTITY_TYPE_INVALID;
    err.retriable = false;
    err.executed = false;
    err.detail =
      (!idCheck.ok && idCheck.reason) ||
      (!thrCheck.ok && thrCheck.reason) ||
      tenCheck.reason;
    throw err;
  }
  const chatRequestId = idCheck.value;
  const threadId = thrCheck.value;
  const tenantBindKey = tenCheck.value;
  const row = getChatRequestById(chatRequestId);
  if (!row) {
    const err = new Error(CHAT_REQUEST_NOT_FOUND);
    err.code = CHAT_REQUEST_NOT_FOUND;
    throw err;
  }
  if (typeof row.thread_id !== "string" || row.thread_id !== threadId) {
    const err = new Error(CHAT_REQUEST_THREAD_MISMATCH);
    err.code = CHAT_REQUEST_THREAD_MISMATCH;
    throw err;
  }
  const rowTenant =
    row.tenant_bind_key == null ? "" : String(row.tenant_bind_key);
  if (rowTenant !== tenantBindKey) {
    const err = new Error("CHAT_THREAD_TENANT_MISMATCH");
    err.code = "CHAT_THREAD_TENANT_MISMATCH";
    throw err;
  }
  // Only the in-flight executor may append. COMPLETED/FAILED/UNKNOWN/QUEUED ≠ authority
  // to invent a new archived write (idempotent replay uses observer read, not insert).
  if (row.state !== "RUNNING") {
    const err = new Error(CHAT_REQUEST_NOT_IN_FLIGHT);
    err.code = CHAT_REQUEST_NOT_IN_FLIGHT;
    throw err;
  }
  const proof = Object.freeze({
    kind: "ITEM6_ARCHIVED_COMPLETION",
    chatRequestId: row.request_id,
    clientRequestId: row.client_request_id,
    threadId: row.thread_id,
    tenantBindKey: rowTenant,
    state: row.state,
  });
  _mintedItem6ArchivedCompletionProofs.add(proof);
  return proof;
}

/**
 * Increment attempt for an in-request read-only retry (stays RUNNING).
 * @param {object} row
 */
export function bumpChatRequestAttempt(row) {
  const next = Number(row.attempt_count || 0) + 1;
  return patchChatRequestMeta(row.request_id, { attempt_count: next });
}

/**
 * Startup reconciliation: prior-process RUNNING → UNKNOWN (never fake FAILED/SUCCESS).
 * @returns {number} count marked UNKNOWN
 */
export function reconcileStaleRunningChatRequests() {
  if (getSchemaVersion() < CHAT_REQUEST_SCHEMA_VERSION) return 0;
  const db = getDbInternal();
  const rows = db
    .prepare("SELECT * FROM chat_requests WHERE state IN ('RUNNING', 'QUEUED')")
    .all();
  let n = 0;
  for (const row of rows) {
    try {
      if (row.state === "RUNNING") {
        transitionChatRequest(row, "UNKNOWN", {
          last_error_code: "PROCESS_RESTART",
          last_error:
            "Request was RUNNING when Control Center process started; terminal outcome unproven. Not FAILED. Not auto-retried.",
        });
        n += 1;
      } else if (row.state === "QUEUED") {
        // Abandoned before start — mark UNKNOWN (not FAILED; no execution started).
        transitionChatRequest(row, "UNKNOWN", {
          last_error_code: "PROCESS_RESTART_QUEUED",
          last_error:
            "Request was QUEUED when Control Center process started; never began. Not auto-resumed.",
        });
        n += 1;
      }
    } catch (e) {
      writeAudit({
        actor: "system",
        action: "CHAT_REQUEST_RECONCILE_ERROR",
        target: row.request_id,
        detail: e instanceof Error ? e.message : String(e),
      });
    }
  }
  if (n) {
    writeAudit({
      actor: "system",
      action: "CHAT_REQUEST_RECONCILE",
      target: "startup",
      detail: `marked_unknown=${n}`,
    });
  }
  return n;
}

/**
 * Whether CHAT_SEND completion audit is allowed for this result.
 * UNKNOWN / RUNNING / QUEUED / pure replay must never mint CHAT_SEND.
 * @param {{ replay?: boolean, inProgress?: boolean, state?: string }} result
 */
export function mayWriteChatSendCompletionAudit(result) {
  if (!result) return false;
  if (result.replay) return false;
  if (result.inProgress) return false;
  const state = String(result.state || "");
  return (
    state === "COMPLETED" || state === "FAILED" || state === "TIMED_OUT"
  );
}

/**
 * Fail-closed tenant bind check for observation (status GET).
 * Exact match against the bind key stored at claim time — request id alone is not auth.
 *
 * @param {object} row
 * @param {string} callerTenantBindKey from tenantBindKeyFromOpts(c5Opts)
 * @returns {{ ok: true } | { ok: false, code: string }}
 */
export function authorizeChatRequestObservation(row, callerTenantBindKey) {
  if (!row) return { ok: false, code: "CHAT_REQUEST_NOT_FOUND" };
  // Repair-13: observation tenant identity is primitive-string only.
  // Arrays/objects/boxed never authorize via String() coercion.
  if (typeof callerTenantBindKey !== "string") {
    return { ok: false, code: CHAT_IDENTITY_TYPE_INVALID };
  }
  if (typeof row.tenant_bind_key !== "string") {
    return { ok: false, code: "CHAT_REQUEST_TENANT_MISMATCH" };
  }
  if (row.tenant_bind_key !== callerTenantBindKey) {
    return { ok: false, code: "CHAT_REQUEST_TENANT_MISMATCH" };
  }
  return { ok: true };
}

/** Public status denial body — identical for not-found and foreign-tenant. */
export function chatRequestStatusNotFoundBody() {
  return { ok: false, error: "chat request not found" };
}

/**
 * Proven terminal lifecycle states that allow clearing client active-request identity.
 * UNKNOWN is terminal for execution but identity is retained for honest re-observation.
 */
export const CHAT_REQUEST_PROVEN_TERMINAL_STATES = Object.freeze([
  "COMPLETED",
  "FAILED",
  "TIMED_OUT",
]);

/**
 * Safe public status view (no secrets / no full message bodies).
 * @param {object} row
 * @param {{ userMessage?: object|null, reply?: object|null }} [msgs]
 */
export function serializeChatRequestStatus(row, msgs = {}) {
  return {
    requestId: row.request_id,
    clientRequestId: row.client_request_id,
    threadId: row.thread_id,
    state: row.state,
    routeKind: row.route_kind || null,
    routeClass: row.route_class || null,
    retryClass: row.retry_class || RETRY_CLASS_NONE,
    attemptCount: Number(row.attempt_count) || 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    terminalAt: row.terminal_at || null,
    lastErrorCode: row.last_error_code || null,
    lastError: row.last_error || null,
    inProgress: row.state === "QUEUED" || row.state === "RUNNING",
    unknown: row.state === "UNKNOWN",
    userMessageId: row.user_message_id || null,
    assistantMessageId: row.assistant_message_id || null,
    lactRequestId: row.lact_request_id || null,
    userMessage: msgs.userMessage || null,
    reply: msgs.reply || null,
  };
}

/**
 * @param {number} ms
 */
export function sleepMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Bounded exponential backoff delay for attempt index (0-based after first failure).
 * @param {number} retryIndex 0 for first retry
 */
export function chatRequestBackoffMs(retryIndex) {
  const exp = Math.max(0, Number(retryIndex) || 0);
  return CHAT_REQUEST_RETRY_BACKOFF_MS * 2 ** exp;
}

/**
 * Whether automatic retry is allowed for this row after a conclusively cancelled failure.
 *
 * Fail closed: requires RUNNING state, explicit read-only route class matching
 * evidence kind, proven cancellation, and remaining retry bound.
 * RETRY_CLASS_READ_ONLY_BOUNDED alone is never sufficient.
 *
 * @param {object} row
 * @param {{ cancellationProven: boolean, kind: 'provider_timeout'|'stage1_timeout'|'other' }} evidence
 */
export function mayAutoRetryChatRequest(row, evidence) {
  if (!row) return false;
  const state = row.state;
  if (state !== "RUNNING") return false;

  const routeClass = row.route_class;
  if (
    routeClass !== ROUTE_CLASS.LLM_PROVIDER_READ_ONLY &&
    routeClass !== ROUTE_CLASS.STAGE1_DIAGNOSTIC_READ_ONLY
  ) {
    return false;
  }

  if (row.retry_class !== RETRY_CLASS_READ_ONLY_BOUNDED) return false;
  if (!evidence || evidence.cancellationProven !== true) return false;

  if (routeClass === ROUTE_CLASS.LLM_PROVIDER_READ_ONLY) {
    if (evidence.kind !== "provider_timeout") return false;
  } else if (routeClass === ROUTE_CLASS.STAGE1_DIAGNOSTIC_READ_ONLY) {
    if (evidence.kind !== "stage1_timeout") return false;
  } else {
    return false;
  }

  const attempts = Number(row.attempt_count) || 0;
  // attempt_count already includes the failed attempt; allow one retry → max attempts = 1 + MAX
  if (attempts > CHAT_REQUEST_MAX_AUTO_RETRIES) return false;
  return true;
}
