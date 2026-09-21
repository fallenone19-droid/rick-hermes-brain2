/**
 * Stage B Home dashboard — real available data; never fabricate green/current.
 */
import { escapeHtml } from "./html.js";
import { loadDevelopmentSnapshot, loadNightShiftObservability } from "./dev-state.js";
import { buildRuntimeSyncStatusView } from "./runtime-sync-status.js";
import { listIncomeSources, aggregateIncome } from "./income-providers.js";
import {
  listMoneyGoals,
  goalProgress,
  GOAL_GRANTS_SPENDING_AUTHORITY,
} from "./money-goals.js";
import { listManagedTasks } from "./task-mgmt.js";
import { countWaitingApprovals } from "./approvals-inbox.js";
import { listActivity } from "./activity.js";
import {
  EXTERNAL_RECOVERY_BOOTSTRAPPER,
  SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES,
} from "./nav.js";
import { BUSINESS_OPERATIONS_GATE_STATE } from "./bog-gate-state.js";
import { chatConnectionStatus } from "./rick-chat.js";

function badge(status, kind = "neutral") {
  const cls =
    kind === "ok"
      ? "badge ok"
      : kind === "warn"
        ? "badge warn"
        : kind === "bad"
          ? "badge bad"
          : "badge";
  return `<span class="${cls}">${escapeHtml(status)}</span>`;
}

function rickModeLabel(snap, chat) {
  if (snap.humanAttentionRequired) return { label: "Needs you", kind: "warn" };
  if (chat.status === "UNAVAILABLE") return { label: "Offline", kind: "warn" };
  const phase = String(snap.controller?.phase || "").toUpperCase();
  if (phase.includes("WAIT")) return { label: "Idle", kind: "neutral" };
  if (phase.includes("RUN") || phase.includes("REPAIR") || phase.includes("ACTIVE"))
    return { label: "Working", kind: "ok" };
  if (chat.status === "READY") return { label: "Online", kind: "ok" };
  return { label: phase || "Unknown", kind: "warn" };
}

function systemHealth(vm) {
  const st = vm.RUNTIME_STATUS || "UNKNOWN";
  if (st === "CURRENT") return { label: "Healthy", kind: "ok" };
  if (st === "STALE_RUNTIME" || st === "MISSING_MANIFEST")
    return { label: "Needs Repair", kind: "bad" };
  return { label: String(st), kind: "warn" };
}

