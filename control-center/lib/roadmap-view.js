/**
 * Roadmap page — read-only grouping of the durable task ledger.
 * No approve, merge, or launch controls. Secret-like strings stay off the page.
 */
import { escapeHtml } from "./html.js";

const SECRET = /API_KEY|TOKEN|SECRET|PASSWORD|sk-|Bearer |BEGIN (?:RSA |OPENSSH )?PRIVATE/i;
const TEXT_MAX = 180;

/** Sections always shown, even when empty. */
const ALWAYS_VISIBLE = new Set(["running", "waiting", "ready"]);

export const ROADMAP_SECTIONS = [
  {
    id: "running",
    label: "Running",
    states: ["RUNNING", "APPROVED_PENDING_RESUME"],
    empty: "Nothing is running.",
  },
  {
    id: "waiting",
    label: "Waiting on you",
    states: ["WAITING_HUMAN_FOREGROUND", "PARKED_AWAITING_HUMAN"],
    empty: "Nothing is waiting on you.",
  },
  {
    id: "ready",
    label: "Next",
    states: ["READY"],
    empty: "Nothing is queued.",
  },
  {
    id: "blocked",
    label: "Blocked",
    states: ["BLOCKED_DEPENDENCY"],
    empty: "Nothing is blocked.",
  },
  {
    id: "retry",
    label: "Needs another try",
    states: ["FAILED_RETRYABLE"],
    empty: "Nothing needs another try.",
  },
  {
    id: "stopped",
    label: "Stopped",
    states: ["ESCALATED"],
    empty: "Nothing is stopped.",
  },
  {
    id: "done",
    label: "Done",
    states: ["DONE"],
    empty: "Nothing is done.",
  },
];

const KNOWN_STATES = new Set(ROADMAP_SECTIONS.flatMap((section) => section.states));

const STATE_LABEL = {
  RUNNING: "Running",
  APPROVED_PENDING_RESUME: "Approved, waiting to resume",
  WAITING_HUMAN_FOREGROUND: "Waiting on you",
  PARKED_AWAITING_HUMAN: "Parked",
  READY: "Ready",
  BLOCKED_DEPENDENCY: "Blocked",
  FAILED_RETRYABLE: "Needs another try",
  ESCALATED: "Stopped",
  DONE: "Done",
};

const STATE_BADGE = {
  RUNNING: "badge live",
  APPROVED_PENDING_RESUME: "badge ok",
  WAITING_HUMAN_FOREGROUND: "badge warn",
  PARKED_AWAITING_HUMAN: "badge warn",
  READY: "badge",
  BLOCKED_DEPENDENCY: "badge warn",
  FAILED_RETRYABLE: "badge bad",
  ESCALATED: "badge bad",
  DONE: "badge ok",
};

export function redactRoadmapText(value) {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  if (!text) return "";
  if (SECRET.test(text)) return "redacted";
  if (text.length > TEXT_MAX) return `${text.slice(0, TEXT_MAX - 1)}…`;
  return text;
}

function priorityOf(task) {
  const n = Number(task?.priority);
  return Number.isFinite(n) ? n : 999;
}

function titleOf(task) {
  return redactRoadmapText(task?.title) || redactRoadmapText(task?.roadmap_item) || "Untitled task";
}

function compareTasks(a, b) {
  const byPriority = priorityOf(a) - priorityOf(b);
  if (byPriority !== 0) return byPriority;
  return titleOf(a).localeCompare(titleOf(b));
}

function sectionIdForState(state) {
  const key = String(state || "");
  const hit = ROADMAP_SECTIONS.find((section) => section.states.includes(key));
  return hit ? hit.id : "other";
}

/**
 * @param {{ tasks?: unknown, active_task_id?: string|null }} [roadmap]
 */
export function buildRoadmapView(roadmap = {}) {
  const raw = Array.isArray(roadmap.tasks) ? roadmap.tasks : [];
  const tasks = raw.filter((task) => task && typeof task === "object");
  const byId = new Map(
    tasks
      .filter((task) => task.task_id)
      .map((task) => [String(task.task_id), task]),
  );
  const buckets = new Map(ROADMAP_SECTIONS.map((section) => [section.id, []]));
  buckets.set("other", []);
  for (const task of tasks) {
    buckets.get(sectionIdForState(task.state)).push(task);
  }
  for (const list of buckets.values()) list.sort(compareTasks);

  const sections = [
    ...ROADMAP_SECTIONS.map((section) => ({
      id: section.id,
      label: section.label,
      empty: section.empty,
      tasks: buckets.get(section.id),
    })),
    {
      id: "other",
      label: "Other",
      empty: "No other tasks.",
      tasks: buckets.get("other"),
    },
  ].filter((section) => ALWAYS_VISIBLE.has(section.id) || section.tasks.length > 0);

  const count = (id) => buckets.get(id).length;
  const running = buckets.get("running");
  const waiting = buckets.get("waiting");
  const ready = buckets.get("ready");
  const blocked = buckets.get("blocked");
  const retry = buckets.get("retry");
  const done = buckets.get("done");
  const active =
    (roadmap.active_task_id && byId.get(String(roadmap.active_task_id))) ||
    running.find((task) => task.state === "RUNNING") ||
    null;

  return {
    tasks,
    byId,
    sections,
    activeTaskId: active?.task_id ? String(active.task_id) : "",
    counts: {
      total: tasks.length,
      running: count("running"),
      waiting: count("waiting"),
      ready: count("ready"),
      blocked: count("blocked"),
      retry: count("retry"),
      stopped: count("stopped"),
      done: count("done"),
      other: count("other"),
    },
    headline: headline({
      total: tasks.length,
      running,
      waiting,
      ready,
      blocked,
      retry,
      done,
    }),
  };
}

