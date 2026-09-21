/**
 * Stage B/C destination pages — chat/tasks/income/goals/approvals/activity/projects/sync.
 */
import { escapeHtml } from "./html.js";
import { emptyState, kvTable } from "./layout.js";
import {
  listIncomeSources,
  aggregateIncome,
  listManualIncomeEntries,
  FAKE_FINANCIAL_DATA_USED,
  ESTIMATED_COUNTS_AS_ACTUAL,
  PENDING_COUNTS_AS_ACTUAL,
  providerConnectStatus,
} from "./income-providers.js";
import {
  listMoneyGoals,
  buildGoalStrategy,
  goalProgress,
  GOAL_GRANTS_SPENDING_AUTHORITY,
  GOAL_GRANTS_PUBLISHING_AUTHORITY,
  GOAL_GRANTS_BUSINESS_OPERATIONS_AUTHORITY,
  GOAL_PROGRESS_USES_SETTLED_REVENUE,
} from "./money-goals.js";
import {
  SYSTEM_ADVANCED_LINKS,
  EXTERNAL_RECOVERY_BOOTSTRAPPER,
  SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES,
} from "./nav.js";
import { loadDevelopmentSnapshot } from "./dev-state.js";
import { BUSINESS_OPERATIONS_GATE_STATE } from "./bog-gate-state.js";
import {
  chatConnectionStatus,
  listChatMessages,
  RICK_CHAT_MODEL,
  RICK_CHAT_PROVIDER,
  CHAT_MESSAGE_GRANTS_SENSITIVE_AUTHORITY,
} from "./rick-chat.js";
import {
  listManagedTasks,
  AUTHORITY_CLASSES,
  WORKFLOW_STATES,
  ALLOWED_TRANSITIONS,
  assertTransitionAllowed,
} from "./task-mgmt.js";
import { listHumanAttentionItems } from "./approvals-inbox.js";
import { listActivity } from "./activity.js";
import { listProjectsForTenant } from "./c4-access.js";
import { buildSyncRepairView } from "./sync-components.js";
import { listProjectOverviews, getProjectOverview } from "./projects-view.js";
import { buildProviderCapabilityMatrix } from "./provider-capability-matrix.js";
import { MANUAL_COUNTS_AS_PROVIDER_VERIFIED } from "./financial-provenance.js";
import { computeGoalPace, buildDeepGoalStrategy, FORECAST_PRESENTED_AS_GUARANTEE } from "./goal-pace.js";
import { getProjectAnalytics } from "./project-analytics.js";
import { getTaskExecutionReadiness } from "./task-readiness.js";
import { listBoundApprovals } from "./bound-approvals.js";

/** Friendly lifecycle button labels for ALLOWED_TRANSITIONS targets. */
const TRANSITION_LABELS = {
  READY: "Ready",
  WORKING: "Working",
  REVIEW: "Review",
  BLOCKED: "Block",
  WAITING_FOR_YOU: "Waiting",
  DONE: "Done",
  CANCELLED: "Cancel",
  BACKLOG: "Reopen",
  RECONCILE_REQUIRED: "Reconcile",
};

function taskTransitionFormsHtml(task, csrf) {
  const from = task.workflowState;
  const allowed = ALLOWED_TRANSITIONS[from];
  if (!allowed || allowed.size === 0) return "";
  const buttons = [...allowed]
    .filter((to) => {
      try {
        assertTransitionAllowed(from, to);
        return true;
      } catch {
        return false;
      }
    })
    .map((to) => {
      const label =
        (from === "DONE" || from === "CANCELLED") &&
        (to === "BACKLOG" || to === "READY")
          ? to === "READY"
            ? "Reopen"
            : "Reopen Backlog"
          : TRANSITION_LABELS[to] || to;
      return `<form method="post" action="/tasks/transition" class="inline">
        <input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>
        <input type="hidden" name="task_id" value="${escapeHtml(task.id)}"/>
        <input type="hidden" name="to_state" value="${escapeHtml(to)}"/>
        <button type="submit">${escapeHtml(label)}</button>
      </form>`;
    })
    .join("");
  return buttons
    ? `<div class="btn-row task-transitions">${buttons}</div>`
    : "";
}

function yesNo(v) {
  return v ? "YES" : "NO";
}

