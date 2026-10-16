/**
 * Night shift: Rick works through the night and, at the report hour, Michael gets ONE card for everything.
 *
 * Every item stays its own pull request and its own gate. This file only builds the morning report from
 * the gates, jobs and tasks that already exist, and approves the GREEN and AMBER ones in one tap. A RED
 * item (money, publishing, accounts) is never in the bulk and needs its own tap. A gate with no
 * plain-English card is not in the bulk either: Michael has not been shown what it does.
 *
 * Switched OFF by default (RICK_NIGHT_SHIFT.json, "enabled": false). While it is off, nothing changes.
 */
import { readReportCard } from "./report-card-health.js";
import { currentMichaelTime } from "./michael-time.js";
import { existsSync, readFileSync } from "node:fs";
import { inQuietWindow, windowFor, readNightShiftConfig, NIGHT_SHIFT_DEFAULTS } from "./night-shift-config.js";
import { readLedger } from "./worker-status.js";
import { builtBy, cardFromGate, cardHeader } from "./plain-card-view.js";
import { decideDiscordGate } from "./discord-gate-inbox.js";

export { NIGHT_SHIFT_DEFAULTS, inQuietWindow, windowFor, readNightShiftConfig };
export { normalizeNightShiftConfig, nightShiftConfigPath, writeNightShiftConfig, localParts } from "./night-shift-config.js";

const BULK_COLORS = new Set(["GREEN", "AMBER"]);

const T = (iso) => {
  const t = Date.parse(iso || "");
  return Number.isFinite(t) ? t : null;
};

/** Plain words for why a launch or run failed (no stack traces, no codes). */
export function plainFailureReason(job) {
  const f = job.failure_metadata || {};
  const text = `${f.error_type || ""} ${f.error_message || ""} ${f.summary || ""}`.toLowerCase();
  if (/hard limit|spend limit|out of credits|quota/.test(text)) return "Cursor is out of credits.";
  if (/not available or invalid/.test(text)) return "Cursor refused the model that was asked for.";
  if (/launch_timeout|never started/.test(text)) return "The worker never started.";
  if (/over_90|over_120|stalled/.test(text)) return "The worker ran far too long and was stopped.";
  if (/finished_no_pr/.test(text)) return "The worker finished but opened no change to review.";
  if (/rebase_conflict|conflict/.test(text)) return "The change clashed with newer work.";
  const raw = String(f.error_message || f.summary || f.error_type || "It failed.").replace(/\s+/g, " ").trim();
  return raw.length > 110 ? `${raw.slice(0, 107)}...` : raw;
}

/**
 * Pure. src = { gates, jobs, tasks, lessons? }. Builds the one card Michael reads in the morning.
 */
