/**
 * Roadmap: one ordered list of everything Rick will do, read from the same live ledger as Home.
 * Running → Waiting on Michael → Next (the doctor's pick order) → Blocked. Finished items leave the list
 * and sit in a collapsed Done history.
 *
 * New items go to a roadmap INBOX file, never into the ledger. The doctor turns inbox entries into tasks.
 * A read-only ROADMAP.md is written for Cursor, Claude Code and the checker whenever the order changes.
 */
import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { escapeHtml } from "./html.js";
import { readLedger } from "./worker-status.js";
import { taskProgress } from "./home-data.js";

const SECRET = /API_KEY|TOKEN|SECRET|PASSWORD|sk-|Bearer |BEGIN (?:RSA |OPENSSH )?PRIVATE/i;
const TITLE_MAX = 200;
const DESC_MAX = 2000;
const DONE_SHOWN_IN_MD = 15;

const RUNNING = new Set(["RUNNING", "APPROVED_PENDING_RESUME"]);
const NEXT = new Set(["READY", "FAILED_RETRYABLE"]);

export const GROUPS = [
  { id: "running", label: "Running" },
  { id: "waiting", label: "Waiting on Michael" },
  { id: "next", label: "Next" },
  { id: "blocked", label: "Blocked" },
  { id: "other", label: "Needs a look" },
];

/* ---------- inbox ---------- */

export function inboxPath(env = process.env) {
  if (env.RICK_ROADMAP_INBOX_FILE) return path.resolve(env.RICK_ROADMAP_INBOX_FILE);
  if (env.HERMES_HOME) return path.join(env.HERMES_HOME, "RICK_ROADMAP_INBOX.json");
  if (env.LOCALAPPDATA) return path.join(env.LOCALAPPDATA, "hermes", "RICK_ROADMAP_INBOX.json");
  return path.join("/mnt/c/Users/falle/AppData/Local/hermes", "RICK_ROADMAP_INBOX.json");
}

export function readInbox(env = process.env) {
  try {
    const parsed = JSON.parse(readFileSync(inboxPath(env), "utf8").replace(/^﻿/, ""));
    return Array.isArray(parsed?.entries) ? parsed.entries.filter((e) => e && typeof e === "object") : [];
  } catch {
    return [];
  }
}

function clean(value, max) {
  return String(value ?? "").replace(/\r\n/g, "\n").trim().slice(0, max);
}

/**
 * Append one entry. The UI never writes the ledger. Every entry is stamped added_by: michael with a time.
 * @returns {{ok: true, entry: object} | {ok: false, error: string}}
 */
