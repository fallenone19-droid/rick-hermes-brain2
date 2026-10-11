/**
 * Exact-reference Command Center Home — real data only; never fabricate metrics.
 * Composition mirrors RICK_CONTROL_CENTER_EXACT_REFERENCE.png (13/60/27).
 */
import { escapeHtml } from "./html.js";
import { readKillSwitch } from "./kill-switch.js";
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
import { agentArtImg, rickArtImg } from "./art.js";
import { BUSINESS_OPERATIONS_GATE_STATE } from "./bog-gate-state.js";
import { chatConnectionStatus, RICK_CHAT_MODEL, RICK_CHAT_PROVIDER } from "./rick-chat.js";
import {
  buildSyncRepairView,
  statusCardProbeMetaHtml,
} from "./sync-components.js";
import { listProjectOverviews } from "./projects-view.js";
import { computeGoalPace } from "./goal-pace.js";
import { buildHomeBusinessSummary } from "./reporting-engine.js";
import { buildHomeOpportunitySummary } from "./opportunity-engine.js";
import { multiAgentStatusSummary, listPermanentAgents } from "./multi-agent.js";
import { buildHomeGlance } from "./home-glance.js";
import { readWorkerStatus, renderWorkerStatusHtml } from "./worker-status.js";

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

function donutStyle(running, waiting, completed, failed) {
  const total = running + waiting + completed + failed;
  if (!total) return "conic-gradient(#0a1c27 0deg 360deg)";
  const r = (running / total) * 360;
  const w = (waiting / total) * 360;
  const c = (completed / total) * 360;
  const f = (failed / total) * 360;
  let a = 0;
  const parts = [];
  if (running) {
    parts.push(`#21ebff ${a}deg ${a + r}deg`);
    a += r;
  }
  if (waiting) {
    parts.push(`#38aefb ${a}deg ${a + w}deg`);
    a += w;
  }
  if (completed) {
    parts.push(`#42ff86 ${a}deg ${a + c}deg`);
    a += c;
  }
  if (failed) {
    parts.push(`#ff5365 ${a}deg ${a + f}deg`);
    a += f;
  }
  if (a < 360) parts.push(`#0a1c27 ${a}deg 360deg`);
  return `conic-gradient(${parts.join(", ")})`;
}

