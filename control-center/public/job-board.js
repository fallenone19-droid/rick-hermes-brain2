/**
 * The Jobs page (/jobs-board; Michael, 2026-12-27: "take it off of chat and put it in the jobs tab"): every job Rick or
 * Morty holds, with its status, newest first. On this assistant's own jobs:
 *   - Send to Inspector (finished jobs; nothing is inspected without this click),
 *   - Put in the example folder (a job Michael checked and found correct goes into the library's examples, with a note),
 *   - Delete (takes the job off this list; its folder and chat stay; asks first).
 * Reads /api/jobs/board every few seconds; text from the server is always set with textContent; the Inspector's last note
 * for a job is shown folded under its row, not in the chat.
 */
(function () {
  "use strict";
  const root = document.getElementById("jobs-page");
  const csrfInput = document.getElementById("jobs-page-csrf");
  if (!root || !csrfInput) return;
  const POLL_MS = 5000;
  const ACTIVE = ["in_progress", "waiting", "at_inspector", "sent_back"];
  const busy = Object.create(null); // jobId -> a button's work is in flight; the row is not redrawn under the click
  const notes = Object.create(null); // jobId -> the last sentence a button's answer left, kept across redraws
  let lastJson = "";

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function post(url, body) {
    return fetch(url, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(Object.assign({ csrf: csrfInput.value }, body || {})),
    }).then(function (res) { return res.json().catch(function () { return { ok: false }; }); });
  }

  function action(r, button, msg, kind) {
    const label = button.textContent;
    if (kind === "delete" && !window.confirm("Take \u201c" + r.name + "\u201d off the Jobs list? Its folder and its chat stay where they are.")) return;
    let body = null;
    if (kind === "example") {
      const note = window.prompt("What is good about it? One line per point (optional). It goes in the note beside the example.", "");
      if (note === null) return;
      body = { note: note };
    }
    busy[r.jobId] = true;
    button.disabled = true;
    button.textContent = kind === "inspect" ? "Sending\u2026" : kind === "example" ? "Copying\u2026" : "Deleting\u2026";
    const url = kind === "inspect" ? "/api/chat/jobs/" + encodeURIComponent(r.jobId) + "/inspect" : "/api/jobs/" + encodeURIComponent(r.jobId) + "/" + kind;
    post(url, body)
      .then(function (data) {
        delete busy[r.jobId];
        if (data && data.ok) {
          notes[r.jobId] = kind === "inspect" ? "Sent to the Inspector. The verdict will show under this job and in its chat." : data.message || "Done.";
          msg.textContent = notes[r.jobId];
          lastJson = "";
          refresh();
        } else {
          msg.textContent = (data && data.message) || "That did not work. Try again.";
          button.disabled = false;
          button.textContent = label;
        }
      })
      .catch(function () {
        delete busy[r.jobId];
        msg.textContent = "Could not reach the server. Try again.";
        button.disabled = false;
        button.textContent = label;
      });
  }

  function rowEl(r, meName) {
    const li = el("li", r.mine ? "jb-row" : "jb-row jb-other");
    li.setAttribute("data-job-id", r.jobId);
    const name = el("span", "jb-name", (r.mine ? "" : r.ownerName + ": ") + r.name);
    name.title = r.name;
    li.appendChild(name);
    li.appendChild(el("span", "jb-status", r.statusLabel + (r.grade ? " \u00b7 " + r.grade : "")));
    if (r.line) { const line = el("span", "jb-line", r.line); line.title = r.line; li.appendChild(line); }
    if (r.mine && r.message) {
      const d = el("details", "jb-verdict");
      d.appendChild(el("summary", "", "Inspector\u2019s last note" + (r.round ? " (round " + r.round + ")" : "")));
      d.appendChild(el("div", "jb-verdict-text", r.message));
      li.appendChild(d);
    }
    const actions = el("div", "jb-actions");
    const msg = el("span", "jb-msg", notes[r.jobId] || "");
    if (r.mine) {
      if (r.canInspect) {
        const b = el("button", "jb-inspect", r.status === "needs_michael" ? "Send to Inspector again" : "Send to Inspector");
        b.type = "button"; b.addEventListener("click", function () { action(r, b, msg, "inspect"); }); actions.appendChild(b);
      }
      if (r.canExample) {
        const b = el("button", "jb-example", "Put in the example folder");
        b.type = "button"; b.title = "Copies this job into the library's examples with a note. Only when you checked it and it is correct.";
        b.addEventListener("click", function () { action(r, b, msg, "example"); }); actions.appendChild(b);
      }
      if (r.canDelete) {
        const b = el("button", "jb-delete", "Delete");
        b.type = "button"; b.title = "Takes it off this list. The folder and the chat stay.";
        b.addEventListener("click", function () { action(r, b, msg, "delete"); }); actions.appendChild(b);
      }
      if (!actions.children.length) actions.appendChild(el("span", "note", r.status === "in_progress" || r.status === "at_inspector" ? "Working on it\u2026" : ""));
    } else {
      actions.appendChild(el("span", "note", r.ownerName + " holds this job: its buttons are on " + r.ownerName + "\u2019s Jobs page."));
    }
    li.appendChild(actions);
    li.appendChild(msg);
    return li;
  }

  function render(data) {
    const rows = data.receipts || [];
    const live = rows.filter(function (r) { return ACTIVE.indexOf(r.status) >= 0; }).length;
    const keep = {};
    const old = root.querySelectorAll ? root.querySelectorAll("li.jb-row") : [];
    for (let i = 0; i < old.length; i++) { const id = old[i].getAttribute("data-job-id"); if (busy[id]) keep[id] = old[i]; }
    root.textContent = "";
    root.appendChild(el("p", "jb-count", rows.length + " job" + (rows.length === 1 ? "" : "s") + (live ? ", " + live + " active" : "")));
    const list = el("ul", "jb-list");
    if (!rows.length) list.appendChild(el("li", "jb-row", "No jobs yet. In the chat, say \u201cbuild me a \u2026\u201d to start one."));
    rows.forEach(function (r) { list.appendChild(keep[r.jobId] || rowEl(r, data.meName)); });
    root.appendChild(list);
  }

  function refresh() {
    fetch("/api/jobs/board", { credentials: "same-origin", headers: { Accept: "application/json" } })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (data) {
        if (!data || !data.ok) return;
        const json = JSON.stringify(data.receipts || []);
        if (json === lastJson) return; // nothing changed: do not redraw under Michael's pointer
        lastJson = json;
        render(data);
      })
      .catch(function () { /* the next tick retries */ });
  }
  refresh();
  setInterval(refresh, POLL_MS);
})();