export function addInboxEntry({ title, description, position, afterItem } = {}, env = process.env, now = new Date()) {
  const t = clean(title, TITLE_MAX).replace(/\s+/g, " ");
  const d = clean(description, DESC_MAX);
  if (!t) return { ok: false, error: "A title is required." };
  if (SECRET.test(t) || SECRET.test(d)) return { ok: false, error: "That text looks like a secret. Remove it and try again." };
  const mode = ["top", "after", "bottom"].includes(position) ? position : "bottom";
  const after = clean(afterItem, 120);
  if (mode === "after" && !after) return { ok: false, error: "Pick the item to go after." };
  const entry = {
    id: `ri_${randomBytes(6).toString("hex")}`,
    title: t,
    description: d,
    position: mode === "after" ? { mode, after_item: after } : { mode },
    added_by: "michael",
    added_at: now.toISOString(),
    picked_up_at: null,
    task_id: null,
  };
  const file = inboxPath(env);
  const entries = readInbox(env);
  entries.push(entry);
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify({ entries }, null, 2)}\n`, "utf8");
  renameSync(tmp, file);
  return { ok: true, entry };
}

/* ---------- ordering ---------- */

function groupOf(task) {
  const s = String(task.state || "");
  if (RUNNING.has(s)) return "running";
  if (s === "ESCALATED" || s === "PARKED_AWAITING_HUMAN" || s.startsWith("WAITING")) return "waiting";
  if (NEXT.has(s)) return "next";
  if (s === "BLOCKED_DEPENDENCY") return "blocked";
  return "other";
}

/** Same as the doctor: priority ascending, ties keep ledger order. */
function byPriority(list) {
  return list
    .map((t, i) => ({ t, i }))
    .sort((a, b) => (Number(a.t.priority) || 999) - (Number(b.t.priority) || 999) || a.i - b.i)
    .map((x) => x.t);
}

function titleOf(t) {
  return String(t.title || t.roadmap_item || "Untitled task").replace(/\s+/g, " ").trim();
}

function waitingOn(task, byId) {
  const deps = (Array.isArray(task.depends_on) ? task.depends_on : [])
    .map((id) => byId.get(String(id)))
    .filter((dep) => !dep || dep.state !== "DONE")
    .map((dep, i) => (dep ? titleOf(dep) : String(task.depends_on[i])));
  const parts = [];
  if (deps.length) parts.push(`Waiting for: ${deps.join(", ")}`);
  else if (task.blocked_reason) parts.push(String(task.blocked_reason));
  return parts.join(" · ") || "Reason not recorded";
}

/** Pure. src = { tasks, jobs, gates, inbox }. */
export function buildRoadmapList(src) {
  const tasks = (src.tasks || []).filter((t) => t && typeof t === "object");
  const jobById = new Map((src.jobs || []).map((j) => [j.worker_job_id, j]));
  const gateById = new Map((src.gates || []).map((g) => [g.gate_id, g]));
  const byId = new Map(tasks.filter((t) => t.task_id).map((t) => [String(t.task_id), t]));
  const buckets = Object.fromEntries(GROUPS.map((g) => [g.id, []]));
  const done = [];
  for (const t of tasks) {
    if (t.state === "DONE") done.push(t);
    else buckets[groupOf(t)].push(t);
  }
  const rows = [];
  for (const g of GROUPS) {
    const list = g.id === "next" ? byPriority(buckets[g.id]) : byPriority(buckets[g.id]);
    for (const t of list) {
      const progress = taskProgress(t, jobById.get(t.active_worker_job_id) || null, gateById.get(t.gate_id) || null);
      rows.push({
        n: rows.length + 1,
        group: g.id,
        groupLabel: g.label,
        id: t.task_id,
        item: t.roadmap_item || "",
        title: titleOf(t),
        state: t.state,
        waitingOn: g.id === "blocked" ? waitingOn(t, byId) : null,
        pr: gateById.get(t.gate_id)?.pr_number || jobById.get(t.active_worker_job_id)?.result_metadata?.pr_number || null,
        ...progress,
      });
    }
  }
  const doneRows = done
    .slice()
    .sort((a, b) => String(b.finished_at || b.updated_at || "").localeCompare(String(a.finished_at || a.updated_at || "")))
    .map((t) => ({ id: t.task_id, item: t.roadmap_item || "", title: titleOf(t), finishedAt: t.finished_at || t.updated_at || null }));
  const taken = new Set((src.tasks || []).map((t) => t.task_id).filter(Boolean));
  const pending = (src.inbox || [])
    .filter((e) => !e.picked_up_at && !(e.task_id && taken.has(e.task_id)))
    .sort((a, b) => String(a.added_at || "").localeCompare(String(b.added_at || "")));
  return { rows, done: doneRows, pending, counts: { ...Object.fromEntries(GROUPS.map((g) => [g.id, buckets[g.id].length])), done: done.length } };
}

export function readRoadmapList(env = process.env) {
  const ledger = readLedger(env);
  return buildRoadmapList({ ...ledger, inbox: readInbox(env) });
}

/* ---------- ROADMAP.md ---------- */

export function positionText(entry) {
  const p = entry.position || {};
  if (p.mode === "top") return "at the top";
  if (p.mode === "after") return `after ${p.after_item}`;
  return "at the bottom";
}

export function roadmapMarkdown(list) {
  const out = [
    "# Roadmap",
    "",
    "Read only. Written by the Command Center every time the order changes. To add something, use Command Center → Roadmap → Add to roadmap.",
    "",
    "## New from Michael — not yet picked up",
    "",
  ];
  if (!list.pending.length) out.push("_Nothing new._");
  for (const e of list.pending) out.push(`- **${e.title}** (${positionText(e)}, added ${e.added_at})${e.description ? ` — ${e.description.replace(/\s+/g, " ")}` : ""}`);
  out.push("", "## In order (what Rick does, top to bottom)", "");
  if (!list.rows.length) out.push("_Nothing queued._");
  let last = "";
  for (const r of list.rows) {
    if (r.group !== last) {
      out.push(`**${r.groupLabel}**`, "");
      last = r.group;
    }
    const extra = r.waitingOn ? ` — ${r.waitingOn}` : "";
    out.push(`${r.n}. ${r.title}${r.item ? ` (\`${r.item}\`)` : ""} — ${r.stageLabel}${r.pr ? `, PR ${r.pr}` : ""}${extra}`);
  }
  out.push("", `## Done (${list.done.length}, newest first, last ${DONE_SHOWN_IN_MD})`, "");
  for (const d of list.done.slice(0, DONE_SHOWN_IN_MD)) out.push(`- ${d.title}${d.item ? ` (\`${d.item}\`)` : ""}`);
  return `${out.join("\n")}\n`;
}

export function roadmapMdPath(env = process.env) {
  if (env.RICK_ROADMAP_MD_PATH) return path.resolve(env.RICK_ROADMAP_MD_PATH);
  const rel = path.join("OneDrive", "Desktop", "RickVault", "02 Current State");
  const bases = [];
  if (env.USERPROFILE) bases.push(env.USERPROFILE);
  try {
    for (const u of readdirSync("/mnt/c/Users")) bases.push(path.join("/mnt/c/Users", u));
  } catch {
    /* not WSL */
  }
  for (const b of bases) {
    const dir = path.join(b, rel);
    if (existsSync(dir)) return path.join(dir, "ROADMAP.md");
  }
  return null;
}

const STAMP = /^_Order last changed: .*_\n\n/m;

/** Rewrites ROADMAP.md only when the list itself changed. @returns {{written: boolean, path: string|null}} */
export function syncRoadmapMd(list, env = process.env, now = new Date()) {
  const file = roadmapMdPath(env);
  if (!file) return { written: false, path: null };
  const body = roadmapMarkdown(list);
  let existing = "";
  try {
    existing = readFileSync(file, "utf8");
  } catch {
    /* first write */
  }
  const strip = (s) => s.replace(STAMP, "");
  if (existing && createHash("sha256").update(strip(existing)).digest("hex") === createHash("sha256").update(body).digest("hex")) {
    return { written: false, path: file };
  }
  const stamped = body.replace(/^# Roadmap\n\n/, `# Roadmap\n\n_Order last changed: ${now.toISOString()}_\n\n`);
  try {
    mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, stamped, "utf8");
    renameSync(tmp, file);
    return { written: true, path: file };
  } catch {
    return { written: false, path: file };
  }
}

