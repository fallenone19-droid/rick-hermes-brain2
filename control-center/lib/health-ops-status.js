/**
 * Health page snapshot for Fix buttons plus poll, log, and loop-doctor status.
 * Whitelist fields only. Never returns credential values.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { escapeHtml } from "./html.js";
import { readKeepaliveStatus } from "./control-center-keepalive-status.js";
import { healthFixPlan } from "./health-fix.js";
import {
  hermesHome,
  readLogTail,
  readLoopDoctorStatus,
  readPollStatus,
} from "./poll-status.js";
import { buildRuntimeSyncStatusView } from "./runtime-sync-status.js";
import { readPhoneStatus } from "./app-reports.js";
import { readUsageByProvider } from "./usage-by-provider.js";
import { readRickEvalsHealth, renderRickEvalsHealthHtml } from "./rick-evals-health.js";
import { readReportCard, renderReportCardHtml } from "./report-card-health.js";
import { readInspectorHealth, renderInspectorHealthHtml } from "./inspector-health.js";
import {
  readRickCostEfficiencyHealth,
  renderRickCostEfficiencyHealthHtml,
} from "./rick-cost-efficiency-health.js";
import {
  readRickResearchMarketingHealth,
  renderRickResearchMarketingHealthHtml,
} from "./rick-research-marketing-health.js";

export const WORKER_FIX_STALL_MS = 2 * 60 * 60 * 1000;

const STATE_TOKEN = /^[A-Z0-9_]{1,64}$/;

function readJson(file) {
  try {
    if (!existsSync(file)) return null;
    return JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  } catch {
    return null;
  }
}

/** Written by the loop doctor each pass: the one line "Rick is doing X / waiting on Y because Z", plus anything past its time limit. */
export function readNextAction(env = process.env) {
  const parsed = readJson(path.join(hermesHome(env), "rick-loop-doctor", "next-action.json"));
  const a = parsed && parsed.assessment;
  if (!a || typeof a.headline !== "string") return { headline: "Rick has not reported yet.", overdue: [], unexplainedIdle: false };
  const overdue = Array.isArray(a.overdue)
    ? a.overdue.slice(0, 8).map((o) => ({
        item: String(o.item || "").slice(0, 80),
        state: String(o.state || "").slice(0, 40),
        minutes: Number(o.minutes) || 0,
        limitMinutes: Number(o.limitMinutes) || 0,
        owner: String(o.owner || "").slice(0, 20),
        next: String(o.next || "").slice(0, 120),
      }))
    : [];
  return { headline: a.headline.slice(0, 300), overdue, unexplainedIdle: Boolean(a.idle && a.idle.idle && !a.idle.explained), at: String(a.at || "") };
}

/** Written by the loop doctor each pass: how many lessons exist and which failures came back after their fix. */
export function readLessonsStatus(env = process.env) {
  const parsed = readJson(path.join(hermesHome(env), "rick-loop-doctor", "lessons-status.json"));
  if (!parsed) return { count: 0, repeats: [], label: "No lessons check yet" };
  const repeats = Array.isArray(parsed.repeats)
    ? parsed.repeats.slice(0, 10).map((r) => ({ id: String(r.id || "").slice(0, 12), title: String(r.title || "").slice(0, 100), repeats: Number(r.repeats) || 0 }))
    : [];
  const count = Number(parsed.count) || 0;
  return { count, repeats, label: `${count} lessons known; ${repeats.length} came back after their fix` };
}

export function readDiscordIdentityStatus(env = process.env) {
  const home = hermesHome(env);
  const file = path.join(home, "DISCORD_RICK_IDENTITY.json");
  const blocker = path.join(home, "rick-discord-status", "heal-blocker.json");
  const parsed = readJson(file);
  const rawState = parsed ? String(parsed.activationState || "") : "";
  const state = STATE_TOKEN.test(rawState) ? rawState : parsed ? "UNKNOWN" : "";
  const present = Boolean(parsed);
  const healBlocked = existsSync(blocker);
  let label = "MISSING";
  if (present && healBlocked) label = `${state || "UNKNOWN"} · HEAL_BLOCKED`;
  else if (present) label = state || "UNKNOWN";
  return { present, state, healBlocked, label, path: file };
}

