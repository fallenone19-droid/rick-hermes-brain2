/**
 * Daily 8am Discord post: overnight wins, one batch link for Michael, money in/out, today's plan.
 * Source: 01 Human/Goals.md · roadmap_item=rick-morning-summary
 *
 * Weekly opportunity scout stays on Sundays only (a one-line pointer, not the full report).
 * ON by default (it replaces the old "guard alive" push); RICK_MORNING_SUMMARY.json with "enabled": false turns it off.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { buildNightShiftReport, plainFailureReason } from "./night-shift-batch.js";
import { readNightShiftConfig, windowFor } from "./night-shift-config.js";
import { localParts, MORNING_SUMMARY_DEFAULTS, readMorningSummaryConfig } from "./morning-summary-config.js";
import { buildWorkerStatus, readLedger } from "./worker-status.js";
import { cardHeader, shortTitle } from "./plain-card-view.js";
import { buildMoneyLedger } from "./money-ledger.js";

export { MORNING_SUMMARY_DEFAULTS, readMorningSummaryConfig, writeMorningSummaryConfig } from "./morning-summary-config.js";
export { normalizeMorningSummaryConfig, morningSummaryConfigPath } from "./morning-summary-config.js";

const FINISHED_JOB = new Set(["FINISHED", "SUCCEEDED", "COMPLETED"]);
const DONE_TASK = new Set(["DONE", "LANDED", "COMPLETED"]);

const T = (iso) => {
  const t = Date.parse(iso || "");
  return Number.isFinite(t) ? t : null;
};

function inWindow(iso, startMs, endMs) {
  const t = T(iso);
  return t != null && t >= startMs && t <= endMs;
}

function moneyLine(amount) {
  const n = Number(amount);
  if (!Number.isFinite(n)) return null;
  const shown = Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);
  return `$${shown}`;
}

export function goalsMarkdownPath(env = process.env) {
  return (
    env.RICK_GOALS_MD ||
    "/mnt/c/Users/falle/OneDrive/Desktop/RickVault/01 Human/Goals.md"
  );
}

/** Pull bullets under a "## Today" (or "# Today") heading when Goals.md is mounted. */
export function todayPlanFromGoals(markdown) {
  if (!markdown) return [];
  const lines = String(markdown).split(/\r?\n/);
  let inToday = false;
  const out = [];
  for (const line of lines) {
    const h = line.match(/^#{1,3}\s+(.+?)\s*$/);
    if (h) {
      const title = h[1].toLowerCase();
      inToday = title === "today" || title.startsWith("today ");
      continue;
    }
    if (!inToday) continue;
    const bullet = line.match(/^\s*[-*]\s+(.+?)\s*$/);
    if (bullet) {
      const text = bullet[1].trim();
      if (text) out.push(text.slice(0, 120));
      if (out.length >= 5) break;
    }
    if (line.trim() === "" && out.length) break;
  }
  return out;
}

export function readGoalsTodayPlan(env = process.env) {
  try {
    const file = goalsMarkdownPath(env);
    if (!existsSync(file)) return [];
    return todayPlanFromGoals(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  } catch {
    return [];
  }
}

export function publicOriginUrl(env = process.env) {
  const raw = String(env.RICK_PHONE_PUBLIC_ORIGIN || env.RICK_CONTROL_CENTER_PUBLIC_ORIGIN || "").trim();
  if (!raw) return "";
  try {
    const url = new URL(raw);
    if (url.username || url.password) return "";
    return url.origin;
  } catch {
    return "";
  }
}

/** One batch link: night-shift bulk when that mode is on, otherwise the Approvals inbox. */
export function morningBatchLink({ origin, nightShiftEnabled, bulkCount, pendingCount }) {
  const base = publicOriginUrl({ RICK_PHONE_PUBLIC_ORIGIN: origin, RICK_CONTROL_CENTER_PUBLIC_ORIGIN: origin });
  const path =
    nightShiftEnabled && bulkCount > 0 ? "/night-shift" : "/approvals";
  const label =
    nightShiftEnabled && bulkCount > 0
      ? `Approve GREEN and AMBER in one tap (${bulkCount} in the batch)`
      : `Open your approval batch (${pendingCount} waiting)`;
  if (!base) return { url: "", label, path };
  try {
    const url = new URL(path, base);
    return { url: url.toString(), label, path };
  } catch {
    return { url: "", label, path };
  }
}

export function summarizeMoneyFromLedger(ledger) {
  const month = ledger?.thisMonth || {};
  const inAmt = moneyLine(month.settledRevenue);
  const outAmt = moneyLine(month.spend);
  return {
    moneyIn: inAmt,
    moneyOut: outAmt,
    hasData: Boolean(inAmt || outAmt),
  };
}

export function overnightDone(src, win) {
  const startMs = win.start.getTime();
  const endMs = win.end.getTime();
  const landed = [];
  for (const gate of src.gates || []) {
    if (String(gate.status || "").toUpperCase() !== "CONSUMED") continue;
    const when = gate.consumed_at || gate.approved_at || gate.updated_at;
    if (!inWindow(when, startMs, endMs)) continue;
    landed.push(
      cardHeader({
        prNumber: gate.pr_number,
        roadmapItem: gate.roadmap_item,
        branch: gate.branch,
        createdAt: gate.created_at,
      }),
    );
  }
  const finished = [];
  for (const job of src.jobs || []) {
    if (!FINISHED_JOB.has(String(job.state || ""))) continue;
    const when = job.finished_at || job.updated_at;
    if (!inWindow(when, startMs, endMs)) continue;
    const name = shortTitle(job.roadmap_item || job.title || "worker");
    finished.push(name);
  }
  const failed = [];
  for (const job of src.jobs || []) {
    const st = String(job.state || "");
    if (st !== "FAILED_RETRYABLE" && st !== "FAILED_TERMINAL") continue;
    const when = job.updated_at || job.finished_at;
    if (!inWindow(when, startMs, endMs)) continue;
    failed.push(`${shortTitle(job.roadmap_item)} — ${plainFailureReason(job)}`);
  }
  for (const task of src.tasks || []) {
    if (!DONE_TASK.has(String(task.state || ""))) continue;
    if (!inWindow(task.updated_at, startMs, endMs)) continue;
    const title = String(task.title || task.roadmap_item || "").trim();
    if (title && !landed.length && !finished.length) finished.push(title.slice(0, 80));
  }
  return { landed, finished, failed };
}

function pendingGates(gates) {
  return (gates || []).filter((g) => String(g.status || "").toUpperCase() === "PENDING");
}

function planLines(status, goalsPlan) {
  if (goalsPlan.length) return goalsPlan.map((line) => `- ${line}`);
  const lines = [];
  if (status.active) {
    lines.push(`- Rick is on **${status.active.taskName}** (${status.active.state}).`);
  }
  for (const q of status.queued || []) {
    lines.push(`- Next: ${q.title}${q.state === "BLOCKED_DEPENDENCY" ? " (blocked)" : ""}.`);
  }
  if (!lines.length) lines.push("- No queued roadmap tasks; Rick will pick up Goals.md when slots open.");
  return lines;
}

export function isSundayLocal(now, timeZone) {
  const day = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short" }).format(now);
  return day === "Sun";
}

/**
 * Pure builder. src = ledger rows; money = optional precomputed { moneyIn, moneyOut, hasData }.
 */
export function buildMorningSummaryMessage({
  src,
  now = new Date(),
  cfg = MORNING_SUMMARY_DEFAULTS,
  origin = "",
  goalsPlan = [],
  money = null,
  nightShiftEnabled = false,
  nightShiftBulkCount = 0,
}) {
  const win = windowFor(now, {
    enabled: true,
    quietStartHour: cfg.quietStartHour,
    reportHour: cfg.reportHour,
    timezone: cfg.timezone,
    waitingGateCap: 12,
    dailyLaunchCap: 10,
  });
  const done = overnightDone(src, win);
  const pending = pendingGates(src.gates);
  const batch = morningBatchLink({
    origin,
    nightShiftEnabled,
    bulkCount: nightShiftBulkCount,
    pendingCount: pending.length,
  });
  const status = buildWorkerStatus(src.tasks || [], src.jobs || [], src.gates || [], now);
  let ledgerMoney = money;
  if (!ledgerMoney) {
    try {
      ledgerMoney = summarizeMoneyFromLedger(buildMoneyLedger(now));
    } catch {
      ledgerMoney = { moneyIn: null, moneyOut: null, hasData: false };
    }
  }

  const sections = [];
  sections.push("**Good morning — Rick overnight summary**");
  sections.push("");

  sections.push("**Done overnight**");
  const doneLines = [];
  for (const row of done.landed.slice(0, 8)) doneLines.push(`- Landed: ${row}`);
  for (const name of done.finished.slice(0, 6)) doneLines.push(`- Finished: ${name}`);
  for (const fail of done.failed.slice(0, 4)) doneLines.push(`- Failed: ${fail}`);
  sections.push(doneLines.length ? doneLines.join("\n") : "- Nothing landed or finished in this window.");

  sections.push("");
  sections.push("**Waiting on you**");
  if (!pending.length) {
    sections.push("- No approvals waiting.");
  } else {
    const link = batch.url ? `[${batch.label}](${batch.url})` : `${batch.label} (Command Center ${batch.path})`;
    sections.push(`- ${pending.length} approval${pending.length === 1 ? "" : "s"} — ${link}`);
  }

  sections.push("");
  sections.push("**Money (settled this month)**");
  if (ledgerMoney.hasData) {
    sections.push(`- In: ${ledgerMoney.moneyIn || "no settled revenue yet"}`);
    sections.push(`- Out: ${ledgerMoney.moneyOut || "no spend recorded yet"}`);
  } else {
    sections.push("- No live money rows yet (ledger is read-only).");
  }

  sections.push("");
  sections.push("**Today's plan**");
  sections.push(planLines(status, goalsPlan).join("\n"));

  if (isSundayLocal(now, cfg.timezone)) {
    sections.push("");
    sections.push(
      "_Weekly opportunity report: Sundays on Command Center → Opportunities (not duplicated here)._",
    );
  }

  sections.push("");
  sections.push("No merge. No approve from this message.");

  const title = `Rick morning summary · ${pending.length} waiting`;
  return { title, message: sections.join("\n"), pendingCount: pending.length, batch };
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/**
 * The phone version of the summary: plain English, one line on how the night went and one on what to do.
 * Landed, Inspector grades, failures, estimated spend, and anything waiting for Michael. No ids, no hashes.
 * grades: [{ grade, inspectedAt }]. spend: { estimatedUsd, capUsd } or null. stoppedLine: why Rick is stopped, or "".
 */
export function buildMorningPush({ src, now = new Date(), cfg = MORNING_SUMMARY_DEFAULTS, grades = [], spend = null, stoppedLine = "" }) {
  const win = windowFor(now, {
    enabled: true,
    quietStartHour: cfg.quietStartHour,
    reportHour: cfg.reportHour,
    timezone: cfg.timezone,
    waitingGateCap: 12,
    dailyLaunchCap: 10,
  });
  const done = overnightDone(src, win);
  const waiting = pendingGates(src.gates).length;
  const startMs = win.start.getTime();
  const endMs = win.end.getTime();
  const night = (grades || []).filter((g) => inWindow(g.inspectedAt, startMs, endMs) && /^[A-F]$/.test(String(g.grade || "")));
  const first = [];
  if (stoppedLine) first.push(`Rick is stopped: ${stoppedLine}.`);
  first.push(`Overnight: ${done.landed.length} landed.`);
  if (done.failed.length) first.push(`${plural(done.failed.length, "task", "tasks")} failed.`);
  if (night.length) first.push(`Inspector grades: ${night.slice(-6).map((g) => g.grade).join(", ")}.`);
  const est = Number(spend?.estimatedUsd);
  const cap = Number(spend?.capUsd);
  if (Number.isFinite(est) && Number.isFinite(cap) && cap > 0) first.push(`Spend: about ${moneyLine(est)} of ${moneyLine(cap)} (estimate).`);
  const second = waiting
    ? `${plural(waiting, "item waits", "items wait")} for you. Open Home.`
    : stoppedLine
      ? "Open Home to see what to do."
      : "Nothing needs you.";
  return { title: "Good morning", message: `${first.join(" ")}\n${second}` };
}

export function emptyMorningSummaryState() {
  return { postedDate: "" };
}

/** True during the report hour (first 59 minutes) in Michael's timezone. */
export function inMorningPostWindow(now, cfg) {
  const { hour, minute } = localParts(now, cfg.timezone);
  return hour === cfg.reportHour && minute < 60;
}

export function planMorningSummary(snapshot, state, now = new Date(), cfg = snapshot.morningSummaryCfg) {
  const next = { postedDate: String(state?.postedDate || "") };
  const sends = [];
  if (!cfg?.enabled) return { state: next, sends, skipped: "OFF" };
  if (!inMorningPostWindow(now, cfg)) return { state: next, sends, skipped: "NOT_REPORT_HOUR" };
  const { dateKey } = localParts(now, cfg.timezone);
  if (next.postedDate === dateKey) return { state: next, sends, skipped: "ALREADY_POSTED" };

  const src = snapshot.ledger || { tasks: [], jobs: [], gates: [] };
  const built = buildMorningSummaryMessage({
    src,
    now,
    cfg,
    origin: snapshot.origin || "",
    goalsPlan: snapshot.goalsPlan || [],
    money: snapshot.money || null,
    nightShiftEnabled: snapshot.nightShiftEnabled === true,
    nightShiftBulkCount: Number(snapshot.nightShiftBulkCount) || 0,
  });
  const push = buildMorningPush({ src, now, cfg, grades: snapshot.grades || [], spend: snapshot.spend || null, stoppedLine: snapshot.stoppedLine || "" });
  sends.push({
    kind: "morning_summary",
    key: `morning-summary:${dateKey}`,
    content: built.message,
    title: built.title,
    push,
    dateKey,
  });
  return { state: next, sends, skipped: "" };
}

export function markMorningSummaryPosted(state, dateKey) {
  return { postedDate: String(dateKey || state?.postedDate || "") };
}

export function loadMorningSummaryInputs(env = process.env, { fresh = false } = {}) {
  const ledger = readLedger(env, { fresh });
  const nsCfg = readNightShiftConfig(env);
  const nsReport = buildNightShiftReport(
    { gates: ledger.gates, jobs: ledger.jobs, tasks: ledger.tasks },
    new Date(),
    nsCfg,
  );
  return {
    ledger,
    goalsPlan: readGoalsTodayPlan(env),
    nightShiftEnabled: nsCfg.enabled === true,
    nightShiftBulkCount: nsReport.bulkIds?.length || 0,
  };
}