function headline({ total, running, waiting, ready, blocked, retry, done }) {
  if (running.length) return `Rick is working on ${titleOf(running[0])}.`;
  if (waiting.length) return `Waiting on you: ${titleOf(waiting[0])}.`;
  if (ready.length) return `Next up: ${titleOf(ready[0])}.`;
  if (retry.length) return `${titleOf(retry[0])} needs another try.`;
  if (blocked.length) return `${titleOf(blocked[0])} is blocked.`;
  if (total > 0 && done.length === total) return "The roadmap queue is clear.";
  if (!total) return "";
  return "No task is running.";
}

function authorityHtml(authority = {}) {
  if (authority.live === true) {
    const label = redactRoadmapText(authority.label) || "LIVE Hermes AppData";
    const home = redactRoadmapText(authority.hermes_home || authority.hermes_home_resolved || "");
    return `<p class="note" data-roadmap-authority="live">State source: <strong>${escapeHtml(label)}</strong>${
      home ? ` · <code>${escapeHtml(home)}</code>` : ""
    }</p>`;
  }
  const label =
    redactRoadmapText(authority.label) || "REPO FALLBACK (not live Windows Hermes state)";
  return `<p class="bad" role="status" data-roadmap-authority="fallback"><strong>NOT LIVE</strong> — showing ${escapeHtml(label)}.</p>`;
}

function stateBadge(state) {
  const key = String(state || "");
  const label = STATE_LABEL[key] || redactRoadmapText(key) || "Unknown";
  const cls = STATE_BADGE[key] || "badge";
  return `<span class="${cls}">${escapeHtml(label)}</span>`;
}

function dependsHtml(task, byId) {
  const deps = Array.isArray(task.depends_on) ? task.depends_on : [];
  if (!deps.length) return "";
  const text = deps
    .map((id) => {
      const dep = byId.get(String(id));
      const name = dep ? titleOf(dep) : redactRoadmapText(id) || "task";
      return dep ? `${name} (${redactRoadmapText(id)})` : name;
    })
    .join(", ");
  return line("Depends on", text);
}

function line(label, value) {
  const text = redactRoadmapText(value);
  if (!text) return "";
  return `<p class="card-line"><span>${escapeHtml(label)}</span><strong>${escapeHtml(text)}</strong></p>`;
}

function taskCard(task, view) {
  const id = redactRoadmapText(task.task_id) || "task";
  const active = view.activeTaskId && view.activeTaskId === String(task.task_id || "");
  const known = KNOWN_STATES.has(String(task.state || ""));
  const tries = Number(task.repair_cycles);
  return `<article class="dash-card" data-roadmap-task="${escapeHtml(id)}" data-roadmap-state="${escapeHtml(
    known ? String(task.state) : "OTHER",
  )}"${active ? ' data-roadmap-active="1"' : ""}>
    <h3>${escapeHtml(titleOf(task))} ${stateBadge(task.state)}</h3>
    ${line("Item", task.roadmap_item)}
    ${line("Id", task.task_id)}
    ${line("Priority", task.priority ?? "")}
    ${line("Blocked", task.blocked_reason)}
    ${dependsHtml(task, view.byId)}
    ${line("Job", task.active_worker_job_id)}
    ${line("Gate", task.gate_id)}
    ${tries > 0 ? line("Tries", String(tries)) : ""}
    ${line("Updated", task.updated_at)}
    ${line("Note", task.last_error)}
  </article>`;
}

function sectionHtml(section, view) {
  const cards = section.tasks.map((task) => taskCard(task, view)).join("");
  const body = cards
    ? `<div class="stack">${cards}</div>`
    : `<p class="empty">${escapeHtml(section.empty)}</p>`;
  return `<section data-roadmap-section="${escapeHtml(section.id)}">
    <h2>${escapeHtml(section.label)}</h2>
    ${body}
  </section>`;
}

function metric(label, value) {
  return `<div class="card"><h2>${escapeHtml(label)}</h2><div class="n">${escapeHtml(String(value))}</div></div>`;
}

/**
 * Full /roadmap body. Read-only.
 * @param {{ roadmap?: object, authority?: object }} [fac]
 */
export function renderRoadmapPageBody(fac = {}) {
  const roadmap = fac.roadmap || {};
  const view = buildRoadmapView(roadmap);
  const authority = fac.authority || {};
  const emptyNote =
    view.counts.total === 0
      ? authority.live === false
        ? "No roadmap tasks in REPO FALLBACK (not live Windows Hermes state)."
        : "No roadmap tasks yet."
      : "";
  const headline = view.headline || emptyNote;
  return `<div data-roadmap-view="1">
    <h1>Roadmap</h1>
    <p class="lede">Durable task queue. Read only.</p>
    ${authorityHtml(authority)}
    <p class="note" data-roadmap-headline="1">${escapeHtml(headline)}</p>
    <div class="metrics">
      ${metric("Running", view.counts.running)}
      ${metric("Waiting on you", view.counts.waiting)}
      ${metric("Next", view.counts.ready)}
      ${metric("Blocked", view.counts.blocked)}
      ${metric("Done", view.counts.done)}
    </div>
    ${view.sections.map((section) => sectionHtml(section, view)).join("")}
  </div>`;
}