export function chatWithRickPageHtml(opts = {}) {
  const snap = loadDevelopmentSnapshot();
  const conn = chatConnectionStatus();
  const messages = listChatMessages();
  const flash = opts.flash ? `<div class="banner">${escapeHtml(opts.flash)}</div>` : "";
  const csrf = opts.csrf || "";
  const bubbles = messages.length
    ? messages
        .map(
          (m) =>
            `<div class="chat-bubble ${m.role === "user" ? "user" : "rick"}"><div class="note">${escapeHtml(m.role)} · ${escapeHtml(m.created_at)}</div>${escapeHtml(m.content)}</div>`,
        )
        .join("")
    : `<div class="chat-bubble hint">Ask Rick anything ordinary — chat never grants spend/publish/BOG/Decision D/Multi-Agent.</div>`;

  return `<div class="page-shell">
  ${flash}
  <header class="page-hero chat-header">
    <div>
      <h1>Chat with Rick</h1>
      <p class="lede">${escapeHtml(RICK_CHAT_PROVIDER)} · ${escapeHtml(RICK_CHAT_MODEL)} · authority from chat = ${CHAT_MESSAGE_GRANTS_SENSITIVE_AUTHORITY ? "YES" : "NO"}</p>
    </div>
    <div class="chat-meta">
      <span class="badge">${escapeHtml(conn.status)}</span>
      <span class="badge">${escapeHtml(String(snap.controller?.phase || "Idle"))}</span>
      <span class="badge">NS Off / merge PARKED_HUMAN</span>
    </div>
  </header>
  ${
    conn.status !== "READY"
      ? `<p class="warn">RICK CONNECTION UNAVAILABLE — ${escapeHtml(conn.detail)}. Replies are not fabricated.</p>`
      : ""
  }
  <div class="chat-layout">
    <div class="chat-thread" id="chat-thread">${bubbles}</div>
    <form class="chat-composer form" method="post" action="/chat">
      <input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>
      <label class="sr-only" for="chat-input">Message</label>
      <textarea id="chat-input" name="message" rows="3" required maxlength="8000" placeholder="Message Rick…"></textarea>
      <button class="primary" type="submit">Send</button>
    </form>
  </div>
</div>`;
}

export function tasksHubPageHtml(opts = {}) {
  const tasks = listManagedTasks({});
  const csrf = opts.csrf || "";
  const flash = opts.flash
    ? `<div class="banner">${escapeHtml(opts.flash)}</div>`
    : "";
  const projects = opts.projects || [];
  const projectOpts = projects
    .map(
      (p) =>
        `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)}</option>`,
    )
    .join("");
  const authOpts = AUTHORITY_CLASSES.map(
    (a) => `<option value="${a}">${a.replace(/_/g, " ")}</option>`,
  ).join("");
  const list = tasks.length
    ? tasks
        .map(
          (t) => `<div class="item" id="${escapeHtml(t.id)}">
      <div class="id">${escapeHtml(t.id)}</div>
      <strong>${escapeHtml(t.title)}</strong>
      <p>${escapeHtml(t.workflowState)} · ${escapeHtml(t.priority)} · ${escapeHtml(t.authorityClass)}</p>
      <p class="note">${escapeHtml(t.description || t.notes || "").slice(0, 200)}</p>
      <p class="note">Created ${escapeHtml(t.createdAt)} · Updated ${escapeHtml(t.updatedAt)}
      ${t.approvalRequired ? " · <span class=\"warn\">WAITING FOR YOU</span>" : ""}</p>
      ${taskTransitionFormsHtml(t, csrf)}
    </div>`,
        )
        .join("")
    : emptyState("No tasks yet — create one below.");

  return `<div class="page-shell">
  ${flash}
  <header class="page-hero">
    <h1>Tasks</h1>
    <p class="lede">Durable SQLite tasks (Stage 1 table + Stage B/C fields). No second authority system.</p>
  </header>
  <div class="workflow-strip">${WORKFLOW_STATES.map((s) => `<span>${s}</span>`).join("")}</div>
  <section class="dash-card">
    <h2>New task</h2>
    <form method="post" action="/tasks" class="form">
      <input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>
      <label>Title <input name="title" required maxlength="200"/></label>
      <label>Description <textarea name="description" rows="3" maxlength="4000"></textarea></label>
      <label>Priority
        <select name="priority"><option value="normal">normal</option><option value="low">low</option><option value="high">high</option><option value="urgent">urgent</option></select>
      </label>
      <label>Project
        <select name="project_id"><option value="">—</option>${projectOpts}</select>
      </label>
      <label>When <input name="when_text" maxlength="120" placeholder="this week / ASAP"/></label>
      <label>Goal id <input name="goal_id" maxlength="80" placeholder="optional goal_…"/></label>
      <label>Authority class <select name="authority_class">${authOpts}</select></label>
      <label>Notes <textarea name="notes" rows="2" maxlength="2000"></textarea></label>
      <label><input type="checkbox" name="ready" value="1"/> Mark READY (ordinary only)</label>
      <button class="primary" type="submit">Create task</button>
    </form>
    <p class="note">Sensitive language auto-routes to REQUIRES APPROVAL / WAITING FOR YOU. Creating a task does not grant spend/publish.</p>
  </section>
  <section class="dash-card">
    <h2>All tasks</h2>
    <div class="list">${list}</div>
    <p class="card-actions"><a href="/tasks/command">Task Command (Stage 3)</a> · <a href="/inbox">Classic Inbox</a> · <a href="/queue">Queue</a></p>
  </section>
</div>`;
}