/** Prefer featured orchestration row matching reference silhouette. */
const ORCH_FEATURE_IDS = ["scout", "analyst", "forge", "navigator", "operations"];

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
  const working =
    summary.tasks?.working ?? tasks.filter((t) => t.workflowState === "WORKING").length;
  const ready =
    summary.tasks?.ready ?? tasks.filter((t) => t.workflowState === "READY").length;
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
  const done = tasks.filter((t) => t.workflowState === "DONE").length;
  const cancelled = tasks.filter((t) => t.workflowState === "CANCELLED").length;
  const failedish = tasks.filter((t) => t.workflowState === "RECONCILE_REQUIRED").length;
  const approvalsPending = summary.approvals ?? countWaitingApprovals();
  const attentionItems = listHumanAttentionItems();
  const topApproval =
    attentionItems.find(
      (i) =>
        i.status === "WAITING_FOR_YOU" ||
        i.status === "PENDING" ||
        i.status === "PARKED_HUMAN" ||
        i.actions?.approve,
    ) ||
    attentionItems[0] ||
    null;
  const projectViews = listProjectOverviews().projects.slice(0, 3);
  const comps = syncView.components || [];
  const discordNeedsActivation = comps.some((c) => c.state === "NEEDS_ACTIVATION");
  const ma = multiAgentStatusSummary();
  const agents = listPermanentAgents();
  const byId = Object.fromEntries(
    agents.map((a) => [String(a.SPECIALIST_ID || "").toLowerCase(), a]),
  );
  const agentReady = Number(ma.AGENT_READINESS_PASS ?? 0);
  const agentTotal = agents.length || 0;
  const activeAgents = agents.filter((a) => {
    const h = String(a.HEALTH_STATUS || a.DURABLE_STATE || "").toUpperCase();
    return h === "WORKING" || h === "QUEUED" || h === "ACTIVE";
  }).length;
  const opp = buildHomeOpportunitySummary();

  const moneyDisconnected =
    summary.settledThisMonth == null &&
    summary.pending == null &&
    summary.estimated == null &&
    summary.net == null;

  const workingTask =
    (summary.rickCurrentWork && summary.rickCurrentWork[0]) ||
    tasks.find((t) => t.workflowState === "WORKING");
  const rickTaskLine = workingTask
    ? `<p class="card-line"><span>Task</span><strong>${escapeHtml(workingTask.title)}</strong></p>`
    : `<p class="card-line"><span>Active task</span><strong>NO ACTIVE TASK</strong></p>`;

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

  const activity = listActivity(8);
  const activityHtml = activity.length
    ? activity
        .map((a) => {
          const ts = String(a.created_at || "").slice(11, 16) || "—";
          const kind = String(a.kind || "CC");
          const agentGuess = kind.split(/[_\s]/)[0] || "RICK";
          const artId = agentGuess.toLowerCase();
          const mini =
            /scout|analyst|forge|navigator|operations/.test(artId)
              ? agentArtImg(artId, "", { width: 28, height: 28, className: "activity-bot" })
              : `<span class="activity-dot" aria-hidden="true"></span>`;
          return `<div class="activity-row ref-activity">
            <time>${escapeHtml(ts)}</time>
            <div class="activity-rail" aria-hidden="true"></div>
            ${mini}
            <div class="activity-body">
              <span class="activity-agent">${escapeHtml(agentGuess.toUpperCase())}</span>
              <span class="activity-text">${escapeHtml(a.summary)}</span>
            </div>
          </div>`;
        })
        .join("")
    : `<div class="empty-sci activity-empty instrumented denser">
        <div class="empty-timeline" aria-hidden="true">
          <span class="tl-mark"></span><span class="tl-mark"></span><span class="tl-mark"></span><span class="tl-mark"></span><span class="tl-mark"></span>
        </div>
        <div class="empty-scanlines" aria-hidden="true"></div>
        <p class="empty-state empty-title">NO RECENT ACTIVITY</p>
        <p class="note">Live feed waits for real events.</p>
        <div class="empty-instrument-line" aria-hidden="true"></div>
        <a class="btn" href="/activity">View Activity</a>
      </div>`;

  const syncRows = comps
    .map(
      (c) =>
        `<tr><th>${escapeHtml(c.label)}</th><td>${escapeHtml(String(c.state))} · ${escapeHtml(String(c.detail || ""))}${statusCardProbeMetaHtml(c)}</td></tr>`,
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

  let orchAgents = ORCH_FEATURE_IDS.map((id) => byId[id]).filter(Boolean);
  if (orchAgents.length < 5) {
    const extra = agents.filter(
      (a) => !orchAgents.some((o) => o.SPECIALIST_ID === a.SPECIALIST_ID),
    );
    orchAgents = [...orchAgents, ...extra].slice(0, 5);
  }
  const orchHtml = orchAgents.length
    ? `<div class="orch-machine orch-machine-v9 orch-machine-v10 orch-machine-v11">
        <div class="orch-chassis" aria-hidden="true">
          <span class="orch-chassis-top"></span>
          <span class="orch-chassis-rail"></span>
          <span class="orch-chassis-bottom"></span>
          <span class="orch-chassis-glow"></span>
          <span class="orch-chassis-backplate"></span>
        </div>
        <div class="orch-rail">
          <div class="orch-energy-rail" aria-hidden="true">
            <span class="orch-energy-line"></span>
          </div>
          <div class="orch-beam" aria-hidden="true"><img class="orch-line" src="/art/lab/orch-line.svg" alt=""/></div>
          <div class="orch-floor" aria-hidden="true"></div>
          <div class="orch-cards orch-cards-machine">
          ${orchAgents
            .map((a, idx) => {
              const st = a.HEALTH_STATUS || a.DURABLE_STATE || "UNKNOWN";
              const active = /WORKING|QUEUED|ACTIVE/i.test(String(st));
              const statusLabel = active
                ? String(st)
                : /HEALTHY|READY|REGISTERED/i.test(String(st))
                  ? "IDLE"
                  : String(st);
              const energyClass = active ? "orch-node live" : "orch-node idle";
              return `<a class="orch-card orch-bay${active ? " active-agent" : " idle-agent"}" href="/multi-ai/agents/${encodeURIComponent(a.SPECIALIST_ID)}" data-node="${idx}">
                <span class="orch-bay-sep" aria-hidden="true"></span>
                <span class="${energyClass}" aria-hidden="true"></span>
                <div class="orch-art">${agentArtImg(a.SPECIALIST_ID, a.ROLE, { width: 200, height: 200, className: "agent-art orch-bot" })}</div>
                <span class="name">${escapeHtml(a.DISPLAY_NAME)}</span>
                <span class="role">${escapeHtml(a.ROLE || "")}</span>
                ${badge(statusLabel, active ? "ok" : "neutral")}
                <span class="orch-meta">${escapeHtml(RICK_CHAT_MODEL || "NO DATA")}</span>
                <span class="orch-task">${active ? escapeHtml(String(st)) : "NO ACTIVE TASK"}</span>
              </a>`;
            })
            .join("")}
          </div>
        </div>
      </div>`
    : `<p class="empty-state">WAITING · registry not loaded</p>`;

  const activeTaskRows = tasks
    .filter((t) =>
      ["WORKING", "READY", "WAITING_FOR_YOU", "BLOCKED", "REVIEW"].includes(
        t.workflowState,
      ),
    )
    .slice(0, 6);
  const activeTasksHtml = activeTaskRows.length
    ? activeTaskRows
        .map((t) => {
          const kind =
            t.workflowState === "WORKING"
              ? "ok"
              : t.workflowState === "BLOCKED" || t.workflowState === "WAITING_FOR_YOU"
                ? "warn"
                : "neutral";
          return `<div class="task-row-ref">
            <div class="task-ico" aria-hidden="true">◈</div>
            <div class="task-main">
              <a href="/tasks#${escapeHtml(t.id)}">${escapeHtml(t.title)}</a>
              <span class="task-sub">${escapeHtml(t.authorityClass || "—")} · ${escapeHtml(t.projectId || "unassigned")}</span>
            </div>
            <div class="task-status">
              ${badge(t.workflowState, kind)}
              <div class="task-bar empty-bar" title="No percentage available"><span></span></div>
            </div>
          </div>`;
        })
        .join("")
    : `<div class="empty-sci task-empty instrumented denser">
        <div class="empty-grid" aria-hidden="true"></div>
        <div class="empty-circuit" aria-hidden="true"></div>
        <div class="empty-task-lanes" aria-hidden="true">
          <div class="empty-lane"><span></span></div>
          <div class="empty-lane"><span></span></div>
          <div class="empty-lane"><span></span></div>
        </div>
        <p class="empty-title">NO ACTIVE TASKS</p>
        <p class="note">Rick is waiting for work.</p>
        <div class="empty-counts" aria-hidden="true"><span>0</span><span>0</span><span>0</span></div>
        <div class="empty-sys-markers" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
        <a class="btn primary" href="/tasks">+ New Task</a>
      </div>`;

  // Cache-bust for Check Again only — NOT a probe timestamp / not "Last probed".
  const checkBust = String(Date.now());
  const sectionLastProbed =
    syncView.lastProbedLabel || "Last probed: unavailable";
  const sectionLastProbedAt = syncView.lastProbedAt || "";
  const csrf = _extras.csrf || "";
  const researchLabel =
    opp.liveResearch === "AVAILABLE"
      ? "Live research AVAILABLE"
      : "Live research UNAVAILABLE · heuristic-only";
  const researchKind = opp.liveResearch === "AVAILABLE" ? "ok" : "warn";
  const runtimeLabel =
    chat.status === "READY" ? RICK_CHAT_MODEL : chat.status || "UNKNOWN";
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

  const workflowTotal = working + waiting + done + failedish;
  const glance = buildHomeGlance();
  const glanceFeed = glance.feed.length
    ? glance.feed
        .slice(-8)
        .map(
          (row) =>
            `<li><strong>${escapeHtml(row.kind)}</strong> ${escapeHtml(row.text)}</li>`,
        )
        .join("")
    : `<li>No land, failure, gate, self-heal, or sync event is on disk.</li>`;
  const glanceWaiting = glance.waiting.length
    ? glance.waiting.map((row) => `<li>${escapeHtml(row.text)}</li>`).join("")
    : `<li>Nothing is waiting on you.</li>`;
  const glanceLanded = glance.landed.length
    ? glance.landed.map((row) => `<li>${escapeHtml(row.id)} · ${escapeHtml(row.text)}</li>`).join("")
    : `<li>No landed gate in the store.</li>`;

  const workerHtml = renderWorkerStatusHtml(readWorkerStatus());
  const killOn = readKillSwitch();
  const killHtml = `<section class="dash-card" data-kill-switch="1">
    <h2>Kill switch</h2>
    <p class="card-line"><span>Workers, launches, posting, and spending</span><strong>${killOn ? "STOPPED" : "RUNNING"}</strong></p>
    <form method="post" action="/kill-switch">
      <input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>
      <input type="hidden" name="enabled" value="${killOn ? "0" : "1"}"/>
      <button class="primary" type="submit">${killOn ? "Turn Rick back on" : "Stop everything"}</button>
    </form>
  </section>`;

  return `<div class="home-modern home-exact-ref home-dense">
  ${killHtml}
  ${workerHtml}
  <section class="dash-card" data-home-glance="1">
    <h2>At a glance</h2>
    <p><strong>${escapeHtml(glance.doing)}</strong> ${escapeHtml(glance.why)}</p>
    <p class="note">Task ${escapeHtml(glance.task || "none")} · Roadmap ${escapeHtml(glance.roadmap || "none")} · Listener ${escapeHtml(glance.listener)} · ${escapeHtml(glance.repairText)}</p>
    <h3>Waiting</h3>
    <ul>${glanceWaiting}</ul>
    <h3>Landed</h3>
    <ul>${glanceLanded}</ul>
    <h3>Feed</h3>
    <ul data-home-feed="1">${glanceFeed}</ul>
  </section>
  <div class="ref-layout">
    <div class="ref-main">
      <div class="kpi-strip kpi-ref">
        <article class="kpi-card kpi-instrument">
          <div class="kpi-ico" aria-hidden="true">⬡</div>
          <div class="label">Active agents</div>
          <div class="n">${activeAgents}<span class="unit"> / ${agentTotal || "—"}</span></div>
          <p class="note">${badge(String(ma.MULTI_AGENT_SYSTEM_COMPLETION || "UNKNOWN"), ma.MULTI_AGENT_SYSTEM_COMPLETION === "COMPLETE" ? "ok" : "warn")}</p>
          <div class="spark flat" title="No history"></div>
          <div class="kpi-strip-glow" aria-hidden="true"></div>
        </article>
        <article class="kpi-card kpi-instrument">
          <div class="kpi-ico" aria-hidden="true">▣</div>
          <div class="label">Running tasks</div>
          <div class="n">${working}</div>
          <p class="note">${ready} ready · ${blocked} blocked</p>
          <div class="spark flat" title="No history"></div>
          <div class="kpi-strip-glow" aria-hidden="true"></div>
        </article>
        <article class="kpi-card kpi-instrument">
          <div class="kpi-ico" aria-hidden="true">✓</div>
          <div class="label">Completed tasks</div>
          <div class="n">${done}</div>
          <p class="note">${cancelled ? `${cancelled} cancelled` : "DONE count"}</p>
          <div class="spark flat" title="No history"></div>
          <div class="kpi-strip-glow" aria-hidden="true"></div>
        </article>
        <article class="kpi-card kpi-instrument">
          <div class="kpi-ico" aria-hidden="true">◎</div>
          <div class="label">Model status</div>
          <div class="n n-sm">${escapeHtml(runtimeLabel)}</div>
          <p class="note">${escapeHtml(RICK_CHAT_PROVIDER)} · ${badge(chat.status, chat.status === "READY" ? "ok" : "warn")}</p>
          <div class="spark flat" title="No history"></div>
          <div class="kpi-strip-glow" aria-hidden="true"></div>
        </article>
        <article class="kpi-card kpi-instrument">
          <div class="kpi-ico" aria-hidden="true">▦</div>
          <div class="label">Memory usage</div>
          <div class="n n-sm">NO DATA</div>
          <p class="note">No resource probe</p>
          <div class="spark flat" title="No history"></div>
          <div class="kpi-strip-glow" aria-hidden="true"></div>
        </article>
        <article class="kpi-card kpi-instrument">
          <div class="kpi-ico" aria-hidden="true">◍</div>
          <div class="label">System health</div>
          <div class="n n-sm">${escapeHtml(health.label)}</div>
          <p class="note">${badge(health.label, health.kind)}</p>
          <div class="health-ring ${health.kind}" aria-hidden="true"></div>
          <div class="kpi-strip-glow" aria-hidden="true"></div>
        </article>
      </div>

      <section class="dash-card orch-panel">
        <div class="orch-head">
          <div>
            <h2>AGENT ORCHESTRATION</h2>
            <p class="lede orch-sub">${agentTotal} specialists · authority NONE</p>
          </div>
          <div class="orch-actions">
            <a class="btn" href="/multi-ai?view=live">View workflow map</a>
            <a class="btn primary" href="/multi-ai">+ Agents</a>
          </div>
        </div>
        ${orchHtml}
      </section>

      <div class="ref-bottom-row">
        <section class="dash-card tasks-panel">
          <h2>Active tasks</h2>
          ${activeTasksHtml}
        </section>
        <section class="dash-card activity-panel">
          <h2>Live activity feed</h2>
          ${activityHtml}
          <p class="card-actions"><a href="/activity">See full activity feed →</a></p>
        </section>
      </div>
    </div>

    <aside class="ref-right">
      <section class="dash-card rick-orch rick-orch-ref rick-orch-v5 rick-orch-v7 rick-orch-v8 rick-orch-v9 rick-orch-v10 rick-orch-v11">
        <h2>RICK | AI ORCHESTRATOR</h2>
        <div class="rick-hero rick-hero-split">
          <div class="rick-information-layer rick-copy">
            <p class="rick-status">${badge(rick.label, rick.kind)}${chat.status === "READY" ? ` <span class="badge ok live">LIVE</span>` : ""}</p>
            <p class="rick-quote" aria-hidden="true">“Part mad science, part good science, all progress.” — RICK</p>
            <p class="card-line"><span>Primary model</span><strong>${escapeHtml(RICK_CHAT_MODEL)}</strong></p>
            <p class="card-line"><span>Chat</span><strong>${escapeHtml(chat.status)}</strong></p>
            ${rickTaskLine}
            <div class="cap-pills">
              <span class="cap">Reasoning</span>
              <span class="cap">Tool use</span>
              <span class="cap">Orchestration</span>
              <span class="cap">Observe only</span>
            </div>
            <p class="card-actions"><a class="btn primary" href="/chat">Chat with Rick</a></p>
          </div>
          <div class="rick-art-layer" aria-hidden="false">
            <div class="rick-lab-glow" aria-hidden="true"></div>
            <div class="rick-science-board" aria-hidden="true"></div>
            ${rickArtImg({ width: 380, height: 460, className: "rick-art rick-art-lg" })}
          </div>
        </div>
      </section>

      <section class="dash-card perf-panel compact-card perf-v9">
        <h2>Performance / status</h2>
        <div class="perf-grid perf-instrument">
          <div><span>Completed</span><strong>${done}</strong><i class="perf-tick" aria-hidden="true"></i></div>
          <div><span>Running</span><strong>${working}</strong><i class="perf-tick" aria-hidden="true"></i></div>
          <div><span>Waiting</span><strong>${waiting}</strong><i class="perf-tick" aria-hidden="true"></i></div>
          <div><span>Readiness</span><strong>${agentReady}/${agentTotal || "—"}</strong><i class="perf-tick" aria-hidden="true"></i></div>
        </div>
        <div class="perf-instrument-bar" aria-hidden="true"></div>
        <div class="perf-status-bars" aria-hidden="true">
          <span></span><span></span><span></span><span></span>
        </div>
      </section>

      <section class="dash-card workflow-panel compact-card workflow-v9">
        <h2>Workflow overview</h2>
        <div class="workflow-instrument">
          <div class="workflow-donut ${workflowTotal ? "" : "empty"}" style="background:${workflowTotal ? donutStyle(working, waiting, done, failedish) : "conic-gradient(#0a1c27 0deg 360deg)"}">
            <span>${workflowTotal ? `${working}<small>running</small>` : `NO DATA<small>idle</small>`}</span>
          </div>
          <ul class="workflow-legend">
            <li><i class="c-run"></i>Running <strong>${working}</strong></li>
            <li><i class="c-wait"></i>Waiting <strong>${waiting}</strong></li>
            <li><i class="c-done"></i>Completed <strong>${done}</strong></li>
            <li><i class="c-fail"></i>Failed <strong>${failedish}</strong></li>
          </ul>
        </div>
      </section>

      <section class="dash-card qa-panel compact-card">
        <h2>Quick actions</h2>
        <div class="qa-grid qa-2x2">
          <a class="qa-btn primary" href="/tasks">+ New Task</a>
          <a class="qa-btn" href="/chat">Ask Rick</a>
          <a class="qa-btn" href="/projects">New Project</a>
          <a class="qa-btn" href="/system">System Status</a>
        </div>
      </section>

      ${
        approvalsPending > 0 || showAttention
          ? `<section class="dash-card compact-card">
        <h2>Approvals</h2>
        <p class="card-line"><span>Needs Michael</span><strong>${approvalsPending}</strong></p>
        ${topApprovalHtml}
        <p class="card-actions"><a href="/approvals">Review inbox</a></p>
      </section>`
          : ""
      }
    </aside>
  </div>

  <details class="home-more">
    <summary>More · Money · Goals · Night Shift · Sync</summary>
    <section class="command-hero command-hero-compact">
      <div>
        <h1>What do you want Rick to work on?</h1>
        <p class="lede">Chat with Rick · BOG ${escapeHtml(BUSINESS_OPERATIONS_GATE_STATE)} · Decision D NOT_AUTHORIZED</p>
      </div>
      <form method="post" action="/chat">
        <input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>
        <label class="sr-only" for="home-command">Command for Rick</label>
        <input id="home-command" type="text" name="message" maxlength="8000" required placeholder="Ask Rick to research, plan, or report…" autocomplete="off"/>
        <button class="primary" type="submit">SEND TO RICK</button>
      </form>
    </section>
    <div class="dash-grid">
      <article class="dash-card"><h2>Business · Money</h2>${moneyBody}<p class="card-actions"><a href="/income">Income</a></p></article>
      <article class="dash-card"><h2>Goal</h2>${goalBody}<p class="card-actions"><a href="/money-goals">Goals</a></p></article>
      <article class="dash-card">
        <h2>Night Shift</h2>
        <p>${badge("Off", "neutral")}</p>
        <p class="card-line"><span>Active</span><strong>NO</strong></p>
        <p class="card-line"><span>Merge capability</span><strong>PARKED_HUMAN</strong></p>
        <p class="note">Durable session: ${escapeHtml(String(ns.sessionStatus || "—"))}</p>
        <p class="card-actions"><a href="/night-shift">Details</a></p>
      </article>
      <article class="dash-card">
        <h2>Opportunities</h2>
        <p class="card-line"><span>Total</span><strong>${opp.total}</strong></p>
        <p class="card-line"><span>Promising</span><strong>${opp.promising}</strong></p>
        <p>${badge(researchLabel, researchKind)}</p>
        <p class="card-actions"><a href="/opportunities">Open</a></p>
      </article>
    </div>
    <section class="dash-card"><h2>Top projects</h2><div class="dash-grid">${projectCards}</div></section>
    <section class="dash-card sync-card" data-readonly="true">
      <h2>System Sync</h2>
      <p class="lede">SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES = ${SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES}. <span class="probe-age"${sectionLastProbedAt ? ` title="${escapeHtml(sectionLastProbedAt)}"` : ""} data-last-probed-at="${escapeHtml(sectionLastProbedAt)}">${escapeHtml(sectionLastProbed)}</span></p>
      <table class="kv"><tbody>${syncRows}</tbody></table>
      ${discordNeedsActivation ? `<p class="warn">DISCORD NEEDS ACTIVATION — file sync ≠ live CURRENT.</p>` : ""}
      <div class="btn-row">
        <a class="btn" href="/?check=${encodeURIComponent(checkBust)}">Check Again</a>
        <a class="btn primary" href="/system/sync">Sync &amp; Repair</a>
      </div>
      <p class="note">External recovery: <code>${escapeHtml(EXTERNAL_RECOVERY_BOOTSTRAPPER)}</code></p>
    </section>
  </details>
</div>`;
}