export function renderModernHome(_taskCountsIgnored, _extras = {}) {
  const snap = loadDevelopmentSnapshot();
  const ns = loadNightShiftObservability();
  const syncVm = buildRuntimeSyncStatusView({});
  const incomeAgg = aggregateIncome(listIncomeSources());
  const goals = listMoneyGoals().filter((g) => g.status === "ACTIVE");
  const activeGoal = goals[0] || null;
  const chat = chatConnectionStatus();
  const rick = rickModeLabel(snap, chat);
  const health = systemHealth(syncVm);
  const tasks = listManagedTasks({});
  const active = tasks.filter((t) => t.workflowState === "WORKING").length;
  const queued = tasks.filter((t) => t.workflowState === "READY").length;
  const waiting = tasks.filter(
    (t) => t.workflowState === "WAITING_FOR_YOU" || t.approvalRequired,
  ).length;
  const doneToday = tasks.filter((t) => {
    if (t.workflowState !== "DONE" && t.status !== "done") return false;
    return String(t.updatedAt || "").slice(0, 10) === new Date().toISOString().slice(0, 10);
  }).length;
  const approvalsPending = countWaitingApprovals();
  const comps = syncVm.componentCurrents || {};
  const discordDetail = syncVm.discordStatusDetail;
  const discordNeedsActivation =
    discordDetail &&
    discordDetail.current !== "YES" &&
    (discordDetail.activationState === "NEEDS_ACTIVATION" ||
      discordDetail.current === "NO" ||
      discordDetail.current === "UNKNOWN");

  const moneyBody = incomeAgg.anyConnected
    ? `<p class="card-line"><span>Settled</span><strong>${escapeHtml(String(incomeAgg.actualSettled))}</strong></p>
       <p class="card-line"><span>Pending</span><strong>${escapeHtml(String(incomeAgg.pending))}</strong></p>
       <p class="note">Estimated separate — never mixed into settled.</p>`
    : `<p class="empty-state">NOT CONNECTED · NO DATA</p>
       <p class="note"><a href="/income">Connect or add MANUAL income</a></p>`;

  const goalBody = activeGoal
    ? (() => {
        const p = goalProgress(activeGoal);
        return `<p class="card-line"><span>Goal</span><strong>${escapeHtml(activeGoal.goalName)}</strong></p>
          <p class="card-line"><span>Settled</span><strong>${escapeHtml(String(p.actualSettled))}</strong> / ${escapeHtml(String(p.target))}</p>
          <p class="card-line"><span>Gap</span><strong>${escapeHtml(String(p.remainingGap))}</strong></p>
          <p class="note">${p.progressPct}% · spend authority ${GOAL_GRANTS_SPENDING_AUTHORITY ? "YES" : "NO"}</p>`;
      })()
    : `<p class="empty-state">No active money goal</p>
       <p class="note"><a href="/money-goals">Create a goal</a></p>`;

  const activity = listActivity(8);
  const activityHtml = activity.length
    ? activity.map((a) => `<li>${escapeHtml(a.summary)} <span class="note">${escapeHtml(a.created_at)}</span></li>`).join("")
    : `<li>No recent Control Center activity recorded yet</li>`;

  const syncRows = [
    ["Canonical / runtime", syncVm.RUNTIME_STATUS || "UNKNOWN"],
    ["Windows Runtime", comps.windowsRuntime || "—"],
    ["Hermes", comps.hermes || "—"],
    ["Control Center", comps.controlCenter || "—"],
    ["Discord Rick", comps.discord || "—"],
  ]
    .map(
      ([k, v]) =>
        `<tr><th>${escapeHtml(k)}</th><td>${escapeHtml(String(v))}</td></tr>`,
    )
    .join("");

  const checkTs = new Date().toISOString();

  return `<div class="home-modern">
  <header class="page-hero">
    <h1>Home</h1>
    <p class="lede">Simple surface · BOG ${escapeHtml(BUSINESS_OPERATIONS_GATE_STATE)} · Decision D NOT_AUTHORIZED · Multi-Agent NO</p>
  </header>

  <div class="dash-grid">
    <article class="dash-card">
      <h2>Money</h2>
      ${moneyBody}
      ${goalBody}
      <p class="card-actions"><a href="/income">Income</a> · <a href="/money-goals">Goals</a></p>
    </article>

    <article class="dash-card">
      <h2>Rick</h2>
      <p>${badge(rick.label, rick.kind)}</p>
      <p class="card-line"><span>Chat</span><strong>${escapeHtml(chat.status)}</strong></p>
      <p class="card-line"><span>Mode</span><strong>${escapeHtml(String(snap.controller?.phase || "—"))}</strong></p>
      <p class="card-line"><span>Stage</span><strong>${escapeHtml(String(snap.currentStageId || "—"))}</strong></p>
      <p class="card-line"><span>Project</span><strong>${escapeHtml(String(snap.controller?.activeStageId || snap.nextPlannedStage || "—"))}</strong></p>
      <p class="card-actions"><a href="/activity">Activity</a> · <a href="/chat">Chat</a></p>
    </article>

    <article class="dash-card">
      <h2>Tasks</h2>
      <p class="card-line"><span>Active</span><strong>${active}</strong></p>
      <p class="card-line"><span>Queued</span><strong>${queued}</strong></p>
      <p class="card-line"><span>Waiting for you</span><strong>${waiting}</strong></p>
      <p class="card-line"><span>Completed today</span><strong>${doneToday}</strong></p>
      <p class="card-actions"><a href="/tasks">Open Tasks</a></p>
    </article>

    <article class="dash-card">
      <h2>Night Shift</h2>
      <p>${badge("Off", "neutral")}</p>
      <p class="card-line"><span>Active</span><strong>NO</strong></p>
      <p class="card-line"><span>Merge capability</span><strong>PARKED_HUMAN</strong></p>
      <p class="note">Last acceptance: BLOCKED · ORIGIN_TOKEN_SCOPE</p>
      <p class="note">Durable session read: ${escapeHtml(String(ns.sessionStatus || "—"))} (closeout may lag)</p>
      <p class="card-actions"><a href="/night-shift">Details</a></p>
    </article>

    <article class="dash-card">
      <h2>Approvals</h2>
      <p class="card-line"><span>Needs Michael</span><strong>${approvalsPending}</strong></p>
      <p class="card-actions"><a href="/approvals">Review inbox</a></p>
    </article>

    <article class="dash-card">
      <h2>System</h2>
      <p>${badge(health.label, health.kind)}</p>
      <p class="note">Last sync stamp: ${escapeHtml(String(syncVm.syncedAt || "—"))}</p>
      <p class="card-actions"><a href="/system">System</a> · <a href="/system/sync">Sync &amp; Repair</a></p>
    </article>
  </div>

  <section class="dash-card sync-card" data-readonly="true">
    <h2>System Sync</h2>
    <p class="lede">SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES = ${SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES}. Checked ${escapeHtml(checkTs)}</p>
    <table class="kv"><tbody>${syncRows}</tbody></table>
    ${
      discordNeedsActivation
        ? `<p class="warn">DISCORD NEEDS ACTIVATION — file sync ≠ live CURRENT.</p>`
        : ""
    }
    <div class="btn-row">
      <a class="btn" href="/?check=${encodeURIComponent(checkTs)}">Check Again</a>
      <a class="btn primary" href="/system/sync">Sync &amp; Repair</a>
    </div>
    <p class="note">External recovery: <code>${escapeHtml(EXTERNAL_RECOVERY_BOOTSTRAPPER)}</code></p>
  </section>

  <section class="dash-card">
    <h2>Recent activity</h2>
    <ul class="timeline">${activityHtml}</ul>
    <p class="note">Technical hashes under <a href="/system">System</a>.</p>
  </section>
</div>`;
}
