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
  /** Active request observation — no secrets; identity only. */
  const ACTIVE_REQ_STORAGE_KEY =
    (Life && Life.ACTIVE_REQ_STORAGE_KEY) || "rick.cc.chatActiveRequest.v1";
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
    inFlight = busy;
    input.disabled = busy;
    if (sendBtn) sendBtn.disabled = busy;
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
   * Persist minimal non-secret observation state for refresh recovery.
   * @param {object|null} state
   */
  function persistActiveRequest(state) {
    const storage =
      typeof sessionStorage !== "undefined" ? sessionStorage : null;
    if (Life && Life.persistActiveRequest) {
      Life.persistActiveRequest(storage, state);
      return;
    }
    try {
      if (!storage) return;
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
          updatedAt: new Date().toISOString(),
        }),
      );
    } catch (_e) {
      void _e;
    }
  }

  function loadPersistedActiveRequest() {
    const storage =
      typeof sessionStorage !== "undefined" ? sessionStorage : null;
    if (Life && Life.loadPersistedActiveRequest) {
      return Life.loadPersistedActiveRequest(storage);
    }
    try {
      if (!storage) return null;
      const raw = storage.getItem(ACTIVE_REQ_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.clientRequestId) return null;
      return parsed;
    } catch (_e) {
      return null;
    }
  }

  function clearActiveIdentity() {
    activeClientRequestId = null;
    activeRequestId = null;
    pollCeilingReached = false;
    persistActiveRequest(null);
  }

  function rememberActiveIdentity(clientRequestId, requestId, state) {
    activeClientRequestId = clientRequestId || activeClientRequestId;
    if (requestId) activeRequestId = requestId;
    persistActiveRequest({
      clientRequestId: activeClientRequestId,
      requestId: activeRequestId,
      state: state || null,
      pollingStopped: pollCeilingReached,
    });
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
          const data = pack.data;
          if (!data || !pack.res.ok) {
            setTimeout(tick, POLL_INTERVAL_MS);
            return;
          }
          const decision =
            Life && Life.decideAfterStatusPayload
              ? Life.decideAfterStatusPayload(data, activeClientRequestId)
              : null;
          if (data.requestId) activeRequestId = data.requestId;
          if (data.clientRequestId) activeClientRequestId = data.clientRequestId;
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
    const persisted = loadPersistedActiveRequest();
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

  maybeRunSessionOpenDiagnostics();
  maybeResumeActiveRequestObservation();

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    if (inFlight) return;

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
    rememberActiveIdentity(clientRequestId, null, "QUEUED");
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
   * Roadmap #10 Slice-1 — New Chat.
   * Server archives non-empty ACTIVE USER thread + mints new thread atomically.
   * Empty fresh thread → no-op. Roadmap #11 media/file attach remains forbidden.
   */
  function runNewChat() {
    if (newChatInFlight || inFlight) return;
    const csrf = csrfInput.value;
    if (!csrf) return;
    newChatInFlight = true;
    setBusy(true);
    fetch(newChatEndpoint, {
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
        if (!res.ok || !data || data.ok === false) {
          appendBubble({
            role: "assistant",
            content:
              (data && data.error) ||
              "New Chat failed. Previous conversation was not deleted.",
            error: true,
          });
          return;
        }
        // Clear active request observation — do not reuse clientRequestId across threads.
        clearActiveIdentity();
        if (data.noop) {
          if (composerStatus) {
            composerStatus.hidden = false;
            composerStatus.textContent = "Already a fresh chat";
          }
          return;
        }
        // Reload so Sessions rail + empty active transcript match server pointer.
        window.location.reload();
      })
      .catch(function () {
        appendBubble({
          role: "assistant",
          content: "Network error starting New Chat. History was not deleted.",
          error: true,
        });
      })
      .finally(function () {
        newChatInFlight = false;
        setBusy(false);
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