/* ---------- page ---------- */

function badge(r) {
  const glyph = r.stepNumber == null ? (r.tone === "escalated" ? "!" : "…") : r.stepNumber;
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
  const options = list.rows.map((r) => `<option value="${escapeHtml(r.item || r.id)}">${r.n}. ${escapeHtml(r.title.slice(0, 80))}</option>`).join("");
  const done = `<details class="rm-done" data-roadmap-section="done"><summary>Done (${list.done.length})</summary><ul class="rm-list">${list.done
    .map((d) => `<li class="rm-row rm-doneRow"><div class="rm-main"><strong>${escapeHtml(d.title)}</strong><p>${escapeHtml(d.item)}</p></div></li>`)
    .join("")}</ul></details>`;
  return `<div data-roadmap-view="2">
    <h1>Roadmap</h1>
    <p class="lede">Everything Rick will do, in order. Same live ledger as Home.</p>
    ${flash ? `<p class="note" role="status">${escapeHtml(flash)}</p>` : ""}
    <details class="rm-add" ${list.pending.length ? "" : ""}><summary>Add to roadmap</summary>
      <form method="post" action="/roadmap/add" class="rm-form">
        <input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>
        <label>Title<input name="title" maxlength="${TITLE_MAX}" required/></label>
        <label>Description<textarea name="description" rows="3" maxlength="${DESC_MAX}"></textarea></label>
        <label>Position<select name="position"><option value="top">Top</option><option value="after">After item…</option><option value="bottom" selected>Bottom</option></select></label>
        <label>After item<select name="after_item"><option value="">—</option>${options}</select></label>
        <button type="submit">Add to roadmap</button>
      </form>
    </details>
    ${pending}
    ${sections}
    ${done}
  </div>`;
}
