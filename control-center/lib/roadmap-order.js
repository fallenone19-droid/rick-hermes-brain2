/**
 * Roadmap ordering, inbox and ROADMAP.md. Only fs/path/crypto imports, so the loop doctor can load it.
 * One ordered list of everything Rick will do, read from the same live ledger as Home.
 * Running → Waiting on Michael → Next (the doctor's pick order) → Blocked. Finished items leave the list
 * and sit in a collapsed Done history.
 *
 * New items go to a roadmap INBOX file, never into the ledger. The doctor turns inbox entries into tasks.
 * A read-only ROADMAP.md is written for Cursor, Claude Code and the checker whenever the order changes.
 */
import { createHash, randomBytes } from "node:crypto";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { forClaudeCode, taskProgress } from "./task-progress.js";

const SECRET = /API_KEY|TOKEN|SECRET|PASSWORD|sk-|Bearer |BEGIN (?:RSA |OPENSSH )?PRIVATE/i;
export const TITLE_MAX = 200;
export const DESC_MAX = 2000;
const DONE_SHOWN_IN_MD = 15;

/** Roadmaps Michael has written down but locked. They are never in the inbox or the queue until he unlocks them. */
export const LOCKED_ROADMAPS = [
  { name: "Roadmap 2: Commercial and enterprise expansion", file: "01 Human/RICK_ROADMAP_2_ENTERPRISE_EXPANSION_LOCK.md", rule: "Starts only after Roadmap 1 (Rick Core) is complete." },
  { name: "Roadmap 3: Future (hardware fund, 192 GB machine)", file: "01 Human/RICK_ROADMAP_3_FUTURE.md", rule: "Starts only after Roadmaps 1 and 2 are complete." },
];
export const LOCK_NOTE = "Locked unless Michael explicitly says otherwise. Nothing from them is added to the queue.";

const RUNNING = new Set(["RUNNING", "APPROVED_PENDING_RESUME"]);
const NEXT = new Set(["READY", "FAILED_RETRYABLE"]);

