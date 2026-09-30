/**
 * Rick Chat UX lifecycle — CANONICAL browser build (Repair-6/8).
 * Generated from control-center/lib/rick-chat-ux-lifecycle.js
 * DO NOT hand-edit. Regenerate via:
 *   node scripts/generate-rick-chat-ux-lifecycle-browser.mjs
 *
 * Single implementation authority — no R4/R5/R6/R7/R8 override chain.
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
 * Typed pre-mutation rejections that guarantee the server did not archive/create.
 * Only these may roll back a staged transition journal.
 */
const NEW_CHAT_DEFINITE_REJECTION_CODES = Object.freeze([
  "CHAT_REQUEST_NOT_ACCEPTED_YET",
  "CHAT_STALE_THREAD",
  "ACTIVE_THREAD_CHANGED",
  "CHAT_EXPECTED_THREAD_REQUIRED",
  "CHAT_REQUEST_ID_INVALID",
  "CHAT_COORDINATION_ID_INVALID",
  "CHAT_COORDINATION_ID_CONFLICT",
]);

/** Identity shape guards — never silently String() arbitrary objects. */
const CLIENT_REQUEST_ID_SHAPE = /^[A-Za-z0-9._:-]{8,128}$/;
const THREAD_ID_SHAPE = /^[A-Za-z0-9._:-]{1,128}$/;
const STAGING_TOKEN_SHAPE = /^stg_[A-Za-z0-9._:-]{4,80}$/;
const REQUEST_ID_SHAPE = /^[A-Za-z0-9._:-]{4,128}$/;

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
 * @param {Storage|null|undefined} storage
 * @param {ActiveRequestState|null} state
 */
function persistActiveRequest(storage, state) {
  if (!storage) return;
  try {
    if (!state || !state.clientRequestId) {
      storage.removeItem(ACTIVE_REQ_STORAGE_KEY);
      return;
    }
    if (!isValidClientRequestIdShape(state.clientRequestId)) return;
    const threadId =
      state.threadId != null && isValidThreadIdShape(state.threadId)
        ? state.threadId
        : null;
    const requestId =
      state.requestId != null && isValidRequestIdShape(state.requestId)
        ? state.requestId
        : null;
    storage.setItem(
      ACTIVE_REQ_STORAGE_KEY,
      JSON.stringify({
        clientRequestId: state.clientRequestId,
        requestId,
        // Observation provenance only — never server write authority.
        threadId,
        state: state.state ? String(state.state) : null,
        pollingStopped: !!state.pollingStopped,
        updatedAt: state.updatedAt || new Date().toISOString(),
      }),
    );
  } catch {
    /* quota / private mode */
  }
}

/**
 * @param {Storage|null|undefined} storage
 * @returns {ActiveRequestState|null}
 */
function loadPersistedActiveRequest(storage) {
  if (!storage) return null;
  try {
    const raw = storage.getItem(ACTIVE_REQ_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !isValidClientRequestIdShape(parsed.clientRequestId)) {
      return null;
    }
    return {
      clientRequestId: parsed.clientRequestId,
      requestId: isValidRequestIdShape(parsed.requestId)
        ? parsed.requestId || null
        : null,
      threadId: isValidThreadIdShape(parsed.threadId) ? parsed.threadId : null,
      state: parsed.state ? String(parsed.state) : null,
      pollingStopped: !!parsed.pollingStopped,
      updatedAt: parsed.updatedAt ? String(parsed.updatedAt) : null,
    };
  } catch {
    return null;
  }
}

/**
 * @param {Storage|null|undefined} storage
 */
function clearPersistedActiveRequest(storage) {
  persistActiveRequest(storage, null);
}

