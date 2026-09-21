/**
 * Stage A destination pages — stubs + hubs preserving real capabilities.
 */
import { escapeHtml } from "./html.js";
import { emptyState, kvTable } from "./layout.js";
import { listIncomeSources, aggregateIncome, FAKE_FINANCIAL_DATA_USED } from "./income-providers.js";
import {
  listMoneyGoals,
  buildGoalStrategy,
  GOAL_GRANTS_SPENDING_AUTHORITY,
} from "./money-goals.js";
import {
  SYSTEM_ADVANCED_LINKS,
  EXTERNAL_RECOVERY_BOOTSTRAPPER,
  SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES,
} from "./nav.js";
import { buildRuntimeSyncStatusView } from "./runtime-sync-status.js";
import { loadDevelopmentSnapshot } from "./dev-state.js";
import { BUSINESS_OPERATIONS_GATE_STATE } from "./bog-gate-state.js";

export function chatWithRickPageHtml() {
  const snap = loadDevelopmentSnapshot();
  return `<div class="page-shell">
  <header class="page-hero chat-header">
    <div>
      <h1>Chat with Rick</h1>
      <p class="lede">Conversational surface · instructions do not grant sensitive authority.</p>
    </div>
    <div class="chat-meta">
      <span class="badge">Rick</span>
      <span class="badge">${escapeHtml(String(snap.controller?.phase || "Idle"))}</span>
      <span class="badge">NS Off</span>
    </div>
  </header>
  <div class="chat-layout">
    <div class="chat-thread" id="chat-thread">
      <div class="chat-bubble rick">Hi Michael — Stage A chat shell is ready. I can discuss status, tasks, and approvals. Chat does not open BOG, authorize Decision D, spend, publish, or start Multi-Agent.</div>
      <div class="chat-bubble hint">Try: “What needs my approval?” · “How is Night Shift?” · “Work on YouTube next” (priority only)</div>
    </div>
    <form class="chat-composer form" method="get" action="/chat" onsubmit="return false;">
      <label class="sr-only" for="chat-input">Message</label>
      <textarea id="chat-input" name="message" rows="2" placeholder="Message Rick…" disabled></textarea>
      <p class="note">Live chat backend wires in a later stage. Authority rules preserved.</p>
      <button class="primary" type="button" disabled>Send (coming soon)</button>
    </form>
  </div>
</div>`;
}

export function tasksHubPageHtml(counts) {
  return `<div class="page-shell">
  <header class="page-hero">
    <h1>Tasks</h1>
    <p class="lede">Create and track work without command syntax. Existing Stage 1–3 flows preserved.</p>
  </header>
  <div class="metrics">
    <div class="card"><h2>Inbox</h2><div class="n">${counts.inbox}</div></div>
    <div class="card"><h2>Queued</h2><div class="n">${counts.queued}</div></div>
    <div class="card"><h2>Active</h2><div class="n">${counts.active}</div></div>
  </div>
  <div class="workflow-strip">
    <span>BACKLOG</span><span>READY</span><span>WORKING</span><span>REVIEW</span><span>WAITING FOR YOU</span><span>BLOCKED</span><span>DONE</span>
  </div>
  <section class="dash-card">
    <h2>Quick create</h2>
    <p class="note">Use classic Inbox for durable SQLite tasks, or Task Command for NL Stage 3 (sensitivity-gated).</p>
    <p class="card-actions">
      <a class="btn primary" href="/inbox">New task (Inbox)</a>
      <a class="btn" href="/tasks/command">Task Command</a>
      <a class="btn" href="/queue">Queue</a>
      <a class="btn" href="/jobs">Active Jobs</a>
    </p>
  </section>
  <section class="dash-card">
    <h2>New Task fields (Stage A contract)</h2>
    ${kvTable([
      ["TITLE", "required"],
      ["DESCRIPTION", "optional"],
      ["PRIORITY", "optional"],
      ["PROJECT", "optional"],
      ["WHEN", "optional"],
      ["GOAL", "optional link to Money Goal — not spend auth"],
      ["PERMISSION / AUTHORITY CLASS", "defaults fail-closed"],
      ["NOTES", "optional"],
    ])}
  </section>
</div>`;
}

export function activityPageHtml() {
  const snap = loadDevelopmentSnapshot();
  return `<div class="page-shell">
  <header class="page-hero">
    <h1>Rick Activity</h1>
    <p class="lede">What Rick is doing now · what finished · what is blocked.</p>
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
  <p class="card-actions"><a href="/ops">Live Ops (detail)</a> · <a href="/review">OpenAI Review</a> · <a href="/receipts">Receipts</a></p>
</div>`;
}

export function incomePageHtml() {
  const sources = listIncomeSources();
  const agg = aggregateIncome(sources);
  const rows = sources
    .map(
      (s) => `<div class="item">
      <div class="id">${escapeHtml(s.sourceId)}</div>
      <strong>${escapeHtml(s.sourceName)}</strong>
      <p>${escapeHtml(s.connectionStatus)} · sync ${escapeHtml(s.syncStatus)}</p>
      <p class="note">ACTUAL / PENDING / ESTIMATED remain separate when connected.</p>
    </div>`,
    )
    .join("");
  return `<div class="page-shell">
  <header class="page-hero">
    <h1>Income</h1>
    <p class="lede">All passive-income sources · adapter architecture · ${FAKE_FINANCIAL_DATA_USED ? "DEMO" : "no fake data"}.</p>
  </header>
  <div class="dash-card">
    <h2>Combined</h2>
    <p class="empty-state">${escapeHtml(agg.label)}</p>
    <p class="note">ACTUAL CASH / SETTLED · PENDING · ESTIMATED are never mixed.</p>
  </div>
  <div class="list">${rows}</div>
</div>`;
}

