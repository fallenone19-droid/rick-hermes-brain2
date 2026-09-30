/**
 * Browser global bridge for rick-chat-ux-lifecycle (ESM logic duplicated as IIFE).
 * Kept in sync with control-center/lib/rick-chat-ux-lifecycle.js — behavioral
 * tests import the ESM module; this file is loaded by /chat before rick-chat-ux.js.
 */
(function (root) {
  var ACTIVE_REQ_STORAGE_KEY = "rick.cc.chatActiveRequest.v1";
  var DETACHED_OBS_STORAGE_KEY = "rick.cc.chatDetachedObservations.v1";
  var DETACHED_OBS_MAX = 16;
  var CHAT_DETACHED_OBS_CAPACITY_FULL = "CHAT_DETACHED_OBS_CAPACITY_FULL";
  var CHAT_DETACHED_OBS_STORAGE_FAILED = "CHAT_DETACHED_OBS_STORAGE_FAILED";

  function persistActiveRequest(storage, state) {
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
    } catch (_e) {
      void _e;
    }
  }

  function loadPersistedActiveRequest(storage) {
    if (!storage) return null;
    try {
      var raw = storage.getItem(ACTIVE_REQ_STORAGE_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (!parsed || !parsed.clientRequestId) return null;
      return parsed;
    } catch (_e) {
      return null;
    }
  }

  function clearPersistedActiveRequest(storage) {
    persistActiveRequest(storage, null);
  }

  function isProvenTerminalState(state) {
    return state === "COMPLETED" || state === "FAILED" || state === "TIMED_OUT";
  }

  function shouldObserveAfterTransportFailure(pack) {
    if (!pack || !pack.postInitiated) return false;
    if (pack.err) return true;
    var res = pack.res;
    if (!res) return true;
    if (res.status >= 500) return true;
    if (res.status === 0) return true;
    var data = pack.data;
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

  function decideAfterChatPost(opts) {
    var clientRequestId = opts && opts.clientRequestId;
    var err = (opts && opts.err) || null;
    var res = (opts && opts.res) || null;
    var data = (opts && opts.data) || null;
    var postInitiated = !opts || opts.postInitiated !== false;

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

    if (
      res &&
      (res.status === 409 ||
        res.status === 400 ||
        res.status === 401 ||
        res.status === 403)
    ) {
      var errCode = (data && (data.errorCode || data.error)) || null;
      var stale =
        errCode === "CHAT_STALE_THREAD" || errCode === "ACTIVE_THREAD_CHANGED";
      return {
        action: "clear_rejected",
        clientRequestId: clientRequestId,
        requestKey: null,
        method: "NONE",
        clearIdentity: true,
        retainIdentity: false,
        autoRetry: false,
        mintReplacementId: false,
        staleThread: !!stale,
        errorCode: errCode,
      };
    }

    if (
      shouldObserveAfterTransportFailure({
        err: err,
        res: res,
        data: data,
        postInitiated: postInitiated,
      })
    ) {
      return {
        action: "observe_ambiguous",
        clientRequestId: clientRequestId,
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
      var key = data.requestId || data.clientRequestId || clientRequestId;
      return {
        action: "poll_status",
        clientRequestId: clientRequestId,
        requestKey: key,
        method: "GET",
        clearIdentity: false,
        retainIdentity: true,
      };
    }

    var state = data && data.state;
    if (state === "UNKNOWN" || (data && data.unknown)) {
      return {
        action: "render_terminal",
        clientRequestId: clientRequestId,
        requestKey: (data && data.requestId) || clientRequestId,
        method: "NONE",
        clearIdentity: false,
        retainIdentity: true,
      };
    }

    if (isProvenTerminalState(state)) {
      return {
        action: "render_terminal",
        clientRequestId: clientRequestId,
        requestKey: (data && data.requestId) || clientRequestId,
        method: "NONE",
        clearIdentity: true,
        retainIdentity: false,
      };
    }

    return {
      action: "render_terminal",
      clientRequestId: clientRequestId,
      requestKey: (data && data.requestId) || clientRequestId,
      method: "NONE",
      clearIdentity: isProvenTerminalState(state),
      retainIdentity: !isProvenTerminalState(state),
    };
  }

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
    var key = persisted.requestId || persisted.clientRequestId;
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

  function decideOnPollCeiling(active) {
    return {
      action: "stop_poll_retain_identity",
      clientRequestId: (active && active.clientRequestId) || null,
      requestId: (active && active.requestId) || null,
      state: "UNKNOWN",
      pollingStopped: true,
      clearIdentity: false,
      autoRetry: false,
      mintReplacementId: false,
      method: "NONE",
    };
  }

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
      state: data.state == null ? null : data.state,
    };
  }

  function statusObservationUrl(requestKey) {
    return "/api/chat/request/" + encodeURIComponent(String(requestKey || ""));
  }

  function decideNewChatClientGate(opts) {
    opts = opts || {};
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
      chatInFlightIgnored: !!opts.chatInFlight,
    };
  }

  function shouldDetachActiveRequestOnNewChat(active) {
    if (!active || !active.clientRequestId) return false;
    if (isProvenTerminalState(active.state)) return false;
    return true;
  }

  function buildDetachedObservationFromActive(active, threadId) {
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

  function loadDetachedObservations(storage) {
    if (!storage) return [];
    try {
      var raw = storage.getItem(DETACHED_OBS_STORAGE_KEY);
      if (!raw) return [];
      var parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(function (o) {
        return o && o.clientRequestId && o.threadId;
      });
    } catch (_e) {
      return [];
    }
  }

  function persistDetachedObservations(storage, list) {
    if (!storage) return { ok: false, reason: "no_storage" };
    try {
      if (!list || list.length === 0) {
        storage.removeItem(DETACHED_OBS_STORAGE_KEY);
        return { ok: true };
      }
      storage.setItem(DETACHED_OBS_STORAGE_KEY, JSON.stringify(list));
      return { ok: true };
    } catch (_e) {
      return { ok: false, reason: "quota" };
    }
  }

  function countNonterminalDetached(list) {
    if (!Array.isArray(list)) return 0;
    var n = 0;
    for (var i = 0; i < list.length; i++) {
      if (list[i] && !isProvenTerminalState(list[i].state)) n++;
    }
    return n;
  }

  function pruneTerminalDetachedObservations(storage) {
    var list = loadDetachedObservations(storage);
    var kept = list.filter(function (o) {
      return !isProvenTerminalState(o.state);
    });
    if (kept.length !== list.length) {
      persistDetachedObservations(storage, kept);
    }
    return kept;
  }

  function probeDetachedStorageWritable(storage) {
    if (!storage) return false;
    var probeKey = DETACHED_OBS_STORAGE_KEY + ".probe";
    try {
      storage.setItem(probeKey, "1");
      storage.removeItem(probeKey);
      return true;
    } catch (_e) {
      return false;
    }
  }

  function decideDetachCapacityForNewChat(opts) {
    opts = opts || {};
    var storage = opts.storage;
    var active = opts.active || null;
    var needsDetach = shouldDetachActiveRequestOnNewChat(active);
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
    var pruned = pruneTerminalDetachedObservations(storage);
    var nonterminalCount = countNonterminalDetached(pruned);
    var already = false;
    for (var i = 0; i < pruned.length; i++) {
      if (pruned[i].clientRequestId === String(active.clientRequestId)) {
        already = true;
        break;
      }
    }
    if (already) {
      return {
        allow: true,
        needsDetach: true,
        alreadyDetached: true,
        nonterminalCount: nonterminalCount,
      };
    }
    if (nonterminalCount >= DETACHED_OBS_MAX) {
      return {
        allow: false,
        needsDetach: true,
        reason: "capacity_full",
        code: CHAT_DETACHED_OBS_CAPACITY_FULL,
        nonterminalCount: nonterminalCount,
        max: DETACHED_OBS_MAX,
      };
    }
    return {
      allow: true,
      needsDetach: true,
      nonterminalCount: nonterminalCount,
      max: DETACHED_OBS_MAX,
    };
  }

  function upsertDetachedObservation(storage, obs) {
    if (!obs || !obs.clientRequestId || !obs.threadId) {
      return {
        ok: false,
        list: loadDetachedObservations(storage),
        code: "INVALID_OBS",
        reason: "missing_identity",
      };
    }
    pruneTerminalDetachedObservations(storage);
    var list = loadDetachedObservations(storage);
    var id = String(obs.clientRequestId);
    var next = {
      clientRequestId: id,
      requestId: obs.requestId ? String(obs.requestId) : null,
      threadId: String(obs.threadId),
      state: obs.state ? String(obs.state) : null,
      pollingStopped: !!obs.pollingStopped,
      updatedAt: obs.updatedAt || new Date().toISOString(),
    };
    var idx = -1;
    for (var i = 0; i < list.length; i++) {
      if (list[i].clientRequestId === id) {
        idx = i;
        break;
      }
    }
    if (idx >= 0) {
      next.threadId = list[idx].threadId;
      list[idx] = next;
    } else {
      var pendingCount = countNonterminalDetached(list);
      if (!isProvenTerminalState(next.state) && pendingCount >= DETACHED_OBS_MAX) {
        return {
          ok: false,
          list: list,
          code: CHAT_DETACHED_OBS_CAPACITY_FULL,
          reason: "capacity_full",
        };
      }
      list.push(next);
    }
    var trimmed = list.filter(function (o) {
      return !isProvenTerminalState(o.state) || o.clientRequestId === id;
    });
    if (countNonterminalDetached(trimmed) > DETACHED_OBS_MAX) {
      return {
        ok: false,
        list: loadDetachedObservations(storage),
        code: CHAT_DETACHED_OBS_CAPACITY_FULL,
        reason: "capacity_invariant",
      };
    }
    var persisted = persistDetachedObservations(storage, trimmed);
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

  function removeDetachedObservation(storage, clientRequestId) {
    var id = String(clientRequestId || "");
    var list = loadDetachedObservations(storage).filter(function (o) {
      return o.clientRequestId !== id;
    });
    persistDetachedObservations(storage, list);
    return list;
  }

  function getDetachedObservation(storage, clientRequestId) {
    var id = String(clientRequestId || "");
    var list = loadDetachedObservations(storage);
    for (var i = 0; i < list.length; i++) {
      if (list[i].clientRequestId === id) return list[i];
    }
    return null;
  }

  function applyNewChatSuccessToClientStorage(storage, pack) {
    pack = pack || {};
    var active = pack.active || null;
    var archivedThreadId = pack.archivedThreadId
      ? String(pack.archivedThreadId)
      : null;
    var detached = null;
    if (shouldDetachActiveRequestOnNewChat(active) && archivedThreadId) {
      detached = buildDetachedObservationFromActive(active, archivedThreadId);
      if (detached) {
        var up = upsertDetachedObservation(storage, detached);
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
            archivedThreadId: archivedThreadId,
          };
        }
      }
    }
    clearPersistedActiveRequest(storage);
    return {
      ok: true,
      detached: detached,
      activeCleared: true,
      createdThreadId: pack.createdThreadId
        ? String(pack.createdThreadId)
        : null,
      archivedThreadId: archivedThreadId,
    };
  }

  function decideDetachedObservationUi(opts) {
    opts = opts || {};
    var observation = opts.observation;
    var activeThreadId = opts.activeThreadId
      ? String(opts.activeThreadId)
      : null;
    var data = opts.statusData || null;
    var state = data && data.state;
    var sameThread =
      !!observation &&
      !!observation.threadId &&
      !!activeThreadId &&
      observation.threadId === activeThreadId;
    var base = {
      clientRequestId: (observation && observation.clientRequestId) || null,
      threadId: (observation && observation.threadId) || null,
      activeThreadId: activeThreadId,
      sameThread: sameThread,
      appendBubbleToActive: false,
      mutateActiveSendIdentity: false,
      clearActiveSendIdentity: false,
      changeActivePointer: false,
      autoRetry: false,
      mintReplacementId: false,
    };
    if (!observation || !observation.clientRequestId) {
      return Object.assign({}, base, { action: "none" });
    }
    if (!data) {
      return Object.assign({}, base, {
        action: "continue_poll",
        retainDetached: true,
        clearDetached: false,
      });
    }
    if (data.inProgress || state === "QUEUED" || state === "RUNNING") {
      return Object.assign({}, base, {
        action: "continue_poll",
        retainDetached: true,
        clearDetached: false,
        state: state || "RUNNING",
      });
    }
    if (state === "UNKNOWN" || data.unknown) {
      return Object.assign({}, base, {
        action: "retain_unknown",
        retainDetached: true,
        clearDetached: false,
        showDetachedStatusNotice: true,
        state: "UNKNOWN",
      });
    }
    if (isProvenTerminalState(state)) {
      return Object.assign({}, base, {
        action: "terminal_clear_detached",
        retainDetached: false,
        clearDetached: true,
        showDetachedStatusNotice: !sameThread,
        state: state,
        appendBubbleToActive: false,
      });
    }
    return Object.assign({}, base, {
      action: "retain_unrecognized",
      retainDetached: true,
      clearDetached: false,
      showDetachedStatusNotice: true,
      state: state == null ? null : state,
    });
  }

  function decideDetachedPageLoadResume(list) {
    if (!Array.isArray(list) || list.length === 0) {
      return { action: "none", items: [] };
    }
    var items = [];
    for (var i = 0; i < list.length; i++) {
      var obs = list[i];
      if (!obs || !obs.clientRequestId || !obs.threadId) continue;
      if (isProvenTerminalState(obs.state)) continue;
      var key = obs.requestId || obs.clientRequestId;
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
      items: items,
      post: false,
    };
  }

  function statusBelongsToActiveSend(statusClientRequestId, activeClientRequestId) {
    if (!statusClientRequestId || !activeClientRequestId) return false;
    return String(statusClientRequestId) === String(activeClientRequestId);
  }

  root.RickChatUxLifecycle = {
    ACTIVE_REQ_STORAGE_KEY: ACTIVE_REQ_STORAGE_KEY,
    DETACHED_OBS_STORAGE_KEY: DETACHED_OBS_STORAGE_KEY,
    DETACHED_OBS_MAX: DETACHED_OBS_MAX,
    CHAT_DETACHED_OBS_CAPACITY_FULL: CHAT_DETACHED_OBS_CAPACITY_FULL,
    CHAT_DETACHED_OBS_STORAGE_FAILED: CHAT_DETACHED_OBS_STORAGE_FAILED,
    persistActiveRequest: persistActiveRequest,
    loadPersistedActiveRequest: loadPersistedActiveRequest,
    clearPersistedActiveRequest: clearPersistedActiveRequest,
    isProvenTerminalState: isProvenTerminalState,
    shouldObserveAfterTransportFailure: shouldObserveAfterTransportFailure,
    decideAfterChatPost: decideAfterChatPost,
    decideOnPageLoadResume: decideOnPageLoadResume,
    decideOnPollCeiling: decideOnPollCeiling,
    decideAfterStatusPayload: decideAfterStatusPayload,
    statusObservationUrl: statusObservationUrl,
    decideNewChatClientGate: decideNewChatClientGate,
    shouldDetachActiveRequestOnNewChat: shouldDetachActiveRequestOnNewChat,
    buildDetachedObservationFromActive: buildDetachedObservationFromActive,
    loadDetachedObservations: loadDetachedObservations,
    persistDetachedObservations: persistDetachedObservations,
    countNonterminalDetached: countNonterminalDetached,
    pruneTerminalDetachedObservations: pruneTerminalDetachedObservations,
    probeDetachedStorageWritable: probeDetachedStorageWritable,
    decideDetachCapacityForNewChat: decideDetachCapacityForNewChat,
    upsertDetachedObservation: upsertDetachedObservation,
    removeDetachedObservation: removeDetachedObservation,
    getDetachedObservation: getDetachedObservation,
    applyNewChatSuccessToClientStorage: applyNewChatSuccessToClientStorage,
    decideDetachedObservationUi: decideDetachedObservationUi,
    decideDetachedPageLoadResume: decideDetachedPageLoadResume,
    statusBelongsToActiveSend: statusBelongsToActiveSend,
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
