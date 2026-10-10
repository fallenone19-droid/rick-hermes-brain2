/**
 * Rick Chat UX lifecycle — CANONICAL browser build (Repair-6/10).
 * Generated from control-center/lib/rick-chat-ux-lifecycle.js
 * DO NOT hand-edit. Regenerate via:
 *   node scripts/generate-rick-chat-ux-lifecycle-browser.mjs
 *
 * Single implementation authority — no R4/R5/R6/R7/R8/R9/R10 override chain.
 * Browser surface filtered by RICK_CHAT_LIFECYCLE_BROWSER_EXPORTS.
 */
(function (root) {
/**
 * Rick Chat UX — active-request observation lifecycle (pure helpers).
 * Used by public/rick-chat-ux.js (via global) and Node behavioral tests.
 *
 * After POST /api/chat is initiated, ambiguous transport failure does NOT
 * prove non-execution: keep the SAME clientRequestId and observe via GET.
 * sessionStorage holds minimal non-secret identity across refresh.
 */

const ACTIVE_REQ_STORAGE_KEY = "rick.cc.chatActiveRequest.v1";
/** Detached/archived-thread request observation (separate from active-thread send identity). */
const DETACHED_OBS_STORAGE_KEY = "rick.cc.chatDetachedObservations.v1";
/**
 * Repair-11: tenant observation scope for sessionStorage keys.
 * "legacy" keeps historical unscoped keys. BOUND tenants use a server-emitted
 * digest so same-origin tenant switches cannot contaminate ACTIVE/DETACHED.
 */
let _observationStorageScope = "legacy";
const OBS_SCOPE_SHAPE = /^[A-Za-z0-9._:-]{1,96}$/;

/**
 * @param {string|null|undefined} scope
 * @returns {{ ok: boolean, scope?: string, reason?: string }}
 */
function setObservationStorageScope(scope) {
  if (scope == null || scope === "" || scope === "legacy") {
    _observationStorageScope = "legacy";
    return { ok: true, scope: "legacy" };
  }
  if (typeof scope !== "string" || !OBS_SCOPE_SHAPE.test(scope)) {
    return { ok: false, reason: "invalid_observation_storage_scope" };
  }
  _observationStorageScope = scope;
  return { ok: true, scope };
}

/** @returns {string} */
function getObservationStorageScope() {
  return _observationStorageScope;
}

/**
 * @param {string} [scope]
 * @returns {string}
 */
function activeReqStorageKey(scope = _observationStorageScope) {
  if (!scope || scope === "legacy") return ACTIVE_REQ_STORAGE_KEY;
  return `${ACTIVE_REQ_STORAGE_KEY}::${scope}`;
}

/**
 * @param {string} [scope]
 * @returns {string}
 */
function detachedObsStorageKey(scope = _observationStorageScope) {
  if (!scope || scope === "legacy") return DETACHED_OBS_STORAGE_KEY;
  return `${DETACHED_OBS_STORAGE_KEY}::${scope}`;
}
/**
 * HARD capacity for nonterminal detached observations.
 * Never silently evict RUNNING/QUEUED/UNKNOWN/unrecognized.
 * Exceeding capacity fails closed before New Chat mutates server state.
 */
const DETACHED_OBS_MAX = 16;
const CHAT_DETACHED_OBS_CAPACITY_FULL = "CHAT_DETACHED_OBS_CAPACITY_FULL";
const CHAT_DETACHED_OBS_STORAGE_FAILED =
  "CHAT_DETACHED_OBS_STORAGE_FAILED";
const CHAT_DETACHED_OBS_MALFORMED = "CHAT_DETACHED_OBS_MALFORMED";
/**
 * Unresolved staged New Chat transition journal exists — another New Chat
 * must not overwrite/replace it until reconciled against server ACTIVE.
 */
const CHAT_NEW_CHAT_TRANSITION_UNRESOLVED =
  "CHAT_NEW_CHAT_TRANSITION_UNRESOLVED";

/** Repair-5/6: New Chat HTTP/transition outcome classes. */
const NEW_CHAT_OUTCOME_DEFINITE_REJECTION = "DEFINITE_REJECTION";
const NEW_CHAT_OUTCOME_UNKNOWN = "UNKNOWN_OUTCOME";
const NEW_CHAT_OUTCOME_CONFIRMED_SUCCESS = "CONFIRMED_SUCCESS";
/** Page-load: current ACTIVE thread cannot be established. */
const PAGE_LOAD_ACTIVE_UNKNOWN = "ACTIVE_UNKNOWN";

/**
 * Repair-10 capability marker. UX must validate version + required methods
 * before wiring async Roadmap-10 Send/New Chat operations.
 */
const RICK_CHAT_LIFECYCLE_API_VERSION = 12;

/**
 * Browser global allowlist (Repair-10 Class 1). Generator publishes ONLY these
 * names onto globalThis.RickChatUxLifecycle. Raw writers stay Node/ESM-only.
 */
const RICK_CHAT_LIFECYCLE_BROWSER_EXPORTS = Object.freeze([
  "ACTIVE_CLEAR_REASONS",
  "ACTIVE_HEALTH_EMPTY",
  "ACTIVE_HEALTH_MALFORMED",
  "ACTIVE_HEALTH_UNAVAILABLE",
  "ACTIVE_HEALTH_VALUE",
  "ACTIVE_OBS_ALLOWED_KEYS",
  "ACTIVE_REQ_STORAGE_KEY",
  "CHAT_ACTIVE_OBS_MALFORMED",
  "CHAT_ACTIVE_OBS_STORAGE_FAILED",
  "CHAT_DETACHED_OBS_CAPACITY_FULL",
  "CHAT_DETACHED_OBS_MALFORMED",
  "CHAT_DETACHED_OBS_STORAGE_FAILED",
  "CHAT_NEW_CHAT_TRANSITION_UNRESOLVED",
  "DETACHED_OBS_ALLOWED_KEYS",
  "DETACHED_OBS_MAX",
  "DETACHED_OBS_STORAGE_KEY",
  "NEW_CHAT_DEFINITE_REJECTION_CODES",
  "NEW_CHAT_OUTCOME_CONFIRMED_SUCCESS",
  "NEW_CHAT_OUTCOME_DEFINITE_REJECTION",
  "NEW_CHAT_OUTCOME_UNKNOWN",
  "PAGE_LOAD_ACTIVE_UNKNOWN",
  "RICK_CHAT_LIFECYCLE_API_VERSION",
  "RICK_CHAT_LIFECYCLE_BROWSER_EXPORTS",
  "activeReqStorageKey",
  "applyNewChatHttpOutcome",
  "applyVerifiedStatusObservation",
  "assertLifecycleCapabilities",
  "buildDetachedObservationFromActive",
  "classifyNewChatHttpOutcome",
  "clearActiveRequestObservation",
  "clearDetachedAfterProvenTerminalStatus",
  "countNonterminalDetached",
  "decideActiveResumeOnPageLoad",
  "decideAfterChatPost",
  "decideAfterStatusPayload",
  "decideDetachCapacityForNewChat",
  "decideDetachedObservationUi",
  "decideDetachedPageLoadResume",
  "decideNewChatClientGate",
  "decideOnPageLoadResume",
  "decideOnPollCeiling",
  "decideSendDuringNewChatTransition",
  "detachedObsStorageKey",
  "getDetachedObservation",
  "getObservationStorageScope",
  "inspectDetachedStorageHealth",
  "isActiveObservationStale",
  "isProvenTerminalState",
  "isValidClientRequestIdShape",
  "isValidRequestIdShape",
  "isValidStagingTokenShape",
  "isValidThreadIdShape",
  "loadActiveRequestStrict",
  "loadDetachedObservations",
  "loadDetachedObservationsStrict",
  "loadPersistedActiveRequest",
  "persistActiveRequest",
  "probeDetachedStorageWritable",
  "promoteCrossThreadActiveToDetached",
  "pruneTerminalDetachedObservations",
  "reconcileStagedTransitionsOnPageLoad",
  "setObservationStorageScope",
  "shouldDetachActiveRequestOnNewChat",
  "shouldObserveAfterTransportFailure",
  "stageDetachedObservationBeforeNewChat",
  "statusBelongsToActiveSend",
  "statusObservationUrl",
  "validateActiveRequestValue",
  "validateDetachedObservationList",
  "validateIncomingDetachedObservation",
  "verifyStatusObservationIdentity",
]);
const CHAT_ACTIVE_OBS_MALFORMED = "CHAT_ACTIVE_OBS_MALFORMED";
const CHAT_ACTIVE_OBS_STORAGE_FAILED = "CHAT_ACTIVE_OBS_STORAGE_FAILED";
const ACTIVE_HEALTH_EMPTY = "HEALTHY_EMPTY";
const ACTIVE_HEALTH_VALUE = "HEALTHY_VALUE";
const ACTIVE_HEALTH_MALFORMED = "MALFORMED";
const ACTIVE_HEALTH_UNAVAILABLE = "STORAGE_UNAVAILABLE";

/**
 * Typed pre-mutation rejections that guarantee the server did not archive/create.
 * Only these may roll back a staged transition journal.
 */
const NEW_CHAT_DEFINITE_REJECTION_CODES = Object.freeze([
  "CHAT_REQUEST_NOT_ACCEPTED_YET",
  "CHAT_STALE_THREAD",
  "ACTIVE_THREAD_CHANGED",
  "CHAT_EXPECTED_THREAD_REQUIRED",
  "CHAT_REQUEST_ID_INVALID",
  "CHAT_IDENTITY_TYPE_INVALID",
  "CHAT_COORDINATION_ID_INVALID",
  "CHAT_COORDINATION_ID_CONFLICT",
]);

/** Named ACTIVE clear reasons — generic null/{} wipe is forbidden. */
const ACTIVE_CLEAR_REASONS = Object.freeze([
  "PROVEN_TERMINAL",
  "DEFINITE_PRE_EXECUTION_REJECTION",
  "ACTIVE_TO_DETACHED_TRANSFER",
  "CROSS_THREAD_PROMOTE_TO_DETACHED",
  "NO_DETACH_NEEDED_AFTER_NEW_CHAT",
  "STALE_OBSERVATION_TIMEOUT",
]);

/** Exact allowed keys on persisted ACTIVE observation (Repair-9). */
const ACTIVE_OBS_ALLOWED_KEYS = Object.freeze([
  "clientRequestId",
  "requestId",
  "threadId",
  "state",
  "pollingStopped",
  "updatedAt",
]);

/** Identity shape guards — never silently String() arbitrary objects. */
const CLIENT_REQUEST_ID_SHAPE = /^[A-Za-z0-9._:-]{8,128}$/;
const THREAD_ID_SHAPE = /^[A-Za-z0-9._:-]{1,128}$/;
const STAGING_TOKEN_SHAPE = /^stg_[A-Za-z0-9._:-]{4,80}$/;
const REQUEST_ID_SHAPE = /^[A-Za-z0-9._:-]{4,128}$/;

/**
 * Module-private one-time transition auth (Repair-10 Class 1).
 * Only applyNewChatHttpOutcome may mint; commit/reconcile must consume.
 * key → { kind, clientRequestId, stagingToken }
 */
const _transitionAuthPending = new Map();

const TRANSITION_AUTH_KIND_COMMIT = "CONFIRMED_SUCCESS";
const TRANSITION_AUTH_KIND_RECONCILE = "DEFINITE_REJECTION";

function mintTransitionAuth(kind, clientRequestId, stagingToken) {
  const token =
    "tauth_" +
    Date.now().toString(36) +
    "_" +
    Math.random().toString(36).slice(2, 12);
  _transitionAuthPending.set(token, {
    kind,
    clientRequestId: clientRequestId == null ? null : clientRequestId,
    stagingToken: stagingToken == null ? null : stagingToken,
  });
  return token;
}

function consumeTransitionAuth(token, kind, clientRequestId, stagingToken) {
  if (typeof token !== "string" || !token) return false;
  const entry = _transitionAuthPending.get(token);
  if (!entry) return false;
  _transitionAuthPending.delete(token);
  const cid = clientRequestId == null ? null : clientRequestId;
  const st = stagingToken == null ? null : stagingToken;
  return (
    entry.kind === kind &&
    entry.clientRequestId === cid &&
    entry.stagingToken === st
  );
}

function isValidClientRequestIdShape(raw) {
  return typeof raw === "string" && CLIENT_REQUEST_ID_SHAPE.test(raw);
}
function isValidThreadIdShape(raw) {
  return typeof raw === "string" && THREAD_ID_SHAPE.test(raw);
}
function isValidStagingTokenShape(raw) {
  return typeof raw === "string" && STAGING_TOKEN_SHAPE.test(raw);
}
function isValidRequestIdShape(raw) {
  return raw == null || (typeof raw === "string" && REQUEST_ID_SHAPE.test(raw));
}

/**
 * @typedef {{
 *   clientRequestId: string,
 *   requestId?: string|null,
 *   threadId?: string|null,
 *   state?: string|null,
 *   pollingStopped?: boolean,
 *   updatedAt?: string
 * }} ActiveRequestState
 */
/** @typedef {{ clientRequestId: string, requestId?: string|null, threadId: string, state?: string|null, pollingStopped?: boolean, updatedAt?: string, staged?: boolean, stagingToken?: string|null }} DetachedObservation */

/**
 * Repair-9: validate ACTIVE observation as typed data (Roadmap #10 multi-thread).
 * threadId is required for durable ACTIVE observation provenance.
 */
function validateActiveRequestValue(state) {
  if (state == null || typeof state !== "object" || Array.isArray(state)) {
    return {
      ok: false,
      reason: "invalid_active_type",
      code: CHAT_ACTIVE_OBS_MALFORMED,
    };
  }
  const allowed = new Set(ACTIVE_OBS_ALLOWED_KEYS);
  for (const k of Object.keys(state)) {
    if (!allowed.has(k)) {
      return {
        ok: false,
        reason: "unknown_field",
        code: CHAT_ACTIVE_OBS_MALFORMED,
        field: k,
      };
    }
  }
  if (typeof state.clientRequestId !== "string") {
    return {
      ok: false,
      reason: "invalid_client_request_id_type",
      code: CHAT_ACTIVE_OBS_MALFORMED,
    };
  }
  if (!isValidClientRequestIdShape(state.clientRequestId)) {
    return {
      ok: false,
      reason: "invalid_client_request_id_shape",
      code: CHAT_ACTIVE_OBS_MALFORMED,
    };
  }
  if (typeof state.threadId !== "string" || !isValidThreadIdShape(state.threadId)) {
    return {
      ok: false,
      reason: "missing_or_invalid_thread_provenance",
      code: CHAT_ACTIVE_OBS_MALFORMED,
    };
  }
  if (
    Object.prototype.hasOwnProperty.call(state, "requestId") &&
    state.requestId != null &&
    (typeof state.requestId !== "string" || !REQUEST_ID_SHAPE.test(state.requestId))
  ) {
    return {
      ok: false,
      reason: "invalid_request_id",
      code: CHAT_ACTIVE_OBS_MALFORMED,
    };
  }
  if (
    Object.prototype.hasOwnProperty.call(state, "state") &&
    state.state != null &&
    typeof state.state !== "string"
  ) {
    return {
      ok: false,
      reason: "invalid_state_type",
      code: CHAT_ACTIVE_OBS_MALFORMED,
    };
  }
  if (
    Object.prototype.hasOwnProperty.call(state, "pollingStopped") &&
    state.pollingStopped != null &&
    typeof state.pollingStopped !== "boolean"
  ) {
    return {
      ok: false,
      reason: "invalid_pollingStopped_type",
      code: CHAT_ACTIVE_OBS_MALFORMED,
    };
  }
  if (
    Object.prototype.hasOwnProperty.call(state, "updatedAt") &&
    state.updatedAt != null &&
    typeof state.updatedAt !== "string"
  ) {
    return {
      ok: false,
      reason: "invalid_updatedAt_type",
      code: CHAT_ACTIVE_OBS_MALFORMED,
    };
  }
  return {
    ok: true,
    value: {
      clientRequestId: state.clientRequestId,
      requestId: state.requestId == null || state.requestId === ""
        ? null
        : state.requestId,
      threadId: state.threadId,
      state: state.state == null ? null : state.state,
      pollingStopped: state.pollingStopped === true,
      updatedAt: typeof state.updatedAt === "string" ? state.updatedAt : null,
    },
  };
}

/**
 * Strict ACTIVE store health — never collapse MALFORMED into EMPTY.
 * @returns {{
 *   health: string,
 *   ok: boolean,
 *   value?: ActiveRequestState|null,
 *   raw?: string|null,
 *   reason?: string,
 *   code?: string,
 * }}
 */
function loadActiveRequestStrict(storage) {
  if (!storage) {
    return {
      health: ACTIVE_HEALTH_UNAVAILABLE,
      ok: false,
      value: null,
      code: CHAT_ACTIVE_OBS_STORAGE_FAILED,
      reason: "no_storage",
    };
  }
  let raw;
  try {
    raw = storage.getItem(activeReqStorageKey());
  } catch {
    return {
      health: ACTIVE_HEALTH_UNAVAILABLE,
      ok: false,
      value: null,
      code: CHAT_ACTIVE_OBS_STORAGE_FAILED,
      reason: "read_failed",
    };
  }
  // Repair-10 Class 2: key present with raw "" is MALFORMED — only null/absent is EMPTY.
  if (raw == null) {
    return { health: ACTIVE_HEALTH_EMPTY, ok: true, value: null, raw: null };
  }
  if (raw === "") {
    return {
      health: ACTIVE_HEALTH_MALFORMED,
      ok: false,
      value: null,
      raw: "",
      reason: "empty_string_not_absent",
      code: CHAT_ACTIVE_OBS_MALFORMED,
    };
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {
      health: ACTIVE_HEALTH_MALFORMED,
      ok: false,
      value: null,
      raw,
      reason: "malformed_json",
      code: CHAT_ACTIVE_OBS_MALFORMED,
    };
  }
  if (parsed == null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {
      health: ACTIVE_HEALTH_MALFORMED,
      ok: false,
      value: null,
      raw,
      reason: "malformed_not_object",
      code: CHAT_ACTIVE_OBS_MALFORMED,
    };
  }
  const validated = validateActiveRequestValue(parsed);
  if (!validated.ok) {
    return {
      health: ACTIVE_HEALTH_MALFORMED,
      ok: false,
      value: null,
      raw,
      reason: validated.reason,
      code: validated.code,
      field: validated.field,
    };
  }
  return {
    health: ACTIVE_HEALTH_VALUE,
    ok: true,
    value: validated.value,
    raw,
  };
}

/**
 * Lenient loader for resume after known-good ACTIVE. Prefer loadActiveRequestStrict.
 * Malformed → null (legacy); callers doing safety decisions must use strict.
 */
function loadPersistedActiveRequest(storage) {
  const strict = loadActiveRequestStrict(storage);
  if (strict.health === ACTIVE_HEALTH_VALUE) return strict.value;
  return null;
}

/**
 * Write ACTIVE observation. Returns explicit result — never swallows quota.
 * Does NOT accept null/{} as clear (use clearActiveRequestObservation).
 * Enforces requestId monotonicity against existing HEALTHY_VALUE.
 *
 * @returns {{ ok: boolean, reason?: string, code?: string, preserved?: boolean }}
 */
function persistActiveRequest(storage, state) {
  if (!storage) {
    return {
      ok: false,
      reason: "no_storage",
      code: CHAT_ACTIVE_OBS_STORAGE_FAILED,
    };
  }
  if (state == null || (typeof state === "object" && !state.clientRequestId)) {
    return {
      ok: false,
      reason: "generic_clear_forbidden",
      code: CHAT_ACTIVE_OBS_MALFORMED,
      preserved: true,
    };
  }
  const incoming = validateActiveRequestValue(state);
  if (!incoming.ok) {
    return {
      ok: false,
      reason: incoming.reason,
      code: incoming.code,
      preserved: true,
      field: incoming.field,
    };
  }
  const existing = loadActiveRequestStrict(storage);
  if (existing.health === ACTIVE_HEALTH_MALFORMED) {
    return {
      ok: false,
      reason: "existing_active_malformed",
      code: CHAT_ACTIVE_OBS_MALFORMED,
      preserved: true,
    };
  }
  if (existing.health === ACTIVE_HEALTH_UNAVAILABLE) {
    return {
      ok: false,
      reason: existing.reason || "storage_unavailable",
      code: CHAT_ACTIVE_OBS_STORAGE_FAILED,
      preserved: true,
    };
  }
  let next = { ...incoming.value };
  if (existing.health === ACTIVE_HEALTH_VALUE && existing.value) {
    const prior = existing.value;
    // Same clientRequestId only — never silently replace another identity.
    if (prior.clientRequestId !== next.clientRequestId) {
      // A finished request must not block the next Send. RUNNING/QUEUED stays exclusive.
      if (!isProvenTerminalState(prior.state)) {
        return {
          ok: false,
          reason: "active_identity_replace_forbidden",
          code: CHAT_ACTIVE_OBS_MALFORMED,
          preserved: true,
        };
      }
    } else {
      if (prior.threadId !== next.threadId) {
        return {
          ok: false,
          reason: "active_thread_rebind_forbidden",
          code: CHAT_ACTIVE_OBS_MALFORMED,
          preserved: true,
        };
      }
      if (prior.requestId) {
        if (next.requestId && next.requestId !== prior.requestId) {
          return {
            ok: false,
            reason: "request_id_rebind_conflict",
            code: CHAT_ACTIVE_OBS_MALFORMED,
            preserved: true,
          };
        }
        if (!next.requestId) next.requestId = prior.requestId;
      }
    }
  }
  next.updatedAt = next.updatedAt || new Date().toISOString();
  try {
    storage.setItem(activeReqStorageKey(), JSON.stringify(next));
    return { ok: true, value: next };
  } catch {
    return {
      ok: false,
      reason: "quota",
      code: CHAT_ACTIVE_OBS_STORAGE_FAILED,
      preserved: true,
    };
  }
}

/**
 * Named ACTIVE clear — only with an allowed reason. Never generic wipe.
 * PROVEN_TERMINAL requires verified statusData against existing ACTIVE (Repair-10).
 * @returns {{ ok: boolean, reason?: string, code?: string, preserved?: boolean }}
 */
function clearActiveRequestObservation(storage, opts = {}) {
  const reason = opts.reason;
  if (!ACTIVE_CLEAR_REASONS.includes(reason)) {
    return {
      ok: false,
      reason: "clear_reason_required",
      code: CHAT_ACTIVE_OBS_MALFORMED,
      preserved: true,
    };
  }
  if (!storage) {
    return {
      ok: false,
      reason: "no_storage",
      code: CHAT_ACTIVE_OBS_STORAGE_FAILED,
    };
  }
  const existing = loadActiveRequestStrict(storage);
  if (existing.health === ACTIVE_HEALTH_MALFORMED) {
    // Corrupt ACTIVE stays, unless its own updatedAt is older than the request timeout.
    if (
      reason === "STALE_OBSERVATION_TIMEOUT" &&
      isActiveObservationStale(existing.raw, opts.nowMs, opts.timeoutMs)
    ) {
      try {
        storage.removeItem(activeReqStorageKey());
        return { ok: true, cleared: true, reason };
      } catch {
        return {
          ok: false,
          reason: "quota",
          code: CHAT_ACTIVE_OBS_STORAGE_FAILED,
          preserved: true,
        };
      }
    }
    return {
      ok: false,
      reason: "existing_active_malformed",
      code: CHAT_ACTIVE_OBS_MALFORMED,
      preserved: true,
    };
  }
  if (existing.health === ACTIVE_HEALTH_UNAVAILABLE) {
    return {
      ok: false,
      reason: existing.reason || "storage_unavailable",
      code: CHAT_ACTIVE_OBS_STORAGE_FAILED,
      preserved: true,
    };
  }
  if (existing.health === ACTIVE_HEALTH_EMPTY) {
    return { ok: true, cleared: false, alreadyEmpty: true };
  }
  // HEALTHY_VALUE — reason-specific proof.
  if (reason === "PROVEN_TERMINAL") {
    if (!opts.statusData || typeof opts.statusData !== "object") {
      return {
        ok: false,
        reason: "status_data_required",
        code: CHAT_ACTIVE_OBS_MALFORMED,
        preserved: true,
      };
    }
    const v = verifyStatusObservationIdentity(
      {
        clientRequestId: existing.value.clientRequestId,
        requestId: existing.value.requestId || null,
        threadId: existing.value.threadId,
      },
      opts.statusData,
    );
    const finishedSameRequest =
      opts.statusData.clientRequestId === existing.value.clientRequestId &&
      isProvenTerminalState(opts.statusData.state);
    // A completed/failed reply often omits threadId. That must still clear.
    // A mismatched threadId stays fail-closed.
    if (!v.ok && !(finishedSameRequest && v.reason === "missing_thread_id")) {
      return {
        ok: false,
        reason: v.reason || "status_identity_mismatch",
        code: v.code || CHAT_ACTIVE_OBS_MALFORMED,
        preserved: true,
      };
    }
    const terminalState = v.ok ? v.state : opts.statusData.state;
    if (!isProvenTerminalState(terminalState)) {
      return {
        ok: false,
        reason: "status_not_proven_terminal",
        code: CHAT_ACTIVE_OBS_MALFORMED,
        preserved: true,
      };
    }
  }
  if (
    reason === "STALE_OBSERVATION_TIMEOUT" &&
    !isActiveObservationStale(existing.value, opts.nowMs, opts.timeoutMs)
  ) {
    return {
      ok: false,
      reason: "not_stale",
      code: CHAT_ACTIVE_OBS_MALFORMED,
      preserved: true,
    };
  }
  try {
    storage.removeItem(activeReqStorageKey());
    return { ok: true, cleared: true, reason };
  } catch {
    if (reason === "PROVEN_TERMINAL" || reason === "DEFINITE_PRE_EXECUTION_REJECTION") {
      return {
        ok: true,
        cleared: false,
        memoryOnly: true,
        reason: "storage_unavailable_memory_fallback",
      };
    }
    return {
      ok: false,
      reason: "quota",
      code: CHAT_ACTIVE_OBS_STORAGE_FAILED,
      preserved: true,
    };
  }
}

/**
 * Legacy alias — requires explicit named reason (Repair-9 POST-04).
 * Prefer clearActiveRequestObservation. Bare clear without reason fails closed.
 * PROVEN_TERMINAL must pass statusData (Repair-10) — never bare reason.
 */
function clearPersistedActiveRequest(storage, opts = {}) {
  if (!opts || !opts.reason) {
    return {
      ok: false,
      reason: "clear_reason_required",
      code: CHAT_ACTIVE_OBS_MALFORMED,
      preserved: true,
    };
  }
  return clearActiveRequestObservation(storage, {
    reason: opts.reason,
    statusData: opts.statusData,
  });
}

function isProvenTerminalState(state) {
  return state === "COMPLETED" || state === "FAILED" || state === "TIMED_OUT";
}

/**
 * Age of a persisted ACTIVE observation. Accepts a value object or raw JSON.
 * Missing or unparseable updatedAt is not stale (evidence stays).
 */
function isActiveObservationStale(rawOrValue, nowMs, timeoutMs) {
  if (typeof nowMs !== "number" || typeof timeoutMs !== "number" || timeoutMs < 0) {
    return false;
  }
  let stamp = null;
  if (rawOrValue && typeof rawOrValue === "object" && typeof rawOrValue.updatedAt === "string") {
    stamp = rawOrValue.updatedAt;
  } else if (typeof rawOrValue === "string") {
    try {
      const parsed = JSON.parse(rawOrValue);
      if (parsed && typeof parsed.updatedAt === "string") stamp = parsed.updatedAt;
    } catch {
      stamp = null;
    }
  }
  if (!stamp) return false;
  const at = Date.parse(stamp);
  if (!Number.isFinite(at)) return false;
  return nowMs - at > timeoutMs;
}

/**
 * After POST initiation: should we observe (GET) rather than clear identity?
 * @param {{ err?: Error|null, res?: { status: number }|null, data?: object|null, postInitiated: boolean }} pack
 */
function shouldObserveAfterTransportFailure(pack) {
  if (!pack || !pack.postInitiated) return false;
  if (pack.err) return true;
  const res = pack.res;
  if (!res) return true;
  if (res.status >= 500) return true;
  if (res.status === 0) return true;
  const data = pack.data;
  if (
    !data &&
    res.status >= 200 &&
    res.status < 500 &&
    res.status !== 409 &&
    res.status !== 400 &&
    res.status !== 401 &&
    res.status !== 403
  ) {
    return true;
  }
  return false;
}

/**
 * Decide next client action after a POST /api/chat attempt settles.
 * Never mints a replacement clientRequestId.
 *
 * @returns {{
 *   action: 'poll_status'|'render_terminal'|'clear_rejected'|'observe_ambiguous',
 *   clientRequestId: string|null,
 *   requestKey: string|null,
 *   method: 'GET'|'NONE',
 *   clearIdentity: boolean,
 *   retainIdentity: boolean
 * }}
 */
function decideAfterChatPost(opts) {
  const {
    clientRequestId,
    err = null,
    res = null,
    data = null,
    postInitiated = true,
  } = opts || {};

  if (!postInitiated) {
    return {
      action: "clear_rejected",
      clientRequestId: null,
      requestKey: null,
      method: "NONE",
      clearIdentity: true,
      retainIdentity: false,
    };
  }

  if (res && (res.status === 409 || res.status === 400 || res.status === 401 || res.status === 403)) {
    const errCode =
      (data && (data.errorCode || data.error)) || null;
    const stale =
      errCode === "CHAT_STALE_THREAD" || errCode === "ACTIVE_THREAD_CHANGED";
    return {
      action: "clear_rejected",
      clientRequestId,
      requestKey: null,
      method: "NONE",
      clearIdentity: true,
      retainIdentity: false,
      // Stale-thread: typed non-execution — never blind retry / observe-as-RUNNING.
      autoRetry: false,
      mintReplacementId: false,
      staleThread: !!stale,
      errorCode: errCode,
    };
  }

  if (shouldObserveAfterTransportFailure({ err, res, data, postInitiated })) {
    return {
      action: "observe_ambiguous",
      clientRequestId,
      requestKey: clientRequestId,
      method: "GET",
      clearIdentity: false,
      retainIdentity: true,
    };
  }

  if (
    data &&
    (data.inProgress || data.state === "RUNNING" || data.state === "QUEUED")
  ) {
    const key = data.requestId || data.clientRequestId || clientRequestId;
    return {
      action: "poll_status",
      clientRequestId,
      requestKey: key,
      method: "GET",
      clearIdentity: false,
      retainIdentity: true,
    };
  }

  const state = data && data.state;
  if (state === "UNKNOWN" || (data && data.unknown)) {
    return {
      action: "render_terminal",
      clientRequestId,
      requestKey: (data && data.requestId) || clientRequestId,
      method: "NONE",
      clearIdentity: false,
      retainIdentity: true,
    };
  }

  if (isProvenTerminalState(state)) {
    return {
      action: "render_terminal",
      clientRequestId,
      requestKey: (data && data.requestId) || clientRequestId,
      method: "NONE",
      clearIdentity: true,
      retainIdentity: false,
    };
  }

  return {
    action: "render_terminal",
    clientRequestId,
    requestKey: (data && data.requestId) || clientRequestId,
    method: "NONE",
    clearIdentity: isProvenTerminalState(state),
    retainIdentity: !isProvenTerminalState(state),
  };
}

/**
 * On page load: resume observation of SAME id — never POST.
 * @param {ActiveRequestState|null} persisted
 */
function decideOnPageLoadResume(persisted) {
  if (!persisted || !persisted.clientRequestId) {
    return {
      action: "none",
      clientRequestId: null,
      requestKey: null,
      method: "NONE",
      post: false,
    };
  }
  const key = persisted.requestId || persisted.clientRequestId;
  if (persisted.state === "UNKNOWN" || persisted.pollingStopped) {
    return {
      action: "recheck_status",
      clientRequestId: persisted.clientRequestId,
      requestKey: key,
      method: "GET",
      post: false,
      retainIdentity: true,
    };
  }
  return {
    action: "resume_poll",
    clientRequestId: persisted.clientRequestId,
    requestKey: key,
    method: "GET",
    post: false,
    retainIdentity: true,
  };
}

/**
 * Poll ceiling: stop polling but keep identity (honest UNKNOWN).
 * @param {ActiveRequestState} active
 */
function decideOnPollCeiling(active) {
  return {
    action: "stop_poll_retain_identity",
    clientRequestId: active?.clientRequestId || null,
    requestId: active?.requestId || null,
    state: "UNKNOWN",
    pollingStopped: true,
    clearIdentity: false,
    autoRetry: false,
    mintReplacementId: false,
    method: "NONE",
  };
}

/**
 * After a status GET returns a terminal-ish payload.
 * Only COMPLETED/FAILED/TIMED_OUT may clear identity.
 * Unrecognized / future / missing states fail closed: retain identity, no retry.
 */
function decideAfterStatusPayload(data, activeClientRequestId) {
  if (!data) {
    return {
      action: "continue_poll",
      method: "GET",
      clearIdentity: false,
      retainIdentity: true,
      autoRetry: false,
      mintReplacementId: false,
      clientRequestId: activeClientRequestId,
    };
  }
  if (data.inProgress || data.state === "QUEUED" || data.state === "RUNNING") {
    return {
      action: "continue_poll",
      method: "GET",
      clearIdentity: false,
      retainIdentity: true,
      autoRetry: false,
      mintReplacementId: false,
      clientRequestId: data.clientRequestId || activeClientRequestId,
      requestId: data.requestId || null,
    };
  }
  if (data.state === "UNKNOWN" || data.unknown) {
    return {
      action: "render_unknown",
      method: "NONE",
      clearIdentity: false,
      retainIdentity: true,
      autoRetry: false,
      mintReplacementId: false,
      clientRequestId: data.clientRequestId || activeClientRequestId,
      requestId: data.requestId || null,
    };
  }
  if (isProvenTerminalState(data.state)) {
    return {
      action: "render_terminal_clear",
      method: "NONE",
      clearIdentity: true,
      retainIdentity: false,
      autoRetry: false,
      mintReplacementId: false,
      clientRequestId: data.clientRequestId || activeClientRequestId,
      requestId: data.requestId || null,
    };
  }
  // Fail closed: unrecognized / future / missing / malformed state — retain identity.
  return {
    action: "render_unrecognized_retain",
    method: "NONE",
    clearIdentity: false,
    retainIdentity: true,
    autoRetry: false,
    mintReplacementId: false,
    clientRequestId: data.clientRequestId || activeClientRequestId,
    requestId: data.requestId || null,
    state: data.state ?? null,
  };
}

/** Status observation URL for a request key (requestId or clientRequestId). */
function statusObservationUrl(requestKey) {
  // Repair-12: primitive string only — never String(object/array).
  if (typeof requestKey !== "string" || !requestKey) return null;
  return "/api/chat/request/" + encodeURIComponent(requestKey);
}

/**
 * New Chat client gate — chat transport inFlight must NOT block New Chat.
 * Only a second simultaneous New Chat is blocked via newChatInFlight.
 * @param {{ newChatInFlight?: boolean, chatInFlight?: boolean }} opts
 */
function decideNewChatClientGate(opts = {}) {
  if (opts.newChatInFlight) {
    return {
      allow: false,
      reason: "new_chat_in_flight",
      ignoreChatInFlight: true,
      post: false,
    };
  }
  // Repair-10 Class 2: malformed/unavailable ACTIVE must not collapse to allow.
  if (opts.storage) {
    const activeStrict = loadActiveRequestStrict(opts.storage);
    if (activeStrict.health === ACTIVE_HEALTH_MALFORMED) {
      return {
        allow: false,
        reason: "active_store_malformed",
        code: CHAT_ACTIVE_OBS_MALFORMED,
        ignoreChatInFlight: true,
        post: false,
        needsDetach: true,
      };
    }
    if (activeStrict.health === ACTIVE_HEALTH_UNAVAILABLE) {
      return {
        allow: false,
        reason: "active_store_unavailable",
        code: CHAT_ACTIVE_OBS_STORAGE_FAILED,
        ignoreChatInFlight: true,
        post: false,
        needsDetach: true,
      };
    }
  }
  // Repair-6: unresolved staged journal blocks another New Chat POST.
  if (opts.storage) {
    const health = loadDetachedObservationsStrict(opts.storage);
    if (!health.ok) {
      return {
        allow: false,
        reason: "detached_store_corrupt",
        code: health.code || CHAT_DETACHED_OBS_MALFORMED,
        ignoreChatInFlight: true,
        post: false,
      };
    }
    const unresolved = health.list.filter((o) => o.staged === true);
    if (unresolved.length) {
      return {
        allow: false,
        reason: "unresolved_transition_journal",
        code: CHAT_NEW_CHAT_TRANSITION_UNRESOLVED,
        ignoreChatInFlight: true,
        post: false,
        journals: unresolved,
        message:
          "CHAT_NEW_CHAT_TRANSITION_UNRESOLVED — prior New Chat outcome unknown. Refresh to reconcile before starting another.",
      };
    }
  }
  return {
    allow: true,
    reason: null,
    ignoreChatInFlight: true,
    post: true,
    // Explicit: opts.chatInFlight is intentionally ignored.
    chatInFlightIgnored: !!opts.chatInFlight,
  };
}

/**
 * Nonterminal active identity must be detached on New Chat (not discarded).
 * @param {ActiveRequestState|null|undefined} active
 */
function shouldDetachActiveRequestOnNewChat(active) {
  if (!active || !active.clientRequestId) return false;
  if (isProvenTerminalState(active.state)) return false;
  return true;
}

/**
 * @param {ActiveRequestState} active
 * @param {string} threadId
 * @returns {DetachedObservation|null}
 */
function buildDetachedObservationFromActive(active, threadId) {
  if (
    !active ||
    !isValidClientRequestIdShape(active.clientRequestId) ||
    !isValidThreadIdShape(threadId)
  ) {
    return null;
  }
  return {
    clientRequestId: active.clientRequestId,
    requestId: isValidRequestIdShape(active.requestId)
      ? active.requestId || null
      : null,
    threadId,
    state: typeof active.state === "string" ? active.state : null,
    pollingStopped: !!active.pollingStopped,
    updatedAt: active.updatedAt || new Date().toISOString(),
  };
}

/**
 * Exact allowed keys on a persisted detached observation (Repair-7).
 * Unknown own-keys fail closed — never silently strip corruption.
 */
const DETACHED_OBS_ALLOWED_KEYS = Object.freeze([
  "clientRequestId",
  "requestId",
  "threadId",
  "state",
  "pollingStopped",
  "updatedAt",
  "staged",
  "stagingToken",
]);

/**
 * Lenient load for resume/poll after a known-good store.
 * Prefer inspectDetachedStorageHealth / loadDetachedObservationsStrict when a
 * nonterminal active request needs safe detachment (Repair-4 TOCTOU).
 * @param {Storage|null|undefined} storage
 * @returns {DetachedObservation[]}
 */
function loadDetachedObservations(storage) {
  const strict = loadDetachedObservationsStrict(storage);
  if (!strict.ok) return [];
  return strict.list;
}

/**
 * Pure canonical validator for a detached observation list (Repair-7).
 * stagingToken is legal IFF staged===true AND valid clientRequestId AND
 * valid threadId AND valid stagingToken. Never silently filter pending-suspect
 * or token-only rows.
 *
 * @param {unknown} parsed
 * @returns {{
 *   ok: boolean,
 *   list: DetachedObservation[],
 *   reason?: string,
 *   code?: string,
 *   field?: string,
 * }}
 */
function validateDetachedObservationList(parsed) {
  if (!Array.isArray(parsed)) {
    return {
      ok: false,
      list: [],
      reason: "malformed_not_array",
      code: CHAT_DETACHED_OBS_MALFORMED,
    };
  }
  const allowed = new Set(DETACHED_OBS_ALLOWED_KEYS);
  const list = [];
  /** @type {Map<string, DetachedObservation>} */
  const byClientId = new Map();
  /** @type {Map<string, string>} */
  const requestIdToClient = new Map();
  /** @type {Map<string, string>} */
  const stagingTokenToClient = new Map();

  for (const o of parsed) {
    if (o == null) {
      return {
        ok: false,
        list: [],
        reason: "invalid_null_entry",
        code: CHAT_DETACHED_OBS_MALFORMED,
      };
    }
    if (typeof o !== "object" || Array.isArray(o)) {
      return {
        ok: false,
        list: [],
        reason: "invalid_entry_type",
        code: CHAT_DETACHED_OBS_MALFORMED,
      };
    }
    const keys = Object.keys(o);
    for (const k of keys) {
      if (!allowed.has(k)) {
        return {
          ok: false,
          list: [],
          reason: "unknown_field",
          code: CHAT_DETACHED_OBS_MALFORMED,
          field: k,
        };
      }
    }
    if (keys.length === 0) {
      return {
        ok: false,
        list: [],
        reason: "invalid_empty_entry",
        code: CHAT_DETACHED_OBS_MALFORMED,
      };
    }

    const hasStagingTokenField =
      Object.prototype.hasOwnProperty.call(o, "stagingToken") &&
      o.stagingToken != null &&
      o.stagingToken !== "";

    // Include stagingToken + partial fields in pending/identity-suspect detection.
    const hasIdentityBits =
      !!o.clientRequestId ||
      !!o.requestId ||
      !!o.state ||
      !!o.threadId ||
      o.staged === true ||
      hasStagingTokenField ||
      (Object.prototype.hasOwnProperty.call(o, "pollingStopped") &&
        o.pollingStopped != null) ||
      (Object.prototype.hasOwnProperty.call(o, "updatedAt") &&
        o.updatedAt != null);

    if (!hasIdentityBits) {
      return {
        ok: false,
        list: [],
        reason: "corrupt_pending_suspect",
        code: CHAT_DETACHED_OBS_MALFORMED,
      };
    }

    // stagingToken legal IFF complete staged journal identity.
    if (hasStagingTokenField) {
      if (o.staged !== true) {
        return {
          ok: false,
          list: [],
          reason: "staging_token_without_valid_journal",
          code: CHAT_DETACHED_OBS_MALFORMED,
        };
      }
      if (!o.clientRequestId) {
        return {
          ok: false,
          list: [],
          reason: "staging_token_missing_client_request_id",
          code: CHAT_DETACHED_OBS_MALFORMED,
        };
      }
      if (!o.threadId) {
        return {
          ok: false,
          list: [],
          reason: "staging_token_missing_thread_id",
          code: CHAT_DETACHED_OBS_MALFORMED,
        };
      }
    }

    if (!o.clientRequestId || !o.threadId) {
      // Could represent pending work — never silently filter to [].
      return {
        ok: false,
        list: [],
        reason: "corrupt_pending_suspect",
        code: CHAT_DETACHED_OBS_MALFORMED,
      };
    }

    if (
      Object.prototype.hasOwnProperty.call(o, "staged") &&
      o.staged != null &&
      typeof o.staged !== "boolean"
    ) {
      return {
        ok: false,
        list: [],
        reason: "invalid_staged_type",
        code: CHAT_DETACHED_OBS_MALFORMED,
      };
    }

    const staged = o.staged === true;

    if (staged && !isValidClientRequestIdShape(o.clientRequestId)) {
      return {
        ok: false,
        list: [],
        reason: "staged_missing_client_request_id",
        code: CHAT_DETACHED_OBS_MALFORMED,
      };
    }
    if (staged && !isValidThreadIdShape(o.threadId)) {
      return {
        ok: false,
        list: [],
        reason: "staged_missing_thread_id",
        code: CHAT_DETACHED_OBS_MALFORMED,
      };
    }
    if (!isValidClientRequestIdShape(o.clientRequestId)) {
      return {
        ok: false,
        list: [],
        reason: "invalid_client_request_id_shape",
        code: CHAT_DETACHED_OBS_MALFORMED,
      };
    }
    if (!isValidThreadIdShape(o.threadId)) {
      return {
        ok: false,
        list: [],
        reason: "invalid_thread_id_shape",
        code: CHAT_DETACHED_OBS_MALFORMED,
      };
    }

    const stagingToken = hasStagingTokenField ? o.stagingToken : null;
    if (staged && !isValidStagingTokenShape(stagingToken)) {
      return {
        ok: false,
        list: [],
        reason: "staged_missing_token",
        code: CHAT_DETACHED_OBS_MALFORMED,
      };
    }
    // staged=false + any non-null/non-empty stagingToken already rejected above.

    if (!isValidRequestIdShape(o.requestId ?? null)) {
      return {
        ok: false,
        list: [],
        reason: "invalid_request_id_shape",
        code: CHAT_DETACHED_OBS_MALFORMED,
      };
    }
    if (o.state != null && typeof o.state !== "string") {
      return {
        ok: false,
        list: [],
        reason: "invalid_state_type",
        code: CHAT_DETACHED_OBS_MALFORMED,
      };
    }
    if (
      Object.prototype.hasOwnProperty.call(o, "pollingStopped") &&
      o.pollingStopped != null &&
      typeof o.pollingStopped !== "boolean"
    ) {
      return {
        ok: false,
        list: [],
        reason: "invalid_pollingStopped_type",
        code: CHAT_DETACHED_OBS_MALFORMED,
      };
    }
    if (
      Object.prototype.hasOwnProperty.call(o, "updatedAt") &&
      o.updatedAt != null &&
      typeof o.updatedAt !== "string"
    ) {
      return {
        ok: false,
        list: [],
        reason: "invalid_updatedAt_type",
        code: CHAT_DETACHED_OBS_MALFORMED,
      };
    }

    const entry = {
      clientRequestId: o.clientRequestId,
      requestId: o.requestId ? o.requestId : null,
      threadId: o.threadId,
      state: typeof o.state === "string" ? o.state : null,
      pollingStopped: o.pollingStopped === true,
      updatedAt: typeof o.updatedAt === "string" ? o.updatedAt : null,
      staged,
      stagingToken: staged && isValidStagingTokenShape(stagingToken)
        ? stagingToken
        : null,
    };

    if (entry.stagingToken) {
      const tokOwner = stagingTokenToClient.get(entry.stagingToken);
      if (tokOwner && tokOwner !== entry.clientRequestId) {
        return {
          ok: false,
          list: [],
          reason: "conflicting_staging_tokens",
          code: CHAT_DETACHED_OBS_MALFORMED,
        };
      }
      stagingTokenToClient.set(entry.stagingToken, entry.clientRequestId);
    }

    const prior = byClientId.get(entry.clientRequestId);
    if (prior) {
      if (prior.threadId !== entry.threadId) {
        return {
          ok: false,
          list: [],
          reason: "duplicate_client_id_different_thread",
          code: CHAT_DETACHED_OBS_MALFORMED,
        };
      }
      if (
        prior.staged &&
        entry.staged &&
        prior.stagingToken &&
        entry.stagingToken &&
        prior.stagingToken !== entry.stagingToken
      ) {
        return {
          ok: false,
          list: [],
          reason: "conflicting_staging_tokens",
          code: CHAT_DETACHED_OBS_MALFORMED,
        };
      }
      if (
        prior.requestId &&
        entry.requestId &&
        prior.requestId !== entry.requestId
      ) {
        return {
          ok: false,
          list: [],
          reason: "duplicate_client_id_conflicting_request",
          code: CHAT_DETACHED_OBS_MALFORMED,
        };
      }
      // Exact canonical duplicate of same identity — reject.
      if (
        prior.threadId === entry.threadId &&
        (prior.requestId || null) === (entry.requestId || null) &&
        !!prior.staged === !!entry.staged &&
        (prior.stagingToken || null) === (entry.stagingToken || null) &&
        (prior.state || null) === (entry.state || null)
      ) {
        return {
          ok: false,
          list: [],
          reason: "duplicate_client_id_same_thread",
          code: CHAT_DETACHED_OBS_MALFORMED,
        };
      }
      return {
        ok: false,
        list: [],
        reason: "duplicate_client_id_ambiguous",
        code: CHAT_DETACHED_OBS_MALFORMED,
      };
    }
    if (entry.requestId) {
      const bound = requestIdToClient.get(entry.requestId);
      if (bound && bound !== entry.clientRequestId) {
        return {
          ok: false,
          list: [],
          reason: "duplicate_request_id_conflict",
          code: CHAT_DETACHED_OBS_MALFORMED,
        };
      }
      requestIdToClient.set(entry.requestId, entry.clientRequestId);
    }
    byClientId.set(entry.clientRequestId, entry);
    list.push(entry);
  }
  return { ok: true, list };
}

/**
 * Strict parse of detached observation storage.
 * Malformed JSON / non-array / pending-suspect / identity conflicts → fail closed.
 * Never silently normalize ambiguous clientRequestId→thread relationships.
 * @param {Storage|null|undefined} storage
 * @returns {{
 *   ok: boolean,
 *   list: DetachedObservation[],
 *   reason?: string,
 *   code?: string,
 *   empty?: boolean,
 *   raw?: string|null,
 * }}
 */
function loadDetachedObservationsStrict(storage) {
  if (!storage) {
    return {
      ok: false,
      list: [],
      reason: "no_storage",
      code: CHAT_DETACHED_OBS_STORAGE_FAILED,
    };
  }
  let raw;
  try {
    raw = storage.getItem(detachedObsStorageKey());
  } catch {
    return {
      ok: false,
      list: [],
      reason: "read_failed",
      code: CHAT_DETACHED_OBS_STORAGE_FAILED,
    };
  }
  if (raw == null) {
    return { ok: true, list: [], empty: true, raw: null };
  }
  // Repair-10 Class 2: key present with raw "" is MALFORMED — not healthy empty list.
  if (raw === "") {
    return {
      ok: false,
      list: [],
      reason: "empty_string_not_absent",
      code: CHAT_DETACHED_OBS_MALFORMED,
      raw: "",
    };
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {
      ok: false,
      list: [],
      reason: "malformed_json",
      code: CHAT_DETACHED_OBS_MALFORMED,
      raw,
    };
  }
  const validated = validateDetachedObservationList(parsed);
  if (!validated.ok) {
    return { ...validated, raw };
  }
  return { ok: true, list: validated.list, raw };
}

/**
 * @param {Storage|null|undefined} storage
 */
function inspectDetachedStorageHealth(storage) {
  return loadDetachedObservationsStrict(storage);
}

/**
 * PRIVATE — write only after BOTH existing store and proposed list validated.
 * Not exported. Production/browser global must not expose a raw destructive writer.
 * @param {Storage} storage
 * @param {DetachedObservation[]} validatedList
 * @returns {{ ok: boolean, reason?: string, code?: string }}
 */
function writeValidatedDetachedStateInternal(storage, validatedList) {
  try {
    if (!validatedList || validatedList.length === 0) {
      storage.removeItem(detachedObsStorageKey());
      return { ok: true };
    }
    storage.setItem(detachedObsStorageKey(), JSON.stringify(validatedList));
    return { ok: true };
  } catch {
    return {
      ok: false,
      reason: "quota",
      code: CHAT_DETACHED_OBS_STORAGE_FAILED,
    };
  }
}

/**
 * Safe persistence boundary (Repair-7/8).
 * Validates EXISTING durable store AND PROPOSED replacement before any mutate.
 * Proposed MUST be an Array — null/undefined/object/string are typed failures
 * (intentional clear requires explicit []).
 * Enforces HARD nonterminal capacity DETACHED_OBS_MAX.
 *
 * @param {Storage|null|undefined} storage
 * @param {DetachedObservation[]} list
 * @returns {{ ok: boolean, reason?: string, code?: string, preserved?: boolean }}
 */
/**
 * Internal persist. Public export never sets allowClearStagedJournal.
 * Typed transition paths (CASE1 rollback / DEFINITE_REJECTION) may clear an
 * empty list that removes only staged journals after they already validated
 * exact journal identity.
 */
function persistDetachedObservationsInternal(storage, list, opts = {}) {
  if (!storage) {
    return {
      ok: false,
      reason: "no_storage",
      code: CHAT_DETACHED_OBS_STORAGE_FAILED,
    };
  }
  const existing = loadDetachedObservationsStrict(storage);
  if (!existing.ok) {
    return {
      ok: false,
      reason: existing.reason || "existing_store_malformed",
      code: existing.code || CHAT_DETACHED_OBS_MALFORMED,
      preserved: true,
    };
  }
  if (!Array.isArray(list)) {
    return {
      ok: false,
      reason: "proposed_not_array",
      code: CHAT_DETACHED_OBS_MALFORMED,
      preserved: true,
    };
  }
  const validated = validateDetachedObservationList(list);
  if (!validated.ok) {
    return {
      ok: false,
      reason: validated.reason || "proposed_list_invalid",
      code: validated.code || CHAT_DETACHED_OBS_MALFORMED,
      preserved: true,
    };
  }
  // Refuse dropping live nonterminal / staged journals via any public persist
  // replacement (empty OR non-empty subset). Typed transitions only may drop
  // staged journals via allowClearStagedJournal (CASE1 / DEFINITE_REJECTION).
  const proposedById = new Map();
  for (const o of validated.list) {
    if (o && o.clientRequestId) proposedById.set(o.clientRequestId, o);
  }
  for (const o of existing.list) {
    if (!o || !o.clientRequestId) continue;
    const proposed = proposedById.get(o.clientRequestId);
    if (!proposed) {
      if (o.staged === true) {
        if (!opts.allowClearStagedJournal) {
          return {
            ok: false,
            reason: "refuse_drop_staged_journal",
            code: CHAT_DETACHED_OBS_MALFORMED,
            preserved: true,
          };
        }
        continue;
      }
      if (!isProvenTerminalState(o.state)) {
        return {
          ok: false,
          reason: "refuse_drop_nonterminal",
          code: CHAT_DETACHED_OBS_MALFORMED,
          preserved: true,
        };
      }
      continue;
    }
    // Repair-10 Class 1: retained nonterminal/staged identity is immutable via
    // public persist — refuse thread rebind, requestId A→B, or terminalize.
    if (o.staged === true || !isProvenTerminalState(o.state)) {
      if (proposed.threadId !== o.threadId) {
        return {
          ok: false,
          reason: "refuse_rebind_thread_id",
          code: CHAT_DETACHED_OBS_MALFORMED,
          preserved: true,
        };
      }
      if (
        o.requestId &&
        proposed.requestId &&
        proposed.requestId !== o.requestId
      ) {
        return {
          ok: false,
          reason: "refuse_rebind_request_id",
          code: CHAT_DETACHED_OBS_MALFORMED,
          preserved: true,
        };
      }
      if (
        !isProvenTerminalState(o.state) &&
        isProvenTerminalState(proposed.state) &&
        !opts.allowVerifiedTerminal
      ) {
        return {
          ok: false,
          reason: "refuse_terminalize_without_verified_status",
          code: CHAT_DETACHED_OBS_MALFORMED,
          preserved: true,
        };
      }
    }
  }
  if (countNonterminalDetached(validated.list) > DETACHED_OBS_MAX) {
    return {
      ok: false,
      reason: "capacity_full",
      code: CHAT_DETACHED_OBS_CAPACITY_FULL,
      preserved: true,
      nonterminalCount: countNonterminalDetached(validated.list),
      max: DETACHED_OBS_MAX,
    };
  }
  const written = writeValidatedDetachedStateInternal(storage, validated.list);
  if (!written.ok) {
    return {
      ok: false,
      reason: written.reason || "write_failed",
      code: written.code || CHAT_DETACHED_OBS_STORAGE_FAILED,
      preserved: true,
    };
  }
  return { ok: true };
}

function persistDetachedObservations(storage, list) {
  return persistDetachedObservationsInternal(storage, list, {});
}

/** @param {DetachedObservation[]} list */
function countNonterminalDetached(list) {
  if (!Array.isArray(list)) return 0;
  // Staged journals always count (even if request state became terminal).
  return list.filter(
    (o) => o && (o.staged === true || !isProvenTerminalState(o.state)),
  ).length;
}

/**
 * Remove proven-terminal detached rows only. Never drops pending/UNKNOWN/staged.
 * Malformed store: no-op (do not overwrite as []).
 * @param {Storage|null|undefined} storage
 * @returns {DetachedObservation[]}
 */
function pruneTerminalDetachedObservations(storage) {
  const health = loadDetachedObservationsStrict(storage);
  if (!health.ok) return [];
  const list = health.list;
  // Staged transition journals are never pruned by terminal state alone (U8).
  const kept = list.filter(
    (o) => o.staged === true || !isProvenTerminalState(o.state),
  );
  if (kept.length !== list.length) {
    const persisted = persistDetachedObservations(storage, kept);
    if (!persisted.ok) return list;
  }
  return kept;
}

/**
 * Probe that detached observation storage can accept a write.
 * @param {Storage|null|undefined} storage
 */
function probeDetachedStorageWritable(storage) {
  if (!storage) return false;
  const probeKey = detachedObsStorageKey() + ".probe";
  try {
    storage.setItem(probeKey, "1");
    storage.removeItem(probeKey);
    return true;
  } catch {
    return false;
  }
}

/**
 * Decide whether New Chat may proceed when an active nonterminal may need detach.
 * Fail closed BEFORE /api/chat/new when capacity is full, storage unusable,
 * or detached store is malformed (Repair-4).
 *
 * @param {{
 *   storage?: Storage|null,
 *   active?: ActiveRequestState|null,
 * }} opts
 */
function decideDetachCapacityForNewChat(opts = {}) {
  const storage = opts.storage;
  // Repair-10 Class 2: malformed/unavailable ACTIVE refuses New Chat; never
  // collapses to needsDetach=false.
  if (storage) {
    const activeStrict = loadActiveRequestStrict(storage);
    if (activeStrict.health === ACTIVE_HEALTH_MALFORMED) {
      return {
        allow: false,
        needsDetach: true,
        reason: "active_store_malformed",
        code: CHAT_ACTIVE_OBS_MALFORMED,
        nonterminalCount: 0,
      };
    }
    if (activeStrict.health === ACTIVE_HEALTH_UNAVAILABLE) {
      return {
        allow: false,
        needsDetach: true,
        reason: "active_store_unavailable",
        code: CHAT_ACTIVE_OBS_STORAGE_FAILED,
        nonterminalCount: 0,
      };
    }
  }
  const active = opts.active || null;
  const needsDetach = shouldDetachActiveRequestOnNewChat(active);
  if (!needsDetach) {
    const health = loadDetachedObservationsStrict(storage);
    return {
      allow: true,
      needsDetach: false,
      nonterminalCount: health.ok
        ? countNonterminalDetached(health.list)
        : 0,
    };
  }
  if (!storage) {
    return {
      allow: false,
      needsDetach: true,
      reason: "storage_unavailable",
      code: CHAT_DETACHED_OBS_STORAGE_FAILED,
      nonterminalCount: 0,
    };
  }
  const health = loadDetachedObservationsStrict(storage);
  if (!health.ok) {
    return {
      allow: false,
      needsDetach: true,
      reason: health.reason || "malformed",
      code: health.code || CHAT_DETACHED_OBS_MALFORMED,
      nonterminalCount: 0,
    };
  }
  // Soft probe alone is insufficient (Repair-4 TOCTOU) — staging does real write.
  const pruned = pruneTerminalDetachedObservations(storage);
  const nonterminalCount = countNonterminalDetached(pruned);
  const already = pruned.some(
    (o) =>
      typeof active.clientRequestId === "string" &&
      o.clientRequestId === active.clientRequestId,
  );
  if (already) {
    return {
      allow: true,
      needsDetach: true,
      alreadyDetached: true,
      nonterminalCount,
    };
  }
  if (nonterminalCount >= DETACHED_OBS_MAX) {
    return {
      allow: false,
      needsDetach: true,
      reason: "capacity_full",
      code: CHAT_DETACHED_OBS_CAPACITY_FULL,
      nonterminalCount,
      max: DETACHED_OBS_MAX,
    };
  }
  return {
    allow: true,
    needsDetach: true,
    nonterminalCount,
    max: DETACHED_OBS_MAX,
  };
}

function mintStagingToken() {
  return (
    "stg_" +
    Date.now().toString(36) +
    "_" +
    Math.random().toString(36).slice(2, 10)
  );
}

/**
 * Repair-4: persist the ACTUAL detached observation candidate BEFORE
 * /api/chat/new mutates server state. Read-after-write verified.
 * Does NOT clear active-send identity.
 *
 * @param {Storage|null|undefined} storage
 * @param {{
 *   active?: ActiveRequestState|null,
 *   displayedThreadId?: string|null,
 * }} opts
 */
function stageDetachedObservationBeforeNewChat(storage, opts = {}) {
  const active = opts.active || null;
  const displayedThreadId =
    opts.displayedThreadId != null && isValidThreadIdShape(opts.displayedThreadId)
      ? opts.displayedThreadId
      : null;
  if (!shouldDetachActiveRequestOnNewChat(active)) {
    return { ok: true, needsDetach: false, staged: null, stagingToken: null };
  }
  if (!displayedThreadId) {
    return {
      ok: false,
      needsDetach: true,
      code: CHAT_DETACHED_OBS_STORAGE_FAILED,
      reason: "missing_displayed_thread",
    };
  }
  if (!isValidClientRequestIdShape(active.clientRequestId)) {
    return {
      ok: false,
      needsDetach: true,
      code: CHAT_DETACHED_OBS_STORAGE_FAILED,
      reason: "invalid_active_client_request_id",
    };
  }
  // Repair-6: unresolved journal is IMMUTABLE — never mint T2 over T1.
  const priorHealth = loadDetachedObservationsStrict(storage);
  if (!priorHealth.ok) {
    return {
      ok: false,
      needsDetach: true,
      code: priorHealth.code || CHAT_DETACHED_OBS_MALFORMED,
      reason: priorHealth.reason || "strict_load_failed",
    };
  }
  const existingJournal = priorHealth.list.find(
    (o) =>
      o.staged === true &&
      o.clientRequestId === active.clientRequestId &&
      isValidStagingTokenShape(o.stagingToken),
  );
  if (existingJournal) {
    return {
      ok: false,
      needsDetach: true,
      code: CHAT_NEW_CHAT_TRANSITION_UNRESOLVED,
      reason: "unresolved_transition_journal",
      existingJournal,
      stagingToken: existingJournal.stagingToken,
      // Idempotent recognition of the same journal — not a replacement.
      sameJournal: existingJournal.threadId === displayedThreadId,
    };
  }
  // Any other unresolved staged journal also blocks a second New Chat.
  const anyUnresolved = priorHealth.list.filter((o) => o.staged === true);
  if (anyUnresolved.length) {
    return {
      ok: false,
      needsDetach: true,
      code: CHAT_NEW_CHAT_TRANSITION_UNRESOLVED,
      reason: "unresolved_transition_journal_other",
      existingJournal: anyUnresolved[0],
      stagingToken: anyUnresolved[0].stagingToken,
    };
  }
  const cap = decideDetachCapacityForNewChat({ storage, active });
  if (!cap.allow) {
    return {
      ok: false,
      needsDetach: true,
      code: cap.code,
      reason: cap.reason,
    };
  }
  const candidate = buildDetachedObservationFromActive(active, displayedThreadId);
  if (!candidate) {
    return {
      ok: false,
      needsDetach: true,
      code: CHAT_DETACHED_OBS_STORAGE_FAILED,
      reason: "build_failed",
    };
  }
  const stagingToken = mintStagingToken();
  const stagedObs = {
    ...candidate,
    staged: true,
    stagingToken,
    updatedAt: new Date().toISOString(),
  };
  const up = upsertDetachedObservation(storage, stagedObs, {
    allowStageJournal: true,
  });
  if (!up.ok) {
    return {
      ok: false,
      needsDetach: true,
      code: up.code || CHAT_DETACHED_OBS_STORAGE_FAILED,
      reason: up.reason || "upsert_failed",
    };
  }
  // Read-after-write exact identity/thread binding.
  const verify = loadDetachedObservationsStrict(storage);
  if (!verify.ok) {
    return {
      ok: false,
      needsDetach: true,
      code: verify.code || CHAT_DETACHED_OBS_MALFORMED,
      reason: "verify_load_failed",
    };
  }
  const found = verify.list.find(
    (o) => o.clientRequestId === stagedObs.clientRequestId,
  );
  if (
    !found ||
    found.threadId !== displayedThreadId ||
    found.stagingToken !== stagingToken ||
    !found.staged
  ) {
    return {
      ok: false,
      needsDetach: true,
      code: CHAT_DETACHED_OBS_STORAGE_FAILED,
      reason: "read_after_write_mismatch",
    };
  }
  if (countNonterminalDetached(verify.list) > DETACHED_OBS_MAX) {
    return {
      ok: false,
      needsDetach: true,
      code: CHAT_DETACHED_OBS_CAPACITY_FULL,
      reason: "capacity_after_stage",
    };
  }
  return {
    ok: true,
    needsDetach: true,
    staged: found,
    stagingToken,
  };
}

/**
 * On successful New Chat: finalize staged observation (clear staged flag),
 * clear ACTIVE send identity. Does not invent a second detached entry.
 * Requires one-time transitionAuth minted by applyNewChatHttpOutcome (Repair-10).
 *
 * @param {Storage|null|undefined} storage
 * @param {{
 *   active?: ActiveRequestState|null,
 *   archivedThreadId?: string|null,
 *   stagingToken?: string|null,
 *   createdThreadId?: string|null,
 *   transitionAuth?: string|null,
 * }} pack
 */
function commitStagedDetachedOnNewChatSuccess(storage, pack = {}) {
  const active = pack.active || null;
  const archivedThreadId =
    pack.archivedThreadId != null && isValidThreadIdShape(pack.archivedThreadId)
      ? pack.archivedThreadId
      : null;
  const stagingToken = pack.stagingToken == null ? null : pack.stagingToken;
  const authClientRequestId =
    active && active.clientRequestId != null ? active.clientRequestId : null;
  if (
    !consumeTransitionAuth(
      pack.transitionAuth,
      TRANSITION_AUTH_KIND_COMMIT,
      authClientRequestId,
      stagingToken,
    )
  ) {
    return {
      ok: false,
      code: CHAT_DETACHED_OBS_MALFORMED,
      reason: "transition_auth_required",
      activeCleared: false,
    };
  }
  if (!shouldDetachActiveRequestOnNewChat(active)) {
    const cleared = clearActiveRequestObservation(storage, {
      reason: "NO_DETACH_NEEDED_AFTER_NEW_CHAT",
    });
    return {
      ok: !!cleared.ok,
      detached: null,
      activeCleared: !!cleared.ok,
      reason: cleared.ok ? undefined : cleared.reason,
      code: cleared.ok ? undefined : cleared.code,
    };
  }
  // Repair-9: CONFIRMED_SUCCESS requires exact non-null stagingToken.
  if (!isValidStagingTokenShape(stagingToken)) {
    return {
      ok: false,
      code: CHAT_DETACHED_OBS_MALFORMED,
      reason: "staging_token_required",
      activeCleared: false,
    };
  }
  if (!isValidClientRequestIdShape(active.clientRequestId)) {
    return {
      ok: false,
      code: CHAT_DETACHED_OBS_MALFORMED,
      reason: "invalid_active_client_request_id",
      activeCleared: false,
    };
  }
  if (!archivedThreadId) {
    return {
      ok: false,
      code: CHAT_DETACHED_OBS_MALFORMED,
      reason: "archived_thread_required",
      activeCleared: false,
    };
  }
  const health = loadDetachedObservationsStrict(storage);
  if (!health.ok) {
    return {
      ok: false,
      code: health.code,
      reason: health.reason,
      activeCleared: false,
    };
  }
  const id = active.clientRequestId;
  const journal = health.list.find(
    (o) =>
      o.clientRequestId === id &&
      o.staged === true &&
      o.stagingToken === stagingToken &&
      o.threadId === archivedThreadId,
  );
  if (!journal) {
    return {
      ok: false,
      code: CHAT_DETACHED_OBS_STORAGE_FAILED,
      reason: "exact_staged_journal_required",
      activeCleared: false,
    };
  }
  const list = health.list.map((o) => {
    if (
      o.clientRequestId !== id ||
      o.stagingToken !== stagingToken ||
      o.staged !== true
    ) {
      return o;
    }
    return {
      ...o,
      staged: false,
      stagingToken: null,
      threadId: archivedThreadId,
      state: o.state || active.state || "RUNNING",
      updatedAt: new Date().toISOString(),
    };
  });
  const persisted = persistDetachedObservations(storage, list);
  if (!persisted.ok) {
    return {
      ok: false,
      code: persisted.code || CHAT_DETACHED_OBS_STORAGE_FAILED,
      reason: persisted.reason,
      activeCleared: false,
    };
  }
  const cleared = clearActiveRequestObservation(storage, {
    reason: "ACTIVE_TO_DETACHED_TRANSFER",
  });
  // Repair-10 Class 3: never ok:true with activeCleared:false after detach promote.
  if (!cleared.ok) {
    return {
      ok: false,
      partial: true,
      detached: list.find((o) => o.clientRequestId === id) || null,
      activeCleared: false,
      code: cleared.code || CHAT_ACTIVE_OBS_STORAGE_FAILED,
      reason: cleared.reason || "active_clear_failed",
      createdThreadId:
        pack.createdThreadId != null && isValidThreadIdShape(pack.createdThreadId)
          ? pack.createdThreadId
          : null,
      archivedThreadId,
    };
  }
  return {
    ok: true,
    detached: list.find((o) => o.clientRequestId === id) || null,
    activeCleared: true,
    createdThreadId:
      pack.createdThreadId != null && isValidThreadIdShape(pack.createdThreadId)
        ? pack.createdThreadId
        : null,
    archivedThreadId,
  };
}

/**
 * Classify New Chat HTTP/transport outcome for staged-journal safety.
 * TRANSPORT FAILURE != SERVER ROLLBACK.
 *
 * @param {{
 *   err?: Error|null,
 *   res?: { status?: number, ok?: boolean }|null,
 *   data?: object|null,
 *   jsonParseFailed?: boolean,
 * }} pack
 * @returns {{
 *   outcome: string,
 *   mayRollbackStage: boolean,
 *   errorCode?: string|null,
 * }}
 */
function classifyNewChatHttpOutcome(pack = {}) {
  if (pack.err) {
    return {
      outcome: NEW_CHAT_OUTCOME_UNKNOWN,
      mayRollbackStage: false,
      errorCode: null,
      reason: "transport_error",
    };
  }
  const res = pack.res;
  if (!res) {
    return {
      outcome: NEW_CHAT_OUTCOME_UNKNOWN,
      mayRollbackStage: false,
      errorCode: null,
      reason: "missing_response",
    };
  }
  if (pack.jsonParseFailed || (pack.data == null && res.status === 200)) {
    return {
      outcome: NEW_CHAT_OUTCOME_UNKNOWN,
      mayRollbackStage: false,
      errorCode: null,
      reason: "undecodable_body",
    };
  }
  const data = pack.data;
  const code =
    (data && (data.errorCode || data.error || data.code)) || null;
  if (
    data &&
    typeof code === "string" &&
    NEW_CHAT_DEFINITE_REJECTION_CODES.includes(code)
  ) {
    // Typed pre-mutation rejection — server guarantees no archive/create.
    return {
      outcome: NEW_CHAT_OUTCOME_DEFINITE_REJECTION,
      mayRollbackStage: true,
      errorCode: code,
      retriable: !!data.retriable,
    };
  }
  if (res.status === 200 && data && data.ok === true && !data.noop) {
    return {
      outcome: NEW_CHAT_OUTCOME_CONFIRMED_SUCCESS,
      mayRollbackStage: false,
      errorCode: null,
      archivedThreadId: data.archivedThreadId || null,
      createdThreadId: data.createdThreadId || data.threadId || null,
    };
  }
  if (res.status === 200 && data && data.ok === true && data.noop) {
    // Noop is a definite non-mutation success — stage may roll back.
    return {
      outcome: NEW_CHAT_OUTCOME_DEFINITE_REJECTION,
      mayRollbackStage: true,
      errorCode: null,
      reason: "noop_no_mutation",
      noop: true,
    };
  }
  // 4xx/5xx without a known definite-rejection code → UNKNOWN (may have mutated).
  return {
    outcome: NEW_CHAT_OUTCOME_UNKNOWN,
    mayRollbackStage: false,
    errorCode: typeof code === "string" ? code : null,
    reason: "unproven_mutation_outcome",
    status: res.status,
  };
}

/**
 * High-level New Chat outcome applicator (Repair-9/10).
 * Classifies the HTTP/transport outcome then mints one-time transitionAuth
 * before commit/reconcile. Prefer this over calling commit/reconcile directly.
 *
 * @param {Storage|null|undefined} storage
 * @param {{
 *   err?: Error|null,
 *   res?: { status?: number, ok?: boolean }|null,
 *   data?: object|null,
 *   jsonParseFailed?: boolean,
 *   clientRequestId?: string|null,
 *   stagingToken?: string|null,
 *   active?: ActiveRequestState|null,
 * }} pack
 */
function applyNewChatHttpOutcome(storage, pack = {}) {
  const classified = classifyNewChatHttpOutcome(pack);
  const clientRequestId =
    pack.clientRequestId != null
      ? pack.clientRequestId
      : pack.active && pack.active.clientRequestId != null
        ? pack.active.clientRequestId
        : null;
  const stagingToken = pack.stagingToken == null ? null : pack.stagingToken;
  if (classified.outcome === NEW_CHAT_OUTCOME_DEFINITE_REJECTION) {
    const transitionAuth = mintTransitionAuth(
      TRANSITION_AUTH_KIND_RECONCILE,
      clientRequestId,
      stagingToken,
    );
    const r = reconcileStagedDetachedOnNewChatFailure(storage, {
      clientRequestId,
      stagingToken,
      outcome: classified.outcome,
      transitionAuth,
    });
    return { ...r, outcome: classified.outcome, classified };
  }
  if (classified.outcome === NEW_CHAT_OUTCOME_CONFIRMED_SUCCESS) {
    const commitClientRequestId =
      pack.active && pack.active.clientRequestId != null
        ? pack.active.clientRequestId
        : null;
    const transitionAuth = mintTransitionAuth(
      TRANSITION_AUTH_KIND_COMMIT,
      commitClientRequestId,
      stagingToken,
    );
    const c = commitStagedDetachedOnNewChatSuccess(storage, {
      active: pack.active,
      archivedThreadId:
        classified.archivedThreadId || pack.data?.archivedThreadId || null,
      stagingToken,
      createdThreadId:
        classified.createdThreadId ||
        pack.data?.createdThreadId ||
        pack.data?.threadId ||
        null,
      transitionAuth,
    });
    return { ...c, outcome: classified.outcome, classified };
  }
  // UNKNOWN — retain journal; never delete.
  return {
    ok: true,
    removed: false,
    retained: true,
    outcome: classified.outcome,
    classified,
    reason: "unknown_outcome_retain_stage",
  };
}

/**
 * On DEFINITE New Chat rejection only: remove THIS transition's staged entry.
 * UNKNOWN outcomes MUST NOT call this.
 * Never delete a previously existing non-staged detached observation.
 * Caller must pass classified `outcome` — no definiteRejection boolean.
 * Requires one-time transitionAuth minted by applyNewChatHttpOutcome (Repair-10).
 *
 * @param {Storage|null|undefined} storage
 * @param {{
 *   clientRequestId?: string|null,
 *   stagingToken?: string|null,
 *   outcome?: string|null,
 *   transitionAuth?: string|null,
 * }} opts
 */
function reconcileStagedDetachedOnNewChatFailure(storage, opts = {}) {
  // Repair-9: NO caller-controlled definiteRejection boolean.
  // Only a classified DEFINITE_REJECTION outcome may authorize rollback.
  const id = opts.clientRequestId == null ? null : opts.clientRequestId;
  const stagingToken = opts.stagingToken == null ? null : opts.stagingToken;
  const definite = opts.outcome === NEW_CHAT_OUTCOME_DEFINITE_REJECTION;
  if (!definite) {
    return {
      ok: true,
      removed: false,
      retained: true,
      reason: "unknown_outcome_retain_stage",
      list: null,
    };
  }
  if (
    !consumeTransitionAuth(
      opts.transitionAuth,
      TRANSITION_AUTH_KIND_RECONCILE,
      id,
      stagingToken,
    )
  ) {
    return {
      ok: false,
      removed: false,
      retained: true,
      code: CHAT_DETACHED_OBS_MALFORMED,
      reason: "transition_auth_required",
    };
  }
  if (
    typeof id !== "string" ||
    !isValidClientRequestIdShape(id) ||
    !isValidStagingTokenShape(stagingToken)
  ) {
    const health = loadDetachedObservationsStrict(storage);
    return {
      ok: false,
      removed: false,
      list: health.ok ? health.list : [],
      code: CHAT_DETACHED_OBS_MALFORMED,
      reason: "exact_journal_identity_required",
    };
  }
  const health = loadDetachedObservationsStrict(storage);
  if (!health.ok) {
    // Do not overwrite malformed store as [].
    return { ok: false, removed: false, code: health.code, reason: health.reason };
  }
  const next = health.list.filter(
    (o) =>
      !(
        o.clientRequestId === id &&
        o.staged === true &&
        o.stagingToken === stagingToken
      ),
  );
  const removed = next.length !== health.list.length;
  if (removed) {
    const persisted = persistDetachedObservationsInternal(storage, next, {
      allowClearStagedJournal: true,
    });
    if (!persisted.ok) {
      return {
        ok: false,
        removed: false,
        code: persisted.code || CHAT_DETACHED_OBS_STORAGE_FAILED,
        reason: persisted.reason,
      };
    }
  }
  return { ok: true, removed, list: next };
}

/**
 * Page-load / restart reconciliation for staged New Chat transition journals.
 *
 * Three-way (Repair-6):
 * 1. KNOWN SAME — currentActive == staged A → CASE 1 rollback
 * 2. KNOWN DIFFERENT — currentActive known && != A → CASE 2 detached
 * 3. ACTIVE UNKNOWN — current active cannot be established → retain stage;
 *    no CASE1/CASE2 invented; suppress potentially cross-thread active resume
 *
 * Malformed detached store → failClosed; never invent [] / resume ACTIVE.
 *
 * @param {Storage|null|undefined} storage
 * @param {{ currentActiveThreadId?: string|null }} opts
 */
function reconcileStagedTransitionsOnPageLoad(storage, opts = {}) {
  const currentRaw = opts.currentActiveThreadId;
  const currentKnown =
    currentRaw != null && isValidThreadIdShape(currentRaw);
  const currentActive = currentKnown ? currentRaw : null;
  const health = loadDetachedObservationsStrict(storage);
  // Repair-10 Class 2: ACTIVE MALFORMED/UNAVAILABLE → fail closed; preserve
  // detached raw/journal; do NOT mutate journal.
  const activeStrict = loadActiveRequestStrict(storage);
  if (
    activeStrict.health === ACTIVE_HEALTH_MALFORMED ||
    activeStrict.health === ACTIVE_HEALTH_UNAVAILABLE
  ) {
    return {
      ok: false,
      failClosed: true,
      suppressActiveResume: true,
      preserveDetachedRaw: true,
      preserveActiveRaw: activeStrict.health === ACTIVE_HEALTH_MALFORMED,
      code:
        activeStrict.health === ACTIVE_HEALTH_MALFORMED
          ? CHAT_ACTIVE_OBS_MALFORMED
          : CHAT_ACTIVE_OBS_STORAGE_FAILED,
      reason:
        activeStrict.health === ACTIVE_HEALTH_MALFORMED
          ? "active_store_malformed"
          : "active_store_unavailable",
      actions: [
        {
          case: "INTEGRITY_FAIL",
          action: "fail_closed_no_resume",
          resumeActive: false,
          resumeDetached: false,
        },
      ],
      suppressActiveClientRequestIds: [],
    };
  }
  const active =
    activeStrict.health === ACTIVE_HEALTH_VALUE ? activeStrict.value : null;
  if (!health.ok) {
    const suppress = [];
    if (active && active.clientRequestId) {
      suppress.push(active.clientRequestId);
    }
    return {
      ok: false,
      failClosed: true,
      suppressActiveResume: true,
      code: health.code,
      reason: health.reason,
      actions: [
        {
          case: "INTEGRITY_FAIL",
          action: "fail_closed_no_resume",
          resumeActive: false,
          resumeDetached: false,
        },
      ],
      suppressActiveClientRequestIds: suppress,
    };
  }
  const actions = [];
  const suppressActiveClientRequestIds = [];
  let list = health.list.slice();
  let mutated = false;
  let activeUnknown = false;

  for (const obs of health.list) {
    if (!obs || !obs.staged || !obs.stagingToken) continue;
    const stagedThread = obs.threadId;
    if (!currentKnown) {
      // CASE ACTIVE_UNKNOWN — do not invent DIFFERENT.
      activeUnknown = true;
      suppressActiveClientRequestIds.push(obs.clientRequestId);
      actions.push({
        case: PAGE_LOAD_ACTIVE_UNKNOWN,
        action: "retain_stage_active_unknown",
        clientRequestId: obs.clientRequestId,
        threadId: stagedThread,
        resumeActive: false,
        resumeDetached: false,
      });
      continue;
    }
    if (stagedThread === currentActive) {
      // CASE 1: New Chat did not archive A (or never committed).
      list = list.filter(
        (o) =>
          !(
            o.clientRequestId === obs.clientRequestId &&
            o.staged === true &&
            o.stagingToken === obs.stagingToken
          ),
      );
      mutated = true;
      actions.push({
        case: 1,
        action: "rollback_stage_keep_active",
        clientRequestId: obs.clientRequestId,
        threadId: stagedThread,
        resumeActive: true,
        resumeDetached: false,
      });
    } else {
      // CASE 2: ACTIVE moved away from A — RA belongs to A as detached.
      list = list.map((o) => {
        if (o.clientRequestId !== obs.clientRequestId) return o;
        if (o.stagingToken !== obs.stagingToken) return o;
        return {
          ...o,
          staged: false,
          stagingToken: null,
          updatedAt: new Date().toISOString(),
        };
      });
      mutated = true;
      suppressActiveClientRequestIds.push(obs.clientRequestId);
      actions.push({
        case: 2,
        action: "promote_staged_to_detached",
        clientRequestId: obs.clientRequestId,
        threadId: stagedThread,
        resumeActive: false,
        resumeDetached: true,
        appendBubbleToActive: false,
      });
    }
  }

  if (mutated) {
    // CASE1 may clear the last staged journal via empty list — typed only.
    const persisted = persistDetachedObservationsInternal(storage, list, {
      allowClearStagedJournal: true,
    });
    if (!persisted.ok) {
      return {
        ok: false,
        failClosed: true,
        suppressActiveResume: true,
        code: persisted.code || CHAT_DETACHED_OBS_STORAGE_FAILED,
        reason: persisted.reason,
        actions,
        suppressActiveClientRequestIds,
        retainedStagedProtective: true,
      };
    }
  }

  if (
    active &&
    active.clientRequestId &&
    typeof active.clientRequestId === "string" &&
    suppressActiveClientRequestIds.includes(active.clientRequestId)
  ) {
    // Repair-11: consume ACTIVE clear result — detached promote success +
    // ACTIVE clear failure must NOT report ok:true.
    const cleared = clearActiveRequestObservation(storage, {
      reason: "ACTIVE_TO_DETACHED_TRANSFER",
    });
    if (!cleared.ok) {
      return {
        ok: false,
        partial: true,
        activeCleared: false,
        retainActive: true,
        suppressActiveResume: true,
        code: cleared.code || CHAT_ACTIVE_OBS_STORAGE_FAILED,
        reason: cleared.reason || "active_clear_failed_after_detached_promote",
        actions,
        suppressActiveClientRequestIds,
        list,
      };
    }
  }

  return {
    ok: true,
    actions,
    suppressActiveClientRequestIds,
    suppressActiveResume: activeUnknown || false,
    activeUnknown,
    activeCleared: true,
    list,
  };
}

/**
 * Page-load decision for ACTIVE send observation resume.
 * Fail closed when detached integrity is broken or thread provenance mismatches.
 *
 * @param {{
 *   storage?: Storage|null,
 *   currentActiveThreadId?: string|null,
 *   persisted?: ActiveRequestState|null,
 * }} opts
 */
function decideActiveResumeOnPageLoad(opts = {}) {
  const storage = opts.storage;
  const activeStrict =
    opts.persisted != null
      ? {
          health: ACTIVE_HEALTH_VALUE,
          ok: true,
          value: opts.persisted,
        }
      : loadActiveRequestStrict(storage);
  if (activeStrict.health === ACTIVE_HEALTH_MALFORMED) {
    return {
      action: "fail_closed",
      resumeActive: false,
      appendBubbleToActive: false,
      post: false,
      reason: "active_store_malformed",
      code: CHAT_ACTIVE_OBS_MALFORMED,
      preserveActiveRaw: true,
    };
  }
  if (activeStrict.health === ACTIVE_HEALTH_UNAVAILABLE) {
    return {
      action: "fail_closed",
      resumeActive: false,
      appendBubbleToActive: false,
      post: false,
      reason: "active_store_unavailable",
      code: CHAT_ACTIVE_OBS_STORAGE_FAILED,
    };
  }
  const persisted = activeStrict.value;
  const currentKnown =
    opts.currentActiveThreadId != null &&
    isValidThreadIdShape(opts.currentActiveThreadId);
  const currentActive = currentKnown ? opts.currentActiveThreadId : null;

  const health = loadDetachedObservationsStrict(storage);
  if (!health.ok) {
    return {
      action: "fail_closed",
      resumeActive: false,
      appendBubbleToActive: false,
      post: false,
      reason: "detached_store_corrupt",
      code: health.code || CHAT_DETACHED_OBS_MALFORMED,
    };
  }
  if (!persisted || !persisted.clientRequestId) {
    return { action: "none", resumeActive: false, post: false };
  }
  if (!currentKnown) {
    return {
      action: "fail_closed",
      resumeActive: false,
      appendBubbleToActive: false,
      post: false,
      reason: "active_thread_unknown",
      code: PAGE_LOAD_ACTIVE_UNKNOWN,
    };
  }
  // Repair-8: resume only with proven same-thread provenance.
  // Missing/invalid persisted.threadId is NOT permission to resume on current.
  if (!isValidThreadIdShape(persisted.threadId)) {
    return {
      action: "fail_closed",
      resumeActive: false,
      appendBubbleToActive: false,
      post: false,
      reason: "active_thread_provenance_missing",
      code: PAGE_LOAD_ACTIVE_UNKNOWN,
      message:
        "ACTIVE request thread provenance cannot be established — not resuming into current conversation.",
      preservedClientRequestId: persisted.clientRequestId,
    };
  }
  if (persisted.threadId !== currentActive) {
    return {
      action: "suppress_cross_thread",
      resumeActive: false,
      appendBubbleToActive: false,
      post: false,
      reason: "active_thread_mismatch",
      persistedThreadId: persisted.threadId,
      currentActiveThreadId: currentActive,
    };
  }
  const staged = health.list.find(
    (o) =>
      o.staged &&
      o.clientRequestId === persisted.clientRequestId &&
      o.threadId !== currentActive,
  );
  if (staged) {
    return {
      action: "suppress_cross_thread",
      resumeActive: false,
      appendBubbleToActive: false,
      post: false,
      reason: "staged_journal_other_thread",
    };
  }
  return {
    action: "allow",
    resumeActive: true,
    appendBubbleToActive: true,
    post: false,
    clientRequestId: persisted.clientRequestId,
  };
}

/**
 * Send gate while New Chat transition is in flight.
 * Blocks NEW submissions; does not abort existing RA / chatInFlight.
 *
 * @param {{ newChatInFlight?: boolean, chatInFlight?: boolean }} opts
 */
function decideSendDuringNewChatTransition(opts = {}) {
  if (opts.newChatInFlight) {
    return {
      allow: false,
      reason: "new_chat_in_flight",
      post: false,
      mintClientRequestId: false,
      queueMessage: false,
      autoReplay: false,
      message:
        "New Chat is switching conversations; send after it finishes.",
      // Existing RUNNING RA must remain RUNNING / inFlight untouched.
      abortExistingRequest: false,
      modifyChatInFlight: false,
    };
  }
  return {
    allow: true,
    reason: null,
    post: true,
    mintClientRequestId: true,
    queueMessage: false,
    autoReplay: false,
    abortExistingRequest: false,
    modifyChatInFlight: false,
  };
}

/**
 * Validate an INCOMING detached observation as typed data (Repair-8).
 * Never silently String() arbitrary objects into identity fields.
 * Uses the same allowed-key / shape contract as validateDetachedObservationList.
 *
 * @param {unknown} obs
 * @returns {{
 *   ok: boolean,
 *   value?: DetachedObservation,
 *   reason?: string,
 *   code?: string,
 *   field?: string,
 * }}
 */
function validateIncomingDetachedObservation(obs) {
  if (obs == null || typeof obs !== "object" || Array.isArray(obs)) {
    return {
      ok: false,
      reason: "invalid_obs_type",
      code: CHAT_DETACHED_OBS_MALFORMED,
    };
  }
  const allowed = new Set(DETACHED_OBS_ALLOWED_KEYS);
  for (const k of Object.keys(obs)) {
    if (!allowed.has(k)) {
      return {
        ok: false,
        reason: "unknown_field",
        code: CHAT_DETACHED_OBS_MALFORMED,
        field: k,
      };
    }
  }
  // Build a one-element list for the canonical list validator — but only after
  // proving identity fields are already strings (no object.toString coercion).
  if (typeof obs.clientRequestId !== "string") {
    return {
      ok: false,
      reason: "invalid_client_request_id_type",
      code: CHAT_DETACHED_OBS_MALFORMED,
    };
  }
  if (typeof obs.threadId !== "string") {
    return {
      ok: false,
      reason: "invalid_thread_id_type",
      code: CHAT_DETACHED_OBS_MALFORMED,
    };
  }
  if (
    Object.prototype.hasOwnProperty.call(obs, "requestId") &&
    obs.requestId != null &&
    typeof obs.requestId !== "string"
  ) {
    return {
      ok: false,
      reason: "invalid_request_id_type",
      code: CHAT_DETACHED_OBS_MALFORMED,
    };
  }
  if (
    Object.prototype.hasOwnProperty.call(obs, "state") &&
    obs.state != null &&
    typeof obs.state !== "string"
  ) {
    return {
      ok: false,
      reason: "invalid_state_type",
      code: CHAT_DETACHED_OBS_MALFORMED,
    };
  }
  if (
    Object.prototype.hasOwnProperty.call(obs, "stagingToken") &&
    obs.stagingToken != null &&
    obs.stagingToken !== "" &&
    typeof obs.stagingToken !== "string"
  ) {
    return {
      ok: false,
      reason: "invalid_staging_token_type",
      code: CHAT_DETACHED_OBS_MALFORMED,
    };
  }
  if (
    Object.prototype.hasOwnProperty.call(obs, "staged") &&
    obs.staged != null &&
    typeof obs.staged !== "boolean"
  ) {
    return {
      ok: false,
      reason: "invalid_staged_type",
      code: CHAT_DETACHED_OBS_MALFORMED,
    };
  }
  if (
    Object.prototype.hasOwnProperty.call(obs, "pollingStopped") &&
    obs.pollingStopped != null &&
    typeof obs.pollingStopped !== "boolean"
  ) {
    return {
      ok: false,
      reason: "invalid_pollingStopped_type",
      code: CHAT_DETACHED_OBS_MALFORMED,
    };
  }
  if (
    Object.prototype.hasOwnProperty.call(obs, "updatedAt") &&
    obs.updatedAt != null &&
    typeof obs.updatedAt !== "string"
  ) {
    return {
      ok: false,
      reason: "invalid_updatedAt_type",
      code: CHAT_DETACHED_OBS_MALFORMED,
    };
  }

  const candidate = {
    clientRequestId: obs.clientRequestId,
    requestId:
      obs.requestId == null || obs.requestId === "" ? null : obs.requestId,
    threadId: obs.threadId,
    state: obs.state == null ? null : obs.state,
    pollingStopped: obs.pollingStopped === true,
    updatedAt: typeof obs.updatedAt === "string" ? obs.updatedAt : null,
    staged: obs.staged === true,
    stagingToken:
      obs.stagingToken == null || obs.stagingToken === ""
        ? null
        : obs.stagingToken,
  };
  const validated = validateDetachedObservationList([candidate]);
  if (!validated.ok) {
    return {
      ok: false,
      reason: validated.reason,
      code: validated.code || CHAT_DETACHED_OBS_MALFORMED,
      field: validated.field,
    };
  }
  return { ok: true, value: validated.list[0] };
}

/**
 * Upsert by clientRequestId. HARD bound: never exceeds DETACHED_OBS_MAX
 * nonterminal rows. Never silently evicts RUNNING/QUEUED/UNKNOWN/unrecognized.
 * Proven terminals are pruned first. New pending insert at capacity → fail closed.
 * Incoming identities must already be typed strings — no String() coercion.
 *
 * Repair-10: staged journal introduction requires opts.allowStageJournal;
 * nonterminal→terminal requires opts.allowVerifiedTerminal.
 *
 * @param {Storage|null|undefined} storage
 * @param {DetachedObservation} obs
 * @param {{ allowStageJournal?: boolean, allowVerifiedTerminal?: boolean }} [opts]
 * @returns {{ ok: boolean, list: DetachedObservation[], code?: string, reason?: string }}
 */
function upsertDetachedObservation(storage, obs, opts = {}) {
  const incoming = validateIncomingDetachedObservation(obs);
  if (!incoming.ok) {
    return {
      ok: false,
      list: [],
      code: incoming.code || "INVALID_OBS",
      reason: incoming.reason || "missing_identity",
      field: incoming.field,
    };
  }
  // Strict health when writing — never treat malformed as empty healthy store.
  const healthBefore = loadDetachedObservationsStrict(storage);
  if (!healthBefore.ok) {
    return {
      ok: false,
      list: [],
      code: healthBefore.code || CHAT_DETACHED_OBS_STORAGE_FAILED,
      reason: healthBefore.reason || "strict_load_failed",
    };
  }
  pruneTerminalDetachedObservations(storage);
  const health = loadDetachedObservationsStrict(storage);
  if (!health.ok) {
    return {
      ok: false,
      list: [],
      code: health.code || CHAT_DETACHED_OBS_MALFORMED,
      reason: health.reason,
    };
  }
  const list = health.list.slice();
  const next = {
    ...incoming.value,
    updatedAt: incoming.value.updatedAt || new Date().toISOString(),
  };
  const id = next.clientRequestId;
  const idx = list.findIndex((o) => o.clientRequestId === id);
  const existing = idx >= 0 ? list[idx] : null;

  // Repair-10: refuse introducing staged journal unless stage API authorized.
  const introducingStage =
    (next.staged === true ||
      (next.stagingToken != null && next.stagingToken !== "")) &&
    !(existing && existing.staged === true);
  if (introducingStage && opts.allowStageJournal !== true) {
    return {
      ok: false,
      list,
      code: CHAT_DETACHED_OBS_MALFORMED,
      reason: "stage_journal_requires_stage_api",
    };
  }

  if (existing) {
    // Same request — never change thread binding.
    next.threadId = existing.threadId;
    // Repair-9: requestId monotonic — NULL→KNOWN once; A→A ok; A→null preserve; A→B fail.
    if (existing.requestId) {
      if (next.requestId && next.requestId !== existing.requestId) {
        return {
          ok: false,
          list,
          code: CHAT_DETACHED_OBS_MALFORMED,
          reason: "request_id_rebind_conflict",
        };
      }
      if (!next.requestId) next.requestId = existing.requestId;
    }
    // Repair-10: refuse nonterminal → proven terminal unless verified-status path.
    if (
      !isProvenTerminalState(existing.state) &&
      isProvenTerminalState(next.state) &&
      opts.allowVerifiedTerminal !== true
    ) {
      return {
        ok: false,
        list,
        code: CHAT_DETACHED_OBS_MALFORMED,
        reason: "terminalize_requires_verified_status",
      };
    }
    // Repair-6: unresolved journal immutable — never replace stagingToken.
    if (
      existing.staged &&
      existing.stagingToken &&
      next.staged &&
      next.stagingToken &&
      next.stagingToken !== existing.stagingToken
    ) {
      return {
        ok: false,
        list,
        code: CHAT_NEW_CHAT_TRANSITION_UNRESOLVED,
        reason: "journal_immutable_token_replace",
      };
    }
    if (existing.staged && existing.stagingToken && !next.staged) {
      // Ordinary upsert must not silently clear staged journal.
      // commitStaged… / reconcile page-load update via direct map+persist.
      next.staged = true;
      next.stagingToken = existing.stagingToken;
    }
    list[idx] = next;
  } else {
    const pendingCount = countNonterminalDetached(list);
    const incomingTerminal =
      isProvenTerminalState(next.state) && !next.staged;
    if (!incomingTerminal && pendingCount >= DETACHED_OBS_MAX) {
      return {
        ok: false,
        list,
        code: CHAT_DETACHED_OBS_CAPACITY_FULL,
        reason: "capacity_full",
      };
    }
    list.push(next);
  }
  // Drop residual terminals only — never staged journals.
  const trimmed = list.filter(
    (o) =>
      o.staged === true ||
      !isProvenTerminalState(o.state) ||
      o.clientRequestId === id,
  );
  // Hard invariant: nonterminal length never exceeds MAX after success.
  if (countNonterminalDetached(trimmed) > DETACHED_OBS_MAX) {
    return {
      ok: false,
      list: loadDetachedObservations(storage),
      code: CHAT_DETACHED_OBS_CAPACITY_FULL,
      reason: "capacity_invariant",
    };
  }
  const persisted = persistDetachedObservationsInternal(storage, trimmed, {
    allowVerifiedTerminal: opts.allowVerifiedTerminal === true,
  });
  if (!persisted.ok) {
    return {
      ok: false,
      list: loadDetachedObservations(storage),
      code: persisted.code || CHAT_DETACHED_OBS_STORAGE_FAILED,
      reason: persisted.reason || "persist_failed",
    };
  }
  return { ok: true, list: trimmed };
}

/**
 * Exact-id removal of a proven-terminal NON-STAGED observation (Repair-8).
 * Invariants encoded in the primitive itself:
 * - staged=true → NEVER generic-remove
 * - nonterminal (RUNNING/QUEUED/UNKNOWN/unrecognized) → NEVER remove
 * - only staged=false AND isProvenTerminalState(state) → removable
 * No caller-controlled allowStagedRemoval / requireProvenTerminal escape.
 * Staged journal deletion is ONLY via reconcileStagedDetachedOnNewChatFailure
 * (DEFINITE_REJECTION + exact id + exact stagingToken).
 *
 * @param {Storage|null|undefined} storage
 * @param {string} clientRequestId
 * @returns {{ ok: boolean, list: DetachedObservation[], removed?: boolean, code?: string, reason?: string }}
 */
function removeDetachedObservation(storage, clientRequestId) {
  if (typeof clientRequestId !== "string" || !clientRequestId) {
    return {
      ok: false,
      list: [],
      removed: false,
      reason: "missing_id",
      code: CHAT_DETACHED_OBS_MALFORMED,
    };
  }
  if (!isValidClientRequestIdShape(clientRequestId)) {
    return {
      ok: false,
      list: [],
      removed: false,
      reason: "invalid_client_request_id_shape",
      code: CHAT_DETACHED_OBS_MALFORMED,
    };
  }
  const health = loadDetachedObservationsStrict(storage);
  if (!health.ok) {
    return {
      ok: false,
      list: [],
      removed: false,
      code: health.code || CHAT_DETACHED_OBS_MALFORMED,
      reason: health.reason || "strict_load_failed",
    };
  }
  const id = clientRequestId;
  const target = health.list.find((o) => o.clientRequestId === id);
  if (!target) {
    return { ok: true, list: health.list, removed: false };
  }
  if (target.staged === true) {
    return {
      ok: false,
      list: health.list,
      removed: false,
      code: CHAT_DETACHED_OBS_MALFORMED,
      reason: "staged_protected",
    };
  }
  if (!isProvenTerminalState(target.state)) {
    return {
      ok: false,
      list: health.list,
      removed: false,
      code: CHAT_DETACHED_OBS_MALFORMED,
      reason: "nonterminal_protected",
    };
  }
  const next = health.list.filter((o) => o.clientRequestId !== id);
  const persisted = persistDetachedObservations(storage, next);
  if (!persisted.ok) {
    return {
      ok: false,
      list: health.list,
      removed: false,
      code: persisted.code || CHAT_DETACHED_OBS_STORAGE_FAILED,
      reason: persisted.reason || "persist_failed",
    };
  }
  return { ok: true, list: next, removed: true };
}

/**
 * Canonical status identity verifier for ACTIVE and DETACHED polls (Repair-9).
 * @param {{ clientRequestId: string, requestId?: string|null, threadId?: string|null }} expected
 * @param {object|null|undefined} data status JSON
 */
function verifyStatusObservationIdentity(expected, data) {
  if (!expected || typeof expected.clientRequestId !== "string") {
    return {
      ok: false,
      reason: "expected_identity_missing",
      code: CHAT_DETACHED_OBS_MALFORMED,
    };
  }
  if (!data || typeof data !== "object") {
    return {
      ok: false,
      reason: "status_payload_missing",
      code: CHAT_DETACHED_OBS_MALFORMED,
    };
  }
  if (typeof data.clientRequestId !== "string") {
    return {
      ok: false,
      reason: "missing_client_request_id",
      code: CHAT_DETACHED_OBS_MALFORMED,
    };
  }
  if (data.clientRequestId !== expected.clientRequestId) {
    return {
      ok: false,
      reason: "client_request_id_mismatch",
      code: CHAT_DETACHED_OBS_MALFORMED,
    };
  }
  if (expected.requestId) {
    if (typeof data.requestId !== "string" || data.requestId !== expected.requestId) {
      return {
        ok: false,
        reason: "request_id_mismatch",
        code: CHAT_DETACHED_OBS_MALFORMED,
      };
    }
  } else if (data.requestId != null && data.requestId !== "") {
    if (typeof data.requestId !== "string" || !REQUEST_ID_SHAPE.test(data.requestId)) {
      return {
        ok: false,
        reason: "invalid_response_request_id",
        code: CHAT_DETACHED_OBS_MALFORMED,
      };
    }
  }
  // Repair-11: when expected.threadId is known, response threadId is mandatory.
  if (expected.threadId) {
    if (
      typeof expected.threadId !== "string" ||
      !THREAD_ID_SHAPE.test(expected.threadId)
    ) {
      return {
        ok: false,
        reason: "expected_thread_id_invalid",
        code: CHAT_DETACHED_OBS_MALFORMED,
      };
    }
    if (data.threadId == null || data.threadId === "") {
      return {
        ok: false,
        reason: "missing_thread_id",
        code: CHAT_DETACHED_OBS_MALFORMED,
      };
    }
    if (typeof data.threadId !== "string" || !THREAD_ID_SHAPE.test(data.threadId)) {
      return {
        ok: false,
        reason: "invalid_response_thread_id",
        code: CHAT_DETACHED_OBS_MALFORMED,
      };
    }
    if (data.threadId !== expected.threadId) {
      return {
        ok: false,
        reason: "thread_id_mismatch",
        code: CHAT_DETACHED_OBS_MALFORMED,
      };
    }
  }
  return {
    ok: true,
    bindRequestId:
      (typeof data.requestId === "string" && data.requestId) ||
      expected.requestId ||
      null,
    state: typeof data.state === "string" ? data.state : null,
  };
}

/**
 * Apply a verified status observation to detached storage.
 * Terminal clear requires identity verification — synthetic state alone fails.
 *
 * @param {Storage|null|undefined} storage
 * @param {{
 *   observation: DetachedObservation,
 *   statusData: object,
 * }} pack
 */
function applyVerifiedStatusObservation(storage, pack = {}) {
  const observation = pack.observation;
  const statusData = pack.statusData;
  if (!observation || !observation.clientRequestId || !observation.threadId) {
    return {
      ok: false,
      removed: false,
      reason: "observation_missing",
      code: CHAT_DETACHED_OBS_MALFORMED,
    };
  }
  const v = verifyStatusObservationIdentity(
    {
      clientRequestId: observation.clientRequestId,
      requestId: observation.requestId || null,
      threadId: observation.threadId,
    },
    statusData,
  );
  if (!v.ok) {
    return { ok: false, removed: false, retained: true, ...v };
  }
  if (!isProvenTerminalState(v.state)) {
    const up = upsertDetachedObservation(storage, {
      clientRequestId: observation.clientRequestId,
      requestId: v.bindRequestId,
      threadId: observation.threadId,
      state: v.state,
      pollingStopped: !!observation.pollingStopped,
      staged: observation.staged === true,
      stagingToken: observation.stagingToken || null,
    });
    return {
      ok: !!up.ok,
      removed: false,
      retained: true,
      code: up.code,
      reason: up.reason,
      bindRequestId: v.bindRequestId,
      state: v.state,
    };
  }
  // Terminal — staged journals must not be deleted here.
  if (observation.staged === true) {
    const up = upsertDetachedObservation(
      storage,
      {
        clientRequestId: observation.clientRequestId,
        requestId: v.bindRequestId,
        threadId: observation.threadId,
        state: v.state,
        pollingStopped: true,
        staged: true,
        stagingToken: observation.stagingToken || null,
      },
      { allowVerifiedTerminal: true },
    );
    return {
      ok: !!up.ok,
      removed: false,
      retained: true,
      reason: "staged_terminal_retained",
      state: v.state,
    };
  }
  const up = upsertDetachedObservation(
    storage,
    {
      clientRequestId: observation.clientRequestId,
      requestId: v.bindRequestId,
      threadId: observation.threadId,
      state: v.state,
      pollingStopped: true,
    },
    { allowVerifiedTerminal: true },
  );
  if (!up.ok) {
    return {
      ok: false,
      removed: false,
      code: up.code,
      reason: up.reason || "terminalize_failed",
    };
  }
  const rem = removeDetachedObservation(storage, observation.clientRequestId);
  return {
    ok: !!rem.ok,
    removed: !!rem.removed,
    code: rem.code,
    reason: rem.reason,
    state: v.state,
  };
}

/**
 * Legacy name — requires statusData for identity proof (Repair-9).
 * Synthetic pack.state without statusData fails closed.
 */
function clearDetachedAfterProvenTerminalStatus(storage, pack = {}) {
  if (!pack.statusData || typeof pack.statusData !== "object") {
    return {
      ok: false,
      removed: false,
      reason: "status_data_required",
      code: CHAT_DETACHED_OBS_MALFORMED,
    };
  }
  return applyVerifiedStatusObservation(storage, {
    observation: {
      clientRequestId: pack.clientRequestId,
      threadId: pack.threadId,
      requestId: pack.requestId == null ? null : pack.requestId,
      state: pack.state || null,
      staged: pack.staged === true,
      stagingToken: pack.stagingToken || null,
    },
    statusData: pack.statusData,
  });
}

/**
 * Cross-tab / cross-thread: promote ACTIVE RA/A into detached A before clearing
 * the active slot when current server ACTIVE is known B (Repair-9 CLASS C).
 *
 * @param {Storage|null|undefined} storage
 * @param {{
 *   persisted?: ActiveRequestState|null,
 *   currentActiveThreadId?: string|null,
 * }} opts
 */
function promoteCrossThreadActiveToDetached(storage, opts = {}) {
  const persisted = opts.persisted || null;
  const currentKnown =
    opts.currentActiveThreadId != null &&
    isValidThreadIdShape(opts.currentActiveThreadId);
  const currentActive = currentKnown ? opts.currentActiveThreadId : null;
  if (!persisted || !isValidClientRequestIdShape(persisted.clientRequestId)) {
    return {
      ok: false,
      promoted: false,
      reason: "no_active_identity",
      code: CHAT_ACTIVE_OBS_MALFORMED,
    };
  }
  if (!isValidThreadIdShape(persisted.threadId)) {
    return {
      ok: false,
      promoted: false,
      reason: "active_thread_provenance_missing",
      code: CHAT_ACTIVE_OBS_MALFORMED,
      retainActive: true,
    };
  }
  if (!currentKnown) {
    return {
      ok: false,
      promoted: false,
      reason: "current_active_unknown",
      code: PAGE_LOAD_ACTIVE_UNKNOWN,
      retainActive: true,
    };
  }
  if (persisted.threadId === currentActive) {
    return { ok: true, promoted: false, reason: "same_thread_no_promote" };
  }
  const detHealth = loadDetachedObservationsStrict(storage);
  if (!detHealth.ok) {
    return {
      ok: false,
      promoted: false,
      retainActive: true,
      reason: detHealth.reason || "detached_store_corrupt",
      code: detHealth.code || CHAT_DETACHED_OBS_MALFORMED,
    };
  }
  const up = upsertDetachedObservation(storage, {
    clientRequestId: persisted.clientRequestId,
    requestId: persisted.requestId || null,
    threadId: persisted.threadId,
    state: persisted.state || "RUNNING",
    pollingStopped: !!persisted.pollingStopped,
  });
  if (!up.ok) {
    return {
      ok: false,
      promoted: false,
      retainActive: true,
      code: up.code,
      reason: up.reason || "detach_promote_failed",
    };
  }
  const verify = getDetachedObservation(storage, persisted.clientRequestId);
  if (
    !verify ||
    verify.threadId !== persisted.threadId ||
    verify.clientRequestId !== persisted.clientRequestId
  ) {
    return {
      ok: false,
      promoted: false,
      retainActive: true,
      reason: "detach_verify_failed",
      code: CHAT_DETACHED_OBS_STORAGE_FAILED,
    };
  }
  const cleared = clearActiveRequestObservation(storage, {
    reason: "CROSS_THREAD_PROMOTE_TO_DETACHED",
  });
  if (!cleared.ok) {
    return {
      ok: false,
      promoted: true,
      activeCleared: false,
      retainActive: true,
      reason: cleared.reason,
      code: cleared.code,
      detached: verify,
    };
  }
  return {
    ok: true,
    promoted: true,
    activeCleared: true,
    detached: verify,
    resumeDetached: true,
    appendBubbleToActive: false,
  };
}

/**
 * Capability gate for Roadmap-10 async UX wiring (Repair-10 CLASS 4).
 * Requires every Life method/property that public/rick-chat-ux.js uses after PASS.
 * @param {object|null|undefined} Life
 */
function assertLifecycleCapabilities(Life) {
  if (!Life || typeof Life !== "object") {
    return { ok: false, reason: "life_absent" };
  }
  if (Life.RICK_CHAT_LIFECYCLE_API_VERSION !== RICK_CHAT_LIFECYCLE_API_VERSION) {
    return {
      ok: false,
      reason: "wrong_api_version",
      expected: RICK_CHAT_LIFECYCLE_API_VERSION,
      actual: Life.RICK_CHAT_LIFECYCLE_API_VERSION,
    };
  }
  const requiredFns = [
    "activeReqStorageKey",
    "applyNewChatHttpOutcome",
    "applyVerifiedStatusObservation",
    "assertLifecycleCapabilities",
    "classifyNewChatHttpOutcome",
    "clearActiveRequestObservation",
    "decideActiveResumeOnPageLoad",
    "decideAfterChatPost",
    "decideAfterStatusPayload",
    "decideDetachCapacityForNewChat",
    "decideDetachedObservationUi",
    "decideDetachedPageLoadResume",
    "decideNewChatClientGate",
    "decideOnPageLoadResume",
    "decideOnPollCeiling",
    "decideSendDuringNewChatTransition",
    "detachedObsStorageKey",
    "getObservationStorageScope",
    "isProvenTerminalState",
    "loadActiveRequestStrict",
    "loadDetachedObservations",
    "loadDetachedObservationsStrict",
    "loadPersistedActiveRequest",
    "persistActiveRequest",
    "promoteCrossThreadActiveToDetached",
    "reconcileStagedTransitionsOnPageLoad",
    "setObservationStorageScope",
    "shouldObserveAfterTransportFailure",
    "stageDetachedObservationBeforeNewChat",
    "statusBelongsToActiveSend",
    "statusObservationUrl",
    "verifyStatusObservationIdentity",
  ];
  for (const name of requiredFns) {
    if (typeof Life[name] !== "function") {
      return { ok: false, reason: "missing_method", method: name };
    }
  }
  const requiredProps = [
    "ACTIVE_REQ_STORAGE_KEY",
    "DETACHED_OBS_STORAGE_KEY",
    "DETACHED_OBS_MAX",
    "RICK_CHAT_LIFECYCLE_API_VERSION",
    "ACTIVE_HEALTH_EMPTY",
    "ACTIVE_HEALTH_VALUE",
    "ACTIVE_HEALTH_MALFORMED",
    "ACTIVE_HEALTH_UNAVAILABLE",
    "NEW_CHAT_DEFINITE_REJECTION_CODES",
  ];
  for (const name of requiredProps) {
    if (Life[name] == null && Life[name] !== 0) {
      return { ok: false, reason: "missing_property", property: name };
    }
  }
  return { ok: true, version: RICK_CHAT_LIFECYCLE_API_VERSION };
}

/**
 * @param {Storage|null|undefined} storage
 * @param {string} clientRequestId
 * @returns {DetachedObservation|null}
 */
function getDetachedObservation(storage, clientRequestId) {
  // Repair-12: require primitive string — never String(object/array).
  if (typeof clientRequestId !== "string" || !clientRequestId) return null;
  const health = loadDetachedObservationsStrict(storage);
  if (!health.ok) return null;
  return (
    health.list.find((o) => o.clientRequestId === clientRequestId) || null
  );
}

/**
 * After successful (non-noop) New Chat: detach nonterminal active RA into
 * detached store bound to archived thread A; clear active send identity.
 * Does not cancel server execution and does not bind RA to thread B.
 *
 * @param {Storage|null|undefined} storage
 * @param {{
 *   active?: ActiveRequestState|null,
 *   archivedThreadId?: string|null,
 *   createdThreadId?: string|null,
 * }} pack
 */
function applyNewChatSuccessToClientStorage(storage, pack = {}) {
  const active = pack.active || null;
  const archivedThreadId =
    typeof pack.archivedThreadId === "string" &&
    isValidThreadIdShape(pack.archivedThreadId)
      ? pack.archivedThreadId
      : null;
  const needsDetach = shouldDetachActiveRequestOnNewChat(active);
  // Repair-9 POST-03: never clear ACTIVE when detach is required but impossible.
  if (needsDetach) {
    if (!archivedThreadId) {
      return {
        ok: false,
        detached: null,
        activeCleared: false,
        retainActive: true,
        reason: "archived_thread_required_for_detach",
        code: CHAT_DETACHED_OBS_MALFORMED,
        createdThreadId:
          typeof pack.createdThreadId === "string" &&
          isValidThreadIdShape(pack.createdThreadId)
            ? pack.createdThreadId
            : null,
        archivedThreadId: null,
      };
    }
    const detached = buildDetachedObservationFromActive(active, archivedThreadId);
    if (!detached) {
      return {
        ok: false,
        detached: null,
        activeCleared: false,
        retainActive: true,
        reason: "detach_build_failed",
        code: CHAT_DETACHED_OBS_MALFORMED,
        createdThreadId:
          typeof pack.createdThreadId === "string" &&
          isValidThreadIdShape(pack.createdThreadId)
            ? pack.createdThreadId
            : null,
        archivedThreadId,
      };
    }
    const up = upsertDetachedObservation(storage, detached);
    if (!up.ok) {
      return {
        ok: false,
        detached: null,
        activeCleared: false,
        retainActive: true,
        code: up.code,
        reason: up.reason,
        createdThreadId:
          typeof pack.createdThreadId === "string" &&
          isValidThreadIdShape(pack.createdThreadId)
            ? pack.createdThreadId
            : null,
        archivedThreadId,
      };
    }
    const verify = getDetachedObservation(storage, detached.clientRequestId);
    if (
      !verify ||
      verify.threadId !== archivedThreadId ||
      verify.clientRequestId !== detached.clientRequestId
    ) {
      return {
        ok: false,
        detached: null,
        activeCleared: false,
        retainActive: true,
        reason: "detach_verify_failed",
        code: CHAT_DETACHED_OBS_STORAGE_FAILED,
        createdThreadId:
          typeof pack.createdThreadId === "string" &&
          isValidThreadIdShape(pack.createdThreadId)
            ? pack.createdThreadId
            : null,
        archivedThreadId,
      };
    }
    const cleared = clearActiveRequestObservation(storage, {
      reason: "ACTIVE_TO_DETACHED_TRANSFER",
    });
    return {
      ok: !!cleared.ok,
      detached: verify,
      activeCleared: !!cleared.ok,
      retainActive: !cleared.ok,
      createdThreadId:
          typeof pack.createdThreadId === "string" &&
          isValidThreadIdShape(pack.createdThreadId)
            ? pack.createdThreadId
            : null,
      archivedThreadId,
    };
  }
  const cleared = clearActiveRequestObservation(storage, {
    reason: "NO_DETACH_NEEDED_AFTER_NEW_CHAT",
  });
  return {
    ok: !!cleared.ok,
    detached: null,
    activeCleared: !!cleared.ok,
    createdThreadId:
          typeof pack.createdThreadId === "string" &&
          isValidThreadIdShape(pack.createdThreadId)
            ? pack.createdThreadId
            : null,
    archivedThreadId,
  };
}

/**
 * Detached observation UI after a status payload.
 * CRITICAL: never append RA's assistant bubble into a different active thread.
 *
 * @param {{
 *   observation: DetachedObservation,
 *   activeThreadId?: string|null,
 *   statusData?: object|null,
 * }} opts
 */
function decideDetachedObservationUi(opts = {}) {
  const observation = opts.observation;
  // Repair-12: activeThreadId must be a primitive valid thread id — no String().
  const activeThreadId =
    typeof opts.activeThreadId === "string" &&
    isValidThreadIdShape(opts.activeThreadId)
      ? opts.activeThreadId
      : null;
  const data = opts.statusData || null;
  const state = data && data.state;
  const sameThread =
    !!observation &&
    !!observation.threadId &&
    !!activeThreadId &&
    observation.threadId === activeThreadId;

  const base = {
    clientRequestId: observation?.clientRequestId || null,
    threadId: observation?.threadId || null,
    activeThreadId,
    sameThread,
    appendBubbleToActive: false,
    mutateActiveSendIdentity: false,
    clearActiveSendIdentity: false,
    changeActivePointer: false,
    autoRetry: false,
    mintReplacementId: false,
  };

  if (!observation || !observation.clientRequestId) {
    return { ...base, action: "none" };
  }

  if (!data) {
    return {
      ...base,
      action: "continue_poll",
      retainDetached: true,
      clearDetached: false,
    };
  }

  if (data.inProgress || state === "QUEUED" || state === "RUNNING") {
    return {
      ...base,
      action: "continue_poll",
      retainDetached: true,
      clearDetached: false,
      state: state || "RUNNING",
    };
  }

  if (state === "UNKNOWN" || data.unknown) {
    return {
      ...base,
      action: "retain_unknown",
      retainDetached: true,
      clearDetached: false,
      // Status banner OK; never a transcript bubble on the wrong thread.
      showDetachedStatusNotice: true,
      state: "UNKNOWN",
    };
  }

  if (isProvenTerminalState(state)) {
    // U8: staged transition journal must not be deleted before reconciliation.
    if (observation.staged) {
      return {
        ...base,
        action: "retain_staged_terminal",
        retainDetached: true,
        clearDetached: false,
        showDetachedStatusNotice: true,
        state,
        appendBubbleToActive: false,
      };
    }
    return {
      ...base,
      action: "terminal_clear_detached",
      retainDetached: false,
      clearDetached: true,
      showDetachedStatusNotice: !sameThread,
      state,
      // Even if somehow sameThread (should not happen post New Chat),
      // Slice-1 still refuses bubble injection from detached path.
      appendBubbleToActive: false,
    };
  }

  // Unrecognized / future / null — fail closed, retain.
  return {
    ...base,
    action: "retain_unrecognized",
    retainDetached: true,
    clearDetached: false,
    showDetachedStatusNotice: true,
    state: state ?? null,
  };
}

/**
 * Page-load resume for detached observations — GET only, never POST.
 * @param {DetachedObservation[]} list
 */
function decideDetachedPageLoadResume(list) {
  if (!Array.isArray(list) || list.length === 0) {
    return { action: "none", items: [] };
  }
  const items = [];
  for (const obs of list) {
    if (!obs || !obs.clientRequestId || !obs.threadId) continue;
    if (isProvenTerminalState(obs.state)) continue;
    const key = obs.requestId || obs.clientRequestId;
    items.push({
      action:
        obs.state === "UNKNOWN" || obs.pollingStopped
          ? "recheck_status"
          : "resume_poll",
      clientRequestId: obs.clientRequestId,
      requestId: obs.requestId || null,
      threadId: obs.threadId,
      requestKey: key,
      method: "GET",
      post: false,
      appendBubbleToActive: false,
      mutateActiveSendIdentity: false,
    });
  }
  return {
    action: items.length ? "resume_detached" : "none",
    items,
    post: false,
  };
}

/**
 * Whether a status identity may mutate the active-thread send slot.
 * Detached RA must never clear/replace RB.
 */
function statusBelongsToActiveSend(statusClientRequestId, activeClientRequestId) {
  // Repair-12: exact primitive-string equality — never String()-coerce arrays/objects.
  if (
    typeof statusClientRequestId !== "string" ||
    typeof activeClientRequestId !== "string"
  ) {
    return false;
  }
  if (!statusClientRequestId || !activeClientRequestId) return false;
  return statusClientRequestId === activeClientRequestId;
}

  root.RickChatUxLifecycle = {
    ACTIVE_CLEAR_REASONS: ACTIVE_CLEAR_REASONS,
    ACTIVE_HEALTH_EMPTY: ACTIVE_HEALTH_EMPTY,
    ACTIVE_HEALTH_MALFORMED: ACTIVE_HEALTH_MALFORMED,
    ACTIVE_HEALTH_UNAVAILABLE: ACTIVE_HEALTH_UNAVAILABLE,
    ACTIVE_HEALTH_VALUE: ACTIVE_HEALTH_VALUE,
    ACTIVE_OBS_ALLOWED_KEYS: ACTIVE_OBS_ALLOWED_KEYS,
    ACTIVE_REQ_STORAGE_KEY: ACTIVE_REQ_STORAGE_KEY,
    CHAT_ACTIVE_OBS_MALFORMED: CHAT_ACTIVE_OBS_MALFORMED,
    CHAT_ACTIVE_OBS_STORAGE_FAILED: CHAT_ACTIVE_OBS_STORAGE_FAILED,
    CHAT_DETACHED_OBS_CAPACITY_FULL: CHAT_DETACHED_OBS_CAPACITY_FULL,
    CHAT_DETACHED_OBS_MALFORMED: CHAT_DETACHED_OBS_MALFORMED,
    CHAT_DETACHED_OBS_STORAGE_FAILED: CHAT_DETACHED_OBS_STORAGE_FAILED,
    CHAT_NEW_CHAT_TRANSITION_UNRESOLVED: CHAT_NEW_CHAT_TRANSITION_UNRESOLVED,
    DETACHED_OBS_ALLOWED_KEYS: DETACHED_OBS_ALLOWED_KEYS,
    DETACHED_OBS_MAX: DETACHED_OBS_MAX,
    DETACHED_OBS_STORAGE_KEY: DETACHED_OBS_STORAGE_KEY,
    NEW_CHAT_DEFINITE_REJECTION_CODES: NEW_CHAT_DEFINITE_REJECTION_CODES,
    NEW_CHAT_OUTCOME_CONFIRMED_SUCCESS: NEW_CHAT_OUTCOME_CONFIRMED_SUCCESS,
    NEW_CHAT_OUTCOME_DEFINITE_REJECTION: NEW_CHAT_OUTCOME_DEFINITE_REJECTION,
    NEW_CHAT_OUTCOME_UNKNOWN: NEW_CHAT_OUTCOME_UNKNOWN,
    PAGE_LOAD_ACTIVE_UNKNOWN: PAGE_LOAD_ACTIVE_UNKNOWN,
    RICK_CHAT_LIFECYCLE_API_VERSION: RICK_CHAT_LIFECYCLE_API_VERSION,
    RICK_CHAT_LIFECYCLE_BROWSER_EXPORTS: RICK_CHAT_LIFECYCLE_BROWSER_EXPORTS,
    activeReqStorageKey: activeReqStorageKey,
    applyNewChatHttpOutcome: applyNewChatHttpOutcome,
    applyVerifiedStatusObservation: applyVerifiedStatusObservation,
    assertLifecycleCapabilities: assertLifecycleCapabilities,
    buildDetachedObservationFromActive: buildDetachedObservationFromActive,
    classifyNewChatHttpOutcome: classifyNewChatHttpOutcome,
    clearActiveRequestObservation: clearActiveRequestObservation,
    clearDetachedAfterProvenTerminalStatus: clearDetachedAfterProvenTerminalStatus,
    countNonterminalDetached: countNonterminalDetached,
    decideActiveResumeOnPageLoad: decideActiveResumeOnPageLoad,
    decideAfterChatPost: decideAfterChatPost,
    decideAfterStatusPayload: decideAfterStatusPayload,
    decideDetachCapacityForNewChat: decideDetachCapacityForNewChat,
    decideDetachedObservationUi: decideDetachedObservationUi,
    decideDetachedPageLoadResume: decideDetachedPageLoadResume,
    decideNewChatClientGate: decideNewChatClientGate,
    decideOnPageLoadResume: decideOnPageLoadResume,
    decideOnPollCeiling: decideOnPollCeiling,
    decideSendDuringNewChatTransition: decideSendDuringNewChatTransition,
    detachedObsStorageKey: detachedObsStorageKey,
    getDetachedObservation: getDetachedObservation,
    getObservationStorageScope: getObservationStorageScope,
    inspectDetachedStorageHealth: inspectDetachedStorageHealth,
    isActiveObservationStale: isActiveObservationStale,
    isProvenTerminalState: isProvenTerminalState,
    isValidClientRequestIdShape: isValidClientRequestIdShape,
    isValidRequestIdShape: isValidRequestIdShape,
    isValidStagingTokenShape: isValidStagingTokenShape,
    isValidThreadIdShape: isValidThreadIdShape,
    loadActiveRequestStrict: loadActiveRequestStrict,
    loadDetachedObservations: loadDetachedObservations,
    loadDetachedObservationsStrict: loadDetachedObservationsStrict,
    loadPersistedActiveRequest: loadPersistedActiveRequest,
    persistActiveRequest: persistActiveRequest,
    probeDetachedStorageWritable: probeDetachedStorageWritable,
    promoteCrossThreadActiveToDetached: promoteCrossThreadActiveToDetached,
    pruneTerminalDetachedObservations: pruneTerminalDetachedObservations,
    reconcileStagedTransitionsOnPageLoad: reconcileStagedTransitionsOnPageLoad,
    setObservationStorageScope: setObservationStorageScope,
    shouldDetachActiveRequestOnNewChat: shouldDetachActiveRequestOnNewChat,
    shouldObserveAfterTransportFailure: shouldObserveAfterTransportFailure,
    stageDetachedObservationBeforeNewChat: stageDetachedObservationBeforeNewChat,
    statusBelongsToActiveSend: statusBelongsToActiveSend,
    statusObservationUrl: statusObservationUrl,
    validateActiveRequestValue: validateActiveRequestValue,
    validateDetachedObservationList: validateDetachedObservationList,
    validateIncomingDetachedObservation: validateIncomingDetachedObservation,
    verifyStatusObservationIdentity: verifyStatusObservationIdentity
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
