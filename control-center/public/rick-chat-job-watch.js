/**
 * Chat → Jobs auto-lane build watch (client side).
 *
 * The auto-lane starts a build turn in the background right after the Send response goes back to the
 * browser; its result (pass, fail, or a plain refusal such as "model key isn't set up") is written to the
 * job's notes and the chat thread a moment later, often well under a second — too fast for a human to
 * notice, too late for the response that already left. Without this, the chat shows only the optimistic
 * "Rick is building it now" bubble until the page is reloaded. This polls a small read-only endpoint and
 * appends the real result the moment it lands.
 */
(function () {
  "use strict";
  const POLL_MS = 3000;
  const MAX_WATCH_MS = 10 * 60 * 1000;
  /** @type {Record<string, { sinceIso: string, intervalId: number, startedAt: number }>} */
  const active = Object.create(null);

  function thread() {
    return document.getElementById("chat-thread");
  }

  function chatClock(iso) {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return { text: "", full: iso || "" };
    return {
      text: d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }),
      full: d.toLocaleString(),
    };
  }

  function appendResultBubble(jobName, content, noteId, createdAt) {
    const t = thread();
    if (!t) return;
    if (t.querySelector('[data-job-result-note="' + noteId + '"]')) return;
    const el = document.createElement("div");
    el.className = "chat-bubble rick";
    el.setAttribute("data-role", "assistant");
    el.setAttribute("data-job-result-note", noteId);
    const note = document.createElement("div");
    note.className = "note";
    const who = document.createElement("span");
    who.className = "who";
    who.textContent = "Rick";
    const when = document.createElement("time");
    const clock = chatClock(createdAt);
    when.setAttribute("datetime", createdAt || "");
    when.setAttribute("title", clock.full);
    when.textContent = clock.text;
    note.appendChild(who);
    note.appendChild(when);
    const body = document.createElement("div");
    body.className = "chat-bubble-body";
    body.textContent = (jobName ? '"' + jobName + '" — ' : "") + content;
    el.appendChild(note);
    el.appendChild(body);
    t.appendChild(el);
    t.scrollTop = t.scrollHeight;
  }

  function stop(jobId) {
    const state = active[jobId];
    if (state && state.intervalId) clearInterval(state.intervalId);
    delete active[jobId];
  }

  function tick(jobId) {
    const state = active[jobId];
    if (!state) return;
    if (Date.now() - state.startedAt > MAX_WATCH_MS) {
      stop(jobId);
      return;
    }
    fetch("/api/chat/jobs/" + encodeURIComponent(jobId) + "/watch", {
      credentials: "same-origin",
      headers: { Accept: "application/json" },
    })
      .then(function (res) {
        return res.ok ? res.json() : null;
      })
      .then(function (data) {
        if (!data || data.ok !== true) return;
        const r = data.lastResult;
        const isNew = r && typeof r.createdAt === "string" && r.createdAt > state.sinceIso;
        if (isNew) {
          state.sinceIso = r.createdAt;
          appendResultBubble(data.jobName, r.content, r.noteId, r.createdAt);
          if (!data.buildInFlight) stop(jobId);
          return;
        }
        if (!data.buildInFlight && state.sawInFlight) {
          // Build ended between ticks and never produced a note we hadn't already seen — stop rather than poll forever.
          stop(jobId);
          return;
        }
        if (data.buildInFlight) state.sawInFlight = true;
      })
      .catch(function () {
        /* transient network error — the next tick retries */
      });
  }

  /**
   * @param {string} jobId
   * @param {string} [sinceIso] only a build-result note strictly after this timestamp counts as new —
   *   normally the chat reply's own createdAt, so a stale result from an earlier build on the same job is
   *   never re-shown as if it just happened.
   */
  function watch(jobId, sinceIso) {
    if (!jobId) return;
    stop(jobId);
    active[jobId] = {
      sinceIso: sinceIso || new Date(0).toISOString(),
      sawInFlight: false,
      startedAt: Date.now(),
      intervalId: setInterval(function () {
        tick(jobId);
      }, POLL_MS),
    };
    tick(jobId);
  }

  if (typeof window !== "undefined") window.RickChatJobWatch = { watch: watch };
})();
