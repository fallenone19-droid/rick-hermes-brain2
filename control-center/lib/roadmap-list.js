/**
 * Roadmap page. Ordering, inbox and ROADMAP.md live in roadmap-order.js (shared with the loop doctor).
 */
import { escapeHtml } from "./html.js";
import { readLedger } from "./worker-status.js";
import { GROUPS, LOCKED_ROADMAPS, LOCK_NOTE, TITLE_MAX, DESC_MAX, buildRoadmapList, positionText, readInbox } from "./roadmap-order.js";

export * from "./roadmap-order.js";

export function readRoadmapList(env = process.env) {
  const ledger = readLedger(env);
  return buildRoadmapList({ ...ledger, inbox: readInbox(env) });
}

/* ---------- page ---------- */

function badge(r) {
  const glyph = r.stepNumber == null ? { escalated: "!", blocked: "×" }[r.tone] || "…" : r.stepNumber;
  return `<span class="rm-badge tone-${r.tone}" aria-hidden="true">${escapeHtml(String(glyph))}</span>`;
}

/** Goals can be paragraphs; the list shows the first 140 characters and the full text on hover. */
function short(text) {
  return text.length > 140 ? `${text.slice(0, 139)}…` : text;
}

function rowHtml(r) {
  return `<li class="rm-row rm-${r.group}" data-roadmap-row="${escapeHtml(String(r.id || ""))}" data-roadmap-group="${r.group}">
    <span class="rm-n">${r.n}</span>${badge(r)}
    <div class="rm-main"><strong title="${escapeHtml(r.title)}">${escapeHtml(short(r.title))}</strong>
      <p>${escapeHtml(r.item)}${r.pr ? ` · PR ${escapeHtml(String(r.pr))}` : ""}</p>
      ${r.waitingOn ? `<p class="rm-wait">${escapeHtml(short(r.waitingOn))}</p>` : ""}</div>
    <span class="rm-stage">${escapeHtml(r.stageLabel)}</span>
  </li>`;
}

export function renderRoadmapListBody({ list, csrf = "", flash = "" } = {}) {
  const sections = GROUPS.map((g) => {
    const rows = list.rows.filter((r) => r.group === g.id);
    if (!rows.length && g.id === "other") return "";
    return `<section class="rm-group" data-roadmap-section="${g.id}"><h2>${escapeHtml(g.label)} <small>${rows.length}</small></h2>${
      rows.length ? `<ol class="rm-list" start="${rows[0].n}">${rows.map(rowHtml).join("")}</ol>` : `<p class="empty">Nothing here.</p>`
    }</section>`;
  }).join("");
  const pending = list.pending.length
    ? `<section class="rm-group rm-new" data-roadmap-section="new"><h2>New from Michael — not yet picked up <small>${list.pending.length}</small></h2><ul class="rm-list">${list.pending
        .map(
          (e) => `<li class="rm-row" data-inbox-entry="${escapeHtml(e.id)}"><span class="rm-n">+</span><span class="rm-badge tone-progress" aria-hidden="true">★</span><div class="rm-main"><strong>${escapeHtml(e.title)}</strong><p>${escapeHtml(
            e.description || "",
          )}</p></div><span class="rm-stage">${escapeHtml(positionText(e))}<br/>${escapeHtml(String(e.added_by))} · ${escapeHtml(String(e.added_at))}</span></li>`,
        )
        .join("")}</ul></section>`
    : "";
  const rejected = list.rejected?.length
    ? `<section class="rm-group" data-roadmap-section="rejected"><h2>Not accepted <small>${list.rejected.length}</small></h2><ul class="rm-list">${list.rejected
        .map((e) => `<li class="rm-row" data-inbox-entry="${escapeHtml(e.id)}"><span class="rm-n">!</span><span class="rm-badge tone-escalated" aria-hidden="true">!</span><div class="rm-main"><strong>${escapeHtml(e.title)}</strong><p>${escapeHtml(e.rejected_reason || "rejected")}</p></div></li>`)
        .join("")}</ul></section>`
    : "";
  const options = list.rows.map((r) => `<option value="${escapeHtml(r.item || r.id)}">${r.n}. ${escapeHtml(r.title.slice(0, 80))}</option>`).join("");
  const locked = `<section class="rm-group" data-roadmap-section="locked"><h2>Locked for later</h2><p class="note">${escapeHtml(LOCK_NOTE)}</p><ul class="rm-list">${LOCKED_ROADMAPS.map((r) => `<li class="rm-row"><div class="rm-main"><strong>${escapeHtml(r.name)}</strong><p>${escapeHtml(r.rule)}</p></div></li>`).join("")}</ul></section>`;
  const done = `<details class="rm-done" data-roadmap-section="done"><summary>Done (${list.done.length})</summary><ul class="rm-list">${list.done
    .map((d) => {
      const weak = d.grade === "D" || d.grade === "F";
      const badge = d.grade ? ` <span class="rm-badge ${weak ? "tone-escalated" : "tone-ok"}" title="Rick's report card">${weak ? `Done, but graded ${escapeHtml(d.grade)}` : `Graded ${escapeHtml(d.grade)}`}</span>` : "";
      const why = weak && d.improve ? `<p class="rm-wait">${escapeHtml(String(d.improve).slice(0, 220))}</p>` : "";
      return `<li class="rm-row rm-doneRow"><div class="rm-main"><strong>${escapeHtml(d.title)}</strong>${badge}<p>${escapeHtml(d.item)}</p>${why}</div></li>`;
    })
    .join("")}</ul></details>`;
  return `<div data-roadmap-view="2">
    <h1>Roadmap</h1>
    <p class="lede">Everything Rick will do, in order. Same live ledger as Home. The numbers show the order right now and move as work finishes, so refer to an item by its name.</p>
    ${flash ? `<p class="note" role="status">${escapeHtml(flash)}</p>` : ""}
    <details class="rm-add" ${list.pending.length ? "" : ""}><summary>Add to roadmap</summary>
      <form method="post" action="/roadmap/add" class="rm-form">
        <input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>
        <label>Title<input name="title" maxlength="${TITLE_MAX}" required/></label>
        <label>Description<textarea name="description" rows="3" maxlength="${DESC_MAX}"></textarea></label>
        <label>Position<select name="position"><option value="top">Top</option><option value="after">After item…</option><option value="bottom" selected>Bottom</option></select></label>
        <label>After item<select name="after_item"><option value="">—</option>${options}</select></label>
        <label>Wait for (optional)<input name="depends_on" maxlength="400" placeholder="item names, separated by commas"/></label>
        <p class="note">If you name items here, the new item stays blocked until every one of them is done.</p>
        <button type="submit">Add to roadmap</button>
      </form>
    </details>
    ${pending}
    ${rejected}
    ${sections}
    ${locked}
    ${done}
  </div>`;
}