export function buildNightShiftReport(src, now, cfg) {
  const win = windowFor(now, cfg);
  const startMs = win.start.getTime();
  const endMs = win.end.getTime();
  const inWin = (iso) => {
    const t = T(iso);
    return t != null && t >= startMs && t <= endMs;
  };
  const items = [];
  const earlier = [];
  for (const gate of src.gates || []) {
    if (!gate || !gate.gate_id) continue;
    const status = String(gate.status || "").toUpperCase();
    const card = cardFromGate(gate);
    const row = {
      gateId: gate.gate_id,
      prNumber: gate.pr_number ?? null,
      roadmapItem: gate.roadmap_item || null,
      status,
      createdAt: gate.created_at || null,
      builtBy: builtBy(gate.branch),
      header: cardHeader({ prNumber: gate.pr_number, roadmapItem: gate.roadmap_item, branch: gate.branch, createdAt: gate.created_at }),
      risk: card ? card.risk : null,
      card,
      pending: status === "PENDING",
    };
    if (inWin(gate.created_at)) {
      row.inBulk = row.pending && Boolean(card) && BULK_COLORS.has(card.risk);
      row.needsOwnTap = row.pending && !row.inBulk;
      items.push(row);
    } else if (row.pending) {
      row.inBulk = false;
      row.needsOwnTap = true;
      earlier.push(row);
    }
  }
  const byTime = (a, b) => String(a.createdAt).localeCompare(String(b.createdAt));
  items.sort(byTime);
  earlier.sort(byTime);

  const failures = new Map();
  let failedLaunches = 0;
  let launches = 0;
  for (const job of src.jobs || []) {
    const created = job.created_at;
    if (!inWin(created)) continue;
    const failed = job.state === "FAILED_RETRYABLE" || job.state === "FAILED_TERMINAL";
    if (failed && !(job.started_at || job.provider_run_id)) failedLaunches += 1;
    if (job.started_at || job.provider_run_id) launches += 1;
    if (!failed) continue;
    const key = String(job.roadmap_item || job.task_id || "unknown");
    const prev = failures.get(key);
    if (prev) prev.count += 1;
    else failures.set(key, { roadmapItem: key, count: 1, reason: plainFailureReason(job), at: job.updated_at || created });
  }
  const skipped = (src.tasks || [])
    .filter((t) => (t.state === "ESCALATED" || t.state === "PARKED_AWAITING_HUMAN") && inWin(t.updated_at))
    .map((t) => ({ roadmapItem: t.roadmap_item, reason: String(t.blocked_reason || t.last_error || "Stopped and waiting for a decision.").slice(0, 120) }));

  const lessons = (src.lessons || []).slice(0, 10);
  const count = (color) => items.filter((i) => i.risk === color).length;
  const counts = { green: count("GREEN"), amber: count("AMBER"), red: count("RED"), noCard: items.filter((i) => !i.risk).length };
  const bulkIds = items.filter((i) => i.inBulk).map((i) => i.gateId);
  const parts = [`${items.length} ${items.length === 1 ? "item" : "items"} built`];
  const mix = [];
  if (counts.green) mix.push(`${counts.green} GREEN`);
  if (counts.amber) mix.push(`${counts.amber} AMBER`);
  if (counts.red) mix.push(`${counts.red} RED`);
  if (counts.noCard) mix.push(`${counts.noCard} without a card`);
  if (mix.length) parts[0] += ` (${mix.join(", ")})`;
  if (failures.size) parts.push(`${[...failures.values()].reduce((n, f) => n + f.count, 0)} failed`);
  return {
    enabled: cfg.enabled,
    window: { startIso: win.startIso, endIso: win.endIso, inProgress: win.inProgress },
    headline: `Night shift: ${parts.join(", ")}.`,
    items,
    earlier,
    counts,
    bulkIds,
    failures: [...failures.values()],
    skipped,
    launches: { count: launches, failedLaunches, cap: cfg.dailyLaunchCap },
    lessons,
    reportCard: src.reportCard || null,
    michaelTime: src.michaelTime || null,
  };
}

export function loadNightShiftInputs(env = process.env, { fresh = false } = {}) {
  const ledger = readLedger(env, { fresh });
  const gates = ledger.gates || [];
  let michaelTime = null;
  try {
    michaelTime = currentMichaelTime(env, gates);
  } catch {
    /* the report still works without it */
  }
  return { gates, jobs: ledger.jobs || [], tasks: ledger.tasks || [], lessons: readLessons(env), reportCard: readReportCard(env), michaelTime };
}

/** Lessons seen overnight, once the lessons file exists. Missing file = none. */
export function readLessons(env = process.env) {
  try {
    const file = env.RICK_LESSONS_FILE || "/mnt/c/Users/falle/OneDrive/Desktop/RickVault/03 Lessons/LESSONS.json";
    if (!existsSync(file)) return [];
    const parsed = JSON.parse(readFileSync(file, "utf8").replace(/^﻿/, ""));
    const rows = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.lessons) ? parsed.lessons : [];
    return rows.map((l) => ({ title: String(l.title || l.id || "").slice(0, 120), rule: String(l.rule || "").slice(0, 200), lastSeen: l.last_seen || null })).filter((l) => l.title);
  } catch {
    return [];
  }
}

export function currentNightShiftReport(env = process.env, now = new Date(), opts = {}) {
  return buildNightShiftReport(loadNightShiftInputs(env, opts), now, readNightShiftConfig(env));
}

/**
 * Approve every GREEN and AMBER item of the night in one tap. The list is recomputed here from the files as
 * they are now (never taken from the page), RED items and items without a card are never included, and each
 * approval goes through the same single-gate approval as a tap on that one item.
 */
export function approveNightShiftBulk({ env = process.env, now = new Date(), actor = "michael", decide = decideDiscordGate } = {}) {
  const report = currentNightShiftReport(env, now, { fresh: true }); // acting: never from the page snapshot
  const results = [];
  for (const gateId of report.bulkIds) {
    const r = decide({ gateId, decision: "APPROVE", actor, env });
    results.push({ gateId, ok: Boolean(r.ok), status: r.status || null, reason: r.reason || null });
  }
  return { approved: results.filter((r) => r.ok).length, results, skippedRed: report.items.filter((i) => i.pending && i.risk === "RED").length, skippedNoCard: report.items.filter((i) => i.pending && !i.risk).length };
}
