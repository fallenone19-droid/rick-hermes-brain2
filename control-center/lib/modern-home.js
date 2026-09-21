/**
 * Stage A modern Home dashboard — plain-English cards; no fake money.
 */
import { escapeHtml } from "./html.js";
import { loadDevelopmentSnapshot, loadNightShiftObservability } from "./dev-state.js";
import { buildRuntimeSyncStatusView } from "./runtime-sync-status.js";
import { listIncomeSources, aggregateIncome } from "./income-providers.js";
import { listMoneyGoals, goalProgress, GOAL_GRANTS_SPENDING_AUTHORITY } from "./money-goals.js";
import {
  EXTERNAL_RECOVERY_BOOTSTRAPPER,
  SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES,
} from "./nav.js";
import { BUSINESS_OPERATIONS_GATE_STATE } from "./bog-gate-state.js";

function badge(status, kind = "neutral") {
  const cls =
    kind === "ok" ? "badge ok" : kind === "warn" ? "badge warn" : kind === "bad" ? "badge bad" : "badge";
  return `<span class="${cls}">${escapeHtml(status)}</span>`;
}

function rickModeLabel(snap) {
  const phase = String(snap.controller?.phase || "").toUpperCase();
  if (snap.humanAttentionRequired) return { label: "Needs you", kind: "warn" };
  if (phase.includes("WAIT")) return { label: "Idle", kind: "neutral" };
  if (phase.includes("RUN") || phase.includes("REPAIR") || phase.includes("ACTIVE"))
    return { label: "Working", kind: "ok" };
  if (!snap.controller) return { label: "Unknown", kind: "warn" };
  return { label: phase || "Online", kind: "ok" };
}

function nsSummary(ns) {
  const active = ns?.sessionActive === true || ns?.NIGHT_SHIFT_ACTIVE === "YES";
  const status = ns?.sessionStatus || ns?.status || (active ? "ACTIVE" : "OFF");
  let kind = "neutral";
  if (String(status).includes("BLOCK") || String(status).includes("PARK")) kind = "warn";
  if (active) kind = "ok";
  const blocker =
    ns?.mergeCapabilityBlocker ||
    ns?.REAL_OVERNIGHT_ACCEPTANCE_BLOCKER ||
    ns?.currentBlocker ||
    "ORIGIN_TOKEN_SCOPE (autonomous merge PARKED_HUMAN)";
  return { status: String(status), kind, blocker: String(blocker) };
}

function systemHealth(vm) {
  const st = vm.RUNTIME_STATUS || "UNKNOWN";
  if (st === "CURRENT") return { label: "Healthy", kind: "ok" };
  if (st === "STALE_RUNTIME" || st === "MISSING_MANIFEST")
    return { label: "Needs Repair", kind: "bad" };
  if (st === "UNKNOWN" || st === "INVALID_MANIFEST")
    return { label: "Warning", kind: "warn" };
  return { label: String(st), kind: "warn" };
}

function recentActivity(snap, ns) {
  const rows = [];
  if (snap.prMergeStatus?.mergedPr) {
    rows.push(`PR #${snap.prMergeStatus.mergedPr} merge evidence on file`);
  }
  if (snap.latestDecision) {
    rows.push(`Latest OpenAI decision: ${snap.latestDecision}`);
  }
  if (snap.controller?.lastPassStageId) {
    rows.push(`Last PASS stage: ${snap.controller.lastPassStageId}`);
  }
  if (snap.humanAttentionRequired) {
    rows.push("Human attention required (see Approvals / Live Ops)");
  }
  if (ns?.sessionStatus) {
    rows.push(`Night Shift session: ${ns.sessionStatus}`);
  }
  if (!rows.length) {
    rows.push("No recent activity recorded yet");
  }
  return rows.slice(0, 8);
}

/**
 * @param {{ inbox: number, queued: number, active: number, waitingHuman?: number, completedToday?: number }} taskCounts
 * @param {{ approvalsPending?: number }} extras
 */
