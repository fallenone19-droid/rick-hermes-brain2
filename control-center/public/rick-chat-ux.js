/**
 * Rick Chat UX — async send/reply lifecycle (no full-page navigation).
 * Authority, sensitivity, diagnostics, and Stage 2A actions stay on the server
 * via POST /api/chat → sendRickChat. This script only renders UI state.
 *
 * Roadmap Item #6: durable clientRequestId per Send; poll status when RUNNING;
 * never treat UNKNOWN as FAILED; never invent a new id on HTTP wait loss.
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
  const SESSION_OPEN_STORAGE_KEY = "rick.cc.chatSessionOpenDiag.v1";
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

  function statusUrl(requestId) {
    return "/api/chat/request/" + encodeURIComponent(requestId);
  }

  function renderTerminalFromData(data, pendingEl) {
    setWorking(false);
    setBusy(false);
    activeClientRequestId = null;
    if (pendingEl) pendingEl.classList.remove("chat-pending");
    if (data && data.userMessage && data.userMessage.messageId && pendingEl) {
      pendingEl.setAttribute("data-message-id", data.userMessage.messageId);
      const note = pendingEl.querySelector(".note");
      if (note && data.userMessage.createdAt) {
        note.textContent = "user · " + data.userMessage.createdAt;
      }
    }

    if (data && data.unknown) {
      appendBubble({
        role: "assistant",
        content:
          "Request state is unknown. Rick will not automatically repeat this action.",
        error: true,
        messageId: data.reply && data.reply.messageId,
        createdAt: data.reply && data.reply.createdAt,
      });
      stickToBottom = true;
      scrollThreadToLatest(true);
      return;
    }

    if (!data || data.ok === false) {
      const errText =
        (data && (data.error || data.detail || (data.reply && data.reply.content))) ||
        "Chat request failed. No fabricated reply.";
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
   */
  function pollUntilTerminal(requestKey, pendingEl, csrf) {
    const started = Date.now();
    setWorking(true, "Rick is still working…");
    if (composerStatus) {
      composerStatus.hidden = false;
      composerStatus.textContent = "Running… (same request)";
    }

    function tick() {
      if (Date.now() - started > POLL_MAX_MS) {
        appendBubble({
          role: "assistant",
          content:
            "Request state is unknown after waiting. Rick will not automatically repeat this action. Refresh the thread if needed.",
          error: true,
        });
        setWorking(false);
        setBusy(false);
        activeClientRequestId = null;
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
          if (data.inProgress || data.state === "QUEUED" || data.state === "RUNNING") {
            setTimeout(tick, POLL_INTERVAL_MS);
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

        if (!data || data.skipped) return;
        const reply = data.reply;
        if (!reply || !reply.content) return;
        if (
          reply.messageId &&
          thread.querySelector(
            '[data-message-id="' + reply.messageId + '"]',
          )
        ) {
          return;
        }
        appendBubble({
          role: "assistant",
          content: reply.content,
          messageId: reply.messageId,
          createdAt: reply.createdAt,
          error: data.ok === false,
        });
        stickToBottom = true;
        scrollThreadToLatest(true);
        if (typeof console !== "undefined" && console.info) {
          console.info("[rick-chat-ux]", {
            SESSION_OPEN_DIAGNOSTICS: data.skipped
              ? "skipped"
              : data.ok === false
                ? "error"
                : "ran",
            routeKind: data.routeKind || null,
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

  maybeRunSessionOpenDiagnostics();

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
    const sendStarted = performance.now();
    let uiAckMs = null;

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

        if (res.status === 409) {
          setWorking(false);
          setBusy(false);
          activeClientRequestId = null;
          if (pendingEl) pendingEl.classList.remove("chat-pending");
          appendBubble({
            role: "assistant",
            content:
              "CHAT_REQUEST_BIND_CONFLICT — this request id is already bound to different input. No action was executed.",
            error: true,
          });
          return;
        }

        // Still running (or lost response while server works): poll SAME id.
        if (data && (data.inProgress || data.state === "RUNNING" || data.state === "QUEUED")) {
          const key = data.requestId || data.clientRequestId || clientRequestId;
          pollUntilTerminal(key, pendingEl, csrf);
          return;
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
        const aborted = err && err.name === "AbortError";
        // Keep the same clientRequestId — observe via status poll (do not resubmit).
        if (aborted && activeClientRequestId) {
          setWorking(true, "Rick is still working…");
          pollUntilTerminal(activeClientRequestId, pendingEl, csrf);
          return;
        }
        setWorking(false);
        setBusy(false);
        activeClientRequestId = null;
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
})();