export function activityPageHtml(opts = {}) {
  const snap = loadDevelopmentSnapshot();
  const filter = opts.filter || {};
  const events = listActivity({
    limit: Number(filter.limit) || 50,
    projectId: filter.project || filter.projectId || undefined,
    taskId: filter.task || filter.taskId || undefined,
    kind: filter.kind || undefined,
  });
  const list = events.length
    ? events
        .map((e) => {
          let detail = e.detail_json;
          if (detail && typeof detail === "string") {
            try {
              detail = JSON.parse(detail);
            } catch {
              /* keep string */
            }
          }
          const detailBlock =
            detail != null
              ? `<details><summary>Advanced details</summary><pre class="note">${escapeHtml(
                  typeof detail === "string" ? detail : JSON.stringify(detail, null, 2),
                )}</pre></details>`
              : "";
          return `<div class="item">
            <strong>${escapeHtml(e.kind)}</strong>
            <p>${escapeHtml(e.summary)}</p>
            <p class="note">${escapeHtml(e.created_at)}${
              e.project_id ? ` · project ${escapeHtml(e.project_id)}` : ""
            }${e.task_id ? ` · task ${escapeHtml(e.task_id)}` : ""}</p>
            ${detailBlock}
          </div>`;
        })
        .join("")
    : emptyState("No Control Center activity events yet.");

  const projectVal = escapeHtml(String(filter.project || filter.projectId || ""));
  const taskVal = escapeHtml(String(filter.task || filter.taskId || ""));
  const kindVal = escapeHtml(String(filter.kind || ""));

  return `<div class="page-shell">
  <header class="page-hero">
    <h1>Rick Activity</h1>
    <p class="lede">Plain-English recent events. No manufactured history.</p>
  </header>
  <div class="dash-grid">
    <article class="dash-card">
      <h2>Now</h2>
      ${kvTable([
        ["Phase", snap.controller?.phase],
        ["Stage", snap.currentStageId],
        ["Active PR", snap.controller?.activePr],
        ["Branch", snap.controller?.activeBranch],
      ])}
    </article>
    <article class="dash-card">
      <h2>Reviews / merges</h2>
      ${kvTable([
        ["OpenAI decision", snap.latestDecision],
        ["Review id", snap.latestReviewId],
        ["Merged PR", snap.prMergeStatus?.mergedPr],
        ["Post-merge", snap.postMergeVerification],
      ])}
    </article>
  </div>
  <section class="dash-card">
    <h2>Filter</h2>
    <form method="get" action="/activity" class="form inline">
      <label>Project <input name="project" value="${projectVal}" maxlength="80" placeholder="project id"/></label>
      <label>Task <input name="task" value="${taskVal}" maxlength="80" placeholder="task id"/></label>
      <label>Kind <input name="kind" value="${kindVal}" maxlength="80" placeholder="e.g. task_created"/></label>
      <button type="submit">Apply</button>
      <a class="btn" href="/activity">Clear</a>
    </form>
  </section>
  <section class="dash-card"><h2>Event feed</h2><div class="list">${list}</div></section>
  <p class="card-actions"><a href="/ops">Live Ops</a> · <a href="/receipts">Receipts</a></p>
</div>`;
}