export function renderModernHome(taskCounts, extras = {}) {
  const snap = loadDevelopmentSnapshot();
  const ns = loadNightShiftObservability();
  const syncVm = buildRuntimeSyncStatusView({});
  const incomeAgg = aggregateIncome(listIncomeSources());
  const goals = listMoneyGoals();
  const activeGoal = goals.find((g) => g.status === "ACTIVE") || goals[0] || null;
  const rick = rickModeLabel(snap);
  const night = nsSummary(ns);
  const health = systemHealth(syncVm);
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
       <p class="note">Estimated shown separately — never mixed into settled.</p>`
    : `<p class="empty-state">NOT CONNECTED · NO DATA</p>
       <p class="note">Connect income sources under <a href="/income">Income</a>. No demo revenue.</p>`;

  const goalBody = activeGoal
    ? (() => {
        const p = goalProgress(activeGoal);
        return `<p class="card-line"><span>Target</span><strong>${escapeHtml(String(p.target))}</strong></p>
          <p class="card-line"><span>Actual</span><strong>${escapeHtml(String(p.actual))}</strong></p>
          <p class="card-line"><span>Gap</span><strong>${escapeHtml(String(p.remainingGap))}</strong></p>
          <p class="note">Progress ${p.progressPct}% · Goal does not grant spending authority (${GOAL_GRANTS_SPENDING_AUTHORITY ? "YES" : "NO"})</p>`;
      })()
    : `<p class="empty-state">No money goal set</p>
       <p class="note"><a href="/money-goals">Set a goal</a> — guides prioritization only, never spend.</p>`;

  const activity = recentActivity(snap, ns)
    .map((r) => `<li>${escapeHtml(r)}</li>`)
    .join("");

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

  return `<div class="home-modern">
  <header class="page-hero">
    <h1>Home</h1>
    <p class="lede">Simple surface · powerful underneath. Walls: BOG ${escapeHtml(BUSINESS_OPERATIONS_GATE_STATE)} · Decision D NOT_AUTHORIZED · Multi-Agent NO</p>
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
      <p class="card-line"><span>Mode</span><strong>${escapeHtml(String(snap.controller?.phase || "—"))}</strong></p>
      <p class="card-line"><span>Stage</span><strong>${escapeHtml(String(snap.currentStageId || "—"))}</strong></p>
      <p class="card-line"><span>Project</span><strong>${escapeHtml(String(snap.controller?.activeStageId || snap.nextPlannedStage || "—"))}</strong></p>
      <p class="card-line"><span>Last action</span><strong>${escapeHtml(String(snap.latestDecision || snap.controller?.lastPassStageId || "—"))}</strong></p>
      <p class="card-actions"><a href="/activity">Activity</a> · <a href="/chat">Chat</a></p>
    </article>

    <article class="dash-card">
      <h2>Tasks</h2>
      <p class="card-line"><span>Active</span><strong>${taskCounts.active}</strong></p>
      <p class="card-line"><span>Queued</span><strong>${taskCounts.queued}</strong></p>
      <p class="card-line"><span>Inbox</span><strong>${taskCounts.inbox}</strong></p>
      <p class="card-line"><span>Waiting for you</span><strong>${taskCounts.waitingHuman ?? (extras.approvalsPending || 0)}</strong></p>
      <p class="card-actions"><a href="/tasks">Open Tasks</a></p>
    </article>

    <article class="dash-card">
      <h2>Night Shift</h2>
      <p>${badge(night.status, night.kind)}</p>
      <p class="card-line"><span>Active</span><strong>NO</strong></p>
      <p class="card-line"><span>Merge capability</span><strong>PARKED_HUMAN</strong></p>
      <p class="note">Blocker: ${escapeHtml(night.blocker)}</p>
      <p class="card-actions"><a href="/night-shift">Details</a></p>
    </article>

    <article class="dash-card">
      <h2>Approvals</h2>
      <p class="card-line"><span>Needs Michael</span><strong>${extras.approvalsPending ?? 0}</strong></p>
      <p class="note">${snap.humanAttentionRequired ? "Human attention banner is active." : "No controller escalation banner."}</p>
      <p class="card-actions"><a href="/approvals">Review</a></p>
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
    <p class="lede">Read-only STATUS. SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES = ${SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES}.</p>
    <table class="kv"><tbody>${syncRows}</tbody></table>
    ${
      discordNeedsActivation
        ? `<p class="warn">DISCORD NEEDS ACTIVATION — file sync ≠ live CURRENT. Use Activate &amp; Verify on Windows (external), not Sync alone.</p>
           <p class="note">Separate action: Activate &amp; Verify Rick (outside CC mutation).</p>`
        : ""
    }
    <div class="btn-row">
      <a class="btn" href="/?check=1">Check Again</a>
      <a class="btn primary" href="/system/sync">Sync &amp; Repair</a>
    </div>
    <p class="note">External recovery (if CC is down): <code>${escapeHtml(EXTERNAL_RECOVERY_BOOTSTRAPPER)}</code></p>
  </section>

  <section class="dash-card">
    <h2>Recent activity</h2>
    <ul class="timeline">${activity}</ul>
    <p class="note">Technical hashes and manifests live under <a href="/system">System</a>.</p>
  </section>
</div>`;
}
