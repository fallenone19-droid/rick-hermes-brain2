/**
 * Control Center mirror of Rick Human-Gate Policy (SSOT lives in
 * src/lib/rick-human-gate-policy). Presentation + queue visibility only —
 * does not approve, merge, or open BOG.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { rickRoot } from "./env.js";
import { escapeHtml } from "./html.js";

export const HUMAN_GATE_POLICY_VERSION = "1.0.0";
export const QUIET_HOURS_TIMEZONE = "America/Indianapolis";
export const QUIET_HOURS_START = 22;
export const QUIET_HOURS_END = 7;

/** Must match TypeScript GATED_POLICY_LINES / ALONE_POLICY_LINES. */
export const POLICY_REQUIRES_GATE = [
  "Landing code on main (every PR merge).",
  "Spending money: purchases, raising API/usage limits, new paid plans or subscriptions.",
  "Public or outside-world actions: publishing videos, Etsy listings, books, websites, social posts.",
  "Speaking as Michael: sending emails or messages to real people, customer replies.",
  "Rick's own powers: changing gate rules or this policy, adding tools or API keys, enabling new workers or providers.",
  "Destructive or irreversible: deleting files, vault notes, repos or data; history rewrites.",
  "Michael's PC: installing software, system settings, anything outside Rick's folders.",
  "Roadmap direction: adding or dropping a top-level goal or project, reordering top priorities.",
];

export const POLICY_ALONE = [
  "Breaking approved goals into tasks and working them in order.",
  "Coding on branches, opening PRs, tests, Supervisor reviews, retries.",
  "Research, drafts and notes that aren't published.",
  "Writing progress and handoff notes to the Obsidian vault (create/update only, never delete).",
  "Sync, error recovery, re-running stuck jobs.",
];

function policyStoreDirs() {
  const root = rickRoot();
  const dirs = [];
  const hermes =
    process.env.HERMES_HOME ||
    (process.env.LOCALAPPDATA
      ? path.join(process.env.LOCALAPPDATA, "hermes")
      : null);
  if (process.env.RICK_HUMAN_GATE_POLICY_DIR) {
    dirs.push(path.resolve(process.env.RICK_HUMAN_GATE_POLICY_DIR));
  }
  if (hermes) dirs.push(path.join(hermes, "rick-human-gate-policy"));
  dirs.push(path.join(root, ".hermes", "development", "human-gate-policy"));
  return dirs;
}

function readJsonFiles(dir, prefix) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const name of readdirSync(dir)) {
    if (!name.startsWith(prefix) || !name.endsWith(".json")) continue;
    try {
      out.push(JSON.parse(readFileSync(path.join(dir, name), "utf8")));
    } catch {
      /* ignore */
    }
  }
  return out;
}

export function loadHumanGatePolicyView() {
  const queue = [];
  const batches = [];
  const alone = [];
  for (const root of policyStoreDirs()) {
    queue.push(...readJsonFiles(path.join(root, "quiet-queue"), "hgq_"));
    batches.push(...readJsonFiles(path.join(root, "batches"), "hgb_"));
    alone.push(...readJsonFiles(path.join(root, "alone-activity"), "hga_"));
  }
  queue.sort((a, b) => String(a.enqueued_at || "").localeCompare(String(b.enqueued_at || "")));
  batches.sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));
  alone.sort((a, b) => String(b.logged_at || "").localeCompare(String(a.logged_at || "")));

  return {
    policyVersion: HUMAN_GATE_POLICY_VERSION,
    unknownDefault: "REQUIRES_GATE",
    quietHours: {
      timezone: QUIET_HOURS_TIMEZONE,
      startHour: QUIET_HOURS_START,
      endHour: QUIET_HOURS_END,
    },
    requiresGate: POLICY_REQUIRES_GATE,
    alone: POLICY_ALONE,
    queue: queue.filter((q) => q && q.kind === "rick_human_gate_quiet_queue_item_v1"),
    batches: batches.filter((b) => b && b.kind === "rick_human_gate_batch_v1"),
    aloneActivity: alone
      .filter((a) => a && a.kind === "rick_human_gate_alone_activity_v1")
      .slice(0, 40),
  };
}