export const GROUPS = [
  { id: "running", label: "Running" },
  { id: "waiting", label: "Waiting on Michael" },
  { id: "claude", label: "Waiting on Claude Code" },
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

function writeInbox(entries, env) {
  const file = inboxPath(env);
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify({ entries }, null, 2)}\n`, "utf8");
  renameSync(tmp, file);
}

/** The page and the doctor both rewrite the inbox, so each takes this lock (stale after 30s). */
function withInboxLock(env, fn) {
  const lock = `${inboxPath(env)}.lock`;
  mkdirSync(path.dirname(lock), { recursive: true });
  const deadline = Date.now() + 5000;
  for (;;) {
    try {
      closeSync(openSync(lock, "wx"));
      break;
    } catch (error) {
      if (error?.code !== "EEXIST") throw error;
      try {
        if (Date.now() - statSync(lock).mtimeMs > 30_000) unlinkSync(lock);
      } catch {
        /* gone already */
      }
      if (Date.now() > deadline) throw new Error("ROADMAP_INBOX_LOCKED");
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    }
  }
  try {
    return fn();
  } finally {
    try {
      unlinkSync(lock);
    } catch {
      /* already removed */
    }
  }
}

/**
 * Doctor side: apply patches by entry id to a fresh read, so an entry Michael added meanwhile is never lost.
 * Entries are never deleted.
 */
export function updateInboxEntries(patches, env = process.env) {
  return withInboxLock(env, () => {
    const entries = readInbox(env);
    for (const e of entries) if (patches[e.id]) Object.assign(e, patches[e.id]);
    writeInbox(entries, env);
    return entries;
  });
}

function clean(value, max) {
  return String(value ?? "").replace(/\r\n/g, "\n").trim().slice(0, max);
}

/**
 * Append one entry. The UI never writes the ledger. Every entry is stamped added_by: michael with a time.
 * @returns {{ok: true, entry: object} | {ok: false, error: string}}
 */
export function addInboxEntry({ title, description, position, afterItem, dependsOn, amends } = {}, env = process.env, now = new Date()) {
  const t = clean(title, TITLE_MAX).replace(/\s+/g, " ");
  const d = clean(description, DESC_MAX);
  if (!t) return { ok: false, error: "A title is required." };
  if (SECRET.test(t) || SECRET.test(d)) return { ok: false, error: "That text looks like a secret. Remove it and try again." };
  const mode = ["top", "after", "bottom"].includes(position) ? position : "bottom";
  const after = clean(afterItem, 120);
  if (mode === "after" && !after) return { ok: false, error: "Pick the item to go after." };
  const waits = (Array.isArray(dependsOn) ? dependsOn : String(dependsOn ?? "").split(","))
    .map((x) => clean(x, 160))
    .filter(Boolean)
    .slice(0, 12);
  const amend = clean(amends, 160);
  if (amend && !waits.length) return { ok: false, error: "Say which items it should wait for." };
  if (SECRET.test(waits.join(" ")) || SECRET.test(amend)) return { ok: false, error: "That text looks like a secret. Remove it and try again." };
  const entry = {
    id: `ri_${randomBytes(6).toString("hex")}`,
    title: t,
    description: d,
    position: mode === "after" ? { mode, after_item: after } : { mode },
    added_by: "michael",
    added_at: now.toISOString(),
    status: "new",
    picked_up_at: null,
    task_id: null,
    ...(waits.length ? { depends_on: waits } : {}),
    ...(amend ? { amends: amend } : {}),
  };
  withInboxLock(env, () => writeInbox([...readInbox(env), entry], env));
  return { ok: true, entry };
}

/* ---------- ordering ---------- */

function groupOf(task) {
  const s = String(task.state || "");
  if (RUNNING.has(s)) return "running";
  if (forClaudeCode(task)) return "claude";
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
    .map((t) => ({ id: t.task_id, item: t.roadmap_item || "", title: titleOf(t), finishedAt: t.finished_at || t.updated_at || null, grade: t.report_card?.grade || null, improve: t.report_card?.improve || null }));
  const taken = new Set((src.tasks || []).map((t) => t.task_id).filter(Boolean));
  const byAdded = (a, b) => String(a.added_at || "").localeCompare(String(b.added_at || ""));
  const rejected = (src.inbox || []).filter((e) => e.status === "rejected" || e.rejected_at).sort(byAdded);
  const pending = (src.inbox || [])
    .filter((e) => !e.picked_up_at && e.status !== "rejected" && !e.rejected_at && !(e.task_id && taken.has(e.task_id)))
    .sort(byAdded);
  return { rows, done: doneRows, pending, rejected, counts: { ...Object.fromEntries(GROUPS.map((g) => [g.id, buckets[g.id].length])), done: done.length } };
}

/* ---------- ROADMAP.md ---------- */

export function positionText(entry) {
  if (entry.amends) return `makes ${entry.amends} wait for ${(entry.depends_on || []).join(", ")}`;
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
  for (const e of list.pending) out.push(`- **${e.title}** (${positionText(e)}${!e.amends && e.depends_on?.length ? `, waits for ${e.depends_on.join(", ")}` : ""}, added ${e.added_at})${e.description ? ` — ${e.description.replace(/\s+/g, " ")}` : ""}`);
  out.push("", "## In order (what Rick does, top to bottom)", "");
  if (!list.rows.length) out.push("_Nothing queued._");
  let last = "";
  for (const r of list.rows) {
    if (r.group !== last) {
      if (last) out.push("");
      out.push(`**${r.groupLabel}**`, "");
      last = r.group;
    }
    const extra = r.waitingOn ? ` — ${r.waitingOn}` : "";
    out.push(`${r.n}. ${r.title.length > 200 ? `${r.title.slice(0, 199)}…` : r.title}${r.item ? ` (\`${r.item}\`)` : ""} — ${r.stageLabel}${r.pr ? `, PR ${r.pr}` : ""}${extra}`);
  }
  if (list.rejected?.length) {
    out.push("", "## Not accepted (from Michael)", "");
    for (const e of list.rejected) out.push(`- **${e.title}** — ${e.rejected_reason || "rejected"}`);
  }
  out.push("", "## Locked for later", "", LOCK_NOTE, "");
  for (const r of LOCKED_ROADMAPS) out.push(`- **${r.name}**: ${r.rule} (\`${r.file}\`)`);
  out.push("", `## Done (${list.done.length}, newest first, last ${DONE_SHOWN_IN_MD})`, "");
  for (const d of list.done.slice(0, DONE_SHOWN_IN_MD)) out.push(`- ${d.title}${d.item ? ` (\`${d.item}\`)` : ""}${d.grade ? ` [graded ${d.grade}]` : ""}`);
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