export function incomePageHtml(opts = {}) {
  const sources = listIncomeSources();
  const agg = aggregateIncome(sources);
  const matrix = buildProviderCapabilityMatrix();
  const csrf = opts.csrf || "";
  const flash = opts.flash
    ? `<div class="banner" role="status">${escapeHtml(opts.flash)}</div>`
    : "";
  const entries = listManualIncomeEntries(30);
  const rows = matrix
    .map((m) => {
      const s = sources.find((x) => x.sourceId === m.providerId) || {};
      const actions = m.actions || {};
      const setup =
        m.setupInstructions?.humanConfigurationRequired
          ? `<div class="warn" role="status">
               <strong>HUMAN CONFIGURATION REQUIRED</strong>
               <p>Required secret names (values never shown):</p>
               <ul>${m.setupInstructions.secretNames.map((n) => `<li><code>${escapeHtml(n)}</code></li>`).join("")}</ul>
               <p class="note">${escapeHtml(m.setupInstructions.note)}</p>
             </div>`
          : "";
      const syncForm = actions.syncNow
        ? `<form method="post" action="/income/sync" class="inline">
             <input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>
             <input type="hidden" name="source_id" value="${escapeHtml(m.providerId)}"/>
             <button type="submit" aria-label="Sync ${escapeHtml(m.providerName)} now">Sync Now</button>
           </form>`
        : "";
      const connectBtn = actions.connect
        ? `<button type="button" disabled title="Use environment secret configuration">Connect</button>`
        : "";
      const details = `<details>
        <summary>View Details</summary>
        <p class="note">Read-only API: ${m.readOnlyApiSupported ? "YES" : "NO"} · Revenue supported: ${m.revenueSupported ? "YES" : "NO"} · Analytics: ${m.analyticsSupported ? "YES" : "NO"}</p>
        <p class="note">Scopes: ${escapeHtml((m.requiredScopes || []).join(", ") || "—")}</p>
        <p class="note">Manual fallback: ${m.manualFallbackAvailable ? "YES" : "NO"} · MANUAL≠provider-verified: ${MANUAL_COUNTS_AS_PROVIDER_VERIFIED ? "YES" : "NO"}</p>
        <p class="note">${escapeHtml(m.connectionNote || "")}</p>
      </details>`;
      return `<article class="item provider-card" aria-label="${escapeHtml(m.providerName)}">
      <div class="id">${escapeHtml(m.providerId)}</div>
      <strong>${escapeHtml(m.providerName)}</strong>
      <p><span class="badge">${escapeHtml(m.status)}</span>
         ${m.providerCategory === "manual" ? `<span class="badge ok">MANUAL</span>` : ""}</p>
      <p class="card-line"><span>Account</span><strong>${escapeHtml(String(m.accountLabel || "—"))}</strong></p>
      <p class="card-line"><span>Scopes</span><strong>${escapeHtml(m.scopeSummary || "—")}</strong></p>
      <p class="note">Settled: ${escapeHtml(String(s.actualSettled ?? "NOT_AVAILABLE"))} · Pending: ${escapeHtml(String(s.pending ?? "NOT_AVAILABLE"))} · Estimated: ${escapeHtml(String(s.estimated ?? "NOT_AVAILABLE"))}</p>
      <p class="note">Last sync: ${escapeHtml(String(s.lastSync || "—"))} · Freshness: ${escapeHtml(String(s.freshness || "UNKNOWN"))}</p>
      ${setup}
      <div class="btn-row">${connectBtn}${syncForm}</div>
      ${details}
    </article>`;
    })
    .join("");
  const entryList = entries.length
    ? entries
        .map(
          (e) =>
            `<div class="item"><span class="badge">MANUAL</span> <strong>${escapeHtml(e.source_label)}</strong> ${escapeHtml(String(e.amount))} (${escapeHtml(e.revenue_kind)}) · ${escapeHtml(e.entry_date)}</div>`,
        )
        .join("")
    : emptyState("No manual entries yet.");

  return `<div class="page-shell">
  ${flash}
  <header class="page-hero">
    <h1>Income</h1>
    <p class="lede">Provider capability matrix · fake data = ${FAKE_FINANCIAL_DATA_USED ? "YES" : "NO"} · estimated→actual = ${ESTIMATED_COUNTS_AS_ACTUAL} · pending→actual = ${PENDING_COUNTS_AS_ACTUAL} · MANUAL≠verified = ${MANUAL_COUNTS_AS_PROVIDER_VERIFIED ? "YES" : "NO"}</p>
  </header>
  <div class="dash-card">
    <h2>Combined</h2>
    <p class="empty-state">${escapeHtml(agg.label)}</p>
    ${
      agg.anyConnected
        ? kvTable([
            ["ACTUAL / SETTLED", String(agg.actualSettled)],
            ["PENDING", String(agg.pending)],
            ["ESTIMATED", String(agg.estimated)],
            ["EXPENSES", String(agg.expenses)],
            ["NET (settled)", String(agg.netProfit)],
          ])
        : ""
    }
  </div>
  <div class="list" role="list">${rows}</div>
  <section class="dash-card">
    <h2>Add MANUAL income</h2>
    <form method="post" action="/income/manual" class="form">
      <input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>
      <label>Source / project <input name="source_label" required maxlength="120" autocomplete="off"/></label>
      <label>Amount <input name="amount" type="number" step="0.01" required/></label>
      <label>Date <input name="entry_date" type="date" required/></label>
      <label>Type
        <select name="revenue_kind" aria-label="Revenue kind"><option value="settled">settled</option><option value="pending">pending</option><option value="estimated">estimated</option></select>
      </label>
      <label>Expense <input name="expense_amount" type="number" step="0.01" min="0" value="0"/></label>
      <label>Notes <input name="notes" maxlength="500"/></label>
      <button class="primary" type="submit">Add MANUAL entry</button>
    </form>
    <p class="note">MANUAL entries are not provider-verified. Never paste provider secrets here.</p>
  </section>
  <section class="dash-card"><h2>Recent MANUAL entries</h2><div class="list">${entryList}</div></section>
  <p class="card-actions"><a href="/export?kind=income_summary&format=json">Export income JSON</a> · <a href="/export?kind=manual_income&format=csv">Export MANUAL CSV</a></p>
</div>`;
}

