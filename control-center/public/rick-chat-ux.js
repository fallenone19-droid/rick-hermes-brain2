/**
 * Rick Chat UX — async send/reply lifecycle (no full-page navigation).
 * Authority, sensitivity, diagnostics, and Stage 2A actions stay on the server
 * via POST /api/chat → sendRickChat. This script only renders UI state.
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
  let inFlight = false;
  let stickToBottom = true;
  let sessionOpenInFlight = false;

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
        composerStatus.textContent = "Sending…";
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

  // Initial anchor to newest message (SSR history).
  stickToBottom = true;
  scrollThreadToLatest(true);

  /**
   * Once per browser tab session: request trusted Stage 1 acceptance probes.
   * Server enforces cooldown. Does not run on ordinary message send or re-render.
   * Chat stays usable if the probe fails or is skipped.
   */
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
        // Mark attempted so UI refresh / script re-eval does not loop.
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
        // Avoid duplicate bubble if SSR already has this message id.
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
        // Fail soft — Chat remains usable; mark attempted to avoid loops.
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
    // Async lifecycle — prevent full-page POST navigation / blank flash.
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
    const sendStarted = performance.now();
    let uiAckMs = null;

    removeHint();
    const pendingEl = appendBubble({
      role: "user",
      content: message,
      pending: true,
      createdAt: new Date().toISOString(),
    });
    input.value = "";
    setBusy(true);
    setWorking(true, "Rick is working…");
    stickToBottom = true;
    scrollThreadToLatest(true);
    uiAckMs = Math.round(performance.now() - sendStarted);

    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    // Must stay above server RICK_PROVIDER_TIMEOUT_MS (120000).
    const RICK_CHAT_REQUEST_TIMEOUT_MS = 150_000;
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
      body: JSON.stringify({ csrf: csrf, message: message }),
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

        setWorking(false);
        setBusy(false);
        if (timer) clearTimeout(timer);

        if (pendingEl) pendingEl.classList.remove("chat-pending");
        if (data && data.userMessage && data.userMessage.messageId) {
          pendingEl.setAttribute("data-message-id", data.userMessage.messageId);
          const note = pendingEl.querySelector(".note");
          if (note && data.userMessage.createdAt) {
            note.textContent = "user · " + data.userMessage.createdAt;
          }
        }

        if (!res.ok || !data) {
          const errText =
            (data && (data.error || data.detail)) ||
            "Chat request failed (" + res.status + "). No fabricated reply.";
          appendBubble({
            role: "assistant",
            content: String(errText),
            error: true,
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
        appendBubble({
          role: "assistant",
          content: content,
          messageId: reply.messageId,
          createdAt: reply.createdAt,
          error: data.ok === false,
        });
        stickToBottom = true;
        scrollThreadToLatest(true);

        // Latency metrics — truthful; never hide backend duration.
        const renderMs = Math.round(performance.now() - renderStarted);
        const backendMs =
          typeof data.durationMs === "number" ? data.durationMs : null;
        if (typeof console !== "undefined" && console.info) {
          console.info("[rick-chat-ux]", {
            SEND_TO_UI_ACK_MS: uiAckMs,
            BACKEND_REQUEST_DURATION_MS: backendMs,
            RESPONSE_RENDER_MS: renderMs,
            routeKind: data.routeKind || null,
          });
        }
      })
      .catch(function (err) {
        if (timer) clearTimeout(timer);
        setWorking(false);
        setBusy(false);
        if (pendingEl) pendingEl.classList.remove("chat-pending");
        const aborted = err && err.name === "AbortError";
        appendBubble({
          role: "assistant",
          content: aborted
            ? "Request timed out waiting for Rick. Your message may still be in the thread — refresh if needed. No fabricated reply."
            : "Network error talking to Rick Control Center. No fabricated reply.",
          error: true,
        });
        stickToBottom = true;
        scrollThreadToLatest(true);
      });
  });
})();
