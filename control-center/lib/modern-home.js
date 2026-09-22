/**
 * UI Modernization Stage 1 Home — executive mission-control overview.
 * Real available data only; never fabricate green/current.
 */
import { escapeHtml } from "./html.js";
import { loadDevelopmentSnapshot, loadNightShiftObservability } from "./dev-state.js";
import {
  listMoneyGoals,
  goalProgress,
  GOAL_GRANTS_SPENDING_AUTHORITY,
} from "./money-goals.js";
import { listManagedTasks } from "./task-mgmt.js";
import {
  countWaitingApprovals,
  listHumanAttentionItems,
} from "./approvals-inbox.js";
import { listActivity } from "./activity.js";
import {
  EXTERNAL_RECOVERY_BOOTSTRAPPER,
  SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES,
} from "./nav.js";
import { BUSINESS_OPERATIONS_GATE_STATE } from "./bog-gate-state.js";
import { chatConnectionStatus } from "./rick-chat.js";
import { buildSyncRepairView } from "./sync-components.js";
import { listProjectOverviews } from "./projects-view.js";
import { computeGoalPace } from "./goal-pace.js";
import { buildHomeBusinessSummary } from "./reporting-engine.js";
import { buildHomeOpportunitySummary } from "./opportunity-engine.js";
import { multiAgentStatusSummary, listPermanentAgents } from "./multi-agent.js";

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