function listHtml(items) {
  return `<ol>${items.map((i) => `<li>${escapeHtml(i)}</li>`).join("")}</ol>`;
}

function queueTable(queue) {
  if (!queue.length) return `<p class="note">Quiet-hours queue is empty.</p>`;
  const rows = queue
    .map(
      (q) => `<tr>
      <td><code>${escapeHtml(q.queue_id || "")}</code></td>
      <td><code>${escapeHtml(q.gate_id || "")}</code></td>
      <td>${escapeHtml(q.policy_kind || "")}</td>
      <td>${escapeHtml(q.status || "")}</td>
      <td>${escapeHtml(q.enqueued_at || "")}</td>
      <td>${escapeHtml(q.batch_id || "—")}</td>
    </tr>`,
    )
    .join("");
  return `<table class="table"><thead><tr><th>Queue</th><th>Gate</th><th>Kind</th><th>Status</th><th>Enqueued</th><th>Batch</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function batchTable(batches) {
  if (!batches.length) return `<p class="note">No gate batches yet.</p>`;
  const rows = batches
    .map(
      (b) => `<tr>
      <td><code>${escapeHtml(b.batch_id || "")}</code></td>
      <td>${escapeHtml(b.policy_kind || "")}</td>
      <td>${escapeHtml(b.status || "")}</td>
      <td>${Array.isArray(b.member_gate_ids) ? b.member_gate_ids.length : 0}</td>
      <td>${escapeHtml(b.discord_message_id || "—")}</td>
      <td>${escapeHtml(b.created_at || "")}</td>
    </tr>`,
    )
    .join("");
  return `<table class="table"><thead><tr><th>Batch</th><th>Kind</th><th>Status</th><th>Members</th><th>Discord msg</th><th>Created</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function aloneTable(activity) {
  if (!activity.length) {
    return `<p class="note">No alone-action activity logged yet.</p>`;
  }
  const rows = activity
    .map(
      (a) => `<tr>
      <td>${escapeHtml(a.logged_at || "")}</td>
      <td>${escapeHtml(a.policy_kind || "")}</td>
      <td>${escapeHtml(a.summary || "")}</td>
      <td><code>${escapeHtml(a.activity_id || "")}</code></td>
    </tr>`,
    )
    .join("");
  return `<table class="table"><thead><tr><th>When</th><th>Kind</th><th>Summary</th><th>Id</th></tr></thead><tbody>${rows}</tbody></table>`;
}

export function renderHumanGatePolicyPageBody(view = loadHumanGatePolicyView()) {
  return `
    <h1>Human-Gate Policy</h1>
    <p class="lede">Single source of truth for what Discord must Approve vs what Rick may do alone. Unknown actions default to <code>REQUIRES_GATE</code> (fail-closed). Policy changes themselves require a human gate.</p>
    <p class="note">policy <code>${escapeHtml(view.policyVersion)}</code> · quiet hours ${view.quietHours.startHour}:00–0${view.quietHours.endHour}:00 <code>${escapeHtml(view.quietHours.timezone)}</code> · BOG CLOSED · Decision D NOT_AUTHORIZED</p>
    <section class="dash-card">
      <h2>REQUIRES DISCORD APPROVE</h2>
      ${listHtml(view.requiresGate)}
    </section>
    <section class="dash-card">
      <h2>RICK DOES ALONE (logged)</h2>
      ${listHtml(view.alone)}
    </section>
    <section class="dash-card">
      <h2>Batching</h2>
      <ul>
        <li>Same-kind items → one Discord gate listing the set; one Approve covers exactly that set.</li>
        <li>Each item stays bound (HEAD/BASE/COMPLETE/Supervisor per PR).</li>
        <li>Failed revalidation drops only that item — never silently included.</li>
      </ul>
    </section>
    <section class="dash-card">
      <h2>Quiet-hours queue</h2>
      ${queueTable(view.queue)}
    </section>
    <section class="dash-card">
      <h2>Gate batches</h2>
      ${batchTable(view.batches)}
    </section>
    <section class="dash-card">
      <h2>Alone activity (Control Center feed)</h2>
      ${aloneTable(view.aloneActivity)}
    </section>
  `;
}
