/**
 * Rick Chat UX — async send/reply lifecycle (no full-page navigation).
 * Authority, sensitivity, diagnostics, and Stage 2A actions stay on the server
 * via POST /api/chat → sendRickChat. This script only renders UI state.
 *
 * Roadmap Item #6: durable clientRequestId per Send; poll status when RUNNING;
 * never treat UNKNOWN as FAILED; never invent a new id on HTTP wait loss.
 * Persist active observation identity in sessionStorage across refresh.
 *
 * Session-open Stage 1 READ-ONLY probes: once-fire POST /api/chat/session-open
 * (sessionStorage + server cooldown). Not tied to poll/render/message send.
 *
 * Roadmap #10 Slice-2: Sessions rail opens USER threads via GET
 * /api/chat/threads/:id (read-only). Never mutates active pointer / expectedThreadId.
 * Search/FTS/memory stay out of scope.
 */
(function () {
  const form = document.getElementById("rick-chat-form");
  const thread = document.getElementById("chat-thread");
  const input = document.getElementById("chat-input");
  const csrfInput = document.getElementById("rick-chat-csrf");
  const sendBtn = document.getElementById("chat-send-btn");
  // Stop (item 10): visible only while a reply is running; posts /api/chat/stop (same CSRF token as Send).
  const stopBtn = document.getElementById("chat-stop-btn");
  const refreshBtn = document.getElementById("chat-refresh-btn");
  if (stopBtn) {
    stopBtn.addEventListener("click", function () {
      stopBtn.disabled = true;
      stopBtn.textContent = "Stopping…";
      fetch("/api/chat/stop", { method: "POST", headers: { "content-type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ csrf: csrfInput ? csrfInput.value : "" }) })
        .then(function (r) { return r.json(); })
        .then(function (d) { const st = document.getElementById("chat-composer-status"); if (d && d.message && st) { st.hidden = false; st.textContent = d.message; } })
        .catch(function () { stopBtn.disabled = false; stopBtn.textContent = "■ Stop"; });
    });
  }
  const working = document.getElementById("chat-working");
  const workingText = document.getElementById("chat-working-text");
  const composerStatus = document.getElementById("chat-composer-status");
  const viewBanner = document.getElementById("chat-view-banner");

  if (!form || !thread || !input || !csrfInput) return;
  if (form.getAttribute("data-rick-chat-async") !== "1") return;

  const endpoint = form.getAttribute("data-rick-chat-endpoint") || "/api/chat";
  const sessionOpenEndpoint =
    form.getAttribute("data-rick-chat-session-open") ||
    "/api/chat/session-open";
  const newChatEndpoint =
    form.getAttribute("data-rick-chat-new") || "/api/chat/new";
  const ensureActiveEndpoint =
    form.getAttribute("data-rick-chat-ensure") || "/api/chat/ensure-active";
  const threadsEndpoint =
    form.getAttribute("data-rick-chat-threads") || "/api/chat/threads";
  const SESSION_OPEN_STORAGE_KEY = "rick.cc.chatSessionOpenDiag.v1";
  let newChatInFlight = false;
  let openThreadInFlight = false;
  let ensureActiveInFlight = false;
  const Life =
    typeof globalThis !== "undefined" && globalThis.RickChatUxLifecycle
      ? globalThis.RickChatUxLifecycle
      : null;

  // Repair-10 CLASS 4: capability gate before wiring async Roadmap-10 ops.
  // Fail closed → leave full-page legacy form (server expectedThread protections).
  const lifeCap =
    Life && typeof Life.assertLifecycleCapabilities === "function"
      ? Life.assertLifecycleCapabilities(Life)
      : { ok: false, reason: "life_absent" };
  if (!lifeCap.ok) {
    if (composerStatus) {
      composerStatus.hidden = false;
      composerStatus.textContent =
        "Chat safety lifecycle unavailable (" +
        (lifeCap.reason || "missing") +
        "). Using server form path — async Send/New Chat disabled.";
    }
    form.removeAttribute("data-rick-chat-async");
    return;
  }
  // Repair-11: tenant-scope observation storage before any ACTIVE/DETACHED I/O.
  const obsScopeAttr = form.getAttribute("data-rick-chat-obs-scope") || "legacy";
  const scopeSet =
    typeof Life.setObservationStorageScope === "function"
      ? Life.setObservationStorageScope(obsScopeAttr)
      : { ok: false, reason: "scope_api_missing" };
  if (!scopeSet.ok) {
    if (composerStatus) {
      composerStatus.hidden = false;
      composerStatus.textContent =
        "Chat observation storage scope invalid — async Send/New Chat disabled.";
    }
    form.removeAttribute("data-rick-chat-async");
    return;
  }
  // Scoped keys derive from these bases (Repair-11 tenant observation scope).
  const DETACHED_OBS_STORAGE_KEY = Life.DETACHED_OBS_STORAGE_KEY;
  const DETACHED_OBS_MAX = Life.DETACHED_OBS_MAX;
  void DETACHED_OBS_STORAGE_KEY;
  const NEAR_BOTTOM_PX = 96;
  /** Client HTTP wait — observation may continue via status poll after this. */
  const RICK_CHAT_REQUEST_TIMEOUT_MS = 150_000;
  const POLL_INTERVAL_MS = 2000;
  /**
   * Poll ceiling = time since the server LAST ANSWERED about this request,
   * not total wall time. Rick's build jobs routinely run past 15 minutes;
   * while the server keeps saying QUEUED/RUNNING we keep polling. Only when
   * the status endpoint has been unreachable/unverifiable for this long do we
   * stop and show honest UNKNOWN (identity retained; Refresh rechecks).
   */
  const POLL_MAX_MS = 15 * 60 * 1000;
  let inFlight = false;
  let stickToBottom = true;
  let sessionOpenInFlight = false;
  /** @type {string|null} */
  let activeClientRequestId = null;
  /** @type {string|null} */
  let activeRequestId = null;
  /** When poll ceiling hits, keep identity but stop active polling. */
  let pollCeilingReached = false;
  /**
   * After New Chat success, suppress active-thread observation mutations so a
   * still-settling RA fetch/poll cannot clear or contaminate thread B.
   */
  let suppressActiveObservation = false;
  /** @type {Record<string, boolean>} */
  let detachedPollStarted = Object.create(null);

  function sessionStore() {
    return typeof sessionStorage !== "undefined" ? sessionStorage : null;
  }

  function expectedThreadInput() {
    return document.getElementById("rick-chat-expected-thread");
  }

  function currentActiveThreadId() {
    const fromThread = thread.getAttribute("data-active-thread-id") || "";
    if (fromThread) return fromThread;
    // Fallback: SSR hidden expectedThreadId (same write target).
    const expected = expectedThreadInput();
    return (expected && expected.value) || "";
  }

  function applyEnsuredActiveThreadId(threadId) {
    const id = threadId ? String(threadId) : "";
    if (!id) return false;
    thread.setAttribute("data-active-thread-id", id);
    const expected = expectedThreadInput();
    if (expected) expected.value = id;
    return true;
  }

  // On a computer the conversation is its own scrolling box; on a phone the whole page scrolls instead (phone layout).
  function pageScrolls() {
    if (typeof getComputedStyle !== "function" || typeof thread.getBoundingClientRect !== "function") return false;
    return getComputedStyle(form).position === "fixed"; // phone.css pins the message box to the screen
  }

  /** How far the page is from showing the end of the conversation just above the message box (phone layout). */
  function pageGap() {
    const box = form.getBoundingClientRect();
    return Math.max(thread.getBoundingClientRect().bottom - box.top, box.bottom - window.innerHeight);
  }

  function isNearBottom() {
    if (pageScrolls()) return pageGap() <= NEAR_BOTTOM_PX;
    const gap = thread.scrollHeight - thread.scrollTop - thread.clientHeight;
    return gap <= NEAR_BOTTOM_PX;
  }

  function scrollThreadToLatest(force) {
    if (!force && !stickToBottom) return;
    if (pageScrolls()) {
      if (thread.offsetParent === null) return; // the Jobs screen is showing, not the chat
      const gap = pageGap();
      if (gap > 0) window.scrollBy(0, gap);
      return;
    }
    thread.scrollTop = thread.scrollHeight;
  }

  /**
   * A chat opens at its newest message (Michael, 2027-01-01) and stays there while pictures and formatting still load,
   * until Michael scrolls, taps or types.
   */
  let holdAtLatest = false;
  function openAtLatest() {
    stickToBottom = true;
    holdAtLatest = true;
    scrollThreadToLatest(true);
    if (typeof window.addEventListener !== "function") return; // the small test page has no events of its own
    [0, 150, 500, 1500].forEach(function (ms) { setTimeout(keepAtLatest, ms); });
  }
  function keepAtLatest() {
    if (holdAtLatest) { stickToBottom = true; scrollThreadToLatest(true); }
  }

  thread.addEventListener("scroll", function () {
    stickToBottom = isNearBottom();
  });
  if (typeof window.addEventListener === "function") {
    thread.addEventListener("load", keepAtLatest, true); // a picture finished loading
    window.addEventListener("load", keepAtLatest);
    window.addEventListener("hashchange", function () { if (pageScrolls()) openAtLatest(); }); // back from the phone's Jobs screen
    window.addEventListener("scroll", function () { if (pageScrolls()) stickToBottom = isNearBottom(); }, { passive: true });
    ["wheel", "touchmove", "mousedown", "keydown"].forEach(function (ev) {
      window.addEventListener(ev, function () { holdAtLatest = false; }, { passive: true, capture: true });
    });
    try { if (window.history && "scrollRestoration" in window.history) window.history.scrollRestoration = "manual"; } catch (_e) { void _e; }
  }

  function setWorking(on, label) {
    if (!working) return;
    if (on) {
      if (workingText) {
        workingText.textContent = label || "Rick is working…";
      }
      working.hidden = false;
      form.classList.add("is-working");
      if (composerStatus) {
        composerStatus.hidden = false;
        composerStatus.textContent = label || "Sending…";
      }
    } else {
      working.hidden = true;
      form.classList.remove("is-working");
      if (composerStatus) {
        composerStatus.hidden = true;
        composerStatus.textContent = "";
      }
    }
  }

  function removeHint() {
    const hint = thread.querySelector('[data-chat-hint="1"]');
    if (hint) hint.remove();
  }

  /** "9:21 PM" today, "Oct 16, 9:21 PM" on another day (Michael's time zone), full date as the hover text (same rule as lib/chat-clock.js). */
  function chatClock(iso) {
    const d = new Date(iso);
    if (!iso || isNaN(d.getTime())) return { text: "", full: "" };
    const f = function (opts, x) {
      return new Intl.DateTimeFormat("en-US", Object.assign({ timeZone: "America/New_York" }, opts)).format(x);
    };
    const day = function (x) {
      return f({ year: "numeric", month: "2-digit", day: "2-digit" }, x);
    };
    const time = f({ hour: "numeric", minute: "2-digit" }, d);
    return {
      text: day(d) === day(new Date()) ? time : f({ month: "short", day: "numeric" }, d) + ", " + time,
      full: f({ dateStyle: "medium", timeStyle: "medium" }, d),
    };
  }

  /** When the server answers, the sent message's time becomes the server's time, in the same readable form ("9:21 PM"), never a raw stamp. */
  function stampSentMessage(el, iso) {
    const note = el && el.querySelector ? el.querySelector(".note") : null;
    const when = note && note.querySelector ? note.querySelector("time") : null;
    if (!when || !iso) return;
    const clock = chatClock(iso);
    when.setAttribute("datetime", iso);
    when.setAttribute("title", clock.full);
    when.textContent = clock.text;
  }

  function appendBubble(opts) {
    const role = opts.role === "user" ? "user" : "rick";
    const el = document.createElement("div");
    el.className =
      "chat-bubble " +
      role +
      (opts.pending ? " chat-pending" : "") +
      (opts.error ? " chat-error" : "");
    if (opts.messageId) el.setAttribute("data-message-id", opts.messageId);
    if (opts.clientRequestId)
      el.setAttribute("data-client-request-id", opts.clientRequestId);
    if (opts.thinking) el.setAttribute("data-think", opts.thinking);
    if (opts.changes) el.setAttribute("data-changes", opts.changes);
    el.setAttribute("data-role", role === "user" ? "user" : "assistant");
    const note = document.createElement("div");
    note.className = "note";
    const who = document.createElement("span");
    who.className = "who";
    who.textContent = role === "user" ? "You" : "Rick";
    const when = document.createElement("time");
    const clock = chatClock(opts.createdAt || new Date().toISOString());
    when.setAttribute("datetime", opts.createdAt || new Date().toISOString());
    when.setAttribute("title", clock.full);
    when.textContent = clock.text;
    note.appendChild(who);
    note.appendChild(when);
    const body = document.createElement("div");
    body.className = "chat-bubble-body";
    body.textContent = opts.content || "";
    el.appendChild(note);
    el.appendChild(body);
    thread.appendChild(el);
    return el;
  }

  let inFlightSince = 0;
  const CONTINUE_HINT = "Click here to keep talking in this chat…";
  const FOCUS_KEY = "rick.cc.chatFocusAfterContinue.v1";
  let readonlyView = false; // an older chat is on screen: a click in the message box makes it the current chat (continueViewedChat)

  function showSendError(reason, content) {
    appendBubble({
      role: "assistant",
      content: content || ("Send stopped (" + reason + ")."),
      error: true,
    });
    stickToBottom = true;
    scrollThreadToLatest(true);
  }

  function setBusy(busy) {
    // Send-path busy only — must NOT disable New Chat controls.
    const next = !!busy;
    if (next && !inFlight) inFlightSince = Date.now();
    if (!next) inFlightSince = 0;
    inFlight = next;
    input.disabled = next && !readonlyView;
    if (sendBtn) sendBtn.disabled = next || readonlyView;
    if (stopBtn) { stopBtn.hidden = !next; if (!next) { stopBtn.disabled = false; stopBtn.textContent = "■ Stop"; } }
  }

  function setNewChatButtonsDisabled(disabled) {
    const newBtnsLocal = document.querySelectorAll("button[data-rick-chat-new]");
    for (let i = 0; i < newBtnsLocal.length; i++) {
      newBtnsLocal[i].disabled = !!disabled;
    }
  }

  function mintClientRequestId() {
    if (typeof crypto !== "undefined" && crypto.randomUUID) {
      return "creq_" + crypto.randomUUID().replace(/-/g, "");
    }
    return (
      "creq_" +
      Date.now().toString(36) +
      "_" +
      Math.random().toString(36).slice(2, 12)
    );
  }

  function statusUrl(requestKey) {
    const url = Life.statusObservationUrl(requestKey);
    // Repair-12: typed URL helper may return null for non-string identities.
    return url || "/api/chat/request/invalid-identity";
  }

  /**
   * Persist ACTIVE observation — must prove durable write before consequential send.
   * @param {object} state
   * @returns {{ ok: boolean, reason?: string }}
   */
  function persistActiveRequest(state) {
    const storage =
      typeof sessionStorage !== "undefined" ? sessionStorage : null;
    return Life.persistActiveRequest(storage, state) || { ok: false };
  }

  function loadPersistedActiveRequest() {
    const storage =
      typeof sessionStorage !== "undefined" ? sessionStorage : null;
    const strict = Life.loadActiveRequestStrict(storage);
    if (strict.health === Life.ACTIVE_HEALTH_VALUE) return strict.value;
    return null;
  }

  function clearActiveIdentity(reason, statusData) {
    const storage =
      typeof sessionStorage !== "undefined" ? sessionStorage : null;
    const opts =
      reason && typeof reason === "object"
        ? Object.assign({}, reason)
        : { reason: reason || "NO_DETACH_NEEDED_AFTER_NEW_CHAT" };
    const clearReason = opts.reason;
    if (clearReason === "PROVEN_TERMINAL") {
      opts.statusData = statusData;
    }
    // Repair-11: durable clear must succeed before in-memory identity disappears.
    const cleared = Life.clearActiveRequestObservation(storage, opts);
    const finishedRequest =
      clearReason === "PROVEN_TERMINAL" ||
      clearReason === "DEFINITE_PRE_EXECUTION_REJECTION";
    if (!cleared || !cleared.ok) {
      if (finishedRequest) {
        // A completed or rejected send must not lock the composer.
        activeClientRequestId = null;
        activeRequestId = null;
        pollCeilingReached = false;
        suppressActiveObservation = false;
        return {
          ok: true,
          cleared: false,
          memoryOnly: true,
          reason: (cleared && cleared.reason) || "active_clear_failed",
        };
      }
      suppressActiveObservation = true;
      if (composerStatus) {
        composerStatus.hidden = false;
        composerStatus.textContent =
          "Active request identity could not be cleared from storage — new work suppressed until refresh.";
      }
      return {
        ok: false,
        partial: true,
        activeCleared: false,
        retainActive: true,
        reason: (cleared && cleared.reason) || "active_clear_failed",
        code: (cleared && cleared.code) || null,
      };
    }
    activeClientRequestId = null;
    activeRequestId = null;
    pollCeilingReached = false;
    return { ok: true, cleared: true, alreadyEmpty: !!cleared.alreadyEmpty };
  }

  // --- Self-heal for a Send wedged by a stale ACTIVE identity (Michael, 2027-01-02) ---
  // Symptom: "Cannot durably persist request identity (active_identity_replace_forbidden)".
  // Cause: the browser still holds a prior request as live (QUEUED/RUNNING) while the server
  // already finished it — e.g. the app was backgrounded on the phone before the reply landed, so
  // the local marker never moved to terminal. The age-based stale sweep only frees it after the
  // full request timeout (and never at all when the marker carries no timestamp), so Send stays
  // blocked. Fix: ask the server for that request's real state and, ONLY on proof it is not live,
  // drop the ghost marker and resend. Any ambiguity keeps the block (never double-send live work).
  let reconcileResendInFlight = false;
  let autoResendGuard = 0;

  function appendActiveBlockedBubble(reason) {
    appendBubble({
      role: "assistant",
      content:
        "Cannot durably persist request identity (" +
        (reason || "storage_failed") +
        ") — send blocked to keep the request observable.",
      error: true,
    });
    stickToBottom = true;
    scrollThreadToLatest(true);
  }

  function forceDropStaleActiveIdentity() {
    // Last-resort local drop. Reached only after the server has PROVEN the request is not live
    // (terminal state) or has no record of it at all — so there is nothing left to keep observable.
    try {
      const st = sessionStore();
      if (st) st.removeItem(Life.activeReqStorageKey());
    } catch (_e) {
      void _e;
    }
    activeClientRequestId = null;
    activeRequestId = null;
    pollCeilingReached = false;
    suppressActiveObservation = false;
  }

  function resubmitAfterReconcile() {
    if (!input || !String(input.value || "").trim()) return;
    if (autoResendGuard >= 1) {
      appendActiveBlockedBubble("resend_capped");
      return;
    }
    autoResendGuard += 1;
    if (typeof form.requestSubmit === "function") form.requestSubmit();
    else form.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
  }

  function reconcileStuckIdentityThenResend(stored) {
    if (reconcileResendInFlight) {
      appendActiveBlockedBubble("reconcile_in_flight");
      return;
    }
    const lookupId = stored && (stored.requestId || stored.clientRequestId);
    if (!lookupId) {
      // No server handle and not stale by age: an unobservable ghost. Drop it so Send is not
      // wedged forever, then resend.
      forceDropStaleActiveIdentity();
      resubmitAfterReconcile();
      return;
    }
    reconcileResendInFlight = true;
    setWorking(true, "Checking the last request…");
    fetch("/api/chat/request/" + encodeURIComponent(lookupId), {
      method: "GET",
      credentials: "same-origin",
      headers: { Accept: "application/json" },
    })
      .then(function (r) {
        if (r.status === 404) return { kind: "not_found" };
        if (!r.ok) return { kind: "http_error", status: r.status };
        return r.json().then(function (d) {
          return { kind: "status", data: d };
        });
      })
      .then(function (out) {
        reconcileResendInFlight = false;
        setWorking(false);
        if (out.kind === "not_found") {
          // Server has no such request → the local marker points at nothing. Drop and resend.
          forceDropStaleActiveIdentity();
          resubmitAfterReconcile();
          return;
        }
        if (out.kind === "status" && out.data && isProvenTerminalState(out.data.state)) {
          const cleared = clearActiveIdentity("PROVEN_TERMINAL", out.data);
          if (!cleared || !cleared.ok) forceDropStaleActiveIdentity();
          resubmitAfterReconcile();
          return;
        }
        // Server says still live (QUEUED/RUNNING/UNKNOWN) or state unreadable → honest block.
        appendActiveBlockedBubble(
          out.kind === "status"
            ? (out.data && out.data.state) || "still_live"
            : out.kind === "http_error"
              ? "server_" + out.status
              : out.kind,
        );
      })
      .catch(function () {
        reconcileResendInFlight = false;
        setWorking(false);
        appendActiveBlockedBubble("reconcile_failed");
      });
  }

  function rememberActiveIdentity(clientRequestId, requestId, state) {
    if (suppressActiveObservation) return { ok: false, reason: "suppressed" };
    activeClientRequestId = clientRequestId || activeClientRequestId;
    if (requestId) activeRequestId = requestId;
    const threadId = currentActiveThreadId() || null;
    if (!threadId) {
      return { ok: false, reason: "missing_thread_provenance" };
    }
    return persistActiveRequest({
      clientRequestId: activeClientRequestId,
      requestId: activeRequestId,
      // Observation provenance only — never server write authority.
      threadId: threadId,
      state: state || null,
      pollingStopped: pollCeilingReached,
    });
  }

  function loadDetachedObservations() {
    return Life.loadDetachedObservations(sessionStore());
  }

  function loadDetachedObservationsStrict() {
    return Life.loadDetachedObservationsStrict(sessionStore());
  }

  function applyVerifiedDetachedStatus(observation, statusData) {
    return Life.applyVerifiedStatusObservation(sessionStore(), {
      observation: observation,
      statusData: statusData,
    });
  }

  function showDetachedStatusNotice(text) {
    if (!composerStatus) return;
    composerStatus.hidden = false;
    composerStatus.textContent = text;
  }

  function isProvenTerminalState(state) {
    return Life.isProvenTerminalState(state);
  }

  function renderTerminalFromData(data, pendingEl, opts) {
    if (suppressActiveObservation) return;
    const options = opts || {};
    const state = data && data.state;
    const isUnknown =
      !!(data && (data.unknown || state === "UNKNOWN"));

    setWorking(false);
    setBusy(false);
    if (pendingEl) pendingEl.classList.remove("chat-pending");
    if (data && data.userMessage && data.userMessage.messageId && pendingEl) {
      pendingEl.setAttribute("data-message-id", data.userMessage.messageId);
      stampSentMessage(pendingEl, data.userMessage.createdAt);
    }

    if (isUnknown) {
      // UNKNOWN is honest + identity retained for later observation (no auto-retry).
      rememberActiveIdentity(
        (data && data.clientRequestId) || activeClientRequestId,
        (data && data.requestId) || activeRequestId,
        "UNKNOWN",
      );
      appendBubble({
        role: "assistant",
        content:
          "Request state is UNKNOWN. Rick will not automatically repeat this action. Identity retained for observation.",
        error: true,
        messageId: data.reply && data.reply.messageId,
        createdAt: data.reply && data.reply.createdAt,
        clientRequestId:
          (data && data.clientRequestId) || activeClientRequestId,
      });
      stickToBottom = true;
      scrollThreadToLatest(true);
      return;
    }

    if (isProvenTerminalState(state) || options.forceClearIdentity) {
      clearActiveIdentity(
        isProvenTerminalState(state)
          ? "PROVEN_TERMINAL"
          : "DEFINITE_PRE_EXECUTION_REJECTION",
        data,
      );
    }

    if (!data || data.ok === false) {
      const errText =
        (data && (data.error || data.detail || (data.reply && data.reply.content))) ||
        "Chat request failed. No fabricated reply.";
      if (isProvenTerminalState(state) || options.forceClearIdentity) {
        clearActiveIdentity(
          isProvenTerminalState(state)
            ? "PROVEN_TERMINAL"
            : "DEFINITE_PRE_EXECUTION_REJECTION",
          data,
        );
      }
      appendBubble({
        role: "assistant",
        content: String(errText),
        error: true,
        messageId: data && data.reply && data.reply.messageId,
        createdAt: data && data.reply && data.reply.createdAt,
      });
      stickToBottom = true;
      scrollThreadToLatest(true);
      return;
    }

    const reply = data.reply || {};
    const content =
      reply.content ||
      data.error ||
      "Rick returned an empty response. No fabricated reply.";
    // Avoid duplicate assistant bubble if already rendered for this message id.
    if (
      reply.messageId &&
      thread.querySelector('[data-message-id="' + reply.messageId + '"]')
    ) {
      stickToBottom = true;
      scrollThreadToLatest(true);
      return;
    }
    appendBubble({
      role: "assistant",
      content: content,
      messageId: reply.messageId,
      createdAt: reply.createdAt,
      thinking: (reply.meta && typeof reply.meta.thinking === "string") ? reply.meta.thinking : "",
      changes: (reply.meta && Array.isArray(reply.meta.changes) && reply.meta.changes.length) ? JSON.stringify(reply.meta.changes) : "",
      error: data.ok === false,
    });
    if (data.jobCreated && window.RickChatJobWatch) {
      try {
        window.RickChatJobWatch.watch(data.jobCreated, reply.createdAt);
      } catch (_e) {
        void _e;
      }
    }
    stickToBottom = true;
    scrollThreadToLatest(true);
  }

  /**
   * One status recheck of the SAME request identity (no POST, no new id).
   * Used on page load after an UNKNOWN and by the Refresh button. If the
   * server says the request is still running, active polling resumes;
   * if it is terminal, the reply renders in place.
   */
  function recheckActiveRequest(key, csrf) {
    setBusy(false);
    setWorking(false);
    if (composerStatus) {
      composerStatus.hidden = false;
      composerStatus.textContent =
        "Rechecking prior request (same id retained — observation only)…";
    }
    return fetch(statusUrl(key), {
      method: "GET",
      credentials: "same-origin",
      headers: { Accept: "application/json", "X-CSRF-Token": csrf || "" },
    })
      .then(function (res) {
        return res.json().then(function (data) {
          return { res: res, data: data };
        });
      })
      .then(function (pack) {
        if (suppressActiveObservation) return;
        const data = pack.data;
        if (!pack.res.ok || !data) {
          if (composerStatus) {
            composerStatus.textContent =
              "Prior request UNKNOWN (same id retained — observation only)";
          }
          return;
        }
        if (data.inProgress || data.state === "QUEUED" || data.state === "RUNNING") {
          pollCeilingReached = false;
          setBusy(true);
          pollUntilTerminal(key, null, csrf);
          return;
        }
        renderTerminalFromData(
          {
            ok: data.state === "COMPLETED",
            unknown: data.state === "UNKNOWN" || data.unknown,
            reply: data.reply,
            userMessage: data.userMessage,
            error: data.lastError || data.lastErrorCode,
            state: data.state,
            clientRequestId: data.clientRequestId || activeClientRequestId,
            requestId: data.requestId,
          },
          null,
        );
      })
      .catch(function () {
        /* keep identity; user can refresh again */
        if (composerStatus) {
          composerStatus.textContent =
            "Prior request UNKNOWN (same id retained — observation only)";
        }
      });
  }

  /**
   * Refresh: recheck the remembered request in place when there is one;
   * otherwise reload the page so the transcript matches the server.
   */
  function refreshChat() {
    const key = activeRequestId || activeClientRequestId;
    if (key && (pollCeilingReached || !inFlight)) {
      recheckActiveRequest(key, csrfInput.value);
      return;
    }
    if (key && inFlight) {
      // Still actively polling — nothing stale to recheck.
      if (composerStatus) {
        composerStatus.hidden = false;
        composerStatus.textContent = "Still observing the running request…";
      }
      return;
    }
    window.location.reload();
  }

  /** Add a Refresh action to an UNKNOWN bubble (same request id, no POST). */
  function attachRefreshAction(bubbleEl) {
    if (!bubbleEl) return;
    const body = bubbleEl.querySelector(".chat-bubble-body") || bubbleEl;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "secondary chat-refresh-inline";
    btn.setAttribute("data-rick-chat-refresh", "1");
    btn.textContent = "⟳ Refresh";
    btn.title = "Recheck this same request — no retry, no new request";
    btn.addEventListener("click", function () {
      refreshChat();
    });
    body.appendChild(document.createElement("br"));
    body.appendChild(btn);
  }

  if (refreshBtn) {
    refreshBtn.addEventListener("click", function () {
      refreshChat();
    });
  }

  /**
   * Poll observation-only status for the SAME request identity.
   * Never POSTs again; never mints a new clientRequestId.
   * Poll ceiling may stop active polling but must NOT discard identity.
   */
  function pollUntilTerminal(requestKey, pendingEl, csrf) {
    const started = Date.now();
    let lastGoodStatusAt = started;
    const observedClientRequestId = activeClientRequestId;
    setWorking(true, "Rick is still working…");
    if (composerStatus) {
      composerStatus.hidden = false;
      composerStatus.textContent = "Running… (same request)";
    }
    rememberActiveIdentity(
      activeClientRequestId,
      requestKey !== activeClientRequestId ? requestKey : activeRequestId,
      "RUNNING",
    );

    function tick() {
      if (suppressActiveObservation) return;
      if (
        observedClientRequestId &&
        activeClientRequestId &&
        !Life.statusBelongsToActiveSend(
          observedClientRequestId,
          activeClientRequestId,
        )
      ) {
        return;
      }
      if (Date.now() - lastGoodStatusAt > POLL_MAX_MS) {
        // Ceiling: no verified server answer for POLL_MAX_MS — stop polling, keep identity, show honest UNKNOWN.
        const ceiling = Life.decideOnPollCeiling({
          clientRequestId: activeClientRequestId,
          requestId: activeRequestId || requestKey,
        });
        pollCeilingReached = true;
        rememberActiveIdentity(
          ceiling.clientRequestId,
          ceiling.requestId,
          ceiling.state || "UNKNOWN",
        );
        const ceilingBubble = appendBubble({
          role: "assistant",
          content:
            "Request state is UNKNOWN after waiting: Rick's server has not answered about this request for 15 minutes. Rick will not automatically repeat this action. Identity retained — press Refresh to recheck the same request.",
          error: true,
          clientRequestId: activeClientRequestId,
        });
        attachRefreshAction(ceilingBubble);
        setWorking(false);
        setBusy(false);
        if (pendingEl) pendingEl.classList.remove("chat-pending");
        return;
      }
      fetch(statusUrl(requestKey), {
        method: "GET",
        credentials: "same-origin",
        headers: { Accept: "application/json", "X-CSRF-Token": csrf || "" },
      })
        .then(function (res) {
          return res.json().then(function (data) {
            return { res: res, data: data };
          });
        })
        .then(function (pack) {
          if (suppressActiveObservation) return;
          const data = pack.data;
          if (!data || !pack.res.ok) {
            setTimeout(tick, POLL_INTERVAL_MS);
            return;
          }
          // Repair-10: strict status identity for ACTIVE poll (proven API).
          const v = Life.verifyStatusObservationIdentity(
            {
              clientRequestId: activeClientRequestId,
              requestId: activeRequestId,
              threadId: currentActiveThreadId() || null,
            },
            data,
          );
          if (!v.ok) {
            setTimeout(tick, POLL_INTERVAL_MS);
            return;
          }
          if (v.bindRequestId) activeRequestId = v.bindRequestId;
          lastGoodStatusAt = Date.now();
          const decision = Life.decideAfterStatusPayload(
            data,
            activeClientRequestId,
          );
          rememberActiveIdentity(
            activeClientRequestId,
            activeRequestId,
            data.state,
          );
          if (
            (decision && decision.action === "continue_poll") ||
            (!decision &&
              (data.inProgress ||
                data.state === "QUEUED" ||
                data.state === "RUNNING"))
          ) {
            setTimeout(tick, POLL_INTERVAL_MS);
            return;
          }
          // Unrecognized / future status — retain identity, honest warning (no clear).
          if (
            decision &&
            (decision.action === "render_unrecognized_retain" ||
              (decision.retainIdentity &&
                !decision.clearIdentity &&
                decision.action !== "render_unknown" &&
                decision.action !== "render_terminal_clear"))
          ) {
            rememberActiveIdentity(
              activeClientRequestId,
              activeRequestId,
              data.state || "UNKNOWN",
            );
            appendBubble({
              role: "assistant",
              content:
                "Request state is unrecognized. Rick will not automatically retry. Identity retained for observation.",
              error: true,
              clientRequestId: activeClientRequestId,
            });
            setWorking(false);
            setBusy(false);
            if (pendingEl) pendingEl.classList.remove("chat-pending");
            return;
          }
          // Map status payload into render shape.
          renderTerminalFromData(
            {
              ok: data.state === "COMPLETED",
              unknown: data.state === "UNKNOWN" || data.unknown,
              reply: data.reply,
              userMessage: data.userMessage,
              error: data.lastError || data.lastErrorCode,
              state: data.state,
              clientRequestId: data.clientRequestId,
              requestId: data.requestId,
            },
            pendingEl,
          );
        })
        .catch(function () {
          if (suppressActiveObservation) return;
          setTimeout(tick, POLL_INTERVAL_MS);
        });
    }
    setTimeout(tick, POLL_INTERVAL_MS);
  }

  /**
   * Observe a detached/archived-thread request (RA after New Chat).
   * NEVER appends assistant bubbles into the active thread transcript.
   * NEVER mutates active-thread send identity (RB).
   * NEVER cancels server execution.
   */
  function pollDetachedUntilSettled(obs, csrf) {
    if (!obs || !obs.clientRequestId || !obs.threadId) return;
    const id = obs.clientRequestId;
    if (detachedPollStarted[id]) return;
    detachedPollStarted[id] = true;
    const requestKey = obs.requestId || obs.clientRequestId;
    const started = Date.now();
    let current = {
      clientRequestId: obs.clientRequestId,
      requestId: obs.requestId || null,
      threadId: obs.threadId,
      state: obs.state || null,
      pollingStopped: !!obs.pollingStopped,
      staged: obs.staged === true,
      stagingToken: obs.stagingToken || null,
    };

    function finishDetachedNotice(msg) {
      showDetachedStatusNotice(msg);
    }

    let lastGoodStatusAt = started;
    function tick() {
      if (Date.now() - lastGoodStatusAt > POLL_MAX_MS) {
        // Ceiling: no verified status for POLL_MAX_MS — do not mutate detached store.
        current.pollingStopped = true;
        current.state = "UNKNOWN";
        finishDetachedNotice(
          "Prior chat request UNKNOWN (archived thread — still observing same id)",
        );
        return;
      }
      fetch(statusUrl(requestKey), {
        method: "GET",
        credentials: "same-origin",
        headers: { Accept: "application/json", "X-CSRF-Token": csrf || "" },
      })
        .then(function (res) {
          return res.json().then(function (data) {
            return { res: res, data: data };
          });
        })
        .then(function (pack) {
          const data = pack.data;
          if (!data || !pack.res.ok) {
            setTimeout(tick, POLL_INTERVAL_MS);
            return;
          }
          // Repair-10: verify identity BEFORE rebind / terminal clear.
          const verified = Life.verifyStatusObservationIdentity(
            {
              clientRequestId: current.clientRequestId,
              requestId: current.requestId || null,
              threadId: current.threadId,
            },
            data,
          );
          if (!verified.ok) {
            setTimeout(tick, POLL_INTERVAL_MS);
            return;
          }
          if (verified.bindRequestId) current.requestId = verified.bindRequestId;
          lastGoodStatusAt = Date.now();
          const ui = Life.decideDetachedObservationUi({
            observation: current,
            activeThreadId: currentActiveThreadId(),
            statusData: data,
          });
          // Hard wall: never contaminate active transcript or send identity.
          if (ui.appendBubbleToActive || ui.mutateActiveSendIdentity) {
            applyVerifiedDetachedStatus(current, data);
            return;
          }
          if (ui.action === "continue_poll") {
            applyVerifiedDetachedStatus(current, data);
            setTimeout(tick, POLL_INTERVAL_MS);
            return;
          }
          if (
            ui.action === "retain_unknown" ||
            ui.action === "retain_unrecognized" ||
            ui.action === "retain_staged_terminal"
          ) {
            applyVerifiedDetachedStatus(current, data);
            if (ui.showDetachedStatusNotice) {
              finishDetachedNotice(
                ui.action === "retain_staged_terminal"
                  ? "Prior request finished while New Chat transition unresolved — identity retained"
                  : ui.action === "retain_unknown"
                    ? "Prior chat request UNKNOWN (archived — identity retained)"
                    : "Prior chat request state unrecognized (archived — identity retained)",
              );
            }
            return;
          }
          if (ui.action === "terminal_clear_detached" || ui.clearDetached) {
            const termState = data.state;
            const cleared = applyVerifiedDetachedStatus(current, data);
            if (!cleared || !cleared.ok || cleared.removed === false) {
              return;
            }
            delete detachedPollStarted[id];
            if (ui.showDetachedStatusNotice) {
              finishDetachedNotice(
                "Prior chat on archived thread finished (" +
                  (termState || "terminal") +
                  ") — not shown in this chat",
              );
            }
            return;
          }
          applyVerifiedDetachedStatus(current, data);
        })
        .catch(function () {
          setTimeout(tick, POLL_INTERVAL_MS);
        });
    }
    setTimeout(tick, POLL_INTERVAL_MS);
  }

  /**
   * After POST /api/chat has been initiated, ambiguous transport failure does
   * not prove non-execution — keep SAME clientRequestId and observe via GET.
   * (Decision helpers call Life.shouldObserveAfterTransportFailure directly.)
   */

  openAtLatest();

  function maybeRunSessionOpenDiagnostics() {
    if (sessionOpenInFlight) return;
    try {
      if (
        typeof sessionStorage !== "undefined" &&
        sessionStorage.getItem(SESSION_OPEN_STORAGE_KEY) === "1"
      ) {
        return;
      }
    } catch (_e) {
      void _e;
    }

    const csrf = csrfInput.value;
    if (!csrf) return;

    sessionOpenInFlight = true;
    fetch(sessionOpenEndpoint, {
      method: "POST",
      credentials: "same-origin",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ csrf: csrf }),
    })
      .then(async function (res) {
        let data = null;
        try {
          data = await res.json();
        } catch (_e) {
          void _e;
          data = null;
        }
        try {
          if (typeof sessionStorage !== "undefined") {
            sessionStorage.setItem(SESSION_OPEN_STORAGE_KEY, "1");
          }
        } catch (_e2) {
          void _e2;
        }

        // Decision 3: OPS diagnostics must not appear in the USER chat transcript.
        // Evidence remains on server OPS thread + audit; UI only records once-fire.
        if (typeof console !== "undefined" && console.info) {
          console.info("[rick-chat-ux]", {
            SESSION_OPEN_DIAGNOSTICS: !data
              ? "error"
              : data.skipped
                ? "skipped"
                : data.ok === false
                  ? "error"
                  : "ran",
            routeKind: data && data.routeKind ? data.routeKind : null,
            vaultLoaded: !!(data && data.vaultContext && data.vaultContext.loaded),
            opsThreadId: data && data.opsThreadId ? data.opsThreadId : null,
            userThreadMutated: false,
            stage2aExecuted: false,
          });
        }
      })
      .catch(function () {
        try {
          if (typeof sessionStorage !== "undefined") {
            sessionStorage.setItem(SESSION_OPEN_STORAGE_KEY, "1");
          }
        } catch (_e) {
          void _e;
        }
      })
      .finally(function () {
        sessionOpenInFlight = false;
      });
  }

  /**
   * A persisted QUEUED/RUNNING identity, or an in-memory send, older than the
   * request timeout is stuck. Clear it so Send can proceed.
   */
  function releaseStaleActiveIdentity(label) {
    const storage = sessionStore();
    const strict = Life.loadActiveRequestStrict(storage);
    const subject =
      strict && strict.health === Life.ACTIVE_HEALTH_VALUE ? strict.value : strict && strict.raw;
    const identityStale = Life.isActiveObservationStale(
      subject,
      Date.now(),
      RICK_CHAT_REQUEST_TIMEOUT_MS,
    );
    const busyStale =
      inFlight && inFlightSince && Date.now() - inFlightSince > RICK_CHAT_REQUEST_TIMEOUT_MS;
    if (!identityStale && !busyStale) return false;
    let cleared = null;
    if (identityStale) {
      cleared = clearActiveIdentity({
        reason: "STALE_OBSERVATION_TIMEOUT",
        nowMs: Date.now(),
        timeoutMs: RICK_CHAT_REQUEST_TIMEOUT_MS,
      });
    }
    if (busyStale || (cleared && cleared.ok)) {
      setBusy(false);
      setWorking(false);
    }
    showSendError(
      label || "stale",
      "Cleared a stuck send older than the request timeout (" +
        (identityStale
          ? (cleared && cleared.ok ? "identity cleared" : (cleared && cleared.reason) || "clear_failed")
          : "in_flight") +
        ").",
    );
    return !!(cleared && cleared.ok) || !!busyStale;
  }

  /**
   * On load: if unfinished active request exists, resume observation of SAME id.
   * Never POST again.
   */
  function maybeResumeActiveRequestObservation() {
    // Repair-5/6: suppressed after staged→detached / integrity fail / ACTIVE UNKNOWN.
    if (suppressActiveObservation) return;
    const persisted = loadPersistedActiveRequest();
    const gate = Life.decideActiveResumeOnPageLoad({
      storage: sessionStore(),
      currentActiveThreadId: currentActiveThreadId(),
      persisted: persisted,
    });
    if (!gate || gate.resumeActive !== true || gate.post === true) {
      if (gate && gate.action === "fail_closed") {
        suppressActiveObservation = true;
        showDetachedStatusNotice(
          gate.reason === "active_store_malformed"
            ? "Prior active-request storage is corrupt — not resumed; raw identity preserved."
            : "Cannot prove prior request belongs to this chat — observation not resumed.",
        );
      }
      if (gate && gate.action === "suppress_cross_thread") {
        // Repair-9 CLASS C: promote RA/A to detached before clearing ACTIVE.
        suppressActiveObservation = true;
        const promoted = Life.promoteCrossThreadActiveToDetached(
          sessionStore(),
          {
            persisted: persisted,
            currentActiveThreadId: currentActiveThreadId(),
          },
        );
        if (!promoted || !promoted.ok) {
          showDetachedStatusNotice(
            "Prior request belongs to another chat and could not be detached safely — identity retained; not shown here.",
          );
          // DO NOT clear ACTIVE — fail closed retaining the only RA identity.
          return;
        }
        activeClientRequestId = null;
        activeRequestId = null;
        showDetachedStatusNotice(
          "Prior request continues on its original chat (detached observation).",
        );
        if (promoted.detached) {
          pollDetachedUntilSettled(promoted.detached, csrfInput.value);
        }
      }
      return;
    }
    const resume = Life.decideOnPageLoadResume(persisted);
    if (!resume || resume.action === "none" || resume.post === true) return;
    const csrf = csrfInput.value;
    activeClientRequestId = resume.clientRequestId;
    activeRequestId =
      (persisted && persisted.requestId) ||
      (resume.requestKey !== resume.clientRequestId ? resume.requestKey : null);
    const key = resume.requestKey;

    if (resume.action === "recheck_status") {
      // Honest UNKNOWN — retain identity; do not auto-execute/retry.
      recheckActiveRequest(key, csrf);
      return;
    }

    // QUEUED / RUNNING / unknown unfinished — resume poll, never POST.
    setBusy(true);
    setWorking(true, "Resuming observation of same request…");
    pollUntilTerminal(key, null, csrf);
  }

  /**
   * On load/reload: restore detached observations for archived-thread requests.
   * Never POST. Never append into the active transcript.
   */
  function maybeResumeDetachedObservations() {
    const strict = loadDetachedObservationsStrict();
    if (!strict.ok) {
      showDetachedStatusNotice(
        "Detached observation storage is corrupt — prior request identity preserved raw; not resumed.",
      );
      return;
    }
    const plan = Life.decideDetachedPageLoadResume(strict.list);
    if (!plan || plan.action === "none" || plan.post === true) return;
    const csrf = csrfInput.value;
    const items = plan.items || [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (!item || item.post === true) continue;
      pollDetachedUntilSettled(
        {
          clientRequestId: item.clientRequestId,
          requestId: item.requestId || null,
          threadId: item.threadId,
          state:
            item.action === "recheck_status" ? "UNKNOWN" : "RUNNING",
          pollingStopped: item.action === "recheck_status",
        },
        csrf,
      );
    }
    if (items.length && composerStatus) {
      showDetachedStatusNotice(
        "Observing " +
          items.length +
          " prior request(s) on archived thread(s) — not part of this chat",
      );
    }
  }

  /**
   * Page-load ensure: if SSR left data-active-thread-id empty, mint/recover
   * via POST /api/chat/ensure-active (no archive). Fixes missing_thread_provenance
   * until the user clicked New Chat.
   */
  function ensureActiveThreadOnPageLoad() {
    if (currentActiveThreadId()) return;
    const csrf = csrfInput.value;
    if (!csrf || ensureActiveInFlight) return;
    ensureActiveInFlight = true;
    fetch(ensureActiveEndpoint, {
      method: "POST",
      credentials: "same-origin",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ csrf: csrf }),
    })
      .then(async function (res) {
        let data = null;
        try {
          data = await res.json();
        } catch (_e) {
          void _e;
          data = null;
        }
        if (
          data &&
          data.ok &&
          (data.threadId || data.activeThreadId) &&
          applyEnsuredActiveThreadId(data.threadId || data.activeThreadId)
        ) {
          if (typeof console !== "undefined" && console.info) {
            console.info("[rick-chat-ux]", {
              ENSURE_ACTIVE_THREAD: "ok",
              threadId: data.threadId || data.activeThreadId,
            });
          }
        } else if (composerStatus) {
          composerStatus.hidden = false;
          composerStatus.textContent =
            "Chat thread unavailable — click New Chat to recover.";
        }
      })
      .catch(function () {
        if (composerStatus) {
          composerStatus.hidden = false;
          composerStatus.textContent =
            "Chat thread ensure failed — click New Chat to recover.";
        }
      })
      .finally(function () {
        ensureActiveInFlight = false;
      });
  }

  ensureActiveThreadOnPageLoad();
  maybeRunSessionOpenDiagnostics();
  // A stuck identity older than the request timeout must be cleared before
  // reconcile, or malformed ACTIVE fail-closes the composer and Send never posts.
  if (releaseStaleActiveIdentity("page_load")) suppressActiveObservation = false;
  // Repair-5/6: reconcile staged journals BEFORE active/detached resume.
  let pageLoadFailClosed = false;
  (function reconcileStagedOnLoad() {
    const storage = sessionStore();
    const result = Life.reconcileStagedTransitionsOnPageLoad(storage, {
      currentActiveThreadId: currentActiveThreadId(),
    });
    if (result && result.failClosed) {
      pageLoadFailClosed = true;
      suppressActiveObservation = true;
      showDetachedStatusNotice(
        "Observation storage integrity failed — prior request identity preserved raw; not resumed into this chat. Refresh after repair.",
      );
      return;
    }
    // Repair-11: CASE2 detached promote + ACTIVE clear failure is partial/fail-closed.
    if (result && result.ok === false && result.partial && result.retainActive) {
      pageLoadFailClosed = true;
      suppressActiveObservation = true;
      showDetachedStatusNotice(
        "Detached observation persisted but ACTIVE clear failed — prior identity retained; not resumed into this chat. Refresh to reconcile.",
      );
      return;
    }
    if (result && (result.suppressActiveResume || result.activeUnknown)) {
      suppressActiveObservation = true;
      if (result.activeUnknown) {
        showDetachedStatusNotice(
          "Current chat thread UNKNOWN — staged New Chat journal retained; not resumed. Refresh to reconcile.",
        );
      }
    }
    if (
      result &&
      result.suppressActiveClientRequestIds &&
      result.suppressActiveClientRequestIds.length
    ) {
      // CASE 2 / ACTIVE_UNKNOWN: never resume RA as ACTIVE on wrong thread.
      suppressActiveObservation = true;
      const persisted = loadPersistedActiveRequest();
      if (
        persisted &&
        result.suppressActiveClientRequestIds.indexOf(persisted.clientRequestId) >=
          0
      ) {
        // Storage clear already attempted by reconcile; clear in-memory only.
        activeClientRequestId = null;
        activeRequestId = null;
      }
    }
  })();
  if (!pageLoadFailClosed) {
    maybeResumeActiveRequestObservation();
    maybeResumeDetachedObservations();
  }

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    if (readonlyView) { continueViewedChat(); return; }
    try {
    if (releaseStaleActiveIdentity("submit")) suppressActiveObservation = false;
    if (inFlight) {
      showSendError(
        "in_flight",
        "Send already in progress. The message stays in the box until this request finishes.",
      );
      return;
    }
    // Repair-5: New Chat transition → NEW Send blocked until resolved.
    // Existing RUNNING RA is unaffected (different direction).
    let sendGate;
    try {
      sendGate = Life.decideSendDuringNewChatTransition({
        newChatInFlight: newChatInFlight,
        chatInFlight: inFlight,
      });
    } catch (err) {
      showSendError(
        "decide_send",
        "Send stopped (decideSendDuringNewChatTransition): " +
          ((err && err.message) || "threw"),
      );
      return;
    }
    if (!sendGate.allow) {
      appendBubble({
        role: "assistant",
        content:
          (sendGate && sendGate.message) ||
          "New Chat is switching conversations; send after it finishes.",
        error: true,
      });
      stickToBottom = true;
      scrollThreadToLatest(true);
      return;
    }

    const message = String(input.value || "").trim();
    if (!message) {
      showSendError("empty", "Type a message before sending.");
      return;
    }
    if (message.length > 8000) {
      appendBubble({
        role: "assistant",
        content: "Message too long (max 8000 characters).",
        error: true,
      });
      stickToBottom = true;
      scrollThreadToLatest(true);
      return;
    }

    const csrf = csrfInput.value;
    let clientRequestId;
    try {
      clientRequestId = mintClientRequestId();
    } catch (err) {
      showSendError(
        "mint_client_request_id",
        "Send stopped (mintClientRequestId): " + ((err && err.message) || "threw"),
      );
      return;
    }
    activeClientRequestId = clientRequestId;
    activeRequestId = null;
    pollCeilingReached = false;
    // Repair-9: prove ACTIVE identity durable BEFORE consequential /api/chat.
    let durable;
    try {
      durable = rememberActiveIdentity(clientRequestId, null, "QUEUED");
    } catch (err) {
      activeClientRequestId = null;
      activeRequestId = null;
      showSendError(
        "remember_active_identity",
        "Send stopped (rememberActiveIdentity): " + ((err && err.message) || "threw"),
      );
      return;
    }
    if (!durable || !durable.ok) {
      const stored = loadPersistedActiveRequest();
      const finishedStored = stored && Life.isProvenTerminalState(stored.state);
      const storageThrew =
        durable &&
        (durable.reason === "quota" || durable.reason === "storage_unavailable");
      const staleBlocked =
        durable && durable.reason === "active_identity_replace_forbidden";
      if (finishedStored || storageThrew) {
        // Finished identity or a storage throw must not block the next Send.
        activeClientRequestId = clientRequestId;
        activeRequestId = null;
        suppressActiveObservation = false;
      } else if (staleBlocked) {
        // A prior request is still marked live locally. It may already be finished on the server
        // (app backgrounded before the reply landed). Reconcile against the server and resend if
        // it is proven not live, instead of blocking until the request-timeout sweep.
        activeClientRequestId = null;
        activeRequestId = null;
        reconcileStuckIdentityThenResend(stored);
        return;
      } else {
        activeClientRequestId = null;
        activeRequestId = null;
        appendActiveBlockedBubble((durable && durable.reason) || "storage_failed");
        return;
      }
    }
    const sendStarted = performance.now();
    let uiAckMs = null;
    /** POST has been handed to the network — after this, failures are ambiguous. */
    let postInitiated = false;

    removeHint();
    const pendingEl = appendBubble({
      role: "user",
      content: message,
      pending: true,
      createdAt: new Date().toISOString(),
      clientRequestId: clientRequestId,
    });
    input.value = "";
    setBusy(true);
    setWorking(true, "Rick is working…");
    stickToBottom = true;
    scrollThreadToLatest(true);
    uiAckMs = Math.round(performance.now() - sendStarted);

    const controller =
      typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer =
      controller &&
      setTimeout(function () {
        try {
          controller.abort();
        } catch (_e) {
          void _e;
        }
      }, RICK_CHAT_REQUEST_TIMEOUT_MS);

    postInitiated = true;
    autoResendGuard = 0;
    const expectedThreadId = currentActiveThreadId();
    fetch(endpoint, {
      method: "POST",
      credentials: "same-origin",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        csrf: csrf,
        message: message,
        clientRequestId: clientRequestId,
        // Compare-only precondition (Repair-3) — never write-target authority.
        expectedThreadId: expectedThreadId || null,
        // The Sandbox button (chat-sandbox.js): on means this message's tools run in the sandbox.
        sandbox: (function () {
          const b = document.getElementById("chat-sandbox-btn");
          return !!b && b.getAttribute("aria-pressed") === "true";
        })(),
      }),
      signal: controller ? controller.signal : undefined,
    })
      .then(async function (res) {
        const renderStarted = performance.now();
        let data = null;
        try {
          data = await res.json();
        } catch (_e) {
          void _e;
          data = null;
        }
        if (timer) clearTimeout(timer);
        if (suppressActiveObservation) {
          // RA was detached by New Chat — do not render into thread B.
          return;
        }

        const decision = Life.decideAfterChatPost({
          clientRequestId: clientRequestId,
          err: null,
          res: res,
          data: data,
          postInitiated: true,
        });

        if (decision.action === "clear_rejected") {
          setWorking(false);
          setBusy(false);
          clearActiveIdentity("DEFINITE_PRE_EXECUTION_REJECTION");
          if (pendingEl) pendingEl.classList.remove("chat-pending");
          const errCode =
            (data && (data.errorCode || data.error)) || decision.errorCode;
          if (
            errCode === "CHAT_STALE_THREAD" ||
            errCode === "ACTIVE_THREAD_CHANGED" ||
            decision.staleThread
          ) {
            appendBubble({
              role: "assistant",
              content:
                "CHAT_STALE_THREAD — active chat changed before this message was accepted. No action was executed. Not retried onto the new chat.",
              error: true,
              clientRequestId: clientRequestId,
            });
            return;
          }
          if (res.status === 409) {
            appendBubble({
              role: "assistant",
              content:
                "CHAT_REQUEST_BIND_CONFLICT — this request id is already bound to different input. No action was executed.",
              error: true,
            });
          } else {
            appendBubble({
              role: "assistant",
              content:
                (data && (data.error || data.detail)) ||
                "Chat request rejected before claim/execution. No fabricated reply.",
              error: true,
            });
          }
          return;
        }

        if (
          decision.action === "observe_ambiguous" ||
          decision.action === "poll_status"
        ) {
          rememberActiveIdentity(
            clientRequestId,
            (data && data.requestId) || activeRequestId,
            (data && data.state) || "RUNNING",
          );
          setWorking(true, "Rick is still working…");
          pollUntilTerminal(
            decision.requestKey || clientRequestId,
            pendingEl,
            csrf,
          );
          return;
        }

        if (data && data.requestId) {
          rememberActiveIdentity(
            clientRequestId,
            data.requestId,
            data.state || null,
          );
        }

        renderTerminalFromData(data, pendingEl);

        const renderMs = Math.round(performance.now() - renderStarted);
        const backendMs =
          typeof data.durationMs === "number" ? data.durationMs : null;
        if (typeof console !== "undefined" && console.info) {
          console.info("[rick-chat-ux]", {
            SEND_TO_UI_ACK_MS: uiAckMs,
            BACKEND_REQUEST_DURATION_MS: backendMs,
            RESPONSE_RENDER_MS: renderMs,
            routeKind: data && data.routeKind,
            clientRequestId: clientRequestId,
            state: data && data.state,
          });
        }
      })
      .catch(function (err) {
        if (timer) clearTimeout(timer);
        if (suppressActiveObservation) {
          // New Chat already detached RA — do not rebind into active send slot.
          return;
        }
        // Keep the same clientRequestId — observe via status poll (do not resubmit).
        if (postInitiated && activeClientRequestId) {
          rememberActiveIdentity(activeClientRequestId, activeRequestId, "RUNNING");
          setWorking(true, "Rick is still working…");
          pollUntilTerminal(activeClientRequestId, pendingEl, csrf);
          return;
        }
        setWorking(false);
        setBusy(false);
        clearActiveIdentity("DEFINITE_PRE_EXECUTION_REJECTION");
        if (pendingEl) pendingEl.classList.remove("chat-pending");
        appendBubble({
          role: "assistant",
          content:
            "Network error talking to Rick Control Center. No fabricated reply.",
          error: true,
        });
        stickToBottom = true;
        scrollThreadToLatest(true);
      });
    } catch (err) {
      showSendError(
        "submit",
        "Send stopped: " + ((err && err.message) || "threw"),
      );
    }
  });

  /**
   * Roadmap #10 Slice-1 / Repair-2 — New Chat.
   * Server archives non-empty ACTIVE USER thread + mints new thread atomically.
   * Empty fresh thread → no-op. Roadmap #11 media/file attach remains forbidden.
   *
   * Repair-2 contract:
   * - usable while Item #6 request is RUNNING (inFlight must NOT block)
   * - does NOT cancel old server request
   * - detaches nonterminal RA into detached observation (bound to archived A)
   * - clears ACTIVE send identity so B mints a fresh RB
   * - RA completion must never render as a bubble on B
   */
  function snapshotActiveForDetach() {
    if (activeClientRequestId) {
      const p = loadPersistedActiveRequest();
      return {
        clientRequestId: activeClientRequestId,
        requestId: activeRequestId,
        state: (p && p.state) || "RUNNING",
        pollingStopped: pollCeilingReached,
      };
    }
    return loadPersistedActiveRequest();
  }

  function runNewChat(retryCount) {
    const attempts = typeof retryCount === "number" ? retryCount : 0;
    const storage = sessionStore();
    const gate = Life.decideNewChatClientGate({
      newChatInFlight: newChatInFlight,
      chatInFlight: inFlight,
      storage: storage,
    });
    // CRITICAL: do not gate on inFlight / chat transport busy.
    if (!gate.allow) {
      if (
        gate.code === "CHAT_NEW_CHAT_TRANSITION_UNRESOLVED" ||
        gate.reason === "unresolved_transition_journal"
      ) {
        showDetachedStatusNotice(
          gate.message ||
            "CHAT_NEW_CHAT_TRANSITION_UNRESOLVED — prior New Chat outcome unknown. Refresh to reconcile before starting another.",
        );
      } else if (
        gate.reason === "active_store_malformed" ||
        gate.reason === "active_store_unavailable"
      ) {
        showDetachedStatusNotice(
          "Cannot start New Chat — active-request storage is corrupt or unavailable. History was not archived.",
        );
      }
      return;
    }
    const csrf = csrfInput.value;
    if (!csrf) return;

    const activeSnapshot = snapshotActiveForDetach();
    const displayedThreadId = currentActiveThreadId();
    // Repair-4/6/10: stage ACTUAL detached observation BEFORE server mutation.
    // Unresolved journal is IMMUTABLE — never mint a second stagingToken.
    let stagingToken = null;
    const staged = Life.stageDetachedObservationBeforeNewChat(storage, {
      active: activeSnapshot,
      displayedThreadId: displayedThreadId || null,
    });
    if (!staged.ok) {
      showDetachedStatusNotice(
        staged.code === "CHAT_NEW_CHAT_TRANSITION_UNRESOLVED"
          ? "CHAT_NEW_CHAT_TRANSITION_UNRESOLVED — prior New Chat outcome unknown. Refresh to reconcile before starting another."
          : staged.code === "CHAT_DETACHED_OBS_MALFORMED"
            ? "Cannot start New Chat — prior observation storage is corrupt. History was not archived."
            : staged.code === "CHAT_DETACHED_OBS_CAPACITY_FULL"
              ? "Cannot start New Chat — too many prior in-flight requests still being observed (max " +
                DETACHED_OBS_MAX +
                "). Wait for them to finish; history was not archived."
              : "Cannot start New Chat — cannot durably preserve the running request identity. History was not archived.",
      );
      return;
    }
    stagingToken = staged.stagingToken || null;

    newChatInFlight = true;
    setNewChatButtonsDisabled(true);
    // Do NOT setBusy(true): that would couple New Chat to Send disable/enable
    // and could unlock Send in finally while an Item #6 request is still RUNNING.
    const body = {
      csrf: csrf,
      // Compare-only displayed thread (Repair-4) — never selects archive target.
      expectedThreadId: displayedThreadId || null,
    };
    // Coordination hint only — server never lets this select archive target.
    if (activeSnapshot && activeSnapshot.clientRequestId) {
      body.coordinatingClientRequestId = activeSnapshot.clientRequestId;
      body.activeClientRequestId = activeSnapshot.clientRequestId;
    }
    fetch(newChatEndpoint, {
      method: "POST",
      credentials: "same-origin",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    })
      .then(async function (res) {
        let data = null;
        let jsonParseFailed = false;
        try {
          data = await res.json();
        } catch (_e) {
          void _e;
          data = null;
          jsonParseFailed = true;
        }
        const classified = Life.classifyNewChatHttpOutcome({
          err: null,
          res: res,
          data: data,
          jsonParseFailed: jsonParseFailed,
        });

        function applyOutcome() {
          // Repair-10: applyNewChatHttpOutcome mints transition auth — never
          // call commit/reconcile directly from UX.
          if (!activeSnapshot || !activeSnapshot.clientRequestId || !stagingToken) {
            return null;
          }
          return Life.applyNewChatHttpOutcome(storage, {
            err: null,
            res: res,
            data: data,
            jsonParseFailed: jsonParseFailed,
            clientRequestId: activeSnapshot.clientRequestId,
            stagingToken: stagingToken,
            active: activeSnapshot,
          });
        }

        function reconcileStagingOnlyIfDefinite(outcomePack) {
          if (!outcomePack || outcomePack.outcome !== "DEFINITE_REJECTION") {
            return;
          }
          applyOutcome();
        }

        if (
          classified &&
          classified.outcome === "DEFINITE_REJECTION" &&
          classified.errorCode === "CHAT_REQUEST_NOT_ACCEPTED_YET"
        ) {
          reconcileStagingOnlyIfDefinite(classified);
          showDetachedStatusNotice(
            "Waiting for current request to be accepted before New Chat…",
          );
          if (attempts < 8) {
            setTimeout(function () {
              runNewChat(attempts + 1);
            }, 250);
          } else {
            appendBubble({
              role: "assistant",
              content:
                "CHAT_REQUEST_NOT_ACCEPTED_YET — New Chat deferred. Prior request was not archived away. No duplicate send.",
              error: true,
            });
          }
          return;
        }
        if (
          classified &&
          classified.outcome === "DEFINITE_REJECTION" &&
          (classified.errorCode === "CHAT_STALE_THREAD" ||
            classified.errorCode === "ACTIVE_THREAD_CHANGED")
        ) {
          reconcileStagingOnlyIfDefinite(classified);
          appendBubble({
            role: "assistant",
            content:
              "CHAT_STALE_THREAD — this tab's chat is out of date. No archive/create. Refresh to sync.",
            error: true,
          });
          return;
        }
        if (
          classified &&
          classified.outcome === "DEFINITE_REJECTION" &&
          classified.noop
        ) {
          reconcileStagingOnlyIfDefinite(classified);
          if (composerStatus) {
            composerStatus.hidden = false;
            composerStatus.textContent = "Already a fresh chat";
          }
          return;
        }
        if (classified && classified.outcome === "UNKNOWN_OUTCOME") {
          // Server may already have archived/created — RETAIN staged journal.
          // No blind New Chat retry. No Stage2A retry. No stage rollback.
          appendBubble({
            role: "assistant",
            content:
              "New Chat outcome UNKNOWN (network/response). Prior request identity retained — refresh to reconcile. No automatic retry.",
            error: true,
          });
          return;
        }
        if (
          classified &&
          classified.outcome === "DEFINITE_REJECTION"
        ) {
          reconcileStagingOnlyIfDefinite(classified);
          appendBubble({
            role: "assistant",
            content:
              (classified.errorCode ||
                (data && (data.errorCode || data.error)) ||
                "New Chat rejected. Previous conversation was not deleted."),
            error: true,
          });
          return;
        }
        if (
          !classified ||
          classified.outcome !== "CONFIRMED_SUCCESS" ||
          !data
        ) {
          // Fail closed as UNKNOWN — retain stage.
          appendBubble({
            role: "assistant",
            content:
              "New Chat outcome UNKNOWN. Prior request identity retained — refresh to reconcile.",
            error: true,
          });
          return;
        }

        // Snapshot then suppress so settling RA fetch/poll cannot touch B.
        suppressActiveObservation = true;
        // Repair-10: CONFIRMED_SUCCESS must go through applyNewChatHttpOutcome
        // (mints transition auth). Never call commitStaged… directly.
        const applied = Life.applyNewChatHttpOutcome(storage, {
          err: null,
          res: res,
          data: data,
          jsonParseFailed: jsonParseFailed,
          clientRequestId:
            (activeSnapshot && activeSnapshot.clientRequestId) || null,
          stagingToken: stagingToken,
          active: activeSnapshot,
        });
        if (!applied || applied.ok === false) {
          // U6 / Class 3: local finalize failed or partial (active not cleared).
          // Staged journal + suppress prevent RA rendering into B.
          showDetachedStatusNotice(
            applied && applied.partial
              ? "New Chat server succeeded but ACTIVE clear failed after detach — identity retained. Refresh to reconcile."
              : "New Chat server succeeded but local observation finalize failed — staged identity retained. Refresh to reconcile.",
          );
          suppressActiveObservation = true;
          if (activeSnapshot && activeSnapshot.clientRequestId) {
            activeClientRequestId = null;
            activeRequestId = null;
          }
          return;
        }
        // Clear ACTIVE send identity only — RA remains in detached store.
        activeClientRequestId = null;
        activeRequestId = null;
        pollCeilingReached = false;
        // Do not abort/cancel server execution of RA.
        // Reload so Sessions rail + empty active transcript match server pointer.
        // Detached observation survives in sessionStorage across reload.
        window.location.reload();
      })
      .catch(function () {
        // Repair-5 A1: transport failure ≠ server rollback — RETAIN staged journal.
        appendBubble({
          role: "assistant",
          content:
            "Network error starting New Chat (outcome UNKNOWN). Prior request identity retained — refresh to reconcile. No automatic retry.",
          error: true,
        });
      })
      .finally(function () {
        newChatInFlight = false;
        setNewChatButtonsDisabled(false);
      });
  }

  const newBtns = document.querySelectorAll("button[data-rick-chat-new]");
  for (let i = 0; i < newBtns.length; i++) {
    newBtns[i].addEventListener("click", function (ev) {
      ev.preventDefault();
      runNewChat();
    });
  }

  /**
   * Slice-2 — open a USER thread read-only in the transcript pane.
   * NEVER mutates data-active-thread-id or expectedThreadId (write target stays).
   */
  function setReadonlyComposer(on, label) {
    form.classList.toggle("is-readonly-view", !!on);
    readonlyView = !!on;
    if (on) {
      input.placeholder = CONTINUE_HINT;
      input.disabled = false; // it must take the click; readOnly keeps text out until the chat is the current one
      input.readOnly = true;
      if (sendBtn) sendBtn.disabled = true;
      if (composerStatus) {
        composerStatus.hidden = false;
        composerStatus.textContent =
          label || "Older chat. Click in the box to keep talking here. ";
        addBackToCurrentChat(composerStatus);
      }
    } else if (!inFlight) {
      input.disabled = false;
      if (sendBtn) sendBtn.disabled = false;
      if (composerStatus && !newChatInFlight) {
        composerStatus.hidden = true;
        composerStatus.textContent = "";
      }
    }
  }

  /**
   * Your current chat, from the list or a Back button (2027-01-01). It is never a read-only view: before this, a click on
   * it in the list asked the server for a read-only copy and locked the message box until the page was reloaded.
   * Already on screen: just put the cursor in the box. An older chat on screen: load the page, which shows the current one.
   */
  function openCurrentChat() {
    if (readonlyView) { window.location.reload(); return; }
    markSessionSelected(currentActiveThreadId());
    if (!input.disabled && typeof input.focus === "function") input.focus();
  }

  /** A click in the box while an older chat is on screen: make that chat the current one, then load it ready to type. */
  let continuing = false;
  function continueViewedChat() {
    if (!readonlyView || continuing) return;
    const id = thread.getAttribute("data-viewing-thread-id") || "";
    if (!id) return;
    const say = function (text) {
      input.placeholder = CONTINUE_HINT;
      if (composerStatus) { composerStatus.hidden = false; composerStatus.textContent = text + " "; addBackToCurrentChat(composerStatus); }
    };
    const busyText = "Your current chat is still being answered. Wait for that, or press Stop, then click here again.";
    if (inFlight) { say(busyText); return; }
    continuing = true;
    input.placeholder = "Opening this chat…";
    fetch(threadsEndpoint.replace(/\/$/, "") + "/" + encodeURIComponent(id) + "/continue", {
      method: "POST",
      credentials: "same-origin",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ csrf: csrfInput.value, expectedThreadId: currentActiveThreadId() || null }),
    })
      .then(function (res) { return res.json(); })
      .then(function (data) {
        if (data && data.ok === true) {
          try { sessionStorage.setItem(FOCUS_KEY, "1"); } catch (_e) { void _e; }
          window.location.reload();
          return;
        }
        continuing = false;
        const code = (data && (data.errorCode || data.error)) || "";
        say(code === "CHAT_CONTINUE_BUSY" ? busyText
          : code === "CHAT_STALE_THREAD" ? "Your current chat changed in another window. Refresh this page, then open this chat again."
          : code === "CHAT_THREAD_IN_TRASH" ? "This chat is in the trash. Restore it first."
          : "This chat could not be opened for writing (" + (code || "no answer") + ").");
      })
      .catch(function () { continuing = false; say("No answer from the server. Click here to try again."); });
  }
  input.addEventListener("click", continueViewedChat);
  input.addEventListener("keydown", function (ev) {
    if (readonlyView && ev && ev.key && (ev.key.length === 1 || ev.key === "Enter") && !ev.ctrlKey && !ev.metaKey && !ev.altKey) { ev.preventDefault(); continueViewedChat(); }
  });
  try {
    if (sessionStorage.getItem(FOCUS_KEY)) { sessionStorage.removeItem(FOCUS_KEY); if (typeof input.focus === "function") input.focus(); }
  } catch (_e) { void _e; }

  function addBackToCurrentChat(el) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "secondary";
    btn.setAttribute("data-rick-chat-back", "1");
    btn.textContent = "Back to your current chat";
    btn.addEventListener("click", openCurrentChat);
    el.appendChild(btn);
  }

  function setViewBanner(text) {
    if (!viewBanner) return;
    if (!text) {
      viewBanner.hidden = true;
      viewBanner.textContent = "";
      return;
    }
    viewBanner.hidden = false;
    viewBanner.textContent = text;
  }

  function markSessionSelected(threadId) {
    const items = document.querySelectorAll("[data-rick-chat-open-thread]");
    for (let i = 0; i < items.length; i++) {
      const id = items[i].getAttribute("data-thread-id") || "";
      items[i].classList.toggle("is-selected", id === threadId);
    }
  }

  function renderOpenedThread(payload) {
    const t = payload && payload.thread ? payload.thread : null;
    const msgs = payload && Array.isArray(payload.messages) ? payload.messages : [];
    if (!t || !t.threadId) return false;

    // Viewing id is separate from write-target active id.
    thread.setAttribute("data-viewing-thread-id", t.threadId);
    // Do NOT mutate data-active-thread-id or expectedThreadId.

    while (thread.firstChild) thread.removeChild(thread.firstChild);
    if (!msgs.length) {
      const hint = document.createElement("div");
      hint.className = "chat-bubble hint";
      hint.setAttribute("data-chat-hint", "1");
      hint.textContent = "No messages in this conversation.";
      thread.appendChild(hint);
    } else {
      for (let i = 0; i < msgs.length; i++) {
        const m = msgs[i];
        appendBubble({
          role: m.role === "user" ? "user" : "assistant",
          content: m.content || "",
          messageId: m.messageId || "",
          createdAt: m.createdAt || "",
        });
      }
    }
    openAtLatest();

    const archived = !!payload.archivedBanner || t.status === "ARCHIVED";
    const writableView =
      payload.writable === true &&
      t.threadId === currentActiveThreadId() &&
      !archived;
    if (archived) {
      setViewBanner(
        "This is an older chat. Click in the message box to keep talking here, or go back. ",
      );
      if (viewBanner) addBackToCurrentChat(viewBanner);
      setReadonlyComposer(true);
    } else if (!writableView) {
      setViewBanner("This is another chat. Click in the message box to keep talking here, or go back. ");
      if (viewBanner) addBackToCurrentChat(viewBanner);
      setReadonlyComposer(true);
    } else {
      setViewBanner("");
      setReadonlyComposer(false);
    }
    markSessionSelected(t.threadId);
    return true;
  }

  function openThreadReadOnly(threadId) {
    if (!threadId || openThreadInFlight) return;
    openThreadInFlight = true;
    const url =
      threadsEndpoint.replace(/\/$/, "") +
      "/" +
      encodeURIComponent(threadId);
    fetch(url, {
      method: "GET",
      credentials: "same-origin",
      headers: { Accept: "application/json" },
    })
      .then(function (res) {
        return res.json().then(function (data) {
          return { res: res, data: data };
        });
      })
      .then(function (pack) {
        const data = pack.data;
        if (!pack.res.ok || !data || data.ok !== true) {
          appendBubble({
            role: "assistant",
            content:
              (data && (data.error || data.errorCode)) ||
              "Could not open conversation (read-only).",
            error: true,
          });
          return;
        }
        // Prove server contract: never grant write / never claim pointer move.
        if (data.writable === true && data.archivedBanner === true) {
          appendBubble({
            role: "assistant",
            content:
              "Server returned inconsistent archived+writable open — refusing UI write path.",
            error: true,
          });
          return;
        }
        if (data.activePointerUnchanged !== true || data.readOnly !== true) {
          appendBubble({
            role: "assistant",
            content:
              "Open response missing read-only / pointer-unchanged proof — refusing.",
            error: true,
          });
          return;
        }
        renderOpenedThread(data);
      })
      .catch(function () {
        appendBubble({
          role: "assistant",
          content: "Network error opening conversation (read-only).",
          error: true,
        });
      })
      .finally(function () {
        openThreadInFlight = false;
      });
  }

  function onSessionActivate(ev) {
    const item = ev.target && ev.target.closest
      ? ev.target.closest("[data-rick-chat-open-thread]")
      : null;
    if (!item) return;
    const tid = item.getAttribute("data-thread-id") || "";
    if (!tid) return;
    if (ev.type === "keydown") {
      if (ev.key !== "Enter" && ev.key !== " ") return;
      ev.preventDefault();
    } else {
      ev.preventDefault();
    }
    if (tid === currentActiveThreadId()) { openCurrentChat(); return; }
    openThreadReadOnly(tid);
  }

  const sessionsRoot = document.querySelector("[data-rick-chat-sessions]");
  if (sessionsRoot) {
    sessionsRoot.addEventListener("click", onSessionActivate);
    sessionsRoot.addEventListener("keydown", onSessionActivate);
  }

  // Live sync (2026-12-27): a message sent from another device (e.g. the phone) otherwise does not appear here until
  // a full page reload, because this view only renders its own sends. Poll the open thread's read-only transcript and
  // append any message not yet rendered. Gated so it can never race or misplace anything: skipped while this view has
  // a send in flight, while a read-only banner is showing (browsing another thread), while the tab is hidden, and when
  // no thread is open. Dedupe is by data-message-id, so a message this device just rendered is never duplicated.
  const LIVE_SYNC_MS = 5000;
  let liveSyncBusy = false;
  // Whether THIS poller is the one showing the working indicator, so it only ever clears what it set (never a
  // local send's own working state). Lets the desktop show "Morty is working…" for a reply to a message sent from
  // another device, which this view never started and so has no in-flight state for.
  let pollerWorking = false;
  function setPollerWorking(on) {
    if (on === pollerWorking) return;
    pollerWorking = on;
    setWorking(on, on ? "Morty is working…" : undefined);
  }
  async function liveSyncTick() {
    if (liveSyncBusy || inFlight || document.hidden) return;
    if (viewBanner && viewBanner.hidden === false) { setPollerWorking(false); return; }
    const id = currentActiveThreadId();
    if (!id) { setPollerWorking(false); return; }
    liveSyncBusy = true;
    try {
      const res = await fetch(threadsEndpoint + "/" + encodeURIComponent(id), {
        method: "GET",
        credentials: "same-origin",
        headers: { Accept: "application/json" },
      });
      if (!res.ok) return;
      const data = await res.json();
      if (!data || data.ok === false || !Array.isArray(data.messages)) return;
      // The user may have switched threads or started sending while the request was in flight — re-check before applying.
      if (currentActiveThreadId() !== id || inFlight || (viewBanner && viewBanner.hidden === false)) return;
      let added = false;
      for (const m of data.messages) {
        if (!m || !m.messageId) continue;
        if (thread.querySelector('[data-message-id="' + m.messageId + '"]')) continue;
        appendBubble({
          role: m.role === "user" ? "user" : "assistant",
          content: m.content || "",
          messageId: m.messageId,
          createdAt: m.createdAt,
        });
        added = true;
      }
      if (added) scrollThreadToLatest(false);
      // A pending reply = the newest message is still a user message. Clears the moment the assistant message (or an
      // error message) lands on the next poll.
      const lastMsg = data.messages.length ? data.messages[data.messages.length - 1] : null;
      setPollerWorking(!!lastMsg && lastMsg.role === "user");
    } catch (_e) {
      void _e;
    } finally {
      liveSyncBusy = false;
    }
  }
  // Guarded: only schedule in a real browser. The behavioral tests evaluate this file in a VM sandbox that has no
  // setInterval, so an unguarded top-level call would throw at load.
  if (typeof setInterval === "function") {
    setInterval(liveSyncTick, LIVE_SYNC_MS);
  }
  if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden) liveSyncTick();
    });
  }

})();