function moneyCell(v) {
  return v == null ? "NO DATA" : String(v);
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

export const UNKNOWN_SYSTEM_STATE_COUNTS_AS_HEALTHY = false;

function systemHealth(view) {
  const comps = view.components || [];
  if (comps.some((c) => c.state === "ERROR" || c.state === "STALE"))
    return { label: "Needs Repair", kind: "bad" };
  if (comps.some((c) => c.state === "NEEDS_ACTIVATION" || c.state === "NEEDS_HUMAN"))
    return { label: "Needs Attention", kind: "warn" };
  if (comps.some((c) => c.state === "UNKNOWN"))
    return { label: "UNKNOWN", kind: "warn" };
  if (comps.length && comps.every((c) => c.state === "CURRENT"))
    return { label: "Healthy", kind: "ok" };
  const st = view.raw?.RUNTIME_STATUS || "UNKNOWN";
  if (st === "CURRENT" && !UNKNOWN_SYSTEM_STATE_COUNTS_AS_HEALTHY)
    return { label: "Healthy", kind: "ok" };
  if (st === "STALE_RUNTIME" || st === "MISSING_MANIFEST")
    return { label: "Needs Repair", kind: "bad" };
  return { label: String(st || "UNKNOWN"), kind: "warn" };
}

function attentionBadgeKind(kind) {
  if (kind === "provider_error" || kind === "blocked_task") return "bad";
  if (kind === "stale_financial" || kind === "goal_below_pace" || kind === "waiting_approval")
    return "warn";
  return "neutral";
}

function attentionLabel(a) {
  if (a.kind === "waiting_approval") return `Approvals (${a.count || 0})`;
  if (a.kind === "provider_error") return `Provider error: ${a.id}`;
  if (a.kind === "stale_financial") return `Stale: ${a.id}`;
  if (a.kind === "goal_below_pace") return "Goal below pace";
  if (a.kind === "blocked_task") return `Blocked: ${a.id}`;
  return String(a.kind || "attention");
}

export function renderModernHome(_taskCountsIgnored, _extras = {}) {
  const snap = loadDevelopmentSnapshot();
  const ns = loadNightShiftObservability();
  const syncView = buildSyncRepairView();
  const summary = buildHomeBusinessSummary();
  const goals = listMoneyGoals().filter((g) => g.status === "ACTIVE");
  const activeGoal = goals[0] || null;
  const chat = chatConnectionStatus();
  const rick = rickModeLabel(snap, chat);
  const health = systemHealth(syncView);
  const tasks = listManagedTasks({});
  const working = summary.tasks?.working ?? tasks.filter((t) => t.workflowState === "WORKING").length;
  const ready = summary.tasks?.ready ?? tasks.filter((t) => t.workflowState === "READY").length;
  const blocked =
    summary.tasks?.blocked ??
    tasks.filter(
      (t) =>
        t.workflowState === "BLOCKED" || t.workflowState === "RECONCILE_REQUIRED",
    ).length;
  const waiting =
    summary.tasks?.waitingForMichael ??
    tasks.filter((t) => t.workflowState === "WAITING_FOR_YOU" || t.approvalRequired)
      .length;
  const approvalsPending = summary.approvals ?? countWaitingApprovals();
  const attentionItems = listHumanAttentionItems();
  const topApproval =
    attentionItems.find(
      (i) =>
        i.status === "WAITING_FOR_YOU" ||
        i.status === "PENDING" ||
        i.status === "PARKED_HUMAN" ||
        i.actions?.approve,
    ) || attentionItems[0] || null;
  const projectViews = listProjectOverviews().projects.slice(0, 3);
  const comps = syncView.components || [];
  const discordNeedsActivation = comps.some((c) => c.state === "NEEDS_ACTIVATION");
  const ma = multiAgentStatusSummary();
  const agents = listPermanentAgents();
  const agentReady = Number(ma.AGENT_READINESS_PASS ?? 0);
  const agentTotal = agents.length || 32;
  const opp = buildHomeOpportunitySummary();

  const moneyDisconnected =
    summary.settledThisMonth == null &&
    summary.pending == null &&
    summary.estimated == null &&
    summary.net == null;

  const moneyBody = `${
    moneyDisconnected
      ? `<p class="empty-state">NOT CONNECTED · NO DATA</p>`
      : ""
  }
       <p class="card-line"><span>Settled this month</span><strong>${escapeHtml(moneyCell(summary.settledThisMonth))}</strong></p>
       <p class="card-line"><span>Pending</span><strong>${escapeHtml(moneyCell(summary.pending))}</strong></p>
       <p class="card-line"><span>Estimated</span><strong>${escapeHtml(moneyCell(summary.estimated))}</strong></p>
       <p class="card-line"><span>Net this month</span><strong>${escapeHtml(moneyCell(summary.net))}</strong></p>
       <p class="note">Freshness: ${escapeHtml(summary.moneyFreshness || "UNKNOWN")} · Estimated separate — never mixed into settled.</p>
       <p class="card-actions"><a href="/reports?period=TODAY">Today's Report</a> · <a href="/reports?period=THIS_MONTH">This Month</a></p>`;

  const goalBody = summary.activeGoal
    ? `<p class="card-line"><span>Target</span><strong>${escapeHtml(String(summary.activeGoal.target))}</strong></p>
          <p class="card-line"><span>Settled actual</span><strong>${escapeHtml(String(summary.activeGoal.settled))}</strong></p>
          <p class="card-line"><span>Progress</span><strong>${escapeHtml(String(summary.activeGoal.progress))}%</strong></p>
          <p class="card-line"><span>Pace</span><strong>${escapeHtml(summary.activeGoal.pace)}</strong></p>
          <p class="note">${escapeHtml(summary.activeGoal.name)} · spend authority ${GOAL_GRANTS_SPENDING_AUTHORITY ? "YES" : "NO"}</p>`
    : activeGoal
      ? (() => {
          const p = goalProgress(activeGoal);
          const pace = computeGoalPace(activeGoal);
          return `<p class="card-line"><span>Target</span><strong>${escapeHtml(String(p.target))}</strong></p>
          <p class="card-line"><span>Settled actual</span><strong>${escapeHtml(String(p.actualSettled))}</strong></p>
          <p class="card-line"><span>Pending</span><strong>${escapeHtml(String(p.pending))}</strong></p>
          <p class="card-line"><span>Estimated</span><strong>${escapeHtml(String(p.estimated))}</strong></p>
          <p class="card-line"><span>Remaining</span><strong>${escapeHtml(String(p.remainingGap))}</strong></p>
          <p class="card-line"><span>Pace</span><strong>${escapeHtml(pace.paceStatus)}</strong></p>
          <p class="note">${escapeHtml(activeGoal.goalName)} · ${p.progressPct}% · spend authority ${GOAL_GRANTS_SPENDING_AUTHORITY ? "YES" : "NO"}</p>`;
        })()
      : `<p class="empty-state">No active money goal</p>
       <p class="note"><a href="/money-goals">Create a goal</a></p>`;

  const workingTask =
    (summary.rickCurrentWork && summary.rickCurrentWork[0]) ||
    tasks.find((t) => t.workflowState === "WORKING");
  const rickTaskLine = workingTask
    ? `<p class="card-line"><span>Task</span><strong>${escapeHtml(workingTask.title)}</strong></p>`
    : `<p class="card-line"><span>Task</span><strong>none</strong></p>`;

  const attentionList = (summary.attention || []).length
    ? (summary.attention || [])
        .slice(0, 8)
        .map((a) => badge(attentionLabel(a), attentionBadgeKind(a.kind)))
        .join(" ")
    : "";

  const showAttention =
    snap.humanAttentionRequired ||
    approvalsPending > 0 ||
    (summary.attention || []).length > 0 ||
    attentionItems.length > 0;

  const providerStrip = (summary.providerHealth || []).length
    ? `<div class="provider-health-strip">${(summary.providerHealth || [])
        .map((h) => {
          const kind =
            h.health === "HEALTHY" || h.health === "CONNECTED"
              ? "ok"
              : h.health === "ERROR" || h.health === "STALE"
                ? "bad"
                : h.health === "PARTIAL" || h.health === "WAITING_FOR_HUMAN"
                  ? "warn"
                  : "neutral";
          return badge(`${h.providerId}: ${h.health}`, kind);
        })
        .join(" ")}</div>`
    : `<p class="note">No provider health rows</p>`;

  const activity = listActivity(5);
  const activityHtml = activity.length
    ? activity.map((a) => `<li>${escapeHtml(a.summary)} <span class="note">${escapeHtml(a.created_at)}</span></li>`).join("")
    : `<li>No recent Control Center activity recorded yet</li>`;

  const syncRows = comps
    .map(
      (c) =>
        `<tr><th>${escapeHtml(c.label)}</th><td>${escapeHtml(String(c.state))} · ${escapeHtml(String(c.detail || ""))}</td></tr>`,
    )
    .join("");

  const projectCards = projectViews.length
    ? projectViews
        .map((p) => {
          const href = `/projects/${encodeURIComponent(p.projectKey || p.projectId || "")}`;
          return `<article class="dash-card">
            <h2><a href="${href}">${escapeHtml(p.projectName)}</a></h2>
            <p>${badge(p.status, p.status === "ACTIVE" ? "ok" : p.status === "BLOCKED" ? "warn" : "neutral")}</p>
            <p class="note">${escapeHtml(p.currentFocus || "No current focus")}</p>
            <p class="card-line"><span>Settled</span><strong>${escapeHtml(String(p.settledRevenue ?? "—"))}</strong></p>
          </article>`;
        })
        .join("")
    : `<article class="dash-card"><p class="empty-state">No project data yet</p><p class="note"><a href="/projects">Open Projects</a></p></article>`;

  const topApprovalHtml = topApproval
    ? `<p class="card-line"><span>Top</span><strong>${escapeHtml(topApproval.what)}</strong></p>
       <p class="note">${escapeHtml(topApproval.status)}${topApproval.blocker ? ` · ${escapeHtml(topApproval.blocker)}` : ""}${topApproval.urgency ? ` · ${escapeHtml(topApproval.urgency)}` : ""}</p>`
    : `<p class="note">Nothing waiting</p>`;

  const liveAgents = agents
    .slice(0, 6)
    .map((a) => {
      const st = a.HEALTH_STATUS || a.DURABLE_STATE || "UNKNOWN";
      const kind =
        st === "HEALTHY" || st === "READY" || st === "REGISTERED"
          ? "ok"
          : st === "ERROR" || st === "UNAVAILABLE"
            ? "bad"
            : "warn";
      return `<li><strong>${escapeHtml(a.DISPLAY_NAME)}</strong> · ${badge(st, kind)} <span class="note">${escapeHtml(a.ROLE || "")}</span></li>`;
    })
    .join("");

  const checkTs = new Date().toISOString();
  const csrf = _extras.csrf || "";
  const researchLabel =
    opp.liveResearch === "AVAILABLE"
      ? "Live research AVAILABLE"
      : "Live research UNAVAILABLE · heuristic-only";
  const researchKind = opp.liveResearch === "AVAILABLE" ? "ok" : "warn";

  return `<div class="home-modern">
  <section class="command-console">
    <div>
      <h1>Mission Control</h1>
      <p class="lede">What do you want Rick to do? · Chat with Rick · BOG ${escapeHtml(BUSINESS_OPERATIONS_GATE_STATE)} · Decision D NOT_AUTHORIZED</p>
    </div>
    <form method="post" action="/chat" class="command-form">
      <input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>
      <label class="sr-only" for="home-command">Command for Rick</label>
      <input id="home-command" type="text" name="message" maxlength="8000" required placeholder="Ask Rick to research, plan, or report…" autocomplete="off"/>
      <button class="primary" type="submit">Send to Rick</button>
    </form>
    <p class="note">Ordinary chat only — never grants spend, publish, BOG, or Decision D. <a href="/chat">Open full Chat with Rick</a></p>
  </section>

  <div class="summary-strip">
    <article class="summary-card">
      <div class="label">Active work</div>
      <div class="n">${working + ready}</div>
      <p class="note">${working} working · ${ready} ready · ${blocked} blocked</p>
      <p class="card-actions"><a href="/tasks">Tasks</a></p>
    </article>
    <article class="summary-card">
      <div class="label">Approvals waiting</div>
      <div class="n">${approvalsPending}</div>
      <p class="note">${approvalsPending ? "Needs Michael" : "Inbox clear"}</p>
      <p class="card-actions"><a href="/approvals">Approvals</a></p>
    </article>
    <article class="summary-card">
      <div class="label">Agent readiness</div>
      <div class="n">${agentReady}<span class="note"> / ${agentTotal}</span></div>
      <p class="note">${badge(String(ma.MULTI_AGENT_SYSTEM_COMPLETION || "UNKNOWN"), ma.MULTI_AGENT_SYSTEM_COMPLETION === "COMPLETE" ? "ok" : "warn")}</p>
      <p class="card-actions"><a href="/multi-ai">Agents</a></p>
    </article>
    <article class="summary-card">
      <div class="label">Opportunities</div>
      <div class="n">${opp.total}</div>
      <p class="note">${opp.newCount} new · ${opp.promising} promising</p>
      <p class="card-actions"><a href="/opportunities">Open</a></p>
    </article>
  </div>

  <div class="home-panels">
    <div class="panel-stack">
      <section class="dash-card">
        <h2>Current work</h2>
        <p>${badge(rick.label, rick.kind)}</p>
        <p class="card-line"><span>Chat</span><strong>${escapeHtml(chat.status)}</strong></p>
        <p class="card-line"><span>Mode</span><strong>${escapeHtml(String(snap.controller?.phase || "—"))}</strong></p>
        ${rickTaskLine}
        <p class="card-line"><span>Project</span><strong>${escapeHtml(String(snap.controller?.activeStageId || snap.nextPlannedStage || "—"))}</strong></p>
        <p class="card-actions"><a href="/chat">Chat with Rick</a> · <a href="/activity">Activity</a> · <a href="/tasks">Tasks</a></p>
      </section>

      <section class="dash-card">
        <h2>Live agent activity</h2>
        <p class="note">${agentTotal} permanent specialists · authority NONE by default · no fabricated work</p>
        <ul class="timeline">${liveAgents || `<li class="empty-state">WAITING · registry not loaded</li>`}</ul>
        <p class="card-actions"><a href="/multi-ai">Open Agents control room</a></p>
      </section>
    </div>

    <div class="panel-stack">
      <section class="dash-card">
        <h2>Business snapshot · Money</h2>
        ${moneyBody}
        <p class="card-actions"><a href="/income">Income</a></p>
      </section>

      <section class="dash-card">
        <h2>Approvals</h2>
        <p class="card-line"><span>Needs Michael</span><strong>${approvalsPending}</strong></p>
        ${topApprovalHtml}
        <p class="card-actions"><a href="/approvals">Review inbox</a></p>
      </section>

      ${
        showAttention
          ? `<section class="dash-card">
        <h2>Attention required</h2>
        <p>${attentionList || badge("Review needed", "warn")}</p>
        <p class="card-actions"><a href="/approvals">Approvals</a> · <a href="/ops">Live Ops</a></p>
      </section>`
          : ""
      }
    </div>
  </div>

  <div class="dash-grid">
    <article class="dash-card">
      <h2>Goal</h2>
      ${goalBody}
      <p class="card-actions"><a href="/money-goals">Goals</a> · <a href="/reports?period=THIS_MONTH&type=GOAL">Goal report</a></p>
    </article>

    <article class="dash-card">
      <h2>Tasks</h2>
      <p class="card-line"><span>Working</span><strong>${working}</strong></p>
      <p class="card-line"><span>Ready</span><strong>${ready}</strong></p>
      <p class="card-line"><span>Blocked</span><strong>${blocked}</strong></p>
      <p class="card-line"><span>Waiting</span><strong>${waiting}</strong></p>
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
      <h2>Opportunities</h2>
      <p class="card-line"><span>Total</span><strong>${opp.total}</strong></p>
      <p class="card-line"><span>New</span><strong>${opp.newCount}</strong></p>
      <p class="card-line"><span>Promising</span><strong>${opp.promising}</strong></p>
      <p class="card-line"><span>Needs validation</span><strong>${opp.needsValidation}</strong></p>
      <p>${badge(researchLabel, researchKind)}</p>
      <p class="note">${opp.heuristicOnly ? "Scans labeled HEURISTIC when Brave is not configured." : "Mixed sources — see registry on Opportunities."}${opp.lastScan ? ` · Last scan ${escapeHtml(opp.lastScan)}` : ""}</p>
      <p class="card-actions"><a href="/opportunities">Open Opportunities</a></p>
    </article>

    <article class="dash-card">
      <h2>System</h2>
      <p>${badge(health.label, health.kind)}</p>
      <p class="note">Components: ${comps.map((c) => escapeHtml(`${c.label}=${c.state}`)).join(" · ") || "—"}</p>
      <p class="card-actions"><a href="/system">System</a> · <a href="/system/sync">Sync &amp; Repair</a></p>
    </article>
  </div>

  <section class="dash-card">
    <h2>Provider health</h2>
    ${providerStrip}
    <p class="card-actions"><a href="/income">Income providers</a></p>
  </section>

  <section class="dash-card">
    <h2>Top projects</h2>
    <div class="dash-grid">${projectCards}</div>
    <p class="card-actions"><a href="/projects">All projects</a></p>
  </section>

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