export function moneyGoalsPageHtml(opts = {}) {
  const goals = listMoneyGoals();
  const csrf = opts.csrf || "";
  const flash = opts.flash
    ? `<div class="banner">${escapeHtml(opts.flash)}</div>`
    : "";
  const active = goals.find((g) => g.status === "ACTIVE") || goals[0] || null;
  const strategy = active ? buildDeepGoalStrategy(active.goalId) : buildGoalStrategy(active);
  const pace = active ? computeGoalPace(active) : null;
  const list = goals.length
    ? goals
        .map((g) => {
          const p = goalProgress(g);
          const gp = computeGoalPace(g);
          return `<div class="item">
        <strong>${escapeHtml(g.goalName)}</strong> · ${escapeHtml(g.status)} · $${escapeHtml(String(g.targetAmount))}
        <p class="note">Settled ${escapeHtml(String(p.actualSettled))} · Gap ${escapeHtml(String(p.remainingGap))} · ${p.progressPct}%</p>
        <p class="note">Pace ${escapeHtml(gp.paceStatus)} · required/day $${escapeHtml(String(gp.requiredDailyPace))} · actual/day $${escapeHtml(String(gp.actualDailyPace))}</p>
        <p class="note">${escapeHtml(gp.forecast.label)}: $${escapeHtml(String(gp.forecast.projectedSettledAtDeadline))} — ${escapeHtml(gp.forecast.note)}</p>
        <form method="post" action="/money-goals/status" class="inline">
          <input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>
          <input type="hidden" name="goal_id" value="${escapeHtml(g.goalId)}"/>
          <select name="status" aria-label="Goal status">
            <option value="ACTIVE">ACTIVE</option>
            <option value="PAUSED">PAUSED</option>
            <option value="ACHIEVED">ACHIEVED</option>
            <option value="ARCHIVED">ARCHIVED</option>
          </select>
          <button type="submit">Update</button>
        </form>
      </div>`;
        })
        .join("")
    : emptyState("No goals yet.");

  return `<div class="page-shell">
  ${flash}
  <header class="page-hero">
    <h1>Money Goals</h1>
    <p class="lede">Progress uses settled only (${GOAL_PROGRESS_USES_SETTLED_REVENUE ? "YES" : "NO"}). GOAL_GRANTS_SPENDING_AUTHORITY=${GOAL_GRANTS_SPENDING_AUTHORITY ? "YES" : "NO"} · Publish ${GOAL_GRANTS_PUBLISHING_AUTHORITY ? "YES" : "NO"} · BOG ${GOAL_GRANTS_BUSINESS_OPERATIONS_AUTHORITY ? "YES" : "NO"}</p>
  </header>
  <section class="dash-card">
    <h2>Create goal</h2>
    <form method="post" action="/money-goals" class="form">
      <input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>
      <label>Name <input name="goal_name" required maxlength="120"/></label>
      <label>Target amount <input name="target_amount" type="number" step="0.01" min="0.01" required/></label>
      <label>Period <input name="time_period" value="monthly" maxlength="40"/></label>
      <label>Start <input name="start_date" type="date"/></label>
      <label>Deadline <input name="deadline" type="date"/></label>
      <label>Scope
        <select name="scope"><option value="OVERALL">OVERALL</option><option value="PROJECT">PROJECT</option><option value="INCOME_SOURCE">INCOME_SOURCE</option></select>
      </label>
      <label>Scope ref <input name="scope_ref" maxlength="80"/></label>
      <button class="primary" type="submit">Create goal</button>
    </form>
  </section>
  <section class="dash-card"><h2>Goals</h2><div class="list">${list}</div></section>
  <section class="dash-card">
    <h2>Rick goal strategy</h2>
    <p class="note">FORECAST_PRESENTED_AS_GUARANTEE = ${FORECAST_PRESENTED_AS_GUARANTEE ? "YES" : "NO"} · Distinguish RECOMMENDED vs AUTHORIZED</p>
    ${kvTable([
      ["Current focus", strategy.currentFocus],
      ["Why", strategy.why],
      [
        "Pace",
        pace
          ? `${pace.paceStatus} · required/day $${pace.requiredDailyPace} · actual/day $${pace.actualDailyPace}`
          : "UNKNOWN",
      ],
      [
        "RECOMMENDED",
        (strategy.recommended || strategy.recommendedTasks || [])
          .map((r) => (typeof r === "string" ? r : r.text || JSON.stringify(r)))
          .join("; ") || "—",
      ],
      [
        "AUTHORIZED",
        (strategy.authorized || strategy.nextAllowedTasks || [])
          .map((a) => (a.title ? a.title : String(a)))
          .join("; ") || "—",
      ],
      ["Risks / blockers", (strategy.risksBlockers || []).join("; ") || "—"],
      ["Approvals needed", (strategy.approvalsNeeded || []).join("; ") || "—"],
      ["Grants spend?", String(strategy.grantsSpendingAuthority)],
    ])}
  </section>
</div>`;
}

export function budgetPageHtml() {
  return `<div class="page-shell">
  <header class="page-hero">
    <h1>Budget / Spending</h1>
    <p class="lede">PLANNED BUDGET ≠ AUTHORIZED SPENDING. Rick never infers spend from a number.</p>
  </header>
  <div class="dash-grid">
    <article class="dash-card"><h2>Planned budget</h2><p class="empty-state">NO DATA</p></article>
    <article class="dash-card"><h2>Authorized spending</h2><p class="empty-state">NONE · BOG CLOSED</p></article>
    <article class="dash-card"><h2>Actual spend</h2><p class="empty-state">NO DATA</p></article>
    <article class="dash-card"><h2>Remaining</h2><p class="empty-state">NO DATA</p></article>
  </div>
</div>`;
}

