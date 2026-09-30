/**
 * Repair-5 browser patches for rick-chat-ux-lifecycle.
 * Loaded after rick-chat-ux-lifecycle-r4.js; extends RickChatUxLifecycle with:
 * - New Chat outcome classification (DEFINITE_REJECTION / UNKNOWN / SUCCESS)
 * - staged journal retention on UNKNOWN
 * - page-load staged reconciliation (CASE 1 / CASE 2)
 * - send-during-newChat gate
 * - strict fail-closed removeDetachedObservation
 * Kept aligned with control-center/lib/rick-chat-ux-lifecycle.js Repair-5 APIs.
 */
(function (root) {
  var Life = root.RickChatUxLifecycle;
  if (!Life) return;

  var DETACHED_OBS_STORAGE_KEY = Life.DETACHED_OBS_STORAGE_KEY;
  var CHAT_DETACHED_OBS_STORAGE_FAILED = Life.CHAT_DETACHED_OBS_STORAGE_FAILED;
  var CHAT_DETACHED_OBS_MALFORMED =
    Life.CHAT_DETACHED_OBS_MALFORMED || "CHAT_DETACHED_OBS_MALFORMED";

  var NEW_CHAT_OUTCOME_DEFINITE_REJECTION = "DEFINITE_REJECTION";
  var NEW_CHAT_OUTCOME_UNKNOWN = "UNKNOWN_OUTCOME";
  var NEW_CHAT_OUTCOME_CONFIRMED_SUCCESS = "CONFIRMED_SUCCESS";
  var NEW_CHAT_DEFINITE_REJECTION_CODES = [
    "CHAT_REQUEST_NOT_ACCEPTED_YET",
    "CHAT_STALE_THREAD",
    "ACTIVE_THREAD_CHANGED",
    "CHAT_EXPECTED_THREAD_REQUIRED",
    "CHAT_REQUEST_ID_INVALID",
    "CHAT_COORDINATION_ID_INVALID",
    "CHAT_COORDINATION_ID_CONFLICT",
  ];

  Life.NEW_CHAT_OUTCOME_DEFINITE_REJECTION = NEW_CHAT_OUTCOME_DEFINITE_REJECTION;
  Life.NEW_CHAT_OUTCOME_UNKNOWN = NEW_CHAT_OUTCOME_UNKNOWN;
  Life.NEW_CHAT_OUTCOME_CONFIRMED_SUCCESS = NEW_CHAT_OUTCOME_CONFIRMED_SUCCESS;
  Life.NEW_CHAT_DEFINITE_REJECTION_CODES = NEW_CHAT_DEFINITE_REJECTION_CODES;

  var isProvenTerminalState = Life.isProvenTerminalState;
  var clearPersistedActiveRequest = Life.clearPersistedActiveRequest;
  var loadPersistedActiveRequest = Life.loadPersistedActiveRequest;
  var persistDetachedObservations = Life.persistDetachedObservations;
  var loadDetachedObservationsStrict = Life.loadDetachedObservationsStrict;

  // Strengthen strict loader with Repair-5 integrity checks (overwrite r4).
  Life.loadDetachedObservationsStrict = function (storage) {
    if (!storage) {
      return {
        ok: false,
        list: [],
        reason: "no_storage",
        code: CHAT_DETACHED_OBS_STORAGE_FAILED,
      };
    }
    var raw;
    try {
      raw = storage.getItem(DETACHED_OBS_STORAGE_KEY);
    } catch (_e) {
      return {
        ok: false,
        list: [],
        reason: "read_failed",
        code: CHAT_DETACHED_OBS_STORAGE_FAILED,
      };
    }
    if (raw == null || raw === "") {
      return { ok: true, list: [], empty: true };
    }
    var parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (_e2) {
      return {
        ok: false,
        list: [],
        reason: "malformed_json",
        code: CHAT_DETACHED_OBS_MALFORMED,
      };
    }
    if (!Array.isArray(parsed)) {
      return {
        ok: false,
        list: [],
        reason: "malformed_not_array",
        code: CHAT_DETACHED_OBS_MALFORMED,
      };
    }
    var list = [];
    var byClientId = {};
    var requestIdToClient = {};
    for (var i = 0; i < parsed.length; i++) {
      var o = parsed[i];
      if (o == null) {
        return {
          ok: false,
          list: [],
          reason: "invalid_null_entry",
          code: CHAT_DETACHED_OBS_MALFORMED,
        };
      }
      if (typeof o !== "object") {
        return {
          ok: false,
          list: [],
          reason: "invalid_entry_type",
          code: CHAT_DETACHED_OBS_MALFORMED,
        };
      }
      var hasIdentityBits =
        o.clientRequestId || o.requestId || o.state || o.threadId;
      if (hasIdentityBits && (!o.clientRequestId || !o.threadId)) {
        return {
          ok: false,
          list: [],
          reason: "corrupt_pending_suspect",
          code: CHAT_DETACHED_OBS_MALFORMED,
        };
      }
      if (!o.clientRequestId || !o.threadId) continue;
      var staged = !!o.staged;
      var stagingToken = o.stagingToken ? String(o.stagingToken) : null;
      if (staged && !stagingToken) {
        return {
          ok: false,
          list: [],
          reason: "staged_missing_token",
          code: CHAT_DETACHED_OBS_MALFORMED,
        };
      }
      var entry = {
        clientRequestId: String(o.clientRequestId),
        requestId: o.requestId ? String(o.requestId) : null,
        threadId: String(o.threadId),
        state: o.state ? String(o.state) : null,
        pollingStopped: !!o.pollingStopped,
        updatedAt: o.updatedAt ? String(o.updatedAt) : null,
        staged: staged,
        stagingToken: stagingToken,
      };
      var prior = byClientId[entry.clientRequestId];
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
        return {
          ok: false,
          list: [],
          reason: "duplicate_client_id_same_thread",
          code: CHAT_DETACHED_OBS_MALFORMED,
        };
      }
      if (entry.requestId) {
        var bound = requestIdToClient[entry.requestId];
        if (bound && bound !== entry.clientRequestId) {
          return {
            ok: false,
            list: [],
            reason: "duplicate_request_id_conflict",
            code: CHAT_DETACHED_OBS_MALFORMED,
          };
        }
        requestIdToClient[entry.requestId] = entry.clientRequestId;
      }
      byClientId[entry.clientRequestId] = entry;
      list.push(entry);
    }
    return { ok: true, list: list };
  };
  loadDetachedObservationsStrict = Life.loadDetachedObservationsStrict;

  Life.loadDetachedObservations = function (storage) {
    var strict = Life.loadDetachedObservationsStrict(storage);
    if (!strict.ok) return [];
    return strict.list;
  };

  Life.pruneTerminalDetachedObservations = function (storage) {
    var health = Life.loadDetachedObservationsStrict(storage);
    if (!health.ok) return [];
    var list = health.list;
    var kept = list.filter(function (o) {
      return o.staged === true || !isProvenTerminalState(o.state);
    });
    if (kept.length !== list.length) {
      var persisted = persistDetachedObservations(storage, kept);
      if (!persisted.ok) return list;
    }
    return kept;
  };

  Life.classifyNewChatHttpOutcome = function (pack) {
    pack = pack || {};
    if (pack.err) {
      return {
        outcome: NEW_CHAT_OUTCOME_UNKNOWN,
        mayRollbackStage: false,
        errorCode: null,
        reason: "transport_error",
      };
    }
    var res = pack.res;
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
    var data = pack.data;
    var code = (data && (data.errorCode || data.error || data.code)) || null;
    if (
      data &&
      typeof code === "string" &&
      NEW_CHAT_DEFINITE_REJECTION_CODES.indexOf(code) >= 0
    ) {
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
      return {
        outcome: NEW_CHAT_OUTCOME_DEFINITE_REJECTION,
        mayRollbackStage: true,
        errorCode: null,
        reason: "noop_no_mutation",
        noop: true,
      };
    }
    return {
      outcome: NEW_CHAT_OUTCOME_UNKNOWN,
      mayRollbackStage: false,
      errorCode: typeof code === "string" ? code : null,
      reason: "unproven_mutation_outcome",
      status: res.status,
    };
  };

  Life.reconcileStagedDetachedOnNewChatFailure = function (storage, opts) {
    opts = opts || {};
    var id = opts.clientRequestId ? String(opts.clientRequestId) : null;
    var stagingToken = opts.stagingToken ? String(opts.stagingToken) : null;
    var definite =
      opts.definiteRejection === true ||
      opts.outcome === NEW_CHAT_OUTCOME_DEFINITE_REJECTION;
    if (!definite) {
      return {
        ok: true,
        removed: false,
        retained: true,
        reason: "unknown_outcome_retain_stage",
        list: null,
      };
    }
    if (!id || !stagingToken) {
      var h0 = Life.loadDetachedObservationsStrict(storage);
      return {
        ok: h0.ok,
        removed: false,
        list: h0.ok ? h0.list : [],
        code: h0.ok ? undefined : h0.code,
      };
    }
    var health = Life.loadDetachedObservationsStrict(storage);
    if (!health.ok) {
      return {
        ok: false,
        removed: false,
        code: health.code,
        reason: health.reason,
      };
    }
    var next = health.list.filter(function (o) {
      return !(
        o.clientRequestId === id &&
        o.staged === true &&
        o.stagingToken === stagingToken
      );
    });
    var removed = next.length !== health.list.length;
    if (removed) {
      var persisted = persistDetachedObservations(storage, next);
      if (!persisted.ok) {
        return {
          ok: false,
          removed: false,
          code: CHAT_DETACHED_OBS_STORAGE_FAILED,
          reason: persisted.reason,
        };
      }
    }
    return { ok: true, removed: removed, list: next };
  };

  Life.reconcileStagedTransitionsOnPageLoad = function (storage, opts) {
    opts = opts || {};
    var currentActive = opts.currentActiveThreadId
      ? String(opts.currentActiveThreadId)
      : null;
    var health = Life.loadDetachedObservationsStrict(storage);
    if (!health.ok) {
      return {
        ok: false,
        code: health.code,
        reason: health.reason,
        actions: [],
        suppressActiveClientRequestIds: [],
      };
    }
    var actions = [];
    var suppressActiveClientRequestIds = [];
    var list = health.list.slice();
    var mutated = false;
    var active = loadPersistedActiveRequest(storage);
    for (var i = 0; i < health.list.length; i++) {
      var obs = health.list[i];
      if (!obs || !obs.staged || !obs.stagingToken) continue;
      var stagedThread = obs.threadId;
      if (currentActive && stagedThread === currentActive) {
        list = list.filter(function (o) {
          return !(
            o.clientRequestId === obs.clientRequestId &&
            o.staged === true &&
            o.stagingToken === obs.stagingToken
          );
        });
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
        list = list.map(function (o) {
          if (o.clientRequestId !== obs.clientRequestId) return o;
          if (o.stagingToken !== obs.stagingToken) return o;
          return {
            clientRequestId: o.clientRequestId,
            requestId: o.requestId,
            threadId: o.threadId,
            state: o.state,
            pollingStopped: o.pollingStopped,
            updatedAt: new Date().toISOString(),
            staged: false,
            stagingToken: null,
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
      var persisted = persistDetachedObservations(storage, list);
      if (!persisted.ok) {
        return {
          ok: false,
          code: CHAT_DETACHED_OBS_STORAGE_FAILED,
          reason: persisted.reason,
          actions: actions,
          suppressActiveClientRequestIds: suppressActiveClientRequestIds,
          retainedStagedProtective: true,
        };
      }
    }
    if (
      active &&
      active.clientRequestId &&
      suppressActiveClientRequestIds.indexOf(String(active.clientRequestId)) >= 0
    ) {
      clearPersistedActiveRequest(storage);
    }
    return {
      ok: true,
      actions: actions,
      suppressActiveClientRequestIds: suppressActiveClientRequestIds,
      list: list,
    };
  };

  Life.decideSendDuringNewChatTransition = function (opts) {
    opts = opts || {};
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
  };

  Life.removeDetachedObservation = function (storage, clientRequestId, opts) {
    opts = opts || {};
    var id = String(clientRequestId || "");
    if (!id) {
      return { ok: false, list: [], removed: false, reason: "missing_id" };
    }
    var health = Life.loadDetachedObservationsStrict(storage);
    if (!health.ok) {
      return {
        ok: false,
        list: [],
        removed: false,
        code: health.code || CHAT_DETACHED_OBS_MALFORMED,
        reason: health.reason || "strict_load_failed",
      };
    }
    var target = null;
    for (var i = 0; i < health.list.length; i++) {
      if (health.list[i].clientRequestId === id) {
        target = health.list[i];
        break;
      }
    }
    if (!target) {
      return { ok: true, list: health.list, removed: false };
    }
    if (target.staged && !opts.allowStagedRemoval) {
      return {
        ok: false,
        list: health.list,
        removed: false,
        code: CHAT_DETACHED_OBS_MALFORMED,
        reason: "staged_protected",
      };
    }
    var next = health.list.filter(function (o) {
      return o.clientRequestId !== id;
    });
    var persisted = persistDetachedObservations(storage, next);
    if (!persisted.ok) {
      return {
        ok: false,
        list: health.list,
        removed: false,
        code: CHAT_DETACHED_OBS_STORAGE_FAILED,
        reason: persisted.reason || "persist_failed",
      };
    }
    return { ok: true, list: next, removed: true };
  };

  var origDecideDetachedUi = Life.decideDetachedObservationUi;
  Life.decideDetachedObservationUi = function (opts) {
    var result = origDecideDetachedUi
      ? origDecideDetachedUi(opts)
      : { action: "none" };
    var observation = opts && opts.observation;
    if (
      observation &&
      observation.staged &&
      result &&
      (result.action === "terminal_clear_detached" || result.clearDetached)
    ) {
      return {
        action: "retain_staged_terminal",
        retainDetached: true,
        clearDetached: false,
        showDetachedStatusNotice: true,
        appendBubbleToActive: false,
        mutateActiveSendIdentity: false,
        state: result.state,
        clientRequestId: observation.clientRequestId,
        threadId: observation.threadId,
      };
    }
    return result;
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
