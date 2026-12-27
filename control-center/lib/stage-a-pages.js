/**
 * Stage B/C/E destination pages — chat/tasks/income/goals/approvals/activity/projects/sync/reports.
 */
import { assistantId, assistantName } from "./job-receipts.js";
import { chatClock, chatDayGroup } from "./chat-clock.js";
import { readChatStatusStrip, renderChatStatusStrip } from "./chat-status-strip.js";
import { plainCardHtml } from "./plain-card-view.js";
import { plainCode, plainText } from "./approval-words.js";
import { escapeHtml } from "./html.js";
import { tailscaleIp } from "./security.js";
import { FILE_TOKEN_RE } from "./chat-files.js";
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
  monthlyIncomeTarget,
} from "./money-goals.js";
import {
  SYSTEM_ADVANCED_LINKS,
  EXTERNAL_RECOVERY_BOOTSTRAPPER,
  SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES,
  businessSubnavHtml,
} from "./nav.js";
import { loadDevelopmentSnapshot } from "./dev-state.js";
import { detailsBlock, renderLoopSummaryHtml } from "./loop-view.js";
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
import {
  listHumanAttentionItems,
  listApprovalsBatchView,
  isActualPendingApproval,
  EMPTY_PENDING_APPROVALS_LABEL,
  BATCH_APPROVALS_APPROVE_ALL_ENABLED,
} from "./approvals-inbox.js";
import { listPendingMichaelGates, listUnreadableGateFiles } from "./discord-gate-inbox.js";
import { approvalSecurityAuditSectionHtml } from "./approval-security-view.js";
import { listActivity } from "./activity.js";
import { listProjectsForTenant } from "./c4-access.js";
import { buildSyncRepairView, statusCardProbeMetaHtml } from "./sync-components.js";
import { listProjectOverviews, getProjectOverview } from "./projects-view.js";
import { buildProviderCapabilityMatrix } from "./provider-capability-matrix.js";
import { MANUAL_COUNTS_AS_PROVIDER_VERIFIED } from "./financial-provenance.js";
import { computeGoalPace, buildDeepGoalStrategy, FORECAST_PRESENTED_AS_GUARANTEE } from "./goal-pace.js";
import { getProjectAnalytics } from "./project-analytics.js";
import { getTaskExecutionReadiness } from "./task-readiness.js";
import { listBoundApprovals } from "./bound-approvals.js";
import { listProviderHealth, freshnessLabel } from "./provider-payload.js";
import {
  buildExecutiveReport,
  buildProjectPerformanceReport,
  buildGoalPerformanceReport,
  buildProjectComparison,
  getReconciliationDetails,
  REPORT_PERIODS,
} from "./reporting-engine.js";
import { listReportSnapshots } from "./report-snapshots.js";
import { getSchemaVersion } from "./db.js";
import {
  avenueForProvider,
  buildMoneyLedger,
  ledgerCell,
  moneyLedgerTableHtml,
  redactLedgerText,
} from "./money-ledger.js";
import {
  listOpportunities,
  getOpportunityDetail,
  buildResearchSourceRegistry,
  liveResearchStatus,
  listScanReceipts,
  HEURISTIC_ONLY_SCAN_LABELED_HEURISTIC,
  LIVE_SPEND_EXECUTION,
  LIVE_PUBLISH_EXECUTION,
  OPPORTUNITY_DISCOVERY_GRANTS_EXECUTION_AUTHORITY,
} from "./opportunity-engine.js";
import {
  getLatestWeeklyProposal,
  listWeeklyScoutOpportunities,
  isIncomeOpportunityWeeklyEnabled,
  INCOME_OPPORTUNITY_OWNER_AGENT,
  INCOME_OPPORTUNITY_DISCOVERY_GRANTS_EXECUTION,
  INCOME_OPPORTUNITY_LAUNCHES_WHOLE_POOL,
} from "./income-opportunity-engine.js";
import { dimensionsPanelHtml } from "./income-opportunity-ui.js";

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

function businessSubnav(active) {
  return businessSubnavHtml(active, escapeHtml);
}

/**
 * Jobs rail: named, repo-backed lanes you can click between (chat page +
 * job detail page both show it). `activeJobId` highlights the one you're on.
 */
function jobsRailHtml(jobs, csrf, activeJobId) {
  const list = Array.isArray(jobs) ? jobs : [];
  const jobItem = (j) => {
    const active = j.jobId === activeJobId;
    return `<li class="chat-session-item${active ? " chat-session-active" : ""}">
      <a class="chat-session-row" href="/chat/jobs/${encodeURIComponent(j.jobId)}"><span class="chat-session-title" title="${escapeHtml(j.name)}">${escapeHtml(j.name)}</span></a>
    </li>`;
  };
  return `<section class="dash-card chat-jobs-card" aria-label="Jobs">
    <h2>Jobs</h2>
    <details class="chat-jobs-new">
      <summary class="btn primary chat-new-in-list">＋ New Job</summary>
      <form method="post" action="/chat/jobs" class="chat-session-search">
        <input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>
        <label class="sr-only" for="job-new-name">New job name</label>
        <input id="job-new-name" type="text" name="name" maxlength="80" placeholder="New job name…" autocomplete="off" required/>
        <button type="submit" class="btn primary">Create</button>
      </form>
    </details>
    ${list.length ? `<ul class="chat-session-list">${list.map(jobItem).join("")}</ul>` : `<p class="empty-state">No jobs yet — each one gets its own git repo.</p>`}
  </section>`;
}

/** A note's body as safe HTML: file tokens become a plain download link, never raw [[file:...]] text. */
function noteBodyHtml(content) {
  const files = [];
  const text = String(content || "").replace(FILE_TOKEN_RE, (_m, id, name) => {
    files.push({ id, name });
    return "";
  });
  const links = files
    .map((f) => `<p class="note"><a href="/api/chat/files/${encodeURIComponent(f.id)}" target="_blank" rel="noopener noreferrer">📦 ${escapeHtml(f.name)} · Download ⬇</a></p>`)
    .join("");
  return `${escapeHtml(text.trim())}${links}`;
}

/** Job detail page: repo path + this job's own note log (not routed through Rick's model yet). */
export function jobDetailPageHtml(opts = {}) {
  const job = opts.job;
  const csrf = opts.csrf || "";
  const flash = opts.flash ? `<div class="banner">${escapeHtml(opts.flash)}</div>` : "";
  if (!job) {
    return `<div class="page-shell">
  <header class="page-hero"><h1>Job</h1></header>
  ${emptyState("Job not found.")}
  <p class="card-actions"><a href="/chat">Back to Chat</a></p>
</div>`;
  }
  const notes = Array.isArray(opts.notes) ? opts.notes : [];
  const noteLabel = { "build-request": "You asked Rick to build", "build-result": "Rick" };
  const notesHtml = notes.length
    ? notes
        .map((n) => {
          const clock = chatClock(n.createdAt);
          const label = noteLabel[n.role];
          const prefix = label ? `<span class="who">${escapeHtml(label)}</span> ` : "";
          return `<div class="chat-bubble${label ? ` ${escapeHtml(n.role)}` : ""}"><div class="note">${prefix}<time datetime="${escapeHtml(n.createdAt)}" title="${escapeHtml(clock.full)}">${escapeHtml(clock.text)}</time></div><div class="chat-bubble-body">${noteBodyHtml(n.content)}</div></div>`;
        })
        .join("")
    : `<p class="empty-state">No notes yet.</p>`;
  const buildInFlight = Boolean(opts.buildInFlight);
  const previewRunning = Boolean(opts.previewRunning);
  // Derived, not stored: "Done" just means a build finished and nothing is running right now — no new status value.
  const doneLabel =
    job.status === "ARCHIVED" ? "Archived" : buildInFlight ? "Rick is building it…" : notes.some((n) => n.role === "build-result") ? "Done" : "Not started yet";
  const archiveForm =
    job.status === "OPEN"
      ? `<form method="post" action="/chat/jobs/${encodeURIComponent(job.jobId)}/archive" class="chat-session-search"><input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/><button type="submit" class="secondary">Archive</button></form>`
      : "";
  return `<div class="page-shell">
  ${flash}
  <header class="page-hero chat-header">
    <h1>${escapeHtml(job.name)}</h1>
    <p class="note">${escapeHtml(doneLabel)}</p>
    <div class="chat-meta">${archiveForm}<a class="secondary" href="/chat">Back to Chat</a></div>
  </header>
  <div class="chat-flagship">
    <aside class="chat-history" aria-label="Jobs" id="chat-history">
      ${jobsRailHtml(opts.jobs, csrf, job.jobId)}
    </aside>
    <div class="chat-layout">
      <section class="dash-card">
        <h2>Repo</h2>
        <p class="note">This job has its own project folder, kept separate from the others: job-repos/${escapeHtml(job.slug)}</p>
        ${job.sourceChatThreadId ? `<p class="note">Started from your chat conversation.</p>` : ""}
        <p class="note"><a href="/chat/jobs/${encodeURIComponent(job.jobId)}/download.zip">📦 Download the code (.zip)</a></p>
      </section>
      <section class="dash-card">
        <h2>Ask Rick to build</h2>
        <p class="note">Rick writes the code himself (his own model, sandboxed to this job's own folder) — nothing here is reviewed before you can try it; that only happens if something is later taken out of this job.</p>
        <form method="post" action="/chat/jobs/${encodeURIComponent(job.jobId)}/build">
          <input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>
          <label class="sr-only" for="job-build-instruction">Ask Rick to build or change something</label>
          <textarea id="job-build-instruction" name="instruction" maxlength="4000" placeholder="e.g. Build a one-page site for a coffee roaster, with a menu and a contact form." required ${buildInFlight ? "disabled" : ""}></textarea>
          <button type="submit" class="primary" ${buildInFlight ? "disabled" : ""}>${buildInFlight ? "Rick is working on it…" : "Ask Rick to build it"}</button>
        </form>
      </section>
      <section class="dash-card">
        <h2>Preview</h2>
        ${
          previewRunning
            ? `<form method="post" action="/chat/jobs/${encodeURIComponent(job.jobId)}/preview/stop"><input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/><button type="submit" class="secondary">Stop preview</button></form>
        <iframe class="job-preview-frame" sandbox="allow-scripts" src="/chat/jobs/${encodeURIComponent(job.jobId)}/preview/" title="Preview of ${escapeHtml(job.name)}"></iframe>`
            : `<form method="post" action="/chat/jobs/${encodeURIComponent(job.jobId)}/preview/start"><input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/><button type="submit" class="primary">Start preview</button></form>
        <p class="note">Starts what Rick built in a sandbox so you can click into it here. Static pages only for now; stops on its own after 30 minutes.</p>`
        }
      </section>
      <section class="dash-card">
        <h2>Notes</h2>
        ${notesHtml}
        <form method="post" action="/chat/jobs/${encodeURIComponent(job.jobId)}/notes">
          <input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>
          <label class="sr-only" for="job-note-content">Add a note</label>
          <textarea id="job-note-content" name="content" maxlength="4000" placeholder="Add a note for this job…" required></textarea>
          <button type="submit" class="primary">Add note</button>
        </form>
      </section>
    </div>
  </div>
</div>`;
}

/** The reasoning saved with an assistant message (meta.thinking, 2026-12-27), or "" when there is none. */
/** The files a reply changed (meta.changes, lib/text-diff.js) as JSON for the bubble's data-changes, or "". */
function savedChanges(row) {
  if (!row || !row.meta_json) return "";
  try {
    const c = JSON.parse(row.meta_json)?.changes;
    return Array.isArray(c) && c.length ? JSON.stringify(c) : "";
  } catch {
    return "";
  }
}
function savedThinking(row) {
  if (!row || !row.meta_json) return "";
  try {
    const t = JSON.parse(row.meta_json)?.thinking;
    return typeof t === "string" ? t : "";
  } catch {
    return "";
  }
}

