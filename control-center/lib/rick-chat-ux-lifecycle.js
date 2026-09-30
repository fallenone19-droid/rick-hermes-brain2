/**
 * Rick Chat UX — active-request observation lifecycle (pure helpers).
 * Used by public/rick-chat-ux.js (via global) and Node behavioral tests.
 *
 * After POST /api/chat is initiated, ambiguous transport failure does NOT
 * prove non-execution: keep the SAME clientRequestId and observe via GET.
 * sessionStorage holds minimal non-secret identity across refresh.
 */

export const ACTIVE_REQ_STORAGE_KEY = "rick.cc.chatActiveRequest.v1";
/** Detached/archived-thread request observation (separate from active-thread send identity). */
export const DETACHED_OBS_STORAGE_KEY = "rick.cc.chatDetachedObservations.v1";
/**
 * HARD capacity for nonterminal detached observations.
 * Never silently evict RUNNING/QUEUED/UNKNOWN/unrecognized.
 * Exceeding capacity fails closed before New Chat mutates server state.
 */
export const DETACHED_OBS_MAX = 16;
export const CHAT_DETACHED_OBS_CAPACITY_FULL = "CHAT_DETACHED_OBS_CAPACITY_FULL";
export const CHAT_DETACHED_OBS_STORAGE_FAILED =
  "CHAT_DETACHED_OBS_STORAGE_FAILED";

/** @typedef {{ clientRequestId: string, requestId?: string|null, state?: string|null, pollingStopped?: boolean, updatedAt?: string }} ActiveRequestState */
/** @typedef {{ clientRequestId: string, requestId?: string|null, threadId: string, state?: string|null, pollingStopped?: boolean, updatedAt?: string }} DetachedObservation */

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

/**
 * New Chat client gate — chat transport inFlight must NOT block New Chat.
 * Only a second simultaneous New Chat is blocked via newChatInFlight.
 * @param {{ newChatInFlight?: boolean, chatInFlight?: boolean }} opts
 */
export function decideNewChatClientGate(opts = {}) {
  if (opts.newChatInFlight) {
    return {
      allow: false,
      reason: "new_chat_in_flight",
      ignoreChatInFlight: true,
    };
  }
  return {
    allow: true,
    reason: null,
    ignoreChatInFlight: true,
    // Explicit: opts.chatInFlight is intentionally ignored.
    chatInFlightIgnored: !!opts.chatInFlight,
  };
}

/**
 * Nonterminal active identity must be detached on New Chat (not discarded).
 * @param {ActiveRequestState|null|undefined} active
 */
export function shouldDetachActiveRequestOnNewChat(active) {
  if (!active || !active.clientRequestId) return false;
  if (isProvenTerminalState(active.state)) return false;
  return true;
}

/**
 * @param {ActiveRequestState} active
 * @param {string} threadId
 * @returns {DetachedObservation|null}
 */
export function buildDetachedObservationFromActive(active, threadId) {
  if (!active || !active.clientRequestId || !threadId) return null;
  return {
    clientRequestId: String(active.clientRequestId),
    requestId: active.requestId ? String(active.requestId) : null,
    threadId: String(threadId),
    state: active.state ? String(active.state) : null,
    pollingStopped: !!active.pollingStopped,
    updatedAt: active.updatedAt || new Date().toISOString(),
  };
}

/**
 * @param {Storage|null|undefined} storage
 * @returns {DetachedObservation[]}
 */
export function loadDetachedObservations(storage) {
  if (!storage) return [];
  try {
    const raw = storage.getItem(DETACHED_OBS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (o) => o && o.clientRequestId && o.threadId,
    );
  } catch {
    return [];
  }
}

/**
 * @param {Storage|null|undefined} storage
 * @param {DetachedObservation[]} list
 * @returns {{ ok: boolean, reason?: string }}
 */
export function persistDetachedObservations(storage, list) {
  if (!storage) return { ok: false, reason: "no_storage" };
  try {
    if (!list || list.length === 0) {
      storage.removeItem(DETACHED_OBS_STORAGE_KEY);
      return { ok: true };
    }
    storage.setItem(DETACHED_OBS_STORAGE_KEY, JSON.stringify(list));
    return { ok: true };
  } catch {
    return { ok: false, reason: "quota" };
  }
}

/** @param {DetachedObservation[]} list */
export function countNonterminalDetached(list) {
  if (!Array.isArray(list)) return 0;
  return list.filter((o) => o && !isProvenTerminalState(o.state)).length;
}

/**
 * Remove proven-terminal detached rows only. Never drops pending/UNKNOWN.
 * @param {Storage|null|undefined} storage
 * @returns {DetachedObservation[]}
 */
