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
 */
(function () {
  const form = document.getElementById("rick-chat-form");
  const thread = document.getElementById("chat-thread");
  const input = document.getElementById("chat-input");
  const csrfInput = document.getElementById("rick-chat-csrf");
  const sendBtn = document.getElementById("chat-send-btn");
  const working = document.getElementById("chat-working");
  const workingText = document.getElementById("chat-working-text");
  const composerStatus = document.getElementById("chat-composer-status");

  if (!form || !thread || !input || !csrfInput) return;
  if (form.getAttribute("data-rick-chat-async") !== "1") return;

  const endpoint = form.getAttribute("data-rick-chat-endpoint") || "/api/chat";
  const sessionOpenEndpoint =
    form.getAttribute("data-rick-chat-session-open") ||
    "/api/chat/session-open";
  const newChatEndpoint =
    form.getAttribute("data-rick-chat-new") || "/api/chat/new";
  const SESSION_OPEN_STORAGE_KEY = "rick.cc.chatSessionOpenDiag.v1";
  let newChatInFlight = false;
  const Life =
    typeof globalThis !== "undefined" && globalThis.RickChatUxLifecycle
      ? globalThis.RickChatUxLifecycle
      : null;

  // Repair-9 CLASS D: capability gate before wiring async Roadmap-10 ops.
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
  /** Active-thread SEND identity — no secrets; identity only. */
  const ACTIVE_REQ_STORAGE_KEY =
    (Life && Life.ACTIVE_REQ_STORAGE_KEY) || "rick.cc.chatActiveRequest.v1";
  /** Detached/archived-thread observation (separate from active send). */
  const DETACHED_OBS_STORAGE_KEY =
    (Life && Life.DETACHED_OBS_STORAGE_KEY) ||
    "rick.cc.chatDetachedObservations.v1";
  const NEAR_BOTTOM_PX = 96;
  /** Client HTTP wait — observation may continue via status poll after this. */
  const RICK_CHAT_REQUEST_TIMEOUT_MS = 150_000;
  const POLL_INTERVAL_MS = 2000;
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

  function currentActiveThreadId() {
    return thread.getAttribute("data-active-thread-id") || "";
  }

  function isNearBottom() {
    const gap = thread.scrollHeight - thread.scrollTop - thread.clientHeight;
    return gap <= NEAR_BOTTOM_PX;
  }

  function scrollThreadToLatest(force) {
    if (!force && !stickToBottom) return;
    thread.scrollTop = thread.scrollHeight;
  }

  thread.addEventListener("scroll", function () {
    stickToBottom = isNearBottom();
  });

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
    el.setAttribute("data-role", role === "user" ? "user" : "assistant");
    const note = document.createElement("div");
    note.className = "note";
    note.textContent =
      (role === "user" ? "user" : "assistant") +
      " · " +
      (opts.createdAt || new Date().toISOString());
    const body = document.createElement("div");
    body.className = "chat-bubble-body";
    body.textContent = opts.content || "";
    el.appendChild(note);
    el.appendChild(body);
    thread.appendChild(el);
    return el;
  }

  function setBusy(busy) {
    // Send-path busy only — must NOT disable New Chat controls.
    inFlight = busy;
    input.disabled = busy;
    if (sendBtn) sendBtn.disabled = busy;
  }

  function setNewChatButtonsDisabled(disabled) {
    const newBtnsLocal = document.querySelectorAll("[data-rick-chat-new]");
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
    if (Life && Life.statusObservationUrl) {
      return Life.statusObservationUrl(requestKey);
    }
    return "/api/chat/request/" + encodeURIComponent(requestKey);
  }

  /**
   * Persist ACTIVE observation — must prove durable write before consequential send.
   * @param {object} state
   * @returns {{ ok: boolean, reason?: string }}
   */
  function persistActiveRequest(state) {
    const storage =
      typeof sessionStorage !== "undefined" ? sessionStorage : null;
    if (!Life || !Life.persistActiveRequest) {
      return { ok: false, reason: "life_absent" };
    }
    return Life.persistActiveRequest(storage, state) || { ok: false };
  }

  function loadPersistedActiveRequest() {
    const storage =
      typeof sessionStorage !== "undefined" ? sessionStorage : null;
    if (Life && Life.loadActiveRequestStrict) {
      const strict = Life.loadActiveRequestStrict(storage);
      if (strict.health === "HEALTHY_VALUE") return strict.value;
      return null;
    }
    if (Life && Life.loadPersistedActiveRequest) {
      return Life.loadPersistedActiveRequest(storage);
    }
    return null;
  }

  function clearActiveIdentity(reason) {
    activeClientRequestId = null;
    activeRequestId = null;
    pollCeilingReached = false;
    const storage =
      typeof sessionStorage !== "undefined" ? sessionStorage : null;
    if (Life && Life.clearActiveRequestObservation) {
      Life.clearActiveRequestObservation(storage, {
        reason: reason || "NO_DETACH_NEEDED_AFTER_NEW_CHAT",
      });
    }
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
    const storage = sessionStore();
    if (Life && Life.loadDetachedObservations) {
      return Life.loadDetachedObservations(storage);
    }
    try {
      if (!storage) return [];
      const raw = storage.getItem(DETACHED_OBS_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(function (o) {
        return o && o.clientRequestId && o.threadId;
      });
    } catch (_e) {
      return [];
    }
  }

  function upsertDetachedObservation(obs) {
    const storage = sessionStore();
    if (Life && Life.upsertDetachedObservation) {
      return Life.upsertDetachedObservation(storage, obs);
    }
    return { ok: false, list: [], code: "NO_LIFE" };
  }

  function removeDetachedObservation(clientRequestId) {
    const storage = sessionStore();
    if (Life && Life.removeDetachedObservation) {
      const result = Life.removeDetachedObservation(storage, clientRequestId);
      // Repair-5: mutator returns {ok,list}; never treat malformed as wiped [].
      if (result && typeof result === "object" && "ok" in result) {
        return result.ok ? result.list || [] : null;
      }
      return result;
    }
    return [];
  }

  function rememberDetachedObservation(obs, state) {
    if (!obs || !obs.clientRequestId || !obs.threadId) return;
    const up = upsertDetachedObservation({
      clientRequestId: obs.clientRequestId,
      requestId: obs.requestId || null,
      threadId: obs.threadId,
      state: state || obs.state || null,
      pollingStopped: !!obs.pollingStopped,
    });
    // Capacity full on update-of-existing should not happen; ignore soft fail.
    void up;
  }

  function showDetachedStatusNotice(text) {
    if (!composerStatus) return;
    composerStatus.hidden = false;
    composerStatus.textContent = text;
  }

  function isProvenTerminalState(state) {
    if (Life && Life.isProvenTerminalState) {
      return Life.isProvenTerminalState(state);
    }
    return (
      state === "COMPLETED" || state === "FAILED" || state === "TIMED_OUT"
    );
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
      const note = pendingEl.querySelector(".note");
      if (note && data.userMessage.createdAt) {
        note.textContent = "user · " + data.userMessage.createdAt;
      }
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
      clearActiveIdentity();
    }

    if (!data || data.ok === false) {
      const errText =
        (data && (data.error || data.detail || (data.reply && data.reply.content))) ||
        "Chat request failed. No fabricated reply.";
      if (isProvenTerminalState(state) || options.forceClearIdentity) {
        clearActiveIdentity();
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
      error: data.ok === false,
    });
    stickToBottom = true;
    scrollThreadToLatest(true);
  }

  /**
   * Poll observation-only status for the SAME request identity.
   * Never POSTs again; never mints a new clientRequestId.
   * Poll ceiling may stop active polling but must NOT discard identity.
   */
  function pollUntilTerminal(requestKey, pendingEl, csrf) {
    const started = Date.now();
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
        Life &&
        Life.statusBelongsToActiveSend &&
        observedClientRequestId &&
        activeClientRequestId &&
        !Life.statusBelongsToActiveSend(
          observedClientRequestId,
          activeClientRequestId,
        )
      ) {
        return;
      }
      if (Date.now() - started > POLL_MAX_MS) {
        // Ceiling: stop polling, keep identity, show honest UNKNOWN — do not pretend over.
        const ceiling = Life && Life.decideOnPollCeiling
          ? Life.decideOnPollCeiling({
              clientRequestId: activeClientRequestId,
              requestId: activeRequestId || requestKey,
            })
          : {
              clientRequestId: activeClientRequestId,
              requestId: activeRequestId || requestKey,
              state: "UNKNOWN",
              pollingStopped: true,
            };
        pollCeilingReached = true;
        rememberActiveIdentity(
          ceiling.clientRequestId,
          ceiling.requestId,
          ceiling.state || "UNKNOWN",
        );
        appendBubble({
          role: "assistant",
          content:
            "Request state is UNKNOWN after waiting. Rick will not automatically repeat this action. Identity retained — refresh to recheck the same request.",
          error: true,
          clientRequestId: activeClientRequestId,
        });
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
          // Repair-9 CLASS E: strict status identity for ACTIVE poll.
          if (Life && Life.verifyStatusObservationIdentity) {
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
          } else {
            return;
          }
          const decision =
            Life && Life.decideAfterStatusPayload
              ? Life.decideAfterStatusPayload(data, activeClientRequestId)
              : null;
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
    };

    function finishDetachedNotice(msg) {
      showDetachedStatusNotice(msg);
    }

    function tick() {
      if (Date.now() - started > POLL_MAX_MS) {
        current.pollingStopped = true;
        current.state = "UNKNOWN";
        rememberDetachedObservation(current, "UNKNOWN");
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
          // Repair-9 CLASS E: verify identity BEFORE rebind / terminal clear.
          if (!Life || !Life.verifyStatusObservationIdentity) {
            return;
          }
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
          const ui =
            Life && Life.decideDetachedObservationUi
              ? Life.decideDetachedObservationUi({
                  observation: current,
                  activeThreadId: currentActiveThreadId(),
                  statusData: data,
                })
              : {
                  action: "continue_poll",
                  appendBubbleToActive: false,
                  mutateActiveSendIdentity: false,
                  clearDetached: false,
                  retainDetached: true,
                };
          // Hard wall: never contaminate active transcript or send identity.
          if (ui.appendBubbleToActive || ui.mutateActiveSendIdentity) {
            rememberDetachedObservation(current, data.state || current.state);
            return;
          }
          if (ui.action === "continue_poll") {
            rememberDetachedObservation(current, data.state || "RUNNING");
            setTimeout(tick, POLL_INTERVAL_MS);
            return;
          }
          if (
            ui.action === "retain_unknown" ||
            ui.action === "retain_unrecognized" ||
            ui.action === "retain_staged_terminal"
          ) {
            rememberDetachedObservation(
              current,
              ui.state || data.state || "UNKNOWN",
            );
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
            const storage = sessionStore();
            const cleared =
              Life.applyVerifiedStatusObservation &&
              Life.applyVerifiedStatusObservation(storage, {
                observation: current,
                statusData: data,
              });
            if (!cleared || !cleared.ok || cleared.removed === false) {
              rememberDetachedObservation(current, termState || current.state);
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
          rememberDetachedObservation(current, data.state || current.state);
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
   */
  function isAmbiguousTransportFailure(err, res, data) {
    if (Life && Life.shouldObserveAfterTransportFailure) {
      return Life.shouldObserveAfterTransportFailure({
        err: err,
        res: res,
        data: data,
        postInitiated: true,
      });
    }
    if (err) return true;
    if (res) {
      if (res.status >= 500) return true;
      if (res.status === 0) return true;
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
    }
    return false;
  }

  function fallbackDecideAfterChatPost(clientRequestId, res, data) {
    if (
      res &&
      (res.status === 409 ||
        res.status === 400 ||
        res.status === 401 ||
        res.status === 403)
    ) {
      return {
        action: "clear_rejected",
        method: "NONE",
        clearIdentity: true,
        requestKey: null,
      };
    }
    if (isAmbiguousTransportFailure(null, res, data)) {
      return {
        action: "observe_ambiguous",
        method: "GET",
        requestKey: clientRequestId,
        retainIdentity: true,
      };
    }
    if (
      data &&
      (data.inProgress || data.state === "RUNNING" || data.state === "QUEUED")
    ) {
      return {
        action: "poll_status",
        method: "GET",
        requestKey: data.requestId || data.clientRequestId || clientRequestId,
        retainIdentity: true,
      };
    }
    return {
      action: "render_terminal",
      method: "NONE",
      requestKey: (data && data.requestId) || clientRequestId,
      clearIdentity: isProvenTerminalState(data && data.state),
      retainIdentity: !isProvenTerminalState(data && data.state),
    };
  }

  stickToBottom = true;
  scrollThreadToLatest(true);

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
   * On load: if unfinished active request exists, resume observation of SAME id.
   * Never POST again.
   */
  function maybeResumeActiveRequestObservation() {
    // Repair-5/6: suppressed after staged→detached / integrity fail / ACTIVE UNKNOWN.
    if (suppressActiveObservation) return;
    const persisted = loadPersistedActiveRequest();
    if (Life && Life.decideActiveResumeOnPageLoad) {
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
          const promoted =
            Life.promoteCrossThreadActiveToDetached &&
            Life.promoteCrossThreadActiveToDetached(sessionStore(), {
              persisted: persisted,
              currentActiveThreadId: currentActiveThreadId(),
            });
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
    }
    const resume =
      Life && Life.decideOnPageLoadResume
        ? Life.decideOnPageLoadResume(persisted)
        : persisted && persisted.clientRequestId
          ? {
              action:
                persisted.state === "UNKNOWN" || persisted.pollingStopped
                  ? "recheck_status"
                  : "resume_poll",
              clientRequestId: persisted.clientRequestId,
              requestKey: persisted.requestId || persisted.clientRequestId,
              method: "GET",
              post: false,
            }
          : { action: "none" };
    if (!resume || resume.action === "none" || resume.post === true) return;
    const csrf = csrfInput.value;
    activeClientRequestId = resume.clientRequestId;
    activeRequestId =
      (persisted && persisted.requestId) ||
      (resume.requestKey !== resume.clientRequestId ? resume.requestKey : null);
    const key = resume.requestKey;

    if (resume.action === "recheck_status") {
      // Honest UNKNOWN — retain identity; do not auto-execute/retry.
      setBusy(false);
      setWorking(false);
      if (composerStatus) {
        composerStatus.hidden = false;
        composerStatus.textContent =
          "Prior request UNKNOWN (same id retained — observation only)";
      }
      // One status recheck without POST.
      fetch(statusUrl(key), {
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
          if (!pack.res.ok || !data) return;
          if (data.inProgress || data.state === "QUEUED" || data.state === "RUNNING") {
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
        });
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
    const list = loadDetachedObservations();
    const plan =
      Life && Life.decideDetachedPageLoadResume
        ? Life.decideDetachedPageLoadResume(list)
        : { action: "none", items: [] };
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

  maybeRunSessionOpenDiagnostics();
  // Repair-5/6: reconcile staged journals BEFORE active/detached resume.
  let pageLoadFailClosed = false;
  (function reconcileStagedOnLoad() {
    const storage = sessionStore();
    if (!Life || !Life.reconcileStagedTransitionsOnPageLoad) return;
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
    if (inFlight) return;
    // Repair-5: New Chat transition → NEW Send blocked until resolved.
    // Existing RUNNING RA is unaffected (different direction).
    const sendGate =
      Life && Life.decideSendDuringNewChatTransition
        ? Life.decideSendDuringNewChatTransition({
            newChatInFlight: newChatInFlight,
            chatInFlight: inFlight,
          })
        : { allow: !newChatInFlight };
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
    if (!message) return;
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
    const clientRequestId = mintClientRequestId();
    activeClientRequestId = clientRequestId;
    activeRequestId = null;
    pollCeilingReached = false;
    // Repair-9: prove ACTIVE identity durable BEFORE consequential /api/chat.
    const durable = rememberActiveIdentity(clientRequestId, null, "QUEUED");
    if (!durable || !durable.ok) {
      activeClientRequestId = null;
      activeRequestId = null;
      appendBubble({
        role: "assistant",
        content:
          "Cannot durably persist request identity (" +
          ((durable && durable.reason) || "storage_failed") +
          ") — send blocked to keep the request observable.",
        error: true,
      });
      stickToBottom = true;
      scrollThreadToLatest(true);
      return;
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

        const decision =
          Life && Life.decideAfterChatPost
            ? Life.decideAfterChatPost({
                clientRequestId: clientRequestId,
                err: null,
                res: res,
                data: data,
                postInitiated: true,
              })
            : fallbackDecideAfterChatPost(clientRequestId, res, data);

        if (decision.action === "clear_rejected") {
          setWorking(false);
          setBusy(false);
          clearActiveIdentity();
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
        clearActiveIdentity();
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
    const gate =
      Life && Life.decideNewChatClientGate
        ? Life.decideNewChatClientGate({
            newChatInFlight: newChatInFlight,
            chatInFlight: inFlight,
            storage: storage,
          })
        : {
            allow: !newChatInFlight,
            ignoreChatInFlight: true,
          };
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
      }
      return;
    }
    const csrf = csrfInput.value;
    if (!csrf) return;

    const activeSnapshot = snapshotActiveForDetach();
    const displayedThreadId = currentActiveThreadId();
    // Repair-4/6: stage ACTUAL detached observation BEFORE server mutation.
    // Unresolved journal is IMMUTABLE — never mint a second stagingToken.
    let stagingToken = null;
    if (Life && Life.stageDetachedObservationBeforeNewChat) {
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
                  ((Life && Life.DETACHED_OBS_MAX) || 16) +
                  "). Wait for them to finish; history was not archived."
                : "Cannot start New Chat — cannot durably preserve the running request identity. History was not archived.",
        );
        return;
      }
      stagingToken = staged.stagingToken || null;
    } else if (Life && Life.decideDetachCapacityForNewChat) {
      const cap = Life.decideDetachCapacityForNewChat({
        storage: storage,
        active: activeSnapshot,
      });
      if (!cap.allow) {
        showDetachedStatusNotice(
          "Cannot start New Chat — observation storage cannot preserve running request. History was not archived.",
        );
        return;
      }
    }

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
        const classified =
          Life && Life.classifyNewChatHttpOutcome
            ? Life.classifyNewChatHttpOutcome({
                err: null,
                res: res,
                data: data,
                jsonParseFailed: jsonParseFailed,
              })
            : null;

        function reconcileStagingOnlyIfDefinite(outcomePack) {
          // Repair-9: apply classified outcome — no caller definiteRejection boolean.
          if (
            !Life ||
            !Life.applyNewChatHttpOutcome ||
            !activeSnapshot ||
            !activeSnapshot.clientRequestId ||
            !stagingToken
          ) {
            return;
          }
          if (!outcomePack || outcomePack.outcome !== "DEFINITE_REJECTION") {
            return;
          }
          Life.applyNewChatHttpOutcome(storage, {
            err: null,
            res: res,
            data: data,
            jsonParseFailed: jsonParseFailed,
            clientRequestId: activeSnapshot.clientRequestId,
            stagingToken: stagingToken,
            active: activeSnapshot,
          });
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
        const archivedThreadId =
          data.archivedThreadId || displayedThreadId || null;
        if (Life && Life.commitStagedDetachedOnNewChatSuccess) {
          const applied = Life.commitStagedDetachedOnNewChatSuccess(storage, {
            active: activeSnapshot,
            archivedThreadId: archivedThreadId,
            stagingToken: stagingToken,
            createdThreadId: data.createdThreadId || data.threadId || null,
          });
          if (applied && applied.ok === false) {
            // U6: local finalize failed — staged record remains protective.
            // Do NOT clear ACTIVE via a destructive wipe that loses RA.
            // Staged journal + suppress prevent RA rendering into B.
            showDetachedStatusNotice(
              "New Chat server succeeded but local observation finalize failed — staged identity retained. Refresh to reconcile.",
            );
            // Keep suppress so RA cannot resume as active on B after partial success.
            suppressActiveObservation = true;
            if (activeSnapshot && activeSnapshot.clientRequestId) {
              // Clear in-memory active slot; staged detached remains the journal.
              // Do NOT wipe ACTIVE storage — staged journal is the proof.
              activeClientRequestId = null;
              activeRequestId = null;
            }
            return;
          }
        } else if (Life && Life.applyNewChatSuccessToClientStorage) {
          const applied = Life.applyNewChatSuccessToClientStorage(storage, {
            active: activeSnapshot,
            archivedThreadId: archivedThreadId,
            createdThreadId: data.createdThreadId || data.threadId || null,
          });
          if (applied && applied.ok === false) {
            suppressActiveObservation = true;
            showDetachedStatusNotice(
              "New Chat server succeeded but local observation storage failed — refresh and verify prior request identity.",
            );
            return;
          }
        } else {
          // Capability gate requires Life — this branch is defensive fail-closed.
          clearActiveIdentity("NO_DETACH_NEEDED_AFTER_NEW_CHAT");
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

  const newBtns = document.querySelectorAll("[data-rick-chat-new]");
  for (let i = 0; i < newBtns.length; i++) {
    newBtns[i].addEventListener("click", function (ev) {
      ev.preventDefault();
      runNewChat();
    });
  }
})();
