/**
 * Jobs panel in the chat (Michael, 2026-12-20): every job Rick or Morty holds, with its status, and a
 * "Send to Inspector" button on this assistant's finished jobs. Nothing is inspected unless that button is pressed.
 * Reads /api/jobs/board every few seconds; text from the server is always set with textContent.
 */
(function () {
  "use strict";
  const thread = document.getElementById("chat-thread");
  const csrfInput = document.getElementById("rick-chat-csrf");
  if (!thread || !csrfInput) return;
  const POLL_MS = 5000;
  const shown = Object.create(null); // jobId -> the last inspection message already put in the chat

  // Styles live in inner.css (#job-board): the page's content policy does not allow a script to add a style block.

  const box = document.createElement("details");
  box.className = "job-board";
  box.id = "job-board";
  box.open = true;
  const summary = document.createElement("summary");
  summary.textContent = "Jobs";
  const list = document.createElement("ul");
  list.className = "jb-list";
  box.appendChild(summary);
  box.appendChild(list);
  thread.parentNode.insertBefore(box, thread);

  function bubble(key, text, who) {
    if (thread.querySelector('[data-job-inspection="' + key + '"]')) return;
    const el = document.createElement("div");
    el.className = "chat-bubble rick";
    el.setAttribute("data-role", "assistant");
    el.setAttribute("data-job-inspection", key);
    const note = document.createElement("div");
    note.className = "note";
    const w = document.createElement("span");
    w.className = "who";
    w.textContent = who;
    note.appendChild(w);
    const body = document.createElement("div");
    body.className = "chat-bubble-body";
    body.style.whiteSpace = "pre-wrap";
    body.textContent = text;
    el.appendChild(note);
    el.appendChild(body);
    thread.appendChild(el);
    thread.scrollTop = thread.scrollHeight;
  }

  function inspect(jobId, button, msg) {
    button.disabled = true;
    button.textContent = "Sending…";
    fetch("/api/chat/jobs/" + encodeURIComponent(jobId) + "/inspect", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ csrf: csrfInput.value }),
    })
      .then(function (res) {
        return res.json().catch(function () { return { ok: false }; });
      })
      .then(function (data) {
        msg.textContent = data && data.ok ? "Sent to the Inspector. The verdict will show here and in the chat." : (data && data.message) || "Could not send it to the Inspector.";
        refresh();
      })
      .catch(function () {
        msg.textContent = "Could not reach the server. Try again.";
        button.disabled = false;
        button.textContent = "Send to Inspector";
      });
  }

  function render(data) {
    const rows = data.receipts || [];
    const live = rows.filter(function (r) { return ["in_progress", "waiting", "at_inspector", "sent_back"].indexOf(r.status) >= 0; }).length;
    summary.textContent = "Jobs (" + rows.length + (live ? ", " + live + " active" : "") + ")";
    list.textContent = "";
    if (!rows.length) {
      const li = document.createElement("li");
      li.className = "jb-row";
      li.textContent = "No jobs yet. Say “build me a …” to start one.";
      list.appendChild(li);
      return;
    }
    rows.slice(0, 12).forEach(function (r) {
      const li = document.createElement("li");
      li.className = r.mine ? "jb-row" : "jb-row jb-other";
      const name = document.createElement("span");
      name.className = "jb-name";
      name.textContent = (r.mine ? "" : r.ownerName + ": ") + r.name;
      name.title = r.name;
      const status = document.createElement("span");
      status.className = "jb-status";
      status.textContent = r.statusLabel + (r.grade ? " · " + r.grade : "");
      li.appendChild(name);
      li.appendChild(status);
      if (r.line) {
        const line = document.createElement("span");
        line.className = "jb-line";
        line.textContent = r.line;
        line.title = r.line;
        li.appendChild(line);
      }
      if (r.mine && r.canInspect) {
        const msg = document.createElement("span");
        msg.className = "jb-msg";
        const b = document.createElement("button");
        b.type = "button";
        b.className = "jb-inspect";
        b.textContent = r.status === "needs_michael" ? "Send to Inspector again" : "Send to Inspector";
        b.addEventListener("click", function () { inspect(r.jobId, b, msg); });
        li.appendChild(b);
        li.appendChild(msg);
      }
      list.appendChild(li);
      if (r.mine && r.message && shown[r.jobId] !== undefined && shown[r.jobId] !== r.message) bubble(r.jobId + ":" + r.round + ":" + r.status, r.message, "Inspector");
      if (r.mine) shown[r.jobId] = r.message || "";
    });
  }

  function refresh() {
    fetch("/api/jobs/board", { credentials: "same-origin", headers: { Accept: "application/json" } })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (data) { if (data && data.ok) render(data); })
      .catch(function () { /* the next tick retries */ });
  }
  refresh();
  setInterval(refresh, POLL_MS);
})();