export function adsPageHtml() {
  return `<div class="page-shell">
  <header class="page-hero">
    <h1>Ads</h1>
    <p class="lede">Architecture only. No real money spend in Stage B.</p>
  </header>
  ${kvTable([
    ["Approved budget", "NONE"],
    ["Actual spend", "NONE"],
    ["Approval required", "YES for any live spend"],
  ])}
</div>`;
}

export function systemHubPageHtml() {
  const links = SYSTEM_ADVANCED_LINKS.map(
    ([href, label]) => `<li><a href="${href}">${escapeHtml(label)}</a></li>`,
  ).join("");
  return `<div class="page-shell">
  <header class="page-hero">
    <h1>System</h1>
    <p class="lede">Advanced technical surfaces preserved.</p>
  </header>
  <div class="dash-grid">
    <article class="dash-card">
      <h2>Overview</h2>
      ${kvTable([
        ["BUSINESS_OPERATIONS_GATE", BUSINESS_OPERATIONS_GATE_STATE],
        ["LIVE_AUTHORITY_DECISION_D", "NOT_AUTHORIZED"],
        ["MULTI_AGENT_SYSTEM_COMPLETION_STARTED", "NO"],
        ["SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES", SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES],
      ])}
    </article>
    <article class="dash-card">
      <h2>Recovery</h2>
      <p><code>${escapeHtml(EXTERNAL_RECOVERY_BOOTSTRAPPER)}</code></p>
      <p class="card-actions"><a href="/recovery">Recovery STATUS</a> · <a href="/system/sync">Sync &amp; Repair</a></p>
    </article>
  </div>
  <section class="dash-card"><h2>Technical pages</h2><ul class="link-list">${links}</ul></section>
</div>`;
}

export function systemSyncPageHtml() {
  const view = buildSyncRepairView();
  const checkTs = new Date().toISOString();
  const explain = {
    CURRENT: "Component matches expected current state.",
    STALE: "Component is behind expected tip — refresh or repair externally.",
    UNKNOWN: "Status could not be determined — UNKNOWN ≠ healthy.",
    ERROR: "Component reported an error — needs attention.",
    NEEDS_ACTIVATION: "Files may sync but process activation is still required.",
    NEEDS_HUMAN: "Human action required before this can be CURRENT.",
  };
  const comps = (view.components || [])
    .map(
      (c) =>
        `<tr>
          <th scope="row">${escapeHtml(c.label)}</th>
          <td><span class="badge">${escapeHtml(c.state)}</span> ${escapeHtml(String(c.detail || ""))}
            <p class="note">${escapeHtml(explain[c.state] || explain.UNKNOWN)}</p>
          </td>
        </tr>`,
    )
    .join("");
  const needsAct = (view.components || []).some((c) => c.state === "NEEDS_ACTIVATION");
  const recovery = view.recovery || {};

  return `<div class="page-shell" data-readonly="true">
  <header class="page-hero">
    <h1>Sync &amp; Repair</h1>
    <p class="lede">Read-only. Check Again refreshes this page. No unsafe mutation. SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES = ${SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES}</p>
  </header>
  <section class="dash-card">
    <h2>SYSTEM SYNC</h2>
    <p class="note">Last checked: ${escapeHtml(checkTs)}</p>
    <table class="kv"><tbody>
      ${comps}
    </tbody></table>
    ${needsAct ? `<p class="warn" role="status">DISCORD NEEDS ACTIVATION — sync alone cannot set ACTIVE_VERIFIED_CURRENT</p>` : ""}
    <div class="btn-row">
      <a class="btn" href="/system/sync?check=${encodeURIComponent(checkTs)}">Check Again</a>
      <a class="btn" href="/runtime-sync">Full Runtime Sync STATUS</a>
    </div>
  </section>
  <section class="dash-card">
    <h2>Recovery panel</h2>
    ${kvTable([
      ["WHEN TO USE", "When Windows runtime / Hermes / Discord activation is STALE, UNKNOWN, ERROR, or NEEDS_ACTIVATION"],
      ["WHAT IT CHECKS", "Canonical checkout vs Windows runtime sync health (external bootstrapper)"],
      ["WHAT IT REPAIRS", recovery.whatItRepairs || "Canonical Windows sync / runtime bootstrap"],
      ["WHAT IT DOES NOT CHANGE", "Secrets, BOG, Decision D, Multi-Agent, Night Shift merge credentials, spend, publish"],
      ["What to run", recovery.whatToRun || recovery.path || EXTERNAL_RECOVERY_BOOTSTRAPPER],
      ["Last known status", recovery.lastKnownStatus || "—"],
      ["Mutation allowed in CC", String(view.mutationAllowed)],
    ])}
    <p class="note">External recovery: <code>${escapeHtml(String(recovery.path || EXTERNAL_RECOVERY_BOOTSTRAPPER))}</code></p>
    <p class="bad">Forbidden here: Force Resync mutation · Open BOG · Decision D · Multi-Agent · secret rotation · spend · publish · git pull in Windows runtime</p>
  </section>
</div>`;
}

