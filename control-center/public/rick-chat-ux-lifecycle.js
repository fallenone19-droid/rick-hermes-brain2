/**
 * Browser global bridge for rick-chat-ux-lifecycle (ESM logic duplicated as IIFE).
 * Kept in sync with control-center/lib/rick-chat-ux-lifecycle.js — behavioral
 * tests import the ESM module; this file is loaded by /chat before rick-chat-ux.js.
 */
(function (root) {
  var ACTIVE_REQ_STORAGE_KEY = "rick.cc.chatActiveRequest.v1";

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
      return {
        action: "clear_rejected",
        clientRequestId: clientRequestId,
        requestKey: null,
        method: "NONE",
        clearIdentity: true,
        retainIdentity: false,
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

  root.RickChatUxLifecycle = {
    ACTIVE_REQ_STORAGE_KEY: ACTIVE_REQ_STORAGE_KEY,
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
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
