/**
 * Stage B destination pages — functional chat/tasks/income/goals/approvals/activity.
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
import { buildRuntimeSyncStatusView } from "./runtime-sync-status.js";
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
} from "./task-mgmt.js";
import { listHumanAttentionItems } from "./approvals-inbox.js";
import { listActivity } from "./activity.js";
import { listProjectsForTenant } from "./c4-access.js";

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
    </div>`,
        )
        .join("")
    : emptyState("No tasks yet — create one below.");

  return `<div class="page-shell">
  ${flash}
  <header class="page-hero">
    <h1>Tasks</h1>
    <p class="lede">Durable SQLite tasks (Stage 1 table + Stage B fields). No second authority system.</p>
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

export function activityPageHtml() {
  const snap = loadDevelopmentSnapshot();
  const events = listActivity(50);
  const list = events.length
    ? events
        .map(
          (e) =>
            `<div class="item"><strong>${escapeHtml(e.kind)}</strong><p>${escapeHtml(e.summary)}</p><p class="note">${escapeHtml(e.created_at)}</p></div>`,
        )
        .join("")
    : emptyState("No Control Center activity events yet.");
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
  <section class="dash-card"><h2>Event feed</h2><div class="list">${list}</div></section>
  <p class="card-actions"><a href="/ops">Live Ops</a> · <a href="/receipts">Receipts</a></p>
</div>`;
}

export function incomePageHtml(opts = {}) {
  const sources = listIncomeSources();
  const agg = aggregateIncome(sources);
  const csrf = opts.csrf || "";
  const flash = opts.flash
    ? `<div class="banner">${escapeHtml(opts.flash)}</div>`
    : "";
  const entries = listManualIncomeEntries(30);
  const rows = sources
    .map((s) => {
      const connect = providerConnectStatus(s.sourceId);
      const action =
        s.sourceId === "manual"
          ? `<span class="badge ok">MANUAL available</span>`
          : `<span class="badge">${escapeHtml(connect.detail)}</span>`;
      return `<div class="item">
      <div class="id">${escapeHtml(s.sourceId)}</div>
      <strong>${escapeHtml(s.sourceName)}</strong>
      <p>${escapeHtml(s.connectionStatus)} · ${escapeHtml(s.connectionNote || "")}</p>
      <p class="note">Settled: ${escapeHtml(String(s.actualSettled ?? "—"))} · Pending: ${escapeHtml(String(s.pending ?? "—"))} · Estimated: ${escapeHtml(String(s.estimated ?? "—"))}</p>
      ${action}
    </div>`;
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
    <p class="lede">Adapter framework · fake data = ${FAKE_FINANCIAL_DATA_USED ? "YES" : "NO"} · estimated→actual = ${ESTIMATED_COUNTS_AS_ACTUAL} · pending→actual = ${PENDING_COUNTS_AS_ACTUAL}</p>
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
  <div class="list">${rows}</div>
  <section class="dash-card">
    <h2>Add MANUAL income</h2>
    <form method="post" action="/income/manual" class="form">
      <input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>
      <label>Source / project <input name="source_label" required maxlength="120"/></label>
      <label>Amount <input name="amount" type="number" step="0.01" required/></label>
      <label>Date <input name="entry_date" type="date" required/></label>
      <label>Type
        <select name="revenue_kind"><option value="settled">settled</option><option value="pending">pending</option><option value="estimated">estimated</option></select>
      </label>
      <label>Expense <input name="expense_amount" type="number" step="0.01" min="0" value="0"/></label>
      <label>Notes <input name="notes" maxlength="500"/></label>
      <button class="primary" type="submit">Add MANUAL entry</button>
    </form>
    <p class="note">MANUAL entries are not provider-verified.</p>
  </section>
  <section class="dash-card"><h2>Recent MANUAL entries</h2><div class="list">${entryList}</div></section>
</div>`;
}

export function moneyGoalsPageHtml(opts = {}) {
  const goals = listMoneyGoals();
  const csrf = opts.csrf || "";
  const flash = opts.flash
    ? `<div class="banner">${escapeHtml(opts.flash)}</div>`
    : "";
  const active = goals.find((g) => g.status === "ACTIVE") || goals[0] || null;
  const strategy = buildGoalStrategy(active);
  const list = goals.length
    ? goals
        .map((g) => {
          const p = goalProgress(g);
          return `<div class="item">
        <strong>${escapeHtml(g.goalName)}</strong> · ${escapeHtml(g.status)} · $${escapeHtml(String(g.targetAmount))}
        <p class="note">Settled ${escapeHtml(String(p.actualSettled))} · Gap ${escapeHtml(String(p.remainingGap))} · ${p.progressPct}%</p>
        <form method="post" action="/money-goals/status" class="inline">
          <input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>
          <input type="hidden" name="goal_id" value="${escapeHtml(g.goalId)}"/>
          <select name="status">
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
    ${kvTable([
      ["Current focus", strategy.currentFocus],
      ["Target", strategy.currentTarget != null ? String(strategy.currentTarget) : "—"],
      ["Actual settled", strategy.actualProgress != null ? String(strategy.actualProgress) : "—"],
      ["Remaining gap", strategy.remainingGap != null ? String(strategy.remainingGap) : "—"],
      ["Time remaining", strategy.timeRemaining || "—"],
      ["Why", strategy.why],
      ["Recommended", (strategy.recommendedTasks || []).join("; ")],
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
  const vm = buildRuntimeSyncStatusView({});
  const comps = vm.componentCurrents || {};
  const checkTs = new Date().toISOString();
  const discord = vm.discordStatusDetail;
  const needsAct =
    discord &&
    discord.current !== "YES" &&
    (discord.activationState === "NEEDS_ACTIVATION" ||
      discord.current === "NO" ||
      discord.current === "UNKNOWN");

  return `<div class="page-shell" data-readonly="true">
  <header class="page-hero">
    <h1>Sync &amp; Repair</h1>
    <p class="lede">Read-only. Check Again refreshes this page. No unsafe mutation.</p>
  </header>
  <section class="dash-card">
    <h2>SYSTEM SYNC</h2>
    <p class="note">Last checked: ${escapeHtml(checkTs)}</p>
    <table class="kv"><tbody>
      <tr><th>Canonical Repo</th><td>${escapeHtml(String(vm.RUNTIME_STATUS || "—"))}</td></tr>
      <tr><th>Windows Runtime</th><td>${escapeHtml(String(comps.windowsRuntime || "—"))}</td></tr>
      <tr><th>Hermes</th><td>${escapeHtml(String(comps.hermes || "—"))}</td></tr>
      <tr><th>Control Center</th><td>${escapeHtml(String(comps.controlCenter || "—"))}</td></tr>
      <tr><th>Discord Rick</th><td>${escapeHtml(String(comps.discord || "—"))}</td></tr>
    </tbody></table>
    ${needsAct ? `<p class="warn">DISCORD NEEDS ACTIVATION</p>` : ""}
    <p class="note">SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES = ${SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES}</p>
    <div class="btn-row">
      <a class="btn" href="/system/sync?check=${encodeURIComponent(checkTs)}">Check Again</a>
      <a class="btn" href="/runtime-sync">Full Runtime Sync STATUS</a>
    </div>
  </section>
  <section class="dash-card">
    <h2>Safe Sync (Windows)</h2>
    <p class="note">External recovery: <code>${escapeHtml(EXTERNAL_RECOVERY_BOOTSTRAPPER)}</code></p>
    <p class="bad">Forbidden here: Force Resync mutation · Open BOG · Decision D · Multi-Agent · secret rotation · spend · publish</p>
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
          const approveBtn =
            i.actions?.approve && i.raw
              ? `<form method="post" action="/approvals/approve" class="inline">
                   <input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>
                   <input type="hidden" name="stage_id" value="${escapeHtml(i.raw.stageId || "")}"/>
                   <input type="hidden" name="approval_id" value="${escapeHtml(i.raw.approvalId || "")}"/>
                   <input type="hidden" name="task_id" value="${escapeHtml(i.raw.taskId || "")}"/>
                   <button class="primary" type="submit">Approve (bound only)</button>
                 </form>`
              : i.actions?.approve
                ? `<span class="note">Bound approval fields missing</span>`
                : `<span class="note">No safe approve action for this item</span>`;
          return `<article class="dash-card">
        <h2>${escapeHtml(i.what)}</h2>
        <p><span class="badge warn">${escapeHtml(i.status)}</span></p>
        ${kvTable([
          ["Why", i.why],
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
        ${approveBtn}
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

// re-export for callers that imported projects listing helper usage
export { listProjectsForTenant };