export function moneyGoalsPageHtml() {
  const goals = listMoneyGoals();
  const strategy = buildGoalStrategy(goals[0] || null);
  return `<div class="page-shell">
  <header class="page-hero">
    <h1>Money Goals</h1>
    <p class="lede">Targets for Rick's ALLOWED prioritization. GOAL_GRANTS_SPENDING_AUTHORITY = ${GOAL_GRANTS_SPENDING_AUTHORITY ? "YES" : "NO"}.</p>
  </header>
  ${
    goals.length
      ? `<div class="list">${goals
          .map(
            (g) =>
              `<div class="item"><strong>${escapeHtml(g.goalName)}</strong> · $${escapeHtml(String(g.targetAmount))} · ${escapeHtml(g.status)}</div>`,
          )
          .join("")}</div>`
      : emptyState("No goals yet — set $100/day, $3,000/month, or project-scoped targets here in a later slice.")
  }
  <section class="dash-card">
    <h2>Goal strategy</h2>
    ${kvTable([
      ["Current focus", strategy.currentFocus],
      ["Why", strategy.why],
      ["Expected impact", strategy.expectedImpact],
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
    <p class="lede">Campaign architecture only. No real money spend in Stage A.</p>
  </header>
  ${kvTable([
    ["Campaign", "—"],
    ["Platform", "—"],
    ["Planned budget", "—"],
    ["Approved budget", "NONE"],
    ["Actual spend", "NONE"],
    ["ROAS / ROI", "—"],
    ["Approval required", "YES for any live spend"],
  ])}
  <p class="note">Rick recommendation shell reserved — execution blocked until separately authorized.</p>
</div>`;
}

export function systemHubPageHtml() {
  const links = SYSTEM_ADVANCED_LINKS.map(
    ([href, label]) => `<li><a href="${href}">${escapeHtml(label)}</a></li>`,
  ).join("");
  return `<div class="page-shell">
  <header class="page-hero">
    <h1>System</h1>
    <p class="lede">Advanced technical surfaces preserved. Progressive disclosure from Home.</p>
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
      <p class="note">If Control Center cannot load, use the external Windows bootstrapper:</p>
      <p><code>${escapeHtml(EXTERNAL_RECOVERY_BOOTSTRAPPER)}</code></p>
      <p class="card-actions"><a href="/recovery">Recovery STATUS</a> · <a href="/system/sync">Sync &amp; Repair</a></p>
    </article>
  </div>
  <section class="dash-card">
    <h2>Technical pages</h2>
    <ul class="link-list">${links}</ul>
  </section>
</div>`;
}

export function systemSyncPageHtml() {
  const vm = buildRuntimeSyncStatusView({});
  const comps = vm.componentCurrents || {};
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
    <p class="lede">UI front-end for existing safe sync architecture. No unsafe mutation from this page.</p>
  </header>
  <section class="dash-card">
    <h2>SYSTEM SYNC</h2>
    <table class="kv"><tbody>
      <tr><th>Canonical Repo</th><td>${escapeHtml(String(vm.RUNTIME_STATUS || "—"))}</td></tr>
      <tr><th>Windows Runtime</th><td>${escapeHtml(String(comps.windowsRuntime || "—"))}</td></tr>
      <tr><th>Hermes</th><td>${escapeHtml(String(comps.hermes || "—"))}</td></tr>
      <tr><th>Control Center</th><td>${escapeHtml(String(comps.controlCenter || "—"))}</td></tr>
      <tr><th>Discord Rick</th><td>${escapeHtml(String(comps.discord || "—"))}</td></tr>
      <tr><th>Last checked</th><td>${escapeHtml(String(vm.syncedAt || "—"))}</td></tr>
    </tbody></table>
    ${
      needsAct
        ? `<p class="warn">DISCORD NEEDS ACTIVATION</p>
           <p class="note">Separate action: Activate &amp; Verify Rick (Windows scripts). Sync alone cannot set Discord CURRENT (${SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES}).</p>`
        : `<p class="note">SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES = ${SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES}</p>`
    }
    <div class="btn-row">
      <a class="btn" href="/system/sync">Check Again</a>
      <a class="btn" href="/runtime-sync">Open full Runtime Sync STATUS</a>
    </div>
  </section>
  <section class="dash-card">
    <h2>Safe Sync &amp; Repair (Windows)</h2>
    <p>Run the existing sync tooling on Michael's PC — this UI does not git pull, open BOG, rotate secrets, or activate Discord CURRENT by itself.</p>
    <ol class="note">
      <li>Check canonical main</li>
      <li>Run <code>scripts\\sync-hermes.ps1</code> from the Desktop sync folder (or documented path)</li>
      <li>Re-open this page / Runtime Sync STATUS</li>
      <li>If Discord needs activation, run Activate &amp; Verify separately</li>
    </ol>
    <p class="note">External recovery bootstrapper: <code>${escapeHtml(EXTERNAL_RECOVERY_BOOTSTRAPPER)}</code></p>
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
    <p class="note">This nav slot is reserved. Implementation begins only after separate Michael authorization. Control Center Stage A does not start Multi-Agent.</p>
  </div>
</div>`;
}