export function pruneTerminalDetachedObservations(storage) {
  const list = loadDetachedObservations(storage);
  const kept = list.filter((o) => !isProvenTerminalState(o.state));
  if (kept.length !== list.length) {
    persistDetachedObservations(storage, kept);
  }
  return kept;
}

/**
 * Probe that detached observation storage can accept a write.
 * @param {Storage|null|undefined} storage
 */
export function probeDetachedStorageWritable(storage) {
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
 * Fail closed BEFORE /api/chat/new when capacity is full or storage unusable.
 *
 * @param {{
 *   storage?: Storage|null,
 *   active?: ActiveRequestState|null,
 * }} opts
 */
export function decideDetachCapacityForNewChat(opts = {}) {
  const storage = opts.storage;
  const active = opts.active || null;
  const needsDetach = shouldDetachActiveRequestOnNewChat(active);
  if (!needsDetach) {
    return {
      allow: true,
      needsDetach: false,
      nonterminalCount: countNonterminalDetached(
        loadDetachedObservations(storage),
      ),
    };
  }
  if (!storage || !probeDetachedStorageWritable(storage)) {
    return {
      allow: false,
      needsDetach: true,
      reason: "storage_unavailable",
      code: CHAT_DETACHED_OBS_STORAGE_FAILED,
      nonterminalCount: countNonterminalDetached(
        loadDetachedObservations(storage),
      ),
    };
  }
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

/**
 * Upsert by clientRequestId. HARD bound: never exceeds DETACHED_OBS_MAX
 * nonterminal rows. Never silently evicts RUNNING/QUEUED/UNKNOWN/unrecognized.
 * Proven terminals are pruned first. New pending insert at capacity → fail closed.
 *
 * @param {Storage|null|undefined} storage
 * @param {DetachedObservation} obs
 * @returns {{ ok: boolean, list: DetachedObservation[], code?: string, reason?: string }}
 */
export function upsertDetachedObservation(storage, obs) {
  if (!obs || !obs.clientRequestId || !obs.threadId) {
    return {
      ok: false,
      list: loadDetachedObservations(storage),
      code: "INVALID_OBS",
      reason: "missing_identity",
    };
  }
  pruneTerminalDetachedObservations(storage);
  const list = loadDetachedObservations(storage);
  const id = String(obs.clientRequestId);
  const next = {
    clientRequestId: id,
    requestId: obs.requestId ? String(obs.requestId) : null,
    threadId: String(obs.threadId),
    state: obs.state ? String(obs.state) : null,
    pollingStopped: !!obs.pollingStopped,
    updatedAt: obs.updatedAt || new Date().toISOString(),
  };
  const idx = list.findIndex((o) => o.clientRequestId === id);
  if (idx >= 0) {
    // Same request — update in place; never change thread binding.
    next.threadId = list[idx].threadId;
    list[idx] = next;
  } else {
    const pendingCount = countNonterminalDetached(list);
    const incomingTerminal = isProvenTerminalState(next.state);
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
  // Drop any residual terminals (should already be pruned).
  const trimmed = list.filter(
    (o) => !isProvenTerminalState(o.state) || o.clientRequestId === id,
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
      code: CHAT_DETACHED_OBS_STORAGE_FAILED,
      reason: persisted.reason || "persist_failed",
    };
  }
  return { ok: true, list: trimmed };
}

/**
 * @param {Storage|null|undefined} storage
 * @param {string} clientRequestId
 * @returns {DetachedObservation[]}
 */
export function removeDetachedObservation(storage, clientRequestId) {
  const id = String(clientRequestId || "");
  const list = loadDetachedObservations(storage).filter(
    (o) => o.clientRequestId !== id,
  );
  persistDetachedObservations(storage, list);
  return list;
}

/**
 * @param {Storage|null|undefined} storage
 * @param {string} clientRequestId
 * @returns {DetachedObservation|null}
 */
export function getDetachedObservation(storage, clientRequestId) {
  const id = String(clientRequestId || "");
  return (
    loadDetachedObservations(storage).find((o) => o.clientRequestId === id) ||
    null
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
export function applyNewChatSuccessToClientStorage(storage, pack = {}) {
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
export function decideDetachedObservationUi(opts = {}) {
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
export function decideDetachedPageLoadResume(list) {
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
export function statusBelongsToActiveSend(statusClientRequestId, activeClientRequestId) {
  if (!statusClientRequestId || !activeClientRequestId) return false;
  return String(statusClientRequestId) === String(activeClientRequestId);
}