export function chatWithRickPageHtml(opts = {}) {
  const snap = loadDevelopmentSnapshot();
  const conn = chatConnectionStatus();
  const activeThreadId = opts.activeThreadId || null;
  const messages = listChatMessages(activeThreadId || undefined);
  const flash = opts.flash ? `<div class="banner">${escapeHtml(opts.flash)}</div>` : "";
  const csrf = opts.csrf || "";
  const sessions = Array.isArray(opts.sessions) ? opts.sessions : [];
  const isolationMode = opts.tenantIsolationMode || "LEGACY_SHARED_UNSCOPED";
  const observationStorageScope =
    typeof opts.observationStorageScope === "string" &&
    opts.observationStorageScope
      ? opts.observationStorageScope
      : "legacy";
  const bubbles = messages.length
    ? messages
        .map((m) => {
          const clock = chatClock(m.created_at);
          const who = m.role === "user" ? "You" : "Rick";
          const think = m.role === "assistant" ? savedThinking(m) : "";
          const changes = m.role === "assistant" ? savedChanges(m) : "";
          return `<div class="chat-bubble ${m.role === "user" ? "user" : "rick"}" data-message-id="${escapeHtml(m.message_id)}" data-role="${escapeHtml(m.role)}"${think ? ` data-think="${escapeHtml(think)}"` : ""}${changes ? ` data-changes="${escapeHtml(changes)}"` : ""}><div class="note"><span class="who">${who}</span> <time datetime="${escapeHtml(m.created_at)}" title="${escapeHtml(clock.full)}">${escapeHtml(clock.text)}</time></div><div class="chat-bubble-body">${escapeHtml(m.content)}</div></div>`;
        })
        .join("")
    : `<div class="chat-bubble hint" data-chat-hint="1">Ask Rick anything. You can attach screenshots, PDFs and files with 📎.</div>`;

  const view = ["chats", "archived", "trash"].includes(opts.sessionsView) ? opts.sessionsView : "chats";
  const counts = opts.shelfCounts || { chats: 0, archived: 0, trash: 0 };
  const searchText = String(opts.sessionsQuery || "");
  const activeSessions = sessions.filter((s) => s.status === "ACTIVE");
  const archivedSessions = sessions.filter((s) => s.status === "ARCHIVED");
  const actionBtn = (action, label) =>
    `<button type="button" class="chat-menu-item" data-thread-action="${action}">${label}</button>`;
  const sessionItem = (s) => {
    const title = escapeHtml(s.title || "Untitled chat");
    // A preview is plain words: no markdown marks.
    const snippet = escapeHtml(String(s.snippet || "").replace(/[*_`#>]+/g, "").replace(/\s+/g, " ").trim());
    const status = escapeHtml(s.status || "");
    const writable = s.writable === true;
    const cls = writable
      ? "chat-session-item chat-session-active"
      : "chat-session-item chat-session-archived";
    const clock = chatClock(s.updatedAt || s.createdAt);
    // The open chat cannot be archived or deleted (start a New Chat first); finished chats can. The actions live in a ... menu.
    const acts = writable
      ? ""
      : view === "trash"
        ? actionBtn("restore", "Restore")
        : (view === "archived" ? actionBtn("unarchive", "Move back") : actionBtn("archive", "Archive")) + actionBtn("delete", "Delete");
    const menu = acts
      ? `<details class="chat-menu"><summary aria-label="Chat actions" title="Archive or delete">⋯</summary><div class="chat-menu-list">${acts}</div></details>`
      : "";
    const trashNote =
      view === "trash" && s.trashedAt
        ? `<div class="note chat-session-snippet">deleted ${escapeHtml(String(s.trashedAt).slice(0, 10))} · removed for good after 30 days</div>`
        : "";
    // Slice-2: open via GET /api/chat/threads/:id (read-only; no active-pointer mutation). Never mark archived writable.
    return `<li class="${cls}" data-thread-id="${escapeHtml(s.threadId)}" data-status="${status}" data-writable="${writable ? "1" : "0"}" data-rick-chat-open-thread="1" role="button" tabindex="0" aria-label="Open ${title}">
      <div class="chat-session-row"><span class="chat-session-title" title="${title}">${title}</span><time class="chat-session-time" title="${escapeHtml(clock.full)}">${escapeHtml(clock.text)}</time>${menu}</div>
      ${snippet && view !== "trash" ? `<div class="chat-session-snippet">${snippet}</div>` : ""}
      ${trashNote}
    </li>`;
  };
  const viewLink = (v, label, n) =>
    `<a class="chat-view-link${view === v ? " on" : ""}" href="/chat${v === "chats" ? "" : `?view=${v}`}">${label} <span class="chat-view-count">${Number(n) || 0}</span></a>`;
  // Group the list as in the mockup: the open chat first, then Today, Yesterday, Earlier (or Archived / Trash in those views).
  const groupLabel = { today: "Today", yesterday: "Yesterday", earlier: "Earlier" };
  const finishedHtml = (() => {
    if (view !== "chats") return `<li class="chat-session-group">${view === "trash" ? "Trash (kept 30 days)" : "Archived"}</li>${archivedSessions.map(sessionItem).join("")}`;
    let last = "";
    return archivedSessions
      .map((s) => {
        const g = chatDayGroup(s.updatedAt || s.createdAt);
        const head = g !== last ? `<li class="chat-session-group">${groupLabel[g]}</li>` : "";
        last = g;
        return head + sessionItem(s);
      })
      .join("");
  })();
  const sessionsHtml = `<button type="button" class="primary chat-new-in-list" data-rick-chat-new="1">＋ New chat</button>
    <form class="chat-session-search" method="get" action="/chat">
      ${view !== "chats" ? `<input type="hidden" name="view" value="${escapeHtml(view)}"/>` : ""}
      <label class="sr-only" for="chat-session-q">Search chats</label>
      <input id="chat-session-q" type="search" name="q" value="${escapeHtml(searchText)}" placeholder="Search chats…" autocomplete="off"/>
    </form>
    <nav class="chat-view-links" aria-label="Chat lists">${viewLink("chats", "Chats", counts.chats)}${viewLink("archived", "Archived", counts.archived)}${viewLink("trash", "Trash", counts.trash)}</nav>
    ${
      sessions.length
        ? `<ul class="chat-session-list" data-rick-chat-sessions="1" data-chat-view="${escapeHtml(view)}">
        ${activeSessions.map(sessionItem).join("")}
        ${finishedHtml}
      </ul>`
        : `<p class="empty-state">${searchText ? "No chats match that search" : view === "trash" ? "Trash is empty" : view === "archived" ? "Nothing archived" : "No chats yet"}</p>`
    }`;

  const recentTasks = listManagedTasks({})
    .filter((t) =>
      ["WORKING", "READY", "WAITING_FOR_YOU", "BLOCKED", "REVIEW"].includes(t.workflowState),
    )
    .slice(0, 5);
  const projects = listProjectOverviews().projects.slice(0, 4);
  const approvals = listPendingMichaelGates();

  const workingTask = recentTasks.find((t) => t.workflowState === "WORKING");
  const strip = readChatStatusStrip({ working: Boolean(workingTask) || (snap.controller?.phase && String(snap.controller.phase).toLowerCase() !== "idle"), task: workingTask?.title || "" });
  const sideTasks = recentTasks.length
    ? recentTasks
        .map(
          (t) =>
            `<li><a href="/tasks#${escapeHtml(t.id)}">${escapeHtml(t.title)}</a> <span class="badge">${escapeHtml(plainCode(t.workflowState))}</span></li>`,
        )
        .join("")
    : `<li class="empty-state">No active tasks</li>`;
  const sideProjects = projects.length
    ? projects
        .map((p) => {
          const href = `/projects/${encodeURIComponent(p.projectKey || p.projectId || "")}`;
          return `<li><a href="${href}">${escapeHtml(p.projectName)}</a> <span class="badge">${escapeHtml(plainCode(p.status))}</span></li>`;
        })
        .join("")
    : `<li class="empty-state">No projects</li>`;
  const sideApprovals = approvals.length
    ? approvals
        .map(
          (a) =>
            `<li><a href="/approvals#${escapeHtml(a.id)}">${escapeHtml(a.what)}</a> <span class="badge warn">${escapeHtml(a.plainEnglish || "Waiting for your Approve.")}</span></li>`,
        )
        .join("")
    : `<li class="empty-state">Nothing waiting on you</li>`;

  return `<div class="page-shell">
  ${flash}
  <header class="page-hero chat-header">
    <h1>Chat with Rick</h1>
    <div class="chat-meta">
      ${conn.status === "READY" ? "" : `<span class="badge warn" title="Details are in Settings, under Details">Rick is not connected</span>`}
      ${opts.currentJobForChat ? `<a class="secondary" href="/chat/jobs/${encodeURIComponent(opts.currentJobForChat.jobId)}" title="This chat started this job">Job: ${escapeHtml(opts.currentJobForChat.name)}</a>` : ""}
      <button type="button" class="secondary" id="rick-chat-new-btn" data-rick-chat-new="1">New Chat</button>
    </div>
  </header>
  ${
    conn.status !== "READY"
      ? `<p class="warn chat-offline">Rick can't answer right now because the chat model is not connected. Nothing is made up. The technical reason is in Settings, under Details.</p>`
      : ""
  }
  <div class="chat-flagship">
    <aside class="chat-history" aria-label="Chats" id="chat-history">
      <section class="dash-card chat-threads-card">
        <h2>Chats</h2>
        ${sessionsHtml}
      </section>
      ${jobsRailHtml(opts.jobs, csrf)}
    </aside>
    <div class="chat-layout">
      ${renderChatStatusStrip(strip)}
      <div
        class="chat-view-banner banner"
        id="chat-view-banner"
        hidden
        role="status"
        data-rick-chat-view-banner="1"
      ></div>
      <div class="chat-window">
        <div class="chat-thread" id="chat-thread" data-rick-chat-thread="1" data-active-thread-id="${escapeHtml(activeThreadId || "")}" data-viewing-thread-id="" tabindex="-1">${bubbles}</div>
        <div
          class="chat-working"
          id="chat-working"
          hidden
          aria-live="polite"
          aria-atomic="true"
          data-rick-chat-working="1"
        >
          <span class="chat-working-pulse" aria-hidden="true"></span>
          <span class="chat-working-text" id="chat-working-text">Rick is working…</span>
        </div>
        <form
          class="chat-composer form"
          id="rick-chat-form"
          method="post"
          action="/chat"
          data-rick-chat-async="1"
          data-rick-chat-endpoint="/api/chat"
          data-rick-chat-session-open="/api/chat/session-open"
          data-rick-chat-new="/api/chat/new"
          data-rick-chat-ensure="/api/chat/ensure-active"
          data-rick-chat-threads="/api/chat/threads"
          data-rick-chat-obs-scope="${escapeHtml(observationStorageScope)}"
        >
          <input type="hidden" name="csrf" id="rick-chat-csrf" value="${escapeHtml(csrf)}"/>
          <input type="hidden" name="expectedThreadId" id="rick-chat-expected-thread" value="${escapeHtml(activeThreadId || "")}" data-rick-chat-expected-thread="1"/>
          <div class="chat-attach-chips" id="chat-attach-chips" aria-live="polite"></div>
          <div class="chat-sandbox-strip" id="chat-sandbox-strip" role="status" aria-live="polite" hidden>
            <span id="chat-sandbox-text"></span>
            <button type="button" class="secondary" id="chat-sandbox-keep" hidden>Keep changes</button>
            <button type="button" class="secondary" id="chat-sandbox-drop" hidden>Throw away</button>
          </div>
          <label class="sr-only" for="chat-input">Message</label>
          <textarea id="chat-input" name="message" rows="3" required maxlength="8000" placeholder="Command Rick…" autocomplete="off"></textarea>
          <div class="chat-composer-actions">
            <button type="button" class="secondary" id="chat-attach-btn" title="Attach screenshots, PDFs, audio, video or text files">📎 Attach</button>
            <input type="file" id="chat-file-input" class="sr-only" multiple accept=".png,.jpg,.jpeg,.gif,.webp,.pdf,.txt,.md,.csv,.json,.log,.mp3,.m4a,.wav,.ogg,.mp4,.webm" tabindex="-1"/>
            <button type="button" class="secondary chat-sandbox-btn" id="chat-sandbox-btn" aria-pressed="false" data-assistant-name="${escapeHtml(assistantName(assistantId()))}" title="On: the next message is tried in a sandbox and nothing on the real PC changes">Sandbox: off</button>
            <button class="primary" type="submit" id="chat-send-btn">Send</button>
            <button type="button" class="secondary chat-stop-btn" id="chat-stop-btn" hidden title="Stop the running work after its current step">■ Stop</button>
            <button type="button" class="secondary" id="rick-chat-new-btn-composer" data-rick-chat-new="1">New Chat</button>
            <button type="button" class="secondary" id="chat-refresh-btn" data-rick-chat-refresh="1" title="Recheck the current request and refresh the chat — never retries or resends">⟳ Refresh</button>
            <span class="chat-composer-status note" id="chat-composer-status" hidden></span>
          </div>
        </form>
      </div>
    </div>
    <div class="chat-drop" id="chat-drop" hidden><div>⬇ Drop files to attach<small>screenshots, PDFs, audio, video, text</small></div></div>
    <aside class="chat-side" id="chat-panel" aria-label="Rick status">
      <section class="dash-card rick-orch rick-orch-ref">
        <h2>Rick</h2>
        <div class="rick-portrait"><img class="rick-art" src="/art/exact-reference/06-rick-orchestrator.png" alt="Rick" width="140" height="140"/></div>
        <p class="card-line"><span>Status</span><strong>${conn.status === "READY" ? "Online" : "Not connected"}</strong></p>
      </section>
      <section class="dash-card">
        <h2>Current task</h2>
        <ul class="timeline">${sideTasks}</ul>
        <p class="card-actions"><a href="/tasks">All tasks</a></p>
      </section>
      <section class="dash-card">
        <h2>Project</h2>
        <ul class="timeline">${sideProjects}</ul>
        <p class="card-actions"><a href="/projects">Projects</a></p>
      </section>
      <section class="dash-card">
        <h2>Approvals needed</h2>
        <ul class="timeline">${sideApprovals}</ul>
        <p class="card-actions"><a href="/approvals">Inbox</a></p>
      </section>
    </aside>
    <aside class="chat-preview" id="chat-preview" hidden aria-label="Preview of a build" data-self-hosts="${escapeHtml((() => { try { return tailscaleIp(); } catch { return ""; } })())}">
      <div class="chat-preview-head">
        <strong class="chat-preview-title" id="chat-preview-title">Preview</strong>
        <span class="chat-preview-tools">
          <button type="button" class="secondary" id="chat-preview-phone" aria-pressed="false" title="Show it at phone width (390 px)">📱 Phone</button>
          <button type="button" class="secondary" id="chat-preview-reload" title="Load it again">⟳</button>
          <a class="secondary chat-preview-open-link" id="chat-preview-open" href="about:blank" target="_blank" rel="noopener noreferrer" title="Open it in its own tab">↗ Open</a>
          <button type="button" class="secondary" id="chat-preview-close" title="Close the preview">✕</button>
        </span>
      </div>
      <iframe class="chat-preview-frame" id="chat-preview-frame" src="about:blank" title="Preview of the build" referrerpolicy="no-referrer" sandbox="allow-scripts allow-forms allow-same-origin allow-popups allow-modals"></iframe>
      <p class="note chat-preview-note">The build runs here as a signed-out page from a different origin. If it stays blank, use ↗ Open.</p>
    </aside>
  </div>
</div>`;
}

function renderTaskCard(t, csrf) {
  let nextAllowed = "—";
  try {
    const readiness = getTaskExecutionReadiness(t.id);
    nextAllowed = readiness.NEXT_ALLOWED_ACTION || readiness.nextStep || "—";
  } catch {
    nextAllowed = "—";
  }
  const stateKind =
    t.workflowState === "WORKING" || t.workflowState === "READY"
      ? "ok"
      : t.workflowState === "BLOCKED" || t.workflowState === "WAITING_FOR_YOU"
        ? "warn"
        : t.workflowState === "DONE"
          ? "ok"
          : "neutral";
  return `<div class="item" id="${escapeHtml(t.id)}">
      <div class="id">${escapeHtml(t.id)}</div>
      <strong>${escapeHtml(t.title)}</strong>
      <p><span class="badge ${stateKind}">${escapeHtml(t.workflowState)}</span>
         <span class="badge">${escapeHtml(t.priority)}</span>
         <span class="note">${escapeHtml(t.authorityClass)}</span></p>
      <p class="note">NEXT_ALLOWED_ACTION: <strong>${escapeHtml(nextAllowed)}</strong></p>
      <p class="note">${escapeHtml(t.description || t.notes || "").slice(0, 200)}</p>
      <p class="note">Created ${escapeHtml(t.createdAt)} · Updated ${escapeHtml(t.updatedAt)}
      ${t.approvalRequired ? " · <span class=\"warn\">WAITING FOR YOU</span>" : ""}</p>
      ${taskTransitionFormsHtml(t, csrf)}
    </div>`;
}

export function tasksHubPageHtml(opts = {}) {
  const tasks = listManagedTasks({});
  const csrf = opts.csrf || "";
  const flash = opts.flash
    ? `<div class="banner">${escapeHtml(opts.flash)}</div>`
    : "";
  const filterRaw = String(opts.filter || "all").toLowerCase();
  const filter =
    filterRaw === "inbox"
      ? "all"
      : filterRaw === "complete"
        ? "completed"
        : filterRaw;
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

  const groups = {
    planned: tasks.filter((t) =>
      ["BACKLOG", "READY"].includes(t.workflowState),
    ),
    active: tasks.filter((t) =>
      ["WORKING", "REVIEW"].includes(t.workflowState),
    ),
    waiting: tasks.filter((t) =>
      ["WAITING_FOR_YOU", "BLOCKED", "RECONCILE_REQUIRED"].includes(
        t.workflowState,
      ),
    ),
    completed: tasks.filter((t) =>
      ["DONE", "CANCELLED"].includes(t.workflowState),
    ),
  };

  const visible =
    filter === "planned"
      ? groups.planned
      : filter === "active"
        ? groups.active
        : filter === "waiting"
          ? groups.waiting
          : filter === "completed"
            ? groups.completed
            : tasks;

  function groupSection(id, title, list) {
    if (filter !== "all" && filter !== id) return "";
    const body = list.length
      ? `<div class="list">${list.map((t) => renderTaskCard(t, csrf)).join("")}</div>`
      : emptyState(`No ${title.toLowerCase()} tasks.`);
    return `<section class="dash-card task-group" id="group-${id}">
      <div class="group-title">
        <h2>${escapeHtml(title)}</h2>
        <span class="badge">${list.length}</span>
      </div>
      ${body}
    </section>`;
  }

  return `<div class="page-shell">
  ${flash}
  <header class="page-hero">
    <h1>Tasks</h1>
    <p class="lede">Durable SQLite tasks. Planned · Active · Waiting · Completed — no second authority system.</p>
  </header>
  <nav class="task-tabs" aria-label="Task filters">
    <a href="/tasks" class="${filter === "all" || filter === "inbox" ? "active" : ""}">Inbox (${tasks.length})</a>
    <a href="/tasks?filter=planned" class="${filter === "planned" ? "active" : ""}">Planned (${groups.planned.length})</a>
    <a href="/tasks?filter=active" class="${filter === "active" ? "active" : ""}">Active (${groups.active.length})</a>
    <a href="/tasks?filter=waiting" class="${filter === "waiting" ? "active" : ""}">Waiting (${groups.waiting.length})</a>
    <a href="/tasks?filter=completed" class="${filter === "completed" || filter === "complete" ? "active" : ""}">Complete (${groups.completed.length})</a>
  </nav>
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
  <div class="task-groups">
    ${
      filter === "all"
        ? `${groupSection("planned", "Planned", groups.planned)}
    ${groupSection("active", "Active", groups.active)}
    ${groupSection("waiting", "Waiting", groups.waiting)}
    ${groupSection("completed", "Completed", groups.completed)}`
        : `<section class="dash-card">
      <h2>${escapeHtml(filter)}</h2>
      <div class="list">${
        visible.length
          ? visible.map((t) => renderTaskCard(t, csrf)).join("")
          : emptyState("No tasks in this filter.")
      }</div>
    </section>`
    }
  </div>
  <p class="card-actions"><a href="/tasks/command">Task Command (Stage 3)</a> · <a href="/inbox">Classic Inbox</a> · <a href="/queue">Queue</a></p>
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
      ${renderLoopSummaryHtml()}
      ${detailsBlock(
        "Older controller record",
        kvTable([
          ["Phase", snap.controller?.phase],
          ["Stage", snap.currentStageId],
          ["Active PR", snap.controller?.activePr],
          ["Branch", snap.controller?.activeBranch],
        ]),
      )}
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
  const ledger = buildMoneyLedger();
  const matrix = buildProviderCapabilityMatrix();
  const healthRows = (() => {
    try {
      return listProviderHealth();
    } catch {
      return [];
    }
  })();
  const reconciliation = (() => {
    try {
      return getReconciliationDetails();
    } catch {
      return [];
    }
  })();
  const csrf = opts.csrf || "";
  const flash = opts.flash
    ? `<div class="banner" role="status">${escapeHtml(opts.flash)}</div>`
    : "";
  const entries = listManualIncomeEntries(30);
  const rows = matrix
    .map((m) => {
      const s = sources.find((x) => x.sourceId === m.providerId) || {};
      const h = healthRows.find((x) => x.providerId === m.providerId) || {};
      const actions = m.actions || {};
      const healthStatus = h.health || m.status || "UNKNOWN";
      const healthKind =
        healthStatus === "HEALTHY" || healthStatus === "CONNECTED"
          ? "ok"
          : healthStatus === "ERROR" || healthStatus === "STALE"
            ? "bad"
            : healthStatus === "PARTIAL" || healthStatus === "WAITING_FOR_HUMAN"
              ? "warn"
              : "neutral";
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
      const freshness =
        h.freshness ||
        s.freshness ||
        freshnessLabel(h.lastSuccessfulSync, {
          connected: Boolean(h.connectionStatus === "CONNECTED" || s.connectionStatus === "CONNECTED"),
        });
      const lane = avenueForProvider(ledger, m.providerId);
      const settledShown =
        s.actualSettled != null
          ? s.actualSettled
          : lane?.settled != null
            ? lane.settled
            : "NOT_AVAILABLE";
      const pendingShown =
        s.pending != null ? s.pending : lane?.pending != null ? lane.pending : "NOT_AVAILABLE";
      const estimatedShown =
        s.estimated != null
          ? s.estimated
          : lane?.estimated != null
            ? lane.estimated
            : "NOT_AVAILABLE";
      return `<article class="item provider-card" aria-label="${escapeHtml(m.providerName)}">
      <div class="id">${escapeHtml(m.providerId)}</div>
      <strong>${escapeHtml(m.providerName)}</strong>
      <p><span class="badge ${healthKind === "ok" ? "ok" : healthKind === "warn" ? "warn" : healthKind === "bad" ? "bad" : ""}">${escapeHtml(healthStatus)}</span>
         ${m.providerCategory === "manual" ? `<span class="badge ok">MANUAL</span>` : ""}</p>
      <p class="card-line"><span>Account</span><strong>${escapeHtml(String(h.accountLabel || m.accountLabel || "—"))}</strong></p>
      <p class="card-line"><span>Scopes</span><strong>${escapeHtml(h.scopeSummary || m.scopeSummary || "—")}</strong></p>
      <p class="note">Settled: ${escapeHtml(String(settledShown))} · Pending: ${escapeHtml(String(pendingShown))} · Estimated: ${escapeHtml(String(estimatedShown))}</p>
      ${
        lane
          ? `<p class="note">Ledger sales ${escapeHtml(ledgerCell(lane.sales))} · views ${escapeHtml(ledgerCell(lane.views))} · profit ${escapeHtml(ledgerCell(lane.profit, { money: true }))}</p>`
          : ""
      }
      <p class="note">Last sync attempt: ${escapeHtml(String(h.lastAttempt || s.lastSync || "—"))} · Last success: ${escapeHtml(String(h.lastSuccessfulSync || "—"))}</p>
      <p class="note">Freshness: ${escapeHtml(String(freshness))} · Current error: ${escapeHtml(String(h.currentError || "none"))}</p>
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
            `<div class="item"><span class="badge">MANUAL</span> <strong>${escapeHtml(redactLedgerText(e.source_label))}</strong> ${escapeHtml(String(e.amount))} (${escapeHtml(e.revenue_kind)}) · ${escapeHtml(e.entry_date)}</div>`,
        )
        .join("")
    : emptyState("No manual entries yet.");

  const reconRows = reconciliation.length
    ? reconciliation
        .map(
          (r) => `<tr>
        <td>${escapeHtml(String(r.source))}</td>
        <td>${escapeHtml(String(r.period))}</td>
        <td>${escapeHtml(r.amount == null ? "NOT_AVAILABLE" : String(r.amount))}</td>
        <td>${escapeHtml(String(r.dataClass))}</td>
        <td>${escapeHtml(String(r.fetchedAt || "—"))}</td>
        <td>${r.isCurrent ? "YES" : "NO"}</td>
        <td>${r.wasManual ? "YES" : "NO"}</td>
        <td>${r.revised ? `YES${r.revisedAt ? ` (${escapeHtml(String(r.revisedAt))})` : ""}` : "NO"}</td>
      </tr>`,
        )
        .join("")
    : `<tr><td colspan="8">${getSchemaVersion() < 7 ? "Schema &lt; 7 — reconciliation unavailable" : "No provider revenue records yet"}</td></tr>`;

  return `<div class="page-shell">
  ${flash}
  <header class="page-hero">
    <h1>Income</h1>
    <p class="lede">Provider capability matrix · fake data = ${FAKE_FINANCIAL_DATA_USED ? "YES" : "NO"} · estimated→actual = ${ESTIMATED_COUNTS_AS_ACTUAL} · pending→actual = ${PENDING_COUNTS_AS_ACTUAL} · MANUAL≠verified = ${MANUAL_COUNTS_AS_PROVIDER_VERIFIED ? "YES" : "NO"}</p>
  </header>
  ${businessSubnav("/income")}
  <div class="dash-card">
    <h2>Combined</h2>
    <p class="empty-state">${escapeHtml(ledger.hasRealData ? "Money ledger · real rows only" : agg.label)}</p>
    ${
      ledger.hasRealData
        ? kvTable([
            ["ACTUAL / SETTLED", ledgerCell(ledger.totals.settledRevenue, { money: true })],
            ["PENDING", ledgerCell(ledger.totals.pending, { money: true })],
            ["ESTIMATED", ledgerCell(ledger.totals.estimated, { money: true })],
            ["SALES", ledgerCell(ledger.totals.sales)],
            ["VIEWS", ledgerCell(ledger.totals.views)],
            ["SPEND", ledgerCell(ledger.totals.spend, { money: true, partial: ledger.totals.spendPartial })],
            ["PROFIT / LOSS", ledgerCell(ledger.totals.profit, { money: true })],
          ])
        : agg.anyConnected
          ? kvTable([
              ["ACTUAL / SETTLED", String(agg.actualSettled)],
              ["PENDING", String(agg.pending)],
              ["ESTIMATED", String(agg.estimated)],
              ["EXPENSES", String(agg.expenses)],
              ["NET (settled)", String(agg.netProfit)],
            ])
          : ""
    }
    <p class="card-actions"><a href="/reports?period=THIS_MONTH">This Month report</a> · <a href="/export?kind=reconciliation&format=json">Export reconciliation</a> · <a href="/income-experiments">Income experiments</a></p>
  </div>
  <section class="dash-card">
    <h2>Money ledger</h2>
    <p class="note">Read-only. Revenue is settled only. Profit is revenue minus spend. Sample and fixture rows are omitted. API tokens are not shown.</p>
    ${moneyLedgerTableHtml(ledger)}
  </section>
  <div class="list" role="list">${rows}</div>
  <section class="dash-card">
    <h2>Provider reconciliation</h2>
    <p class="note">Plain-English source of truth for provider revenue records. Estimated never counts as settled.</p>
    <table class="kv">
      <thead><tr>
        <th>Source</th><th>Period</th><th>Amount</th><th>Class</th>
        <th>Fetched</th><th>Current?</th><th>Manual?</th><th>Revised?</th>
      </tr></thead>
      <tbody>${reconRows}</tbody>
    </table>
  </section>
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
  <p class="card-actions"><a href="/export?kind=income_summary&format=json">Export income JSON</a> · <a href="/export?kind=manual_income&format=csv">Export MANUAL CSV</a> · <a href="/export?kind=executive_report&format=json">Export executive report</a></p>
</div>`;
}

export function moneyGoalsPageHtml(opts = {}) {
  const goals = listMoneyGoals();
  const target = monthlyIncomeTarget(goals);
  const ledger = buildMoneyLedger();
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
        <p class="note">This month settled ${escapeHtml(ledgerCell(p.thisMonthSettled, { money: true }))}</p>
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
  ${businessSubnav("/money-goals")}
  <section class="dash-card">
    <h2>Monthly income target</h2>
    <p class="note">Michael sets this target. Rick does not invent it.</p>
    ${
      target
        ? kvTable([
            ["Goal", target.goalName],
            ["Target", `${target.currency} ${target.targetAmount}`],
            ["Period", target.timePeriod],
            ["Set by", target.setBy],
            [
              "This month settled",
              ledgerCell(ledger.thisMonth.settledRevenue, { money: true }),
            ],
          ])
        : `<p class="empty-state">NO DATA — set the monthly income target below.</p>`
    }
  </section>
  <section class="dash-card">
    <h2>Create goal</h2>
    <form method="post" action="/money-goals" class="form">
      <input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>
      <label>Name <input name="goal_name" required maxlength="120"/></label>
      <label>Monthly income target <input name="target_amount" type="number" step="0.01" min="0.01" required/></label>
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
  const ledger = buildMoneyLedger();
  const spendKnown = ledger.totals.spendKnown;
  const actual = spendKnown
    ? `<p class="note">${escapeHtml(ledgerCell(ledger.totals.spend, { money: true, partial: ledger.totals.spendPartial }))}</p>`
    : `<p class="empty-state">NO DATA</p>`;
  return `<div class="page-shell">
  <header class="page-hero">
    <h1>Budget / Spending</h1>
    <p class="lede">PLANNED BUDGET ≠ AUTHORIZED SPENDING. Rick never infers spend from a number.</p>
  </header>
  ${businessSubnav("/budget")}
  <div class="dash-grid">
    <article class="dash-card"><h2>Planned budget</h2><p class="empty-state">NO DATA</p></article>
    <article class="dash-card"><h2>Authorized spending</h2><p class="empty-state">NONE · BOG CLOSED</p></article>
    <article class="dash-card"><h2>Actual spend</h2>${actual}</article>
    <article class="dash-card"><h2>Remaining</h2><p class="empty-state">NO DATA</p></article>
  </div>
  <section class="dash-card">
    <h2>Per-avenue profit and loss</h2>
    <p class="note">Profit is settled revenue minus spend. Unknown spend stays NO DATA. This does not authorize spending.</p>
    ${ledger.hasRealData ? moneyLedgerTableHtml(ledger) : `<p class="empty-state">NO DATA</p>`}
  </section>
</div>`;
}

export function adsPageHtml() {
  return `<div class="page-shell">
  <header class="page-hero">
    <h1>Ads</h1>
    <p class="lede">Architecture only. No real money spend in Stage B.</p>
  </header>
  ${businessSubnav("/ads")}
  ${kvTable([
    ["Approved budget", "NONE"],
    ["Actual spend", "NONE"],
    ["Approval required", "YES for any live spend"],
  ])}
</div>`;
}

export function systemHubPageHtml() {
  const opsLinks = [
    ["/night-shift", "Night Shift"],
    ["/system/sync", "Sync & Repair"],
    ["/runtime-sync", "Runtime / Health"],
    ["/logs", "Logs"],
    ["/evidence", "Evidence"],
    ["/settings", "Settings"],
    ["/recovery", "Recovery"],
    ["/perimeter", "Security / Perimeter"],
  ];
  const advanced = SYSTEM_ADVANCED_LINKS.map(
    ([href, label]) =>
      `<li><a href="${href}">${escapeHtml(label)}</a></li>`,
  ).join("");
  const ops = opsLinks
    .map(
      ([href, label]) =>
        `<li><a href="${href}">${escapeHtml(label)}</a></li>`,
    )
    .join("");
  return `<div class="page-shell">
  <header class="page-hero">
    <h1>System</h1>
    <p class="lede">Command Center health and the current loop. Older technical pages stay linked below.</p>
  </header>
  ${renderLoopSummaryHtml()}
  <div class="system-hub-grid">
    <article class="dash-card">
      <h2>Control Center</h2>
      <p class="note">SSR command shell · Electron compatible</p>
      <p class="card-actions"><a href="/status">Dev Status</a></p>
    </article>
    <article class="dash-card">
      <h2>Rick Runtime</h2>
      <p class="note">Hermes / Ollama Cloud · model status on Home</p>
      <p class="card-actions"><a href="/runtime-sync">Runtime Sync</a></p>
    </article>
    <article class="dash-card">
      <h2>Safety</h2>
      <p>Spending, publishing, and deploying stay off until you approve them.</p>
      ${detailsBlock(
        "Details",
        kvTable([
          ["BUSINESS_OPERATIONS_GATE", BUSINESS_OPERATIONS_GATE_STATE],
          ["LIVE_AUTHORITY_DECISION_D", "NOT_AUTHORIZED"],
          ["MULTI_AGENT_SYSTEM_COMPLETION", "COMPLETE"],
          ["SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES", SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES],
          ["NIGHT_SHIFT_MERGE", "PARKED_HUMAN"],
        ]),
      )}
    </article>
    <article class="dash-card">
      <h2>Agent system</h2>
      <p class="note">32 permanent specialists · single Multi-AI runtime</p>
      <p class="card-actions"><a href="/multi-ai">Agents</a></p>
    </article>
    <article class="dash-card">
      <h2>Sync &amp; recovery</h2>
      <p><code>${escapeHtml(EXTERNAL_RECOVERY_BOOTSTRAPPER)}</code></p>
      <p class="card-actions"><a href="/recovery">Recovery STATUS</a> · <a href="/system/sync">Sync &amp; Repair</a></p>
    </article>
    <article class="dash-card">
      <h2>Security walls</h2>
      <p class="note">SPEND / PUBLISH / DEPLOY disabled · BOG CLOSED</p>
      <p class="card-actions"><a href="/perimeter">Perimeter</a> · <a href="/tenant-isolation">Tenant Isolation</a></p>
    </article>
  </div>
  <div class="system-hub-grid">
    <article class="dash-card">
      <h2>Operations</h2>
      <ul>${ops}</ul>
    </article>
    <article class="dash-card">
      <h2>Technical pages</h2>
      <ul class="link-list">${advanced}</ul>
    </article>
    <article class="dash-card">
      <h2>Advanced logs</h2>
      <div class="log-viewer">$ rick-status · runtime sync · audits under /logs<br/>Open Logs for durable receipts. No fabricated console output.</div>
      <p class="card-actions"><a href="/logs">Open Logs</a> · <a href="/audits">Audits</a></p>
    </article>
  </div>
</div>`;
}

export function systemSyncPageHtml() {
  const view = buildSyncRepairView();
  // Cache-bust only — never display render time as "Last probed".
  const checkBust = String(Date.now());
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
            ${statusCardProbeMetaHtml(c)}
          </td>
        </tr>`,
    )
    .join("");
  const needsAct = (view.components || []).some((c) => c.state === "NEEDS_ACTIVATION");
  const recovery = view.recovery || {};
  const sectionLastProbed =
    view.lastProbedLabel || "Last probed: unavailable";
  const sectionLastProbedAt = view.lastProbedAt || "";

  return `<div class="page-shell" data-readonly="true">
  <header class="page-hero">
    <h1>Sync &amp; Repair</h1>
    <p class="lede">Read-only. Check Again refreshes this page. No unsafe mutation. SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES = ${SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES}</p>
  </header>
  <section class="dash-card">
    <h2>SYSTEM SYNC</h2>
    <p class="note probe-age"${sectionLastProbedAt ? ` title="${escapeHtml(sectionLastProbedAt)}"` : ""} data-last-probed-at="${escapeHtml(sectionLastProbedAt)}">${escapeHtml(sectionLastProbed)}</p>
    <table class="kv"><tbody>
      ${comps}
    </tbody></table>
    ${needsAct ? `<p class="warn" role="status">DISCORD NEEDS ACTIVATION — sync alone cannot set ACTIVE_VERIFIED_CURRENT</p>` : ""}
    <div class="btn-row">
      <a class="btn" href="/system/sync?check=${encodeURIComponent(checkBust)}">Check Again</a>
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

/** @deprecated Slice A unlocked — prefer multiAiPageHtml from multi-agent.js */
export function multiAiLockedPageHtml() {
  return `<div class="page-shell">
  <header class="page-hero">
    <h1>Multi-AI</h1>
    <p class="badge">IN PROGRESS — Slice A</p>
  </header>
  <div class="dash-card">
    <p>MULTI_AGENT_SYSTEM_COMPLETION_STARTED = YES</p>
    <p>MULTI_AGENT_SYSTEM_COMPLETION = IN_PROGRESS</p>
    <p class="note">Authorized under APPROVE_MULTI_AGENT_SYSTEM_COMPLETION. Full DoD not yet proven.</p>
    <p class="card-actions"><a href="/multi-ai">Open Multi-AI</a></p>
  </div>
</div>`;
}

export function approvalsInboxPageHtml(opts = {}) {
  const filter = opts.filter || {};
  const view = listApprovalsBatchView(filter);
  const csrf = opts.csrf || "";
  const flash = opts.flash
    ? `<div class="banner" role="status">${escapeHtml(opts.flash)}</div>`
    : "";
  const sourceBanner = view.sourceUnavailable
    ? `<div class="banner bad" role="alert">Approval source unavailable${
        view.sourceError ? `: ${escapeHtml(view.sourceError)}` : ""
      }. Decide controls may be incomplete — fail closed.</div>`
    : "";

  function renderApprovalCard(i) {
    let actionHtml = "";
    const actionableBound =
      i.boundApproval &&
      i.actionable !== false &&
      (i.actions?.approve || i.actions?.deny) &&
      !i.malformed &&
      !i.stale;
    if (actionableBound) {
      const ba = i.boundApproval;
      const id = ba.approvalId || i.id;
      // Exact status the human saw — PENDING and VALID are NOT interchangeable.
      const renderedStatus = String(ba.status || i.status || "PENDING").toUpperCase();
      const bindFields = `
                   <input type="hidden" name="expected_action_type" value="${escapeHtml(ba.actionType || "")}"/>
                   <input type="hidden" name="expected_resource_target" value="${escapeHtml(ba.resourceTarget || "")}"/>
                   <input type="hidden" name="pr_head" value="${escapeHtml(ba.prHead || "")}"/>
                   <input type="hidden" name="diff_hash" value="${escapeHtml(ba.diffHash || "")}"/>
                   <input type="hidden" name="review_id" value="${escapeHtml(ba.reviewId || "")}"/>
                   <input type="hidden" name="expected_status" value="${escapeHtml(renderedStatus)}"/>`;
      const approve = i.actions?.approve
        ? `<form method="post" action="/approvals/bound" class="inline" data-approval-action="approve">
                   <input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>
                   <input type="hidden" name="approval_id" value="${escapeHtml(id)}"/>
                   <input type="hidden" name="decision" value="APPROVE"/>
                   ${bindFields}
                   <button class="primary" type="submit">Approve</button>
                 </form>`
        : "";
      const deny = i.actions?.deny
        ? `<form method="post" action="/approvals/bound" class="inline" data-approval-action="deny">
                   <input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>
                   <input type="hidden" name="approval_id" value="${escapeHtml(id)}"/>
                   <input type="hidden" name="decision" value="DENY"/>
                   ${bindFields}
                   <button type="submit">Deny</button>
                 </form>`
        : "";
      actionHtml = `<div class="btn-row">${approve}${deny}</div>`;
    } else if (i.discordGate && (i.actions?.approve || i.actions?.deny) && !i.stale) {
      const approve = i.actions?.approve
        ? `<form method="post" action="/approvals/discord-gate" class="inline" data-approval-action="approve">
                   <input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>
                   <input type="hidden" name="gate_id" value="${escapeHtml(i.id)}"/>
                   <input type="hidden" name="decision" value="APPROVE"/>
                   <button class="primary" type="submit">Approve</button>
                 </form>`
        : "";
      const deny = i.actions?.deny
        ? `<form method="post" action="/approvals/discord-gate" class="inline" data-approval-action="deny">
                   <input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>
                   <input type="hidden" name="gate_id" value="${escapeHtml(i.id)}"/>
                   <input type="hidden" name="decision" value="DENY"/>
                   <button type="submit">Deny</button>
                 </form>`
        : "";
      actionHtml = `<div class="btn-row">${approve}${deny}</div>`;
    } else if (i.actions?.approve && i.raw && !i.malformed) {
      actionHtml = `<form method="post" action="/approvals/approve" class="inline" data-approval-action="approve">
                   <input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>
                   <input type="hidden" name="stage_id" value="${escapeHtml(i.raw.stageId || "")}"/>
                   <input type="hidden" name="approval_id" value="${escapeHtml(i.raw.approvalId || "")}"/>
                   <input type="hidden" name="task_id" value="${escapeHtml(i.raw.taskId || "")}"/>
                   <button class="primary" type="submit">Approve (bound only)</button>
                 </form>`;
    } else if (i.malformed) {
      actionHtml = `<span class="note">This record is broken, so it cannot be approved.</span>`;
    } else if (i.stale) {
      actionHtml = `<span class="note">Out of date, so it cannot be approved. Rick makes a fresh one if the work still matters.</span>`;
    } else if (/APPROVED|DENIED|CONSUMED/i.test(String(i.status || ""))) {
      actionHtml = `<span class="note">Already decided (${escapeHtml(plainCode(i.status))}). Nothing more to do.</span>`;
    } else if (i.actions?.approve) {
      actionHtml = `<span class="note">Some details are missing, so it cannot be approved here.</span>`;
    } else {
      actionHtml = `<span class="note">For your information. Nothing to approve.</span>`;
    }
    const status = String(i.status || "UNKNOWN").toUpperCase();
    const statusKind =
      status === "APPROVED" || status === "CONSUMED"
        ? ""
        : status === "DENIED" || status === "MALFORMED" || i.stale
          ? "bad"
          : /WAIT|PENDING|PARKED|VALID/i.test(status)
            ? "warn"
            : "";
    const urgencyKind =
      i.urgency === "HIGH" ? "bad" : i.urgency === "MEDIUM" ? "warn" : "neutral";
    const stateLabel = i.malformed
      ? "MALFORMED"
      : i.stale && !/STALE|EXPIRED|REAPPROVAL/i.test(status)
        ? "STALE"
        : status;
    // The plain-English card leads. Everything technical stays under "Details".
    const pc = i.plainCard;
    const plainBlock = pc ? plainCardHtml(pc, escapeHtml, i.header) : "";
    return `<article class="dash-card" id="${escapeHtml(i.id)}" data-approval-state="${escapeHtml(stateLabel)}" data-actionable="${actionableBound || (i.actions?.approve && i.raw) ? "yes" : "no"}" data-attention-kind="${i.boundApproval || i.raw ? "approval" : "informational"}">
        <h2>${i.header ? `${escapeHtml(i.header)}${pc ? "" : ` · ${escapeHtml(plainText(i.what || ""))}`}` : escapeHtml(plainText(i.what || "Needs a look"))}</h2>
        <p><span class="badge ${statusKind}">${escapeHtml(plainCode(stateLabel))}</span>
           <span class="badge ${urgencyKind === "bad" ? "bad" : urgencyKind === "warn" ? "warn" : ""}">${escapeHtml(plainCode(i.urgency || "LOW"))}</span>
           ${i.actionable === false && !i.malformed && !i.stale && !/APPROVED|DENIED|CONSUMED/i.test(status) ? `<span class="badge">Review only</span>` : ""}</p>
        ${plainBlock}
        ${i.plainCard ? '<details class="tech-details"><summary>Details (for the technically curious)</summary>' : ""}
        ${kvTable([
          ["Reference", i.evidenceId || i.id || "—"],
          ["Kind", plainCode(i.actionType)],
          ["What", plainText(i.what || "—")],
          ["Why", plainText(i.why || "—")],
          ["Asked by", plainText(i.requestedBy || "—")],
          ["Created", i.createdAt || "—"],
          ["Decided", i.decidedAt || "—"],
          ["Decision", i.decision || "—"],
          ["Applies to", plainText(i.boundTarget || i.boundTo || "—")],
          ["Exactly what you approve", plainText(i.whatRickWants || i.what || "—")],
          ["State", plainCode(stateLabel)],
          ["Level", plainCode(i.authorityClass || i.risk)],
          ["How soon", plainCode(i.urgency)],
          ["Project", i.project || "—"],
          ["Task", i.task || "—"],
          ["If you approve", plainText(i.willHappen || "—")],
          ["Will not happen", plainText(i.willNotHappen || "—")],
          ["Costs money?", yesNo(i.costsMoney)],
          ["Publishes something?", yesNo(i.publishes)],
          ["Changes security?", yesNo(i.changesSecurity)],
          ["Out of date?", yesNo(i.stale)],
          ["Can be undone?", yesNo(i.reversible)],
          ["Blocked by", plainText(i.blocker || "—")],
          ["Code version (technical)", i.prHead || i.boundApproval?.prHead || "—"],
          ["Change fingerprint (technical)", i.diffHash || i.boundApproval?.diffHash || "—"],
          ["Review reference (technical)", i.reviewId || i.boundApproval?.reviewId || "—"],
          ...(i.changedFiles && i.changedFiles.length ? [["Files touched", i.changedFiles.join(", ")]] : []),
        ])}
        ${i.plainCard ? "</details>" : ""}
        <p class="card-actions"><a href="${escapeHtml(i.actions?.reviewDetails || "/approvals")}">Full details</a></p>
        ${actionHtml}
      </article>`;
  }

  const isPendingView = view.isPendingView;
  const history = opts.history === true;
  const olderItems = (view.items || []).filter((i) => !isActualPendingApproval(i));
  const HISTORY_SHOWN = 50;
  let cardsHtml = "";
  if (isPendingView && !history) {
    // Default: only what is waiting for Michael, plain cards first. Everything else is under History.
    const pendingCards = (view.pendingApprovals || []).map(renderApprovalCard).join("");
    // A gate file that cannot be read is said here in plain words, never skipped in silence (a broken file could hide a real approval).
    const unreadable = listUnreadableGateFiles();
    const unreadableHtml = unreadable.length
      ? `<p class="note warn" data-unreadable-gates="${unreadable.length}">${unreadable.length === 1 ? "One approval file" : `${unreadable.length} approval files`} on this PC could not be read (${escapeHtml(unreadable.join(", "))}). ${unreadable.length === 1 ? "It is" : "They are"} not shown above. Rick's doctor rewrites a gate it owns on its next pass; if this line stays, a person should look at the file.</p>`
      : "";
    cardsHtml = `
  <section class="dash-card" data-pending-approvals-section="1">
    <h2>Waiting for you</h2>
    ${
      view.pendingApprovals?.length
        ? `<div class="dash-grid dash-grid-1">${pendingCards}</div>`
        : emptyState("Nothing is waiting for you right now.")
    }
    ${unreadableHtml}
  </section>
  ${olderItems.length ? `<p class="note" data-history-hint="1">${olderItems.length} older or finished item${olderItems.length === 1 ? " is" : "s are"} hidden. <a href="/approvals?view=history">Open History</a>.</p>` : ""}`;
  } else if (isPendingView && history) {
    const shown = olderItems.slice(0, HISTORY_SHOWN);
    cardsHtml = `
  <section class="dash-card" data-other-attention-section="1">
    <h2>History</h2>
    <p class="lede">Finished, out-of-date and for-your-information items. Nothing here needs a decision.${olderItems.length > HISTORY_SHOWN ? ` Showing the newest ${HISTORY_SHOWN} of ${olderItems.length}.` : ""}</p>
    ${shown.length ? `<div class="dash-grid dash-grid-1">${shown.map(renderApprovalCard).join("")}</div>` : emptyState("Nothing in History yet.")}
  </section>`;
  } else {
    const items = view.items;
    cardsHtml = items.length
      ? `<div class="dash-grid dash-grid-1">${items.map(renderApprovalCard).join("")}</div>`
      : emptyState("Nothing in this list.");
  }

  const items = view.items;
  const projectVal = escapeHtml(String(filter.project || ""));
  const statusVal = escapeHtml(String(filter.status || ""));
  const authVal = escapeHtml(String(filter.authorityClass || ""));
  const actionVal = escapeHtml(String(filter.actionType || ""));
  const statusU = String(filter.status || "").toUpperCase();

  // Mass-authority controls must never render (walls).
  void BATCH_APPROVALS_APPROVE_ALL_ENABLED;

  return `<div class="page-shell" data-batch-approvals-view="1" data-approve-all="no" data-pending-count="${view.pendingCount}">
  ${flash}
  ${sourceBanner}
  <header class="page-hero">
    <h1>Approvals</h1>
    <p class="lede">Changes Rick built that are waiting for your yes or no. Approving covers only the one change on the card; nothing else runs. Older and finished items are under History.</p>
  </header>
  <nav class="task-tabs" aria-label="Approval tabs">
    <a href="/approvals" class="${!filter.status && !history ? "active" : ""}">Waiting for you</a>
    <a href="/approvals?status=APPROVED" class="${statusU === "APPROVED" ? "active" : ""}">Approved</a>
    <a href="/approvals?status=REJECTED" class="${statusU === "REJECTED" || statusU === "DENIED" ? "active" : ""}">Denied</a>
    <a href="/approvals?status=CONSUMED" class="${statusU === "CONSUMED" ? "active" : ""}">Landed</a>
    <a href="/approvals?view=history" class="${history ? "active" : ""}">History</a>
  </nav>
  <div class="kpi-strip kpi-strip-2">
    <article class="kpi-card">
      <div class="label">Waiting for you</div>
      <div class="n">${view.pendingCount}</div>
    </article>
    <article class="kpi-card">
      <div class="label">In History</div>
      <div class="n">${olderItems.length}</div>
    </article>
  </div>
  <details class="dash-card">
    <summary>Filter (optional)</summary>
    <form method="get" action="/approvals" class="form inline" data-approvals-filter="1">
      <label>Project <input name="project" value="${projectVal}" maxlength="80"/></label>
      <label>State <input name="status" value="${statusVal}" maxlength="40" placeholder="for example APPROVED"/></label>
      <label>Level <input name="authority_class" value="${authVal}" maxlength="60"/></label>
      <label>Kind <input name="action_type" value="${actionVal}" maxlength="60"/></label>
      <button type="submit">Apply</button>
      <a class="btn" href="/approvals">Clear</a>
    </form>
  </details>
  ${cardsHtml}
  ${approvalSecurityAuditSectionHtml()}
</div>`;
}

/**
 * Stage E reports page — Today's / This Month / Project / Goal.
 */
export function reportsPageHtml(opts = {}) {
  const csrf = opts.csrf || "";
  const flash = opts.flash
    ? `<div class="banner">${escapeHtml(opts.flash)}</div>`
    : "";
  const rawPeriod = String(opts.period || "TODAY").toUpperCase();
  const period = REPORT_PERIODS.includes(rawPeriod)
    ? rawPeriod
    : rawPeriod === "MONTH"
      ? "THIS_MONTH"
      : "TODAY";
  const reportType = String(opts.type || opts.reportType || "EXECUTIVE").toUpperCase();
  const projectKey = opts.projectKey || opts.project || "";
  const goalId = opts.goalId || "";

  let title = "Business Report";
  let bodyHtml = "";
  try {
    if (reportType === "PROJECT" && projectKey) {
      title = `Project Report · ${projectKey}`;
      const r = buildProjectPerformanceReport(projectKey, period);
      if (r.insufficientData || r.status === "NO_DATA") {
        bodyHtml = emptyState(r.message || "NO DATA / INSUFFICIENT_DATA");
      } else {
        bodyHtml = kvTable([
          ["Project", r.project],
          ["Period", r.period],
          ["Settled", r.settledRevenue == null ? "NO DATA" : String(r.settledRevenue)],
          ["Pending", r.pending == null ? "NO DATA" : String(r.pending)],
          ["Estimated", r.estimated == null ? "NO DATA" : String(r.estimated)],
          ["Expenses", r.expenses == null ? "NO DATA" : String(r.expenses)],
          ["Net", r.net == null ? "NO DATA" : String(r.net)],
          ["Tasks working", String(r.tasksWorking ?? 0)],
          ["Tasks blocked", String(r.tasksBlocked ?? 0)],
          ["Goal pace", r.goalPace?.paceStatus || "—"],
          ["Next allowed", (r.nextAllowedWork || []).map((a) => a.title || a).join("; ") || "—"],
        ]);
      }
    } else if (reportType === "GOAL") {
      title = "Goal Report";
      const r = buildGoalPerformanceReport(goalId || undefined);
      bodyHtml = (r.goals || []).length
        ? `<div class="list">${r.goals
            .map(
              (g) => `<div class="item">
            <strong>${escapeHtml(g.goalName)}</strong>
            <p class="note">Target ${escapeHtml(String(g.TARGET))} · Settled ${escapeHtml(String(g.SETTLED_ACTUAL))} · Pace ${escapeHtml(g.PACE_STATUS)}</p>
            <p class="note">Required/day ${escapeHtml(String(g.REQUIRED_PACE))} · Actual/day ${escapeHtml(String(g.ACTUAL_PACE))} · Days left ${escapeHtml(String(g.DAYS_REMAINING))}</p>
          </div>`,
            )
            .join("")}</div>`
        : emptyState("No active goals.");
    } else if (reportType === "COMPARISON") {
      title = "Project Comparison";
      const r = buildProjectComparison(period);
      if (r.status === "INSUFFICIENT_DATA") {
        bodyHtml = `<p class="empty-state">INSUFFICIENT_DATA</p><p class="note">${escapeHtml(r.reason || "")}</p>`;
      } else {
        bodyHtml = `<table class="kv"><thead><tr><th>Project</th><th>Settled</th><th>Net</th><th>Throughput</th><th>Blocked</th></tr></thead><tbody>${(
          r.rows || []
        )
          .map(
            (row) => `<tr>
            <td>${escapeHtml(row.project)}</td>
            <td>${escapeHtml(String(row.settledRevenue))}</td>
            <td>${escapeHtml(String(row.netProfit ?? "—"))}</td>
            <td>${escapeHtml(String(row.taskThroughput ?? "—"))}</td>
            <td>${escapeHtml(String(row.blockedWork ?? "—"))}</td>
          </tr>`,
          )
          .join("")}</tbody></table>
          <p class="note">${escapeHtml(r.note || "")}</p>`;
      }
    } else {
      title = period === "TODAY" ? "Today's Report" : `Executive Report · ${period}`;
      const r = buildExecutiveReport(period);
      bodyHtml = kvTable([
        ["Period", `${r.period} (${r.bounds.start} → ${r.bounds.end})`],
        ["Settled", r.actualSettledMoney == null ? "NO DATA" : String(r.actualSettledMoney)],
        ["Pending", r.pending == null ? "NO DATA" : String(r.pending)],
        ["Estimated", r.estimated == null ? "NO DATA" : String(r.estimated)],
        ["Expenses", r.knownExpenses == null ? "NO DATA" : String(r.knownExpenses)],
        ["Net", r.netProfit == null ? "NO DATA" : String(r.netProfit)],
        [
          "Goals on pace",
          (r.goalsOnPace || []).map((g) => `${g.goalName}:${g.paceStatus}`).join("; ") || "—",
        ],
        [
          "Needs Michael",
          (r.needsMichael || []).map((n) => n.title).join("; ") || "none",
        ],
        [
          "Rick working on",
          (r.rickWorkingOn || []).map((t) => t.title).join("; ") || "none",
        ],
        [
          "Next allowed",
          (r.nextAllowedActions || []).map((t) => t.title).join("; ") || "none",
        ],
        [
          "Providers",
          (r.providerHealth || []).map((h) => `${h.providerId}:${h.health}`).join("; ") || "—",
        ],
      ]);
    }
  } catch (e) {
    bodyHtml = `<p class="warn">${escapeHtml(String(e.message || e))}</p>`;
  }

  let snapshots = [];
  try {
    if (getSchemaVersion() >= 7) snapshots = listReportSnapshots(null, 10);
  } catch {
    snapshots = [];
  }
  const snapList = snapshots.length
    ? snapshots
        .map(
          (s) =>
            `<div class="item"><strong>${escapeHtml(s.REPORT_TYPE)}</strong> · ${escapeHtml(s.PERIOD)} · ${escapeHtml(s.CREATED_AT)} <span class="note">${escapeHtml(s.snapshotId)}</span></div>`,
        )
        .join("")
    : emptyState("No report snapshots yet (evidence only — never overrides live canon).");

  const periodOpts = REPORT_PERIODS.filter((p) => p !== "CUSTOM")
    .map(
      (p) =>
        `<option value="${p}"${p === period ? " selected" : ""}>${p.replace(/_/g, " ")}</option>`,
    )
    .join("");

  return `<div class="page-shell">
  ${flash}
  <header class="page-hero">
    <h1>${escapeHtml(title)}</h1>
    <p class="lede">Derived from Control Center canon only. No fake financial data. Snapshots are evidence — they do not override live data.</p>
  </header>
  ${businessSubnav("/reports")}
  <section class="dash-card">
    <h2>Choose report</h2>
    <form method="get" action="/reports" class="form inline">
      <label>Period <select name="period">${periodOpts}</select></label>
      <label>Type
        <select name="type">
          <option value="EXECUTIVE"${reportType === "EXECUTIVE" ? " selected" : ""}>Executive</option>
          <option value="GOAL"${reportType === "GOAL" ? " selected" : ""}>Goal</option>
          <option value="PROJECT"${reportType === "PROJECT" ? " selected" : ""}>Project</option>
          <option value="COMPARISON"${reportType === "COMPARISON" ? " selected" : ""}>Comparison</option>
        </select>
      </label>
      <label>Project key <input name="project" value="${escapeHtml(projectKey)}" maxlength="80" placeholder="for PROJECT type"/></label>
      <label>Goal id <input name="goal_id" value="${escapeHtml(goalId)}" maxlength="80" placeholder="optional"/></label>
      <button type="submit">View</button>
    </form>
    <p class="card-actions">
      <a href="/reports?period=TODAY">Today's Report</a> ·
      <a href="/reports?period=THIS_MONTH">This Month</a> ·
      <a href="/reports?period=THIS_MONTH&type=GOAL">Goals</a> ·
      <a href="/reports?period=THIS_MONTH&type=COMPARISON">Compare projects</a>
    </p>
  </section>
  <section class="dash-card">
    <h2>Live report</h2>
    ${bodyHtml}
  </section>
  <section class="dash-card">
    <h2>Save snapshot</h2>
    <form method="post" action="/reports/snapshot" class="form">
      <input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>
      <input type="hidden" name="report_type" value="${escapeHtml(reportType === "COMPARISON" ? "COMPARISON" : reportType === "GOAL" ? "GOAL" : reportType === "PROJECT" ? "PROJECT" : "EXECUTIVE")}"/>
      <input type="hidden" name="period" value="${escapeHtml(period)}"/>
      <input type="hidden" name="project_key" value="${escapeHtml(projectKey)}"/>
      <input type="hidden" name="goal_id" value="${escapeHtml(goalId)}"/>
      <button class="primary" type="submit">Create report snapshot</button>
    </form>
    <p class="note">Snapshot is historical evidence only (REPORT_SNAPSHOT_OVERRIDES_LIVE_CANON = NO).</p>
  </section>
  <section class="dash-card"><h2>Recent snapshots</h2><div class="list">${snapList}</div></section>
  <p class="card-actions"><a href="/export?kind=executive_report&format=json">Export executive JSON</a> · <a href="/income">Income</a> · <a href="/">Home</a></p>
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
          const pct =
            p.progress?.progressPct != null
              ? Math.max(0, Math.min(100, Number(p.progress.progressPct) || 0))
              : null;
          const next =
            (p.nextRecommendedActions && p.nextRecommendedActions[0]) ||
            p.currentFocus ||
            "—";
          return `<article class="dash-card agent-card">
        <h3><a href="${href}">${escapeHtml(p.projectName)}</a></h3>
        <p class="role">${escapeHtml(p.projectType || "project")}</p>
        <p><span class="badge ${p.status === "ACTIVE" ? "ok" : p.status === "BLOCKED" ? "bad" : ""}">${escapeHtml(p.status)}</span></p>
        ${
          pct != null
            ? `<p class="card-line"><span>Progress</span><strong>${pct}%</strong></p>
               <progress class="bar" max="100" value="${pct}">${pct}%</progress>`
            : `<p class="note">Progress: NO DATA</p>`
        }
        <p class="note">Next: ${escapeHtml(String(next))}</p>
        <p class="card-line"><span>Settled</span><strong>${escapeHtml(String(p.settledRevenue ?? "—"))}</strong></p>
        <p class="card-line"><span>Pending</span><strong>${escapeHtml(String(p.pendingRevenue ?? "—"))}</strong></p>
        <p class="card-actions"><a href="${href}">Open project</a></p>
      </article>`;
        })
        .join("")
    : emptyState("No project views yet.");

  return `<div class="page-shell">
  ${flash}
  <header class="page-hero">
    <h1>Projects</h1>
    <p class="lede">Real project overview · overall ${escapeHtml(overallIncome?.label || "NOT CONNECTED · NO DATA")}</p>
  </header>
  <div class="agent-grid">${cards}</div>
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
  const key =
    typeof keyOrId === "object" && keyOrId
      ? keyOrId.projectKey || keyOrId.key || keyOrId.projectId || ""
      : keyOrId;
  const p = getProjectOverview(key);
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

  const reportHref = `/reports?period=THIS_MONTH&type=PROJECT&project=${encodeURIComponent(p.projectKey || key || "")}`;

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
      <p class="card-actions"><a href="${reportHref}">Project report</a></p>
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
  <p class="card-actions"><a href="/projects">All projects</a> · <a href="${reportHref}">Project report</a> · <a href="/tasks">Tasks</a> · <a href="/income">Income</a></p>
</div>`;
}

const OPPORTUNITY_FILTERS = [
  "ALL",
  "NEW",
  "RESEARCHING",
  "VALIDATION_READY",
  "PROMISING",
  "NEEDS_HUMAN",
  "PARKED",
];

export function opportunitiesPageHtml(opts = {}) {
  const flash = opts.flash
    ? `<div class="banner">${escapeHtml(opts.flash)}</div>`
    : "";
  const csrf = opts.csrf || "";
  const filter = String(opts.filter || "ALL").toUpperCase();
  const rows = listOpportunities(filter === "PARKED" ? "PARKED" : filter);
  const registry = buildResearchSourceRegistry();
  const live = liveResearchStatus();
  const receipts = listScanReceipts(5);
  const weeklyEnabled = isIncomeOpportunityWeeklyEnabled();
  const weeklyProposal = getLatestWeeklyProposal();
  const weeklyRows = listWeeklyScoutOpportunities();

  const filterLinks = OPPORTUNITY_FILTERS.map((f) => {
    const label = f.replace(/_/g, " ");
    const active = filter === f ? " badge ok" : " badge";
    return `<a class="${active.trim()}" href="/opportunities?filter=${encodeURIComponent(f)}">${escapeHtml(label)}</a>`;
  }).join(" ");

  const weeklyRankedHtml = weeklyRows.length
    ? weeklyRows
        .map((r, idx) => {
          const href = `/opportunities/${encodeURIComponent(r.id)}`;
          const rank = idx + 1;
          const dims = dimensionsPanelHtml(r.dimensions);
          const approveForm =
            r.proposed && !r.approved
              ? `<form method="post" action="/opportunities/weekly-approve" class="form inline-form">
      <input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>
      <input type="hidden" name="opportunity_id" value="${escapeHtml(r.id)}"/>
      <label>Budget USD <input name="budget_usd" type="number" min="0" step="1" value="25"/></label>
      <label>Check date <input name="check_on" type="date" value="${escapeHtml(r.suggestedCheckOn || "")}"/></label>
      <button class="primary" type="submit">Approve as experiment (one item)</button>
    </form>`
              : r.approved
                ? `<span class="badge ok">Experiment approved</span>`
                : "";
          return `<article class="item">
        <p><strong>#${rank}</strong> <a href="${href}">${escapeHtml(r.title)}</a>
          <span class="badge">composite ${escapeHtml(String(r.compositeScore))}</span>
          <span class="badge">HEURISTIC</span>
          ${r.proposed ? `<span class="badge warn">Top-3 proposal</span>` : ""}
        </p>
        <div class="score-dims">${dims}</div>
        <p class="note">${escapeHtml(r.id)} · ${escapeHtml(INCOME_OPPORTUNITY_OWNER_AGENT)} · week ${escapeHtml(r.weekId || "—")}</p>
        ${approveForm}
      </article>`;
        })
        .join("")
    : emptyState(
        "No weekly scout pool yet. Run the weekly scan (requires INCOME_OPPORTUNITY_WEEKLY_ENABLED=1 or force from this page).",
      );

  const proposalHtml = weeklyProposal
    ? `<div class="item"><strong>Proposal ${escapeHtml(weeklyProposal.proposalId)}</strong> · week ${escapeHtml(weeklyProposal.weekId)}
      <p class="note">Status ${escapeHtml(weeklyProposal.status)} · owner ${escapeHtml(weeklyProposal.ownerAgent)} · ${escapeHtml(weeklyProposal.note || "")}</p>
      <ol>${(weeklyProposal.titles || [])
        .map(
          (t, i) =>
            `<li>${escapeHtml(t)} <span class="note">(score ${escapeHtml(String(weeklyProposal.compositeScores?.[i] ?? "—"))})</span></li>`,
        )
        .join("")}</ol></div>`
    : emptyState("No weekly top-3 proposal recorded yet.");

  const listHtml = rows.length
    ? rows
        .map((r) => {
          const href = `/opportunities/${encodeURIComponent(r.id)}`;
          return `<article class="item">
        <p><a href="${href}"><strong>${escapeHtml(r.title)}</strong></a>
          <span class="badge">${escapeHtml(r.disposition)}</span>
          <span class="badge">${escapeHtml(r.scoreBasis)}</span>
          <span class="badge">${escapeHtml(r.confidence)}</span>
          ${r.weeklyScout ? `<span class="badge">${escapeHtml(INCOME_OPPORTUNITY_OWNER_AGENT)}</span>` : ""}
        </p>
        <p class="note">${escapeHtml(r.id)} · lane ${escapeHtml(r.lane)} · stage ${escapeHtml(r.stage)} · score ${r.score ?? "—"} · next ${escapeHtml(r.nextAllowedAction)}${r.heuristic ? " · HEURISTIC" : ""}</p>
        <p class="card-actions"><a href="${href}">Open detail</a></p>
      </article>`;
        })
        .join("")
    : emptyState(
        filter === "ALL"
          ? "No opportunities yet. Add one above or run a scan — scan results are labeled HEURISTIC when live research is unavailable."
          : `No opportunities match filter ${filter}.`,
      );

  const registryHtml = registry
    .map(
      (s) =>
        `<tr><th>${escapeHtml(s.SOURCE_NAME)}</th><td><span class="badge">${escapeHtml(s.LIVE_OR_FIXTURE)}</span> · ${s.CONFIGURED ? "configured" : "not configured"} · ${escapeHtml(s.FRESHNESS || "—")}${s.LAST_ERROR ? ` · ${escapeHtml(s.LAST_ERROR)}` : ""}</td></tr>`,
    )
    .join("");

  const receiptHtml = receipts.length
    ? receipts
        .map(
          (r) =>
            `<div class="item"><strong>${escapeHtml(r.SCAN_ID)}</strong> · new ${r.OPPORTUNITIES_NEW} · updated ${r.OPPORTUNITIES_UPDATED} · dup ${r.DUPLICATES_SUPPRESSED} · ${r.HEURISTIC_ONLY ? "HEURISTIC_ONLY" : "MIXED"} <span class="note">${escapeHtml(r.FINISHED_AT || "")}</span></div>`,
        )
        .join("")
    : emptyState("No scan receipts yet.");

  return `<div class="page-shell">
  ${flash}
  <header class="page-hero">
    <h1>Opportunities</h1>
    <p class="lede">Phase 9 Opportunity Engine · weekly scout owner ${escapeHtml(INCOME_OPPORTUNITY_OWNER_AGENT)} · weekly scan ${weeklyEnabled ? "ENABLED" : "OFF (set INCOME_OPPORTUNITY_WEEKLY_ENABLED=1)"} · discovery does not grant spend/publish · launches whole pool ${INCOME_OPPORTUNITY_LAUNCHES_WHOLE_POOL ? "YES" : "NO"} · live research ${escapeHtml(live)} · HEURISTIC_ONLY_SCAN_LABELED_HEURISTIC=${HEURISTIC_ONLY_SCAN_LABELED_HEURISTIC ? "YES" : "NO"} · LIVE_SPEND=${LIVE_SPEND_EXECUTION ? "YES" : "NO"} · LIVE_PUBLISH=${LIVE_PUBLISH_EXECUTION ? "YES" : "NO"} · discovery authority ${OPPORTUNITY_DISCOVERY_GRANTS_EXECUTION_AUTHORITY ? "YES" : "NO"}</p>
  </header>
  ${businessSubnav("/opportunities")}
  <section class="dash-card">
    <h2>Weekly scout (agent_scout)</h2>
    <p class="note">Ranked heuristic pool · top 3 proposed to Michael each scan · approve one at a time to create an income experiment with budget and check date. INCOME_OPPORTUNITY_DISCOVERY_GRANTS_EXECUTION=${INCOME_OPPORTUNITY_DISCOVERY_GRANTS_EXECUTION ? "YES" : "NO"}.</p>
    <form method="post" action="/opportunities/weekly-scan" class="form inline-form">
      <input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>
      <label class="checkbox"><input type="checkbox" name="force" value="1"/> Force scan (ignore same-week guard)</label>
      <button class="primary" type="submit">Run weekly scout scan</button>
    </form>
    <h3>This week&apos;s top-3 proposal</h3>
    <div class="list">${proposalHtml}</div>
    <h3>Ranked pool</h3>
    <div class="list">${weeklyRankedHtml}</div>
  </section>
  <section class="dash-card">
    <h2>Add Opportunity</h2>
    <p class="note">Saved for later analysis. Does not research, spend, publish, or start agents.</p>
    <form method="post" action="/opportunities/intake" class="form">
      <input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>
      <label>Description <textarea name="description" required maxlength="2000" rows="4" placeholder="e.g. Build a YouTube channel around local AI builds"></textarea></label>
      <label>Title <input name="title" maxlength="120" placeholder="optional short title"/></label>
      <label>Source <input name="source" maxlength="120" placeholder="optional source"/></label>
      <label>Notes <textarea name="notes" maxlength="2000" rows="2" placeholder="optional notes"></textarea></label>
      <label>Category / lane <input name="category" maxlength="80" placeholder="optional (books, video, apps, …)"/></label>
      <label>Priority
        <select name="priority">
          <option value="normal" selected>normal</option>
          <option value="low">low</option>
          <option value="high">high</option>
        </select>
      </label>
      <button class="primary" type="submit">Add to queue</button>
    </form>
    <p class="note">OPPORTUNITY_INTAKE_GRANTS_EXECUTION_AUTHORITY=NO · data creation only</p>
  </section>
  <section class="dash-card">
    <h2>Filter</h2>
    <p class="card-actions">${filterLinks}</p>
  </section>
  <section class="dash-card">
    <h2>Research sources</h2>
    <p class="note">Honesty registry — LIVE vs FIXTURE/HEURISTIC. Fixture/heuristic evidence is never presented as live market proof.</p>
    <table class="kv"><tbody>${registryHtml}</tbody></table>
  </section>
  <section class="dash-card">
    <h2>Run opportunity scan</h2>
    <form method="post" action="/opportunities/scan" class="form">
      <input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>
      <label>Seed question <input name="seed_question" required maxlength="400" placeholder="e.g. passive income niche for writers"/></label>
      <label>Lane <input name="lane" maxlength="80" placeholder="optional lane"/></label>
      <button class="primary" type="submit">Scan (read-only / heuristic)</button>
    </form>
    <p class="note">Does not spend, publish, or create a business. Duplicate / rejected seeds are suppressed without new evidence.</p>
  </section>
  <section class="dash-card">
    <h2>Results · ${escapeHtml(filter.replace(/_/g, " "))}</h2>
    <div class="list">${listHtml}</div>
  </section>
  <section class="dash-card"><h2>Recent scans</h2><div class="list">${receiptHtml}</div></section>
  <p class="card-actions"><a href="/">Home</a> · <a href="/projects">Projects</a> · <a href="/tasks">Tasks</a></p>
</div>`;
}

export function opportunityDetailPageHtml(id, opts = {}) {
  const flash = opts.flash
    ? `<div class="banner">${escapeHtml(opts.flash)}</div>`
    : "";
  const csrf = opts.csrf || "";
  const d = getOpportunityDetail(id);
  if (!d) {
    return `<div class="page-shell">
  <header class="page-hero"><h1>Opportunity</h1></header>
  ${emptyState("Opportunity not found.")}
  <p class="card-actions"><a href="/opportunities">Back to Opportunities</a></p>
</div>`;
  }

  const evidenceHtml = (d.evidence || []).length
    ? d.evidence
        .map(
          (e) =>
            `<div class="item"><span class="badge">${escapeHtml(e.class)}</span> ${escapeHtml(e.claim)} <span class="note">${escapeHtml(e.source)} · ${escapeHtml(e.freshness)}</span></div>`,
        )
        .join("")
    : emptyState("No evidence rows.");

  const components = d.scoreComponents
    ? kvTable([
        ["Demand", String(d.scoreComponents.demand ?? "—")],
        ["Competition", String(d.scoreComponents.competition ?? "—")],
        ["Cost to start", String(d.scoreComponents.costToStart ?? "—")],
        ["Repeatability", String(d.scoreComponents.repeatability ?? "—")],
        ["Long-term score", String(d.scoreComponents.longTermScore ?? "—")],
        ["Notes", (d.scoreComponents.notes || []).join("; ") || "—"],
      ])
    : emptyState("No score components yet (heuristic candidate only).");

  const validation = d.validationBrief
    ? kvTable([
        ["Hypothesis", d.validationBrief.hypothesis || "—"],
        ["Evidence quality", d.validationBrief.evidenceQuality || "—"],
        ["Smallest test", d.validationBrief.smallestTest || "—"],
        ["Authority required", d.validationBrief.authorityRequired || "—"],
        ["Next allowed", d.validationBrief.nextAllowedAction || "—"],
        ["Cost class", d.validationBrief.costClass || "—"],
      ])
    : emptyState("No validation brief yet.");

  const goal = d.goalFit
    ? kvTable([
        ["Has goal", d.goalFit.hasGoal ? "YES" : "NO"],
        ["Note", d.goalFit.note || "—"],
        ["Grants spend", d.goalFit.grantsSpend ? "YES" : "NO"],
        ["Grants publish", d.goalFit.grantsPublish ? "YES" : "NO"],
      ])
    : emptyState("Goal fit unavailable.");

  return `<div class="page-shell">
  ${flash}
  <header class="page-hero">
    <h1>${escapeHtml(d.title)}</h1>
    <p class="lede"><span class="badge">${escapeHtml(d.disposition)}</span> · ${escapeHtml(d.status)} · stage ${escapeHtml(d.stage)} · ${escapeHtml(d.id)}</p>
  </header>
  ${
    d.intake
      ? `<section class="dash-card">
    <h2>Intake</h2>
    ${kvTable([
      ["Mode", d.intake.mode || "—"],
      ["Title", d.intake.title || "—"],
      ["Source", d.intake.source || "—"],
      ["Notes", d.intake.notes || "—"],
      ["Priority", d.intake.priority || "—"],
      ["Category", d.intake.category || "—"],
      ["Submitted", d.intake.submittedAt || "—"],
      ["Submitted by", d.intake.submittedBy || "—"],
      ["Description (seed)", d.seedQuestion || "—"],
    ])}
    <p class="note">Intake is data only — OPPORTUNITY_INTAKE_GRANTS_EXECUTION_AUTHORITY=NO</p>
  </section>`
      : ""
  }
  <div class="dash-grid">
    <article class="dash-card">
      <h2>Summary</h2>
      ${kvTable([
        ["Lane", d.lane],
        ["Score", d.score == null ? "—" : String(d.score)],
        ["Score basis", d.scoreBasis],
        ["Confidence", d.confidence],
        ["Ranking band", d.rankingBand],
        ["Rationale", d.rationale],
        ["Next allowed", d.nextAllowedAction],
        ["Fingerprint", d.fingerprint],
        ["Created", d.createdAt || "—"],
        ["Updated", d.updatedAt || "—"],
      ])}
    </article>
    <article class="dash-card">
      <h2>Score components</h2>
      ${components}
      <p class="note">OPPORTUNITY_SCORE_IS_REVENUE_FORECAST = NO</p>
    </article>
    <article class="dash-card">
      <h2>Goal fit</h2>
      ${goal}
    </article>
  </div>
  <section class="dash-card"><h2>Evidence</h2><div class="list">${evidenceHtml}</div></section>
  <section class="dash-card">
    <h2>Assumptions / unknowns / risks</h2>
    <p class="note">Assumptions: ${escapeHtml((d.assumptions || []).join("; ") || "—")}</p>
    <p class="note">Unknowns: ${escapeHtml((d.unknowns || []).join("; ") || "—")}</p>
    <p class="note">Risks: ${escapeHtml((d.risks || []).map((r) => (typeof r === "string" ? r : JSON.stringify(r))).join("; ") || "—")}</p>
  </section>
  <section class="dash-card"><h2>Validation brief</h2>${validation}</section>
  <section class="dash-card">
    <h2>Convert to task</h2>
    <form method="post" action="/opportunities/task" class="form">
      <input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>
      <input type="hidden" name="opportunity_id" value="${escapeHtml(d.id)}"/>
      <button class="primary" type="submit">Create research task</button>
    </form>
    <p class="note">Uses canonical Tasks store. Does not grant spend/publish authority.</p>
  </section>
  <section class="dash-card">
    <h2>Disposition</h2>
    <form method="post" action="/opportunities/disposition" class="form inline">
      <input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>
      <input type="hidden" name="opportunity_id" value="${escapeHtml(d.id)}"/>
      <input type="hidden" name="disposition" value="PARKED"/>
      <button type="submit">Park</button>
    </form>
    <form method="post" action="/opportunities/disposition" class="form inline">
      <input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>
      <input type="hidden" name="opportunity_id" value="${escapeHtml(d.id)}"/>
      <input type="hidden" name="disposition" value="REJECTED"/>
      <button type="submit">Reject</button>
    </form>
    <p class="note">Rejected opportunities are not re-promoted on duplicate scan without new evidence.</p>
  </section>
  <p class="card-actions"><a href="/opportunities">Back to Opportunities</a> · <a href="/tasks">Tasks</a></p>
</div>`;
}

// re-export for callers that imported projects listing helper usage
export { listProjectsForTenant };