function jobDirs(env) {
  const dirs = [];
  if (env.RICK_WORKER_JOBS_DIR) dirs.push(path.resolve(env.RICK_WORKER_JOBS_DIR));
  dirs.push(path.join(hermesHome(env), "rick-worker-jobs"));
  return [...new Set(dirs)];
}

export function readWorkerFixStatus(env = process.env, now = new Date()) {
  let stalled = 0;
  let needsReconcile = 0;
  let seen = 0;
  for (const dir of jobDirs(env)) {
    if (!existsSync(dir)) continue;
    let names = [];
    try {
      names = readdirSync(dir);
    } catch {
      continue;
    }
    for (const name of names) {
      if (!name.endsWith(".json")) continue;
      const job = readJson(path.join(dir, name));
      if (!job || typeof job !== "object") continue;
      seen += 1;
      const state = String(job.state || "");
      if (state === "UNKNOWN_RECONCILE_REQUIRED") needsReconcile += 1;
      if (state !== "RUNNING") continue;
      const started = Date.parse(job.started_at || "");
      if (Number.isFinite(started) && now.getTime() - started >= WORKER_FIX_STALL_MS) {
        stalled += 1;
      }
    }
  }
  let label = seen ? "OK" : "NO_JOBS";
  if (stalled) label = `STALLED ${stalled}`;
  else if (needsReconcile) label = `RECONCILE ${needsReconcile}`;
  return { stalled, needsReconcile, seen, label };
}

export function readSyncFixStatus(env = process.env) {
  try {
    const view = buildRuntimeSyncStatusView({ env });
    const status = STATE_TOKEN.test(String(view.RUNTIME_STATUS || ""))
      ? String(view.RUNTIME_STATUS)
      : "UNKNOWN";
    return { status, label: status };
  } catch {
    return { status: "UNKNOWN", label: "UNKNOWN" };
  }
}

export function readHealthOps(env = process.env, now = new Date()) {
  const discord = readDiscordIdentityStatus(env);
  const gatePoll = readPollStatus(env, now);
  const sync = readSyncFixStatus(env);
  const workers = readWorkerFixStatus(env, now);
  const keepalive = readKeepaliveStatus(undefined, env);
  const snapshot = { discord, gatePoll, sync, workers, keepalive };
  const keepaliveLabel = !keepalive.installed
    ? "NOT_INSTALLED"
    : keepalive.listening
      ? "UP"
      : "DOWN";
  return {
    discord: { ...discord, plan: healthFixPlan("discord", snapshot) },
    gatePoll: { ...gatePoll, plan: healthFixPlan("gate_poll", snapshot) },
    sync: { ...sync, plan: healthFixPlan("sync", snapshot) },
    workers: { ...workers, plan: healthFixPlan("workers", snapshot) },
    keepalive: {
      ...keepalive,
      label: keepaliveLabel,
      plan: healthFixPlan("keepalive", snapshot),
    },
    loopDoctor: readLoopDoctorStatus(env),
    lessons: readLessonsStatus(env),
    nextAction: readNextAction(env),
    phone: readPhoneStatus(env, now),
    usage: readUsageByProvider(env, now),
    rickEvals: readRickEvalsHealth(env, now),
    reportCard: readReportCard(env),
    inspector: readInspectorHealth(env),
    rickCostEfficiency: readRickCostEfficiencyHealth(env, now),
    rickResearchMarketing: readRickResearchMarketingHealth(env, now),
    logTail: readLogTail(env),
  };
}

const FIX_ROWS = Object.freeze([
  ["discord", "Discord identity", "discord"],
  ["gatePoll", "Gate poll", "gate_poll"],
  ["sync", "Sync", "sync"],
  ["workers", "Workers", "workers"],
  ["keepalive", "Keepalive", "keepalive"],
]);

function fixCell(row, target, csrf) {
  const plan = row.plan || { action: "NONE", reason: "UNKNOWN" };
  if (plan.action === "NONE") {
    return `<p class="note">No fix needed. ${escapeHtml(plan.reason)}</p>`;
  }
  return `<form method="post" action="/health/fix" class="health-fix">
    <input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>
    <input type="hidden" name="target" value="${escapeHtml(target)}"/>
    <button type="submit">Fix</button>
    <p class="note">${escapeHtml(plan.reason)}</p>
  </form>`;
}