export function multiAiLockedPageHtml() {
  return `<div class="page-shell">
  <header class="page-hero">
    <h1>Multi-AI</h1>
    <p class="badge warn">LOCKED / NOT STARTED</p>
  </header>
  <div class="dash-card">
    <p>MULTI_AGENT_SYSTEM_COMPLETION_STARTED = NO</p>
    <p class="note">Implementation begins only after separate Michael authorization.</p>
  </div>
</div>`;
}

export function approvalsInboxPageHtml(opts = {}) {
  const items = listHumanAttentionItems();
  const csrf = opts.csrf || "";
  const flash = opts.flash
    ? `<div class="banner">${escapeHtml(opts.flash)}</div>`
    : "";
  const cards = items.length
    ? items
        .map((i) => {
          let actionHtml = "";
          if (i.boundApproval && (i.actions?.approve || i.actions?.deny)) {
            const id = i.boundApproval.approvalId || i.id;
            const approve = i.actions?.approve
              ? `<form method="post" action="/approvals/bound" class="inline">
                   <input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>
                   <input type="hidden" name="approval_id" value="${escapeHtml(id)}"/>
                   <input type="hidden" name="decision" value="APPROVE"/>
                   <button class="primary" type="submit">Approve (bound)</button>
                 </form>`
              : "";
            const deny = i.actions?.deny
              ? `<form method="post" action="/approvals/bound" class="inline">
                   <input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>
                   <input type="hidden" name="approval_id" value="${escapeHtml(id)}"/>
                   <input type="hidden" name="decision" value="DENY"/>
                   <button type="submit">Deny</button>
                 </form>`
              : "";
            actionHtml = `<div class="btn-row">${approve}${deny}</div>`;
          } else if (i.actions?.approve && i.raw) {
            actionHtml = `<form method="post" action="/approvals/approve" class="inline">
                   <input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>
                   <input type="hidden" name="stage_id" value="${escapeHtml(i.raw.stageId || "")}"/>
                   <input type="hidden" name="approval_id" value="${escapeHtml(i.raw.approvalId || "")}"/>
                   <input type="hidden" name="task_id" value="${escapeHtml(i.raw.taskId || "")}"/>
                   <button class="primary" type="submit">Approve (bound only)</button>
                 </form>`;
          } else if (i.actions?.approve) {
            actionHtml = `<span class="note">Bound approval fields missing</span>`;
          } else {
            actionHtml = `<span class="note">No safe approve action for this item</span>`;
          }
          return `<article class="dash-card">
        <h2>${escapeHtml(i.what)}</h2>
        <p><span class="badge warn">${escapeHtml(i.status)}</span></p>
        ${kvTable([
          ["Why", i.why],
          ["What Rick wants", i.whatRickWants],
          ["Bound to", i.boundTo],
          ["Costs money", yesNo(i.costsMoney)],
          ["Publishes", yesNo(i.publishes)],
          ["Changes security", yesNo(i.changesSecurity)],
          ["Reversible", yesNo(i.reversible)],
          ["Requested by", i.requestedBy],
          ["Project", i.project],
          ["Task", i.task],
          ["Authority class", i.authorityClass],
          ["Risk", i.risk],
          ["Will happen", i.willHappen],
          ["Will NOT happen", i.willNotHappen],
          ["Blocker", i.blocker],
          ["Created", i.createdAt],
        ])}
        <p class="card-actions"><a href="${escapeHtml(i.actions?.reviewDetails || "/approvals")}">Review details</a></p>
        ${actionHtml}
      </article>`;
        })
        .join("")
    : emptyState("Nothing needing Michael right now.");

  return `<div class="page-shell">
  ${flash}
  <header class="page-hero">
    <h1>Approvals</h1>
    <p class="lede">Human-attention inbox. GENERIC_APPROVAL_EXECUTES_ARBITRARY_ACTION = NO. Approval ≠ authority.</p>
  </header>
  <div class="dash-grid" style="grid-template-columns:1fr">${cards}</div>
</div>`;
}