function isProvenTerminalState(state) {
  return state === "COMPLETED" || state === "FAILED" || state === "TIMED_OUT";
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
  return "/api/chat/request/" + encodeURIComponent(String(requestKey || ""));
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
    raw = storage.getItem(DETACHED_OBS_STORAGE_KEY);
  } catch {
    return {
      ok: false,
      list: [],
      reason: "read_failed",
      code: CHAT_DETACHED_OBS_STORAGE_FAILED,
    };
  }
  if (raw == null || raw === "") {
    return { ok: true, list: [], empty: true, raw: raw == null ? null : raw };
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
      storage.removeItem(DETACHED_OBS_STORAGE_KEY);
      return { ok: true };
    }
    storage.setItem(DETACHED_OBS_STORAGE_KEY, JSON.stringify(validatedList));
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
function persistDetachedObservations(storage, list) {
  if (!storage) {
    return {
      ok: false,
      reason: "no_storage",
      code: CHAT_DETACHED_OBS_STORAGE_FAILED,
    };
  }
  // 1) CURRENT durable state must already be healthy (or empty).
  const existing = loadDetachedObservationsStrict(storage);
  if (!existing.ok) {
    return {
      ok: false,
      reason: existing.reason || "existing_store_malformed",
      code: existing.code || CHAT_DETACHED_OBS_MALFORMED,
      preserved: true,
    };
  }
  // 2) PROPOSED must be an actual Array — never coerce null/undefined to [].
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
  // 3) HARD nonterminal capacity — no exported persist may bypass.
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
  // 4) Only then mutate via the private validated writer.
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
  const probeKey = DETACHED_OBS_STORAGE_KEY + ".probe";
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
    (o) => o.clientRequestId === String(active.clientRequestId),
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
  const up = upsertDetachedObservation(storage, stagedObs);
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
 *
 * @param {Storage|null|undefined} storage
 * @param {{
 *   active?: ActiveRequestState|null,
 *   archivedThreadId?: string|null,
 *   stagingToken?: string|null,
 *   createdThreadId?: string|null,
 * }} pack
 */
function commitStagedDetachedOnNewChatSuccess(storage, pack = {}) {
  const active = pack.active || null;
  const archivedThreadId = pack.archivedThreadId
    ? String(pack.archivedThreadId)
    : null;
  const stagingToken = pack.stagingToken ? String(pack.stagingToken) : null;
  if (!shouldDetachActiveRequestOnNewChat(active)) {
    clearPersistedActiveRequest(storage);
    return { ok: true, detached: null, activeCleared: true };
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
  const id = String(active.clientRequestId);
  const list = health.list.map((o) => {
    if (o.clientRequestId !== id) return o;
    if (stagingToken && o.stagingToken && o.stagingToken !== stagingToken) {
      return o;
    }
    return {
      ...o,
      staged: false,
      stagingToken: null,
      threadId: archivedThreadId || o.threadId,
      state: o.state || active.state || "RUNNING",
      updatedAt: new Date().toISOString(),
    };
  });
  const has = list.some((o) => o.clientRequestId === id);
  if (!has && archivedThreadId) {
    // Staging missing — fail closed rather than invent silently after archive.
    return {
      ok: false,
      code: CHAT_DETACHED_OBS_STORAGE_FAILED,
      reason: "staged_missing_on_commit",
      activeCleared: false,
    };
  }
  const persisted = persistDetachedObservations(storage, list);
  if (!persisted.ok) {
    return {
      ok: false,
      code: CHAT_DETACHED_OBS_STORAGE_FAILED,
      reason: persisted.reason,
      activeCleared: false,
    };
  }
  clearPersistedActiveRequest(storage);
  return {
    ok: true,
    detached: list.find((o) => o.clientRequestId === id) || null,
    activeCleared: true,
    createdThreadId: pack.createdThreadId
      ? String(pack.createdThreadId)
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
 * On DEFINITE New Chat rejection only: remove THIS transition's staged entry.
 * UNKNOWN outcomes MUST NOT call this (or call with mayRollbackStage=false).
 * Never delete a previously existing non-staged detached observation.
 *
 * @param {Storage|null|undefined} storage
 * @param {{
 *   clientRequestId?: string|null,
 *   stagingToken?: string|null,
 *   definiteRejection?: boolean,
 *   outcome?: string|null,
 * }} opts
 */
function reconcileStagedDetachedOnNewChatFailure(storage, opts = {}) {
  const id = opts.clientRequestId ? String(opts.clientRequestId) : null;
  const stagingToken = opts.stagingToken ? String(opts.stagingToken) : null;
  const definite =
    opts.definiteRejection === true ||
    opts.outcome === NEW_CHAT_OUTCOME_DEFINITE_REJECTION;
  if (!definite) {
    // Repair-5: UNKNOWN / unconfirmed must RETAIN the transition journal.
    return {
      ok: true,
      removed: false,
      retained: true,
      reason: "unknown_outcome_retain_stage",
      list: null,
    };
  }
  if (!id || !stagingToken) {
    const health = loadDetachedObservationsStrict(storage);
    return {
      ok: health.ok,
      removed: false,
      list: health.ok ? health.list : [],
      code: health.ok ? undefined : health.code,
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
    const persisted = persistDetachedObservations(storage, next);
    if (!persisted.ok) {
      return {
        ok: false,
        removed: false,
        code: CHAT_DETACHED_OBS_STORAGE_FAILED,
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
  const active = loadPersistedActiveRequest(storage);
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
    const persisted = persistDetachedObservations(storage, list);
    if (!persisted.ok) {
      return {
        ok: false,
        failClosed: true,
        suppressActiveResume: true,
        code: CHAT_DETACHED_OBS_STORAGE_FAILED,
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
    suppressActiveClientRequestIds.includes(String(active.clientRequestId))
  ) {
    clearPersistedActiveRequest(storage);
  }

  return {
    ok: true,
    actions,
    suppressActiveClientRequestIds,
    suppressActiveResume: activeUnknown || false,
    activeUnknown,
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
  const persisted = opts.persisted || loadPersistedActiveRequest(storage);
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
 * @param {Storage|null|undefined} storage
 * @param {DetachedObservation} obs
 * @returns {{ ok: boolean, list: DetachedObservation[], code?: string, reason?: string }}
 */
function upsertDetachedObservation(storage, obs) {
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
  if (idx >= 0) {
    const existing = list[idx];
    // Same request — never change thread binding.
    next.threadId = existing.threadId;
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
  const persisted = persistDetachedObservations(storage, trimmed);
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
 * Authenticated status proved terminal → terminalize stored observation, then
 * exact-id terminal-only remove (Repair-8 UX cleanup sequence).
 * Caller cannot pass a "trust me, terminal" boolean — state must be proven.
 *
 * @param {Storage|null|undefined} storage
 * @param {{
 *   clientRequestId: string,
 *   threadId: string,
 *   state: string,
 *   requestId?: string|null,
 * }} pack
 */
function clearDetachedAfterProvenTerminalStatus(storage, pack = {}) {
  if (!isProvenTerminalState(pack.state)) {
    return {
      ok: false,
      removed: false,
      reason: "status_not_proven_terminal",
      code: CHAT_DETACHED_OBS_MALFORMED,
    };
  }
  const up = upsertDetachedObservation(storage, {
    clientRequestId: pack.clientRequestId,
    requestId: pack.requestId == null ? null : pack.requestId,
    threadId: pack.threadId,
    state: pack.state,
    pollingStopped: true,
    updatedAt: new Date().toISOString(),
  });
  if (!up.ok) {
    return {
      ok: false,
      removed: false,
      code: up.code,
      reason: up.reason || "terminalize_failed",
      list: up.list,
    };
  }
  return removeDetachedObservation(storage, pack.clientRequestId);
}

/**
 * @param {Storage|null|undefined} storage
 * @param {string} clientRequestId
 * @returns {DetachedObservation|null}
 */
function getDetachedObservation(storage, clientRequestId) {
  const id = String(clientRequestId || "");
  const health = loadDetachedObservationsStrict(storage);
  if (!health.ok) return null;
  return health.list.find((o) => o.clientRequestId === id) || null;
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
  const archivedThreadId = pack.archivedThreadId
    ? String(pack.archivedThreadId)
    : null;
  let detached = null;
  if (shouldDetachActiveRequestOnNewChat(active) && archivedThreadId) {
    detached = buildDetachedObservationFromActive(active, archivedThreadId);
    if (detached) {
      const up = upsertDetachedObservation(storage, detached);
      if (!up.ok) {
        return {
          ok: false,
          detached: null,
          activeCleared: false,
          code: up.code,
          reason: up.reason,
          createdThreadId: pack.createdThreadId
            ? String(pack.createdThreadId)
            : null,
          archivedThreadId,
        };
      }
    }
  }
  clearPersistedActiveRequest(storage);
  return {
    ok: true,
    detached,
    activeCleared: true,
    createdThreadId: pack.createdThreadId
      ? String(pack.createdThreadId)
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
  const activeThreadId = opts.activeThreadId
    ? String(opts.activeThreadId)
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
  if (!statusClientRequestId || !activeClientRequestId) return false;
  return String(statusClientRequestId) === String(activeClientRequestId);
}

  root.RickChatUxLifecycle = {
    ACTIVE_REQ_STORAGE_KEY: ACTIVE_REQ_STORAGE_KEY,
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
    applyNewChatSuccessToClientStorage: applyNewChatSuccessToClientStorage,
    buildDetachedObservationFromActive: buildDetachedObservationFromActive,
    classifyNewChatHttpOutcome: classifyNewChatHttpOutcome,
    clearDetachedAfterProvenTerminalStatus: clearDetachedAfterProvenTerminalStatus,
    clearPersistedActiveRequest: clearPersistedActiveRequest,
    commitStagedDetachedOnNewChatSuccess: commitStagedDetachedOnNewChatSuccess,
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
    getDetachedObservation: getDetachedObservation,
    inspectDetachedStorageHealth: inspectDetachedStorageHealth,
    isProvenTerminalState: isProvenTerminalState,
    isValidClientRequestIdShape: isValidClientRequestIdShape,
    isValidRequestIdShape: isValidRequestIdShape,
    isValidStagingTokenShape: isValidStagingTokenShape,
    isValidThreadIdShape: isValidThreadIdShape,
    loadDetachedObservations: loadDetachedObservations,
    loadDetachedObservationsStrict: loadDetachedObservationsStrict,
    loadPersistedActiveRequest: loadPersistedActiveRequest,
    persistActiveRequest: persistActiveRequest,
    persistDetachedObservations: persistDetachedObservations,
    probeDetachedStorageWritable: probeDetachedStorageWritable,
    pruneTerminalDetachedObservations: pruneTerminalDetachedObservations,
    reconcileStagedDetachedOnNewChatFailure: reconcileStagedDetachedOnNewChatFailure,
    reconcileStagedTransitionsOnPageLoad: reconcileStagedTransitionsOnPageLoad,
    removeDetachedObservation: removeDetachedObservation,
    shouldDetachActiveRequestOnNewChat: shouldDetachActiveRequestOnNewChat,
    shouldObserveAfterTransportFailure: shouldObserveAfterTransportFailure,
    stageDetachedObservationBeforeNewChat: stageDetachedObservationBeforeNewChat,
    statusBelongsToActiveSend: statusBelongsToActiveSend,
    statusObservationUrl: statusObservationUrl,
    upsertDetachedObservation: upsertDetachedObservation,
    validateDetachedObservationList: validateDetachedObservationList,
    validateIncomingDetachedObservation: validateIncomingDetachedObservation
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
