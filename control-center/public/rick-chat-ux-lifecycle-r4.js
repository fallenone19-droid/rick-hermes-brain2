/**
 * Repair-4 browser patches for rick-chat-ux-lifecycle.
 * Loaded after rick-chat-ux-lifecycle.js; overwrites/extends RickChatUxLifecycle
 * with strict detached storage + pre-New-Chat staging (TOCTOU closure).
 * Kept aligned with control-center/lib/rick-chat-ux-lifecycle.js Repair-4 APIs.
 */
(function (root) {
  var Life = root.RickChatUxLifecycle;
  if (!Life) return;

  var DETACHED_OBS_STORAGE_KEY = Life.DETACHED_OBS_STORAGE_KEY;
  var DETACHED_OBS_MAX = Life.DETACHED_OBS_MAX;
  var CHAT_DETACHED_OBS_CAPACITY_FULL = Life.CHAT_DETACHED_OBS_CAPACITY_FULL;
  var CHAT_DETACHED_OBS_STORAGE_FAILED = Life.CHAT_DETACHED_OBS_STORAGE_FAILED;
  var CHAT_DETACHED_OBS_MALFORMED = "CHAT_DETACHED_OBS_MALFORMED";

  var isProvenTerminalState = Life.isProvenTerminalState;
  var shouldDetachActiveRequestOnNewChat = Life.shouldDetachActiveRequestOnNewChat;
  var buildDetachedObservationFromActive = Life.buildDetachedObservationFromActive;
  var clearPersistedActiveRequest = Life.clearPersistedActiveRequest;
  var countNonterminalDetached = Life.countNonterminalDetached;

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

  function loadDetachedObservationsStrict(storage) {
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
    for (var i = 0; i < parsed.length; i++) {
      var o = parsed[i];
      if (o == null || typeof o !== "object") {
        return {
          ok: false,
          list: [],
          reason: "invalid_entry",
          code: CHAT_DETACHED_OBS_MALFORMED,
        };
      }
      var hasIdentityBits = o.clientRequestId || o.requestId || o.state || o.threadId;
      if (hasIdentityBits && (!o.clientRequestId || !o.threadId)) {
        return {
          ok: false,
          list: [],
          reason: "corrupt_pending_suspect",
          code: CHAT_DETACHED_OBS_MALFORMED,
        };
      }
      if (!o.clientRequestId || !o.threadId) continue;
      list.push({
        clientRequestId: String(o.clientRequestId),
        requestId: o.requestId ? String(o.requestId) : null,
        threadId: String(o.threadId),
        state: o.state ? String(o.state) : null,
        pollingStopped: !!o.pollingStopped,
        updatedAt: o.updatedAt ? String(o.updatedAt) : null,
        staged: !!o.staged,
        stagingToken: o.stagingToken ? String(o.stagingToken) : null,
      });
    }
    return { ok: true, list: list };
  }

  function loadDetachedObservations(storage) {
    var strict = loadDetachedObservationsStrict(storage);
    if (!strict.ok) return [];
    return strict.list;
  }

  function pruneTerminalDetachedObservations(storage) {
    var health = loadDetachedObservationsStrict(storage);
    if (!health.ok) return [];
    var list = health.list;
    var kept = list.filter(function (o) {
      return !isProvenTerminalState(o.state);
    });
    if (kept.length !== list.length) {
      persistDetachedObservations(storage, kept);
    }
    return kept;
  }

  function decideDetachCapacityForNewChat(opts) {
    opts = opts || {};
    var storage = opts.storage;
    var active = opts.active || null;
    var needsDetach = shouldDetachActiveRequestOnNewChat(active);
    if (!needsDetach) {
      var h0 = loadDetachedObservationsStrict(storage);
      return {
        allow: true,
        needsDetach: false,
        nonterminalCount: h0.ok ? countNonterminalDetached(h0.list) : 0,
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
    var health = loadDetachedObservationsStrict(storage);
    if (!health.ok) {
      return {
        allow: false,
        needsDetach: true,
        reason: health.reason || "malformed",
        code: health.code || CHAT_DETACHED_OBS_MALFORMED,
        nonterminalCount: 0,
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
        list: [],
        code: "INVALID_OBS",
        reason: "missing_identity",
      };
    }
    var healthBefore = loadDetachedObservationsStrict(storage);
    if (!healthBefore.ok) {
      return {
        ok: false,
        list: [],
        code: healthBefore.code || CHAT_DETACHED_OBS_STORAGE_FAILED,
        reason: healthBefore.reason || "strict_load_failed",
      };
    }
    pruneTerminalDetachedObservations(storage);
    var health = loadDetachedObservationsStrict(storage);
    if (!health.ok) {
      return {
        ok: false,
        list: [],
        code: health.code || CHAT_DETACHED_OBS_MALFORMED,
        reason: health.reason,
      };
    }
    var list = health.list.slice();
    var id = String(obs.clientRequestId);
    var next = {
      clientRequestId: id,
      requestId: obs.requestId ? String(obs.requestId) : null,
      threadId: String(obs.threadId),
      state: obs.state ? String(obs.state) : null,
      pollingStopped: !!obs.pollingStopped,
      updatedAt: obs.updatedAt || new Date().toISOString(),
      staged: !!obs.staged,
      stagingToken: obs.stagingToken ? String(obs.stagingToken) : null,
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

  function mintStagingToken() {
    return (
      "stg_" +
      Date.now().toString(36) +
      "_" +
      Math.random().toString(36).slice(2, 10)
    );
  }

  function stageDetachedObservationBeforeNewChat(storage, opts) {
    opts = opts || {};
    var active = opts.active || null;
    var displayedThreadId = opts.displayedThreadId
      ? String(opts.displayedThreadId)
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
    var cap = decideDetachCapacityForNewChat({ storage: storage, active: active });
    if (!cap.allow) {
      return {
        ok: false,
        needsDetach: true,
        code: cap.code,
        reason: cap.reason,
      };
    }
    var candidate = buildDetachedObservationFromActive(active, displayedThreadId);
    if (!candidate) {
      return {
        ok: false,
        needsDetach: true,
        code: CHAT_DETACHED_OBS_STORAGE_FAILED,
        reason: "build_failed",
      };
    }
    var stagingToken = mintStagingToken();
    var stagedObs = {
      clientRequestId: candidate.clientRequestId,
      requestId: candidate.requestId,
      threadId: candidate.threadId,
      state: candidate.state,
      pollingStopped: candidate.pollingStopped,
      updatedAt: new Date().toISOString(),
      staged: true,
      stagingToken: stagingToken,
    };
    var up = upsertDetachedObservation(storage, stagedObs);
    if (!up.ok) {
      return {
        ok: false,
        needsDetach: true,
        code: up.code || CHAT_DETACHED_OBS_STORAGE_FAILED,
        reason: up.reason || "upsert_failed",
      };
    }
    var verify = loadDetachedObservationsStrict(storage);
    if (!verify.ok) {
      return {
        ok: false,
        needsDetach: true,
        code: verify.code || CHAT_DETACHED_OBS_MALFORMED,
        reason: "verify_load_failed",
      };
    }
    var found = null;
    for (var i = 0; i < verify.list.length; i++) {
      if (verify.list[i].clientRequestId === stagedObs.clientRequestId) {
        found = verify.list[i];
        break;
      }
    }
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
      stagingToken: stagingToken,
    };
  }

  function commitStagedDetachedOnNewChatSuccess(storage, pack) {
    pack = pack || {};
    var active = pack.active || null;
    var archivedThreadId = pack.archivedThreadId
      ? String(pack.archivedThreadId)
      : null;
    var stagingToken = pack.stagingToken ? String(pack.stagingToken) : null;
    if (!shouldDetachActiveRequestOnNewChat(active)) {
      clearPersistedActiveRequest(storage);
      return { ok: true, detached: null, activeCleared: true };
    }
    var health = loadDetachedObservationsStrict(storage);
    if (!health.ok) {
      return {
        ok: false,
        code: health.code,
        reason: health.reason,
        activeCleared: false,
      };
    }
    var id = String(active.clientRequestId);
    var list = health.list.map(function (o) {
      if (o.clientRequestId !== id) return o;
      if (stagingToken && o.stagingToken && o.stagingToken !== stagingToken) {
        return o;
      }
      return {
        clientRequestId: o.clientRequestId,
        requestId: o.requestId,
        threadId: archivedThreadId || o.threadId,
        state: o.state || active.state || "RUNNING",
        pollingStopped: !!o.pollingStopped,
        updatedAt: new Date().toISOString(),
        staged: false,
        stagingToken: null,
      };
    });
    var has = false;
    for (var i = 0; i < list.length; i++) {
      if (list[i].clientRequestId === id) {
        has = true;
        break;
      }
    }
    if (!has && archivedThreadId) {
      return {
        ok: false,
        code: CHAT_DETACHED_OBS_STORAGE_FAILED,
        reason: "staged_missing_on_commit",
        activeCleared: false,
      };
    }
    var persisted = persistDetachedObservations(storage, list);
    if (!persisted.ok) {
      return {
        ok: false,
        code: CHAT_DETACHED_OBS_STORAGE_FAILED,
        reason: persisted.reason,
        activeCleared: false,
      };
    }
    clearPersistedActiveRequest(storage);
    var detached = null;
    for (var j = 0; j < list.length; j++) {
      if (list[j].clientRequestId === id) {
        detached = list[j];
        break;
      }
    }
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

  function reconcileStagedDetachedOnNewChatFailure(storage, opts) {
    opts = opts || {};
    var id = opts.clientRequestId ? String(opts.clientRequestId) : null;
    var stagingToken = opts.stagingToken ? String(opts.stagingToken) : null;
    if (!id || !stagingToken) {
      return {
        ok: true,
        removed: false,
        list: loadDetachedObservations(storage),
      };
    }
    var health = loadDetachedObservationsStrict(storage);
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
  }

  Life.CHAT_DETACHED_OBS_MALFORMED = CHAT_DETACHED_OBS_MALFORMED;
  Life.loadDetachedObservationsStrict = loadDetachedObservationsStrict;
  Life.inspectDetachedStorageHealth = loadDetachedObservationsStrict;
  Life.loadDetachedObservations = loadDetachedObservations;
  Life.persistDetachedObservations = persistDetachedObservations;
  Life.pruneTerminalDetachedObservations = pruneTerminalDetachedObservations;
  Life.decideDetachCapacityForNewChat = decideDetachCapacityForNewChat;
  Life.upsertDetachedObservation = upsertDetachedObservation;
  Life.stageDetachedObservationBeforeNewChat = stageDetachedObservationBeforeNewChat;
  Life.commitStagedDetachedOnNewChatSuccess = commitStagedDetachedOnNewChatSuccess;
  Life.reconcileStagedDetachedOnNewChatFailure = reconcileStagedDetachedOnNewChatFailure;
})(typeof globalThis !== "undefined" ? globalThis : window);