export function projectsHubPageHtml(opts = {}) {
  const flash = opts.flash
    ? `<div class="banner">${escapeHtml(opts.flash)}</div>`
    : "";
  const csrf = opts.csrf || "";
  const { projects, overallIncome } = listProjectOverviews();
  const cards = projects.length
    ? projects
        .map((p) => {
          const href = `/projects/${encodeURIComponent(p.projectKey || p.projectId || "")}`;
          return `<article class="dash-card">
        <h2><a href="${href}">${escapeHtml(p.projectName)}</a></h2>
        <p><span class="badge">${escapeHtml(p.status)}</span> · ${escapeHtml(p.projectType)}</p>
        <p class="note">Focus: ${escapeHtml(p.currentFocus || "—")}</p>
        <p class="card-line"><span>Settled</span><strong>${escapeHtml(String(p.settledRevenue ?? "—"))}</strong></p>
        <p class="card-line"><span>Pending</span><strong>${escapeHtml(String(p.pendingRevenue ?? "—"))}</strong></p>
        <p class="card-line"><span>Estimated</span><strong>${escapeHtml(String(p.estimatedRevenue ?? "—"))}</strong></p>
        <p class="note">${escapeHtml((p.nextRecommendedActions || []).join(" · ") || "—")}</p>
        <p class="card-actions"><a href="${href}">Open project</a></p>
      </article>`;
        })
        .join("")
    : emptyState("No project views yet.");

  return `<div class="page-shell">
  ${flash}
  <header class="page-hero">
    <h1>Projects</h1>
    <p class="lede">Passive-income project views · overall ${escapeHtml(overallIncome?.label || "NOT CONNECTED · NO DATA")}</p>
  </header>
  <div class="dash-grid">${cards}</div>
  <section class="dash-card">
    <h2>Create SQLite project</h2>
    <form method="post" action="/projects" class="form">
      <input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>
      <label>Name <input name="name" required maxlength="120"/></label>
      <label>Notes <textarea name="notes" rows="2"></textarea></label>
      <button class="primary" type="submit">Create project</button>
    </form>
  </section>
</div>`;
}

export function projectDetailPageHtml(keyOrId, opts = {}) {
  const p = getProjectOverview(keyOrId);
  if (!p) {
    return `<div class="page-shell">
  <header class="page-hero"><h1>Project</h1></header>
  ${emptyState("Project not found.")}
  <p class="card-actions"><a href="/projects">Back to Projects</a></p>
</div>`;
  }
  const progress = p.progress
    ? kvTable([
        ["Target", String(p.progress.target)],
        ["Settled", String(p.progress.actualSettled)],
        ["Gap", String(p.progress.remainingGap)],
        ["Pace", String(p.progress.pace)],
        ["Progress %", String(p.progress.progressPct)],
      ])
    : emptyState("No active project goal.");
  const blockers = (p.blockers || []).length
    ? p.blockers
        .map(
          (t) =>
            `<div class="item"><strong>${escapeHtml(t.title)}</strong> · ${escapeHtml(t.workflowState)}</div>`,
        )
        .join("")
    : emptyState("No blockers.");
  const activity = (p.recentActivity || []).length
    ? p.recentActivity
        .map(
          (e) =>
            `<li>${escapeHtml(e.summary)} <span class="note">${escapeHtml(e.created_at)}</span></li>`,
        )
        .join("")
    : `<li>No recent activity</li>`;
  const approvals = (p.approvalsNeeded || []).length
    ? p.approvalsNeeded
        .map(
          (a) =>
            `<div class="item">${escapeHtml(a.what || a.requestedAction || a.approvalId || "approval")}</div>`,
        )
        .join("")
    : emptyState("No approvals needed.");

  return `<div class="page-shell">
  <header class="page-hero">
    <h1>${escapeHtml(p.projectName)}</h1>
    <p class="lede">${escapeHtml(p.projectType)} · <span class="badge">${escapeHtml(p.status)}</span></p>
  </header>
  <div class="dash-grid">
    <article class="dash-card">
      <h2>Focus</h2>
      <p>${escapeHtml(p.currentFocus || "—")}</p>
      <p class="note">${escapeHtml(p.strategy?.recommendation || "")}</p>
      <p class="note">${escapeHtml(p.strategy?.authorizedAction || "")}</p>
    </article>
    <article class="dash-card">
      <h2>Money</h2>
      ${kvTable([
        ["Settled", p.settledRevenue != null ? String(p.settledRevenue) : "—"],
        ["Pending", p.pendingRevenue != null ? String(p.pendingRevenue) : "—"],
        ["Estimated", p.estimatedRevenue != null ? String(p.estimatedRevenue) : "—"],
        ["Expenses", p.expenses != null ? String(p.expenses) : "—"],
        ["Net (settled)", p.net != null ? String(p.net) : "—"],
      ])}
    </article>
    <article class="dash-card">
      <h2>Goal progress</h2>
      ${progress}
    </article>
  </div>
  <section class="dash-card"><h2>Blockers</h2><div class="list">${blockers}</div></section>
  <section class="dash-card"><h2>Approvals needed</h2><div class="list">${approvals}</div></section>
  <section class="dash-card">
    <h2>Next recommended</h2>
    <ul>${(p.nextRecommendedActions || []).map((a) => `<li>${escapeHtml(a)}</li>`).join("")}</ul>
  </section>
  <section class="dash-card">
    <h2>Recent activity</h2>
    <ul class="timeline">${activity}</ul>
  </section>
  <p class="card-actions"><a href="/projects">All projects</a> · <a href="/tasks">Tasks</a> · <a href="/income">Income</a></p>
</div>`;
}

// re-export for callers that imported projects listing helper usage
export { listProjectsForTenant };