export function renderHealthOpsHtml(ops, csrf) {
  const rows = FIX_ROWS.map(([key, label, target]) => {
    const row = ops[key] || {};
    return `<tr data-health-fix="${escapeHtml(target)}">
      <th>${escapeHtml(label)}</th>
      <td>${escapeHtml(row.label || "—")}</td>
      <td>${fixCell(row, target, csrf)}</td>
    </tr>`;
  }).join("");
  const poll = ops.gatePoll || {};
  const doctor = ops.loopDoctor || {};
  const lessons = ops.lessons || {};
  const next = ops.nextAction || {};
  const usage = ops.usage || {};
  const usageRows = (usage.lines || []).map((line) => `<li>${escapeHtml(line)}</li>`).join("");
  const phone = ops.phone || {};
  const phoneRows = (phone.recent || [])
    .map((r) => `<li>${escapeHtml(String(r.receivedAt || "").slice(0, 16).replace("T", " "))} · ${escapeHtml(r.summary || "")} (screen ${escapeHtml(r.screen || "?")}, build ${escapeHtml(r.appVersion || "?")})</li>`)
    .join("");
  const tail = (ops.logTail && ops.logTail.lines) || [];
  const tailText = tail.length
    ? tail.map((line) => `${line.source}  ${line.text}`).join("\n")
    : "No log yet.";
  const overdueRows = (next.overdue || [])
    .map((o) => `<li>${escapeHtml(o.item)} has been ${escapeHtml(o.state)} for ${o.minutes} min (limit ${o.limitMinutes}). Next: ${escapeHtml(o.next)} (${escapeHtml(o.owner)}).</li>`)
    .join("");
  return `<h2>What Rick is doing</h2>
    <p data-health-next-action="1"><strong>${escapeHtml(next.headline || "Rick has not reported yet.")}</strong></p>
    ${overdueRows ? `<p class="note">Past their time limit:</p><ul data-health-overdue="1">${overdueRows}</ul>` : ""}
    <h2>Fixes</h2>
    <p class="note">Each Fix button runs one local script. It does not merge and does not approve.</p>
    <table class="kv health-fix-table">
      <tbody>${rows}</tbody>
    </table>
    <h2>Poll status</h2>
    <p data-health-poll="1">${escapeHtml(poll.label || "NO_HEARTBEAT")}</p>
    <h2>Loop doctor</h2>
    <p data-health-loop-doctor="1">${escapeHtml(doctor.label || "NOT_RUN")}${
      doctor.lastLine ? ` · ${escapeHtml(doctor.lastLine)}` : ""
    }</p>
    <h2>Lessons learned</h2>
    <p data-health-lessons="1">${escapeHtml(lessons.label || "No lessons check yet")}${
      (lessons.repeats || []).length ? ` · repeat failures: ${(lessons.repeats || []).map((r) => escapeHtml(`${r.id} ${r.title}`)).join("; ")}` : ""
    }</p>
    ${renderRickEvalsHealthHtml(ops.rickEvals || readRickEvalsHealth())}
    ${renderReportCardHtml(ops.reportCard || readReportCard())}
    ${renderInspectorHealthHtml(ops.inspector || readInspectorHealth())}
    ${renderRickCostEfficiencyHealthHtml(
      ops.rickCostEfficiency || readRickCostEfficiencyHealth(),
    )}
    ${renderRickResearchMarketingHealthHtml(
      ops.rickResearchMarketing || readRickResearchMarketingHealth(),
    )}
    <h2>Usage by provider today</h2>
    <p data-health-usage="1">${escapeHtml(usage.label || "Usage by provider today: no data yet.")}</p>
    ${usageRows ? `<ul data-health-usage-rows="1">${usageRows}</ul>` : ""}
    <p class="note">Rick records which provider and model ran each launch and where it is billed. It does not read the Cursor usage page, so cost is not shown here; check the Cursor dashboard (cloud agents / on-demand) for dollars.</p>
    <h2>Phone app</h2>
    <p data-health-phone="1">${escapeHtml(phone.label || "The phone has not checked in yet.")}${
      phone.appVersion ? ` App build ${escapeHtml(phone.appVersion)}.` : ""
    }</p>
    ${phoneRows ? `<p class="note">Latest phone crash reports and problem notes:</p><ul data-health-phone-reports="1">${phoneRows}</ul>` : `<p class="note">No crash reports from the phone.</p>`}
    <h2>Log tail</h2>
    <pre class="health-log" data-health-log-tail="1">${escapeHtml(tailText)}</pre>`;
}
