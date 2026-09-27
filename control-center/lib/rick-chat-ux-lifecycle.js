/**
 * Rick Chat UX — active-request observation lifecycle (pure helpers).
 * Used by public/rick-chat-ux.js (via global) and Node behavioral tests.
 *
 * After POST /api/chat is initiated, ambiguous transport failure does NOT
 * prove non-execution: keep the SAME clientRequestId and observe via GET.
 * sessionStorage holds minimal non-secret identity across refresh.
 */

export const ACTIVE_REQ_STORAGE_KEY = "rick.cc.chatActiveRequest.v1";

/** @typedef {{ clientRequestId: string, requestId?: string|null, state?: string|null, pollingStopped?: boolean, updatedAt?: string }} ActiveRequestState */

/**
 * @param {Storage|null|undefined} storage
 * @param {ActiveRequestState|null} state
 */
export function persistActiveRequest(storage, state) {
  if (!storage) return;
  try {
    if (!state || !state.clientRequestId) {
      storage.removeItem(ACTIVE_REQ_STORAGE_KEY);
      return;
    }
    storage.setItem(
      ACTIVE_REQ_STORAGE_KEY,
      JSON.stringify({
        clientRequestId: String(state.clientRequestId),
        requestId: state.requestId ? String(state.requestId) : null,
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
export function loadPersistedActiveRequest(storage) {
  if (!storage) return null;
  try {
    const raw = storage.getItem(ACTIVE_REQ_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.clientRequestId) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * @param {Storage|null|undefined} storage
 */
export function clearPersistedActiveRequest(storage) {
  persistActiveRequest(storage, null);
}

export function isProvenTerminalState(state) {
  return state === "COMPLETED" || state === "FAILED" || state === "TIMED_OUT";
}

/**
 * After POST initiation: should we observe (GET) rather than clear identity?
 * @param {{ err?: Error|null, res?: { status: number }|null, data?: object|null, postInitiated: boolean }} pack
 */
export function shouldObserveAfterTransportFailure(pack) {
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
export function decideAfterChatPost(opts) {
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
    return {
      action: "clear_rejected",
      clientRequestId,
      requestKey: null,
      method: "NONE",
      clearIdentity: true,
      retainIdentity: false,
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
export function decideOnPageLoadResume(persisted) {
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
export function decideOnPollCeiling(active) {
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
export function decideAfterStatusPayload(data, activeClientRequestId) {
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
export function statusObservationUrl(requestKey) {
  return "/api/chat/request/" + encodeURIComponent(String(requestKey || ""));
}
