/**
 * Rick Control Center — Stage 3 core + Stage A shell + Stage B usable day-to-day.
 * Development control surface only. No spend / publish / deploy / shell.
 * Multi-Agent Slice A STARTED (IN_PROGRESS). BOG CLOSED. Decision D NOT_AUTHORIZED.
 */
import http from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { loadEnvFile, appRoot } from "./lib/env.js";
import { send, redirect, readBody, clientIp } from "./lib/http.js";
import { escapeHtml } from "./lib/html.js";
import { applySecurityHeaders } from "./lib/security.js";
import { getDb, getDbInternal, runMigrations, insertSystemEvent, closeDb } from "./lib/db.js";
import {
  isConfigured,
  setupState,
  isBrowserAuthed,
  getCsrf,
  assertCsrf,
  tryLogin,
  completeSetup,
  clearSessionCookie,
  getSession,
  revokeSession,
  rejectClientRoleEscalation,
  rejectClientTenantForge,
  buildAuthenticatedIngressIdentity,
} from "./lib/auth.js";
import { phoneAccessAllowed } from "./lib/phone-access.js";
import { readKillSwitch, writeKillSwitch } from "./lib/kill-switch.js";
import { layout, emptyState, kvTable } from "./lib/layout.js";
import { readRuntimeIdentity } from "./lib/runtime-identity.js";
import { buildHealthIdentity } from "./lib/cc-code-match.js";
import {
  createTask,
  createProject,
} from "./lib/tasks.js";
import {
  createTaskCommand,
  advanceTaskCommand,
} from "./lib/task-command.js";
import { approveBound, loadPendingApprovalFile } from "./lib/approvals.js";
import { decideDiscordGate } from "./lib/discord-gate-inbox.js";
import { loadFacSnapshot } from "./lib/fac-orchestrator.js";
import { readKeepaliveStatus } from "./lib/control-center-keepalive-status.js";
import { readNightlyBackupStatus } from "./lib/nightly-backup-status.js";
import { readRebootRecoveryStatus } from "./lib/reboot-recovery.js";
import { healthFixPlan, runHealthFix } from "./lib/health-fix.js";
import { readCursorLoopStatus } from "./lib/cursor-loop-status.js";
import { readWorkerStatus, renderWorkerStatusHtml } from "./lib/worker-status.js";
import { writeAudit } from "./lib/audit.js";
import {
  listTasksForTenant,
  listProjectsForTenant,
  listTaskCommandsForTenant,
  requireTaskCommandForTenant,
  updateTaskStatusForTenant,
  listAuditForTenant,
  listReceiptsForTenant,
  listReceiptsForTenantFiltered,
  listSessionsForTenant,
  revokeSessionForTenant,
  revokeAllSessionsForTenant,
} from "./lib/c4-access.js";
import {
  bindCcRequestTenant,
  buildLoginTenantContext,
  sanitizeCcErrorMessage,
  isCcMultiTenantEnforced,
} from "./lib/c5-tenant-context.js";
import {
  loadDevelopmentSnapshot,
  loadLiveOpsPayload,
  loadNightShiftObservability,
  appendAuditAsk,
} from "./lib/dev-state.js";
import { SAFETY, stageFlagsForApprove } from "./lib/gates.js";
import {
  loadHumanGatePolicyView,
  renderHumanGatePolicyPageBody,
} from "./lib/human-gate-policy.js";
import {
  buildExternalOpsPlaceholderReport,
  buildPerimeterStatusView,
  renderPerimeterStatusSection,
} from "./lib/perimeter-status.js";
import {
  buildWorkerIsolationPlaceholderReport,
  buildWorkerIsolationStatusView,
  renderWorkerIsolationStatusSection,
} from "./lib/worker-isolation-status.js";
import {
  buildCloudLocalTransportPlaceholderReport,
  buildCloudLocalTransportStatusView,
  renderCloudLocalTransportStatusSection,
} from "./lib/cloud-local-transport-status.js";
import {
  buildMonitoringPlaceholderReport,
  buildMonitoringStatusView,
  renderMonitoringStatusSection,
} from "./lib/monitoring-status.js";
import {
  buildRecoveryPlaceholderReport,
  buildRecoveryStatusView,
  renderRecoveryStatusSection,
} from "./lib/recovery-status.js";
import {
  buildTenantIsolationPlaceholderReport,
  buildTenantIsolationStatusView,
  renderTenantIsolationStatusSection,
} from "./lib/tenant-isolation-status.js";
import {
  buildRuntimeSyncStatusView,
  renderRuntimeSyncStatusSection,
} from "./lib/runtime-sync-status.js";
import { renderModernHome } from "./lib/modern-home.js";
import { marketPageHtml } from "./lib/market-page.js";
import {
  chatWithRickPageHtml,
  tasksHubPageHtml,
  activityPageHtml,
  incomePageHtml,
  moneyGoalsPageHtml,
  budgetPageHtml,
  adsPageHtml,
  systemHubPageHtml,
  systemSyncPageHtml,
  multiAiLockedPageHtml,
  approvalsInboxPageHtml,
  projectsHubPageHtml,
  projectDetailPageHtml,
  reportsPageHtml,
  opportunitiesPageHtml,
  opportunityDetailPageHtml,
} from "./lib/stage-a-pages.js";
import {
  listEvidence,
  getEvidence,
  parseEvidenceFilters,
  SOURCE_TYPES,
} from "./lib/evidence-browser.js";
import {
  evidenceListPageHtml,
  evidenceDetailPageHtml,
} from "./lib/evidence-browser-pages.js";
import {
  multiAiPageHtml,
  multiAiAgentDetailHtml,
  multiAiRunDetailHtml,
  recordMultiAgentViewed,
} from "./lib/multi-agent.js";
import {
  sendRickChat,
  serializeChatMessage,
  chatActivityLabelForRoute,
} from "./lib/rick-chat.js";
import {
  getChatRequestById,
  getChatRequestByClientId,
  mintClientRequestId,
  reconcileStaleRunningChatRequests,
  serializeChatRequestStatus,
  validateClientRequestId,
  authorizeChatRequestObservation,
  tenantBindKeyFromOpts,
  mayWriteChatSendCompletionAudit,
  chatRequestStatusNotFoundBody,
  CHAT_REQUEST_BIND_CONFLICT,
  CHAT_STALE_THREAD,
  CHAT_ACTIVE_THREAD_CHANGED,
  CHAT_REQUEST_NOT_ACCEPTED_YET,
  CHAT_EXPECTED_THREAD_REQUIRED,
} from "./lib/chat-request-lifecycle.js";
import {
  runChatSessionOpenDiagnostics,
  CHAT_SESSION_OPEN_ROUTE_KIND,
} from "./lib/chat-session-open-diagnostics.js";
import { loadVaultSessionContext } from "./lib/vault-session-context.js";
import {
  performNewChat,
  listUserThreads,
  openUserThreadReadOnly,
  resolveActiveUserThread,
  ensureActiveUserThreadForPageLoad,
  resolveCallerTenantBindKey,
  chatTenantIsolationMode,
  observationStorageScopeForBind,
  CHAT_THREAD_WALLS,
  CHAT_THREAD_TENANT_MISMATCH,
  CHAT_THREAD_ARCHIVED_READONLY,
  CHAT_THREAD_OPS_PROTECTED,
  CHAT_THREAD_NOT_FOUND,
  CHAT_THREAD_NOT_USER,
  CHAT_IDENTITY_TYPE_INVALID,
} from "./lib/chat-threads.js";
import { createManagedTask, transitionTask } from "./lib/task-mgmt.js";
import { createManualIncomeEntry } from "./lib/income-providers.js";
import { syncProvider } from "./lib/provider-sync.js";
import { createMoneyGoal, setGoalStatus } from "./lib/money-goals.js";
import { recordApprovalDecision } from "./lib/bound-approvals.js";
import {
  recheckBoundApprovalForDecision,
  normalizeApprovalBindField,
} from "./lib/approvals-inbox.js";
import { exportAs } from "./lib/data-export.js";
import { createReportSnapshot } from "./lib/report-snapshots.js";
import {
  buildExecutiveReport,
  buildGoalPerformanceReport,
  buildProjectPerformanceReport,
} from "./lib/reporting-engine.js";
import {
  runOpportunityScan,
  createOpportunityIntake,
  createTaskFromOpportunity,
  setOpportunityDisposition,
} from "./lib/opportunity-engine.js";
import {
  projectIntakeWakeAndRequestDrain,
  armWakeConsumerAfterExclusiveListen,
  runWakeStartupRecovery,
} from "./lib/wake-intents.js";

loadEnvFile();
runMigrations();
reconcileStaleRunningChatRequests();
insertSystemEvent("BOOT", `schema ready setup=${setupState()}`);

const ROOT = appRoot();
const PUBLIC = path.join(ROOT, "public");
const PORT = Number(process.env.PORT || 8788);
const HOST = process.env.HOST || "127.0.0.1";

const MIME = {
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
};

function staticFile(urlPath) {
  const rel = urlPath.replace(/\?.*$/, "");
  const file = path.normalize(path.join(PUBLIC, rel === "/" ? "" : rel));
  if (!file.startsWith(PUBLIC)) return null;
  if (!existsSync(file) || !statSync(file).isFile()) return null;
  return file;
}

function page(req, res, title, body, flash = "") {
  const u = new URL(req.url, "http://local");
  const referenceOverlay =
    process.env.NODE_ENV !== "production" &&
    (u.searchParams.get("reference-overlay") === "1" ||
      u.searchParams.get("reference_overlay") === "1");
  send(
    res,
    200,
    layout({
      title,
      body,
      csrf: getCsrf(req),
      authed: isBrowserAuthed(req),
      flash,
      pathName: u.pathname,
      referenceOverlay,
    }),
  );
}

function requireAuth(req, res) {
  if (!isBrowserAuthed(req)) {
    redirect(res, "/login");
    return false;
  }
  // C2A: attach ephemeral authenticated ingress identity (not sealed context).
  req.rickC2aIngress = buildAuthenticatedIngressIdentity(req);
  // TI-C5: sealed tenant bind for CC visibility — never from body/query.
  const bound = bindCcRequestTenant(req);
  if (!bound.ok) {
    send(res, 403, `Tenant Isolation C5: ${bound.code}`);
    return false;
  }
  req.rickC5 = bound;
  return true;
}

function c5Opts(req) {
  return req.rickC5?.opts || { tenantId: null, binding: "LEGACY_UNBOUND", tenantContext: null };
}

function c5Context(req) {
  return req.rickC5?.context || null;
}

function c5AllowLegacy(req) {
  return req.rickC5?.allowLegacyUnbound === true;
}

function attachC5Api(req, res) {
  if (!isBrowserAuthed(req)) {
    send(res, 401, { ok: false, error: "auth_required" });
    return false;
  }
  const bound = bindCcRequestTenant(req);
  if (!bound.ok) {
    send(res, 403, { ok: false, error: "tenant_context_required", code: bound.code });
    return false;
  }
  req.rickC5 = bound;
  return true;
}

function csrfOrFail(req, res, body) {
  const escalate = rejectClientRoleEscalation(body || {});
  if (!escalate.ok) {
    send(res, 403, `Identity Boundary: ${escalate.reason}`);
    return false;
  }
  const tenantForge = rejectClientTenantForge(body || {});
  if (!tenantForge.ok) {
    send(res, 403, `Tenant Isolation C2A: ${tenantForge.reason}`);
    return false;
  }
  if (assertCsrf(req, body)) return true;
  send(res, 403, "CSRF rejected");
  return false;
}

/** JSON CSRF/identity gate for async chat API (same checks as form POST). */
function csrfOrFailJson(req, res, body) {
  const escalate = rejectClientRoleEscalation(body || {});
  if (!escalate.ok) {
    send(res, 403, {
      ok: false,
      error: `Identity Boundary: ${escalate.reason}`,
    });
    return false;
  }
  const tenantForge = rejectClientTenantForge(body || {});
  if (!tenantForge.ok) {
    send(res, 403, {
      ok: false,
      error: `Tenant Isolation C2A: ${tenantForge.reason}`,
    });
    return false;
  }
  if (assertCsrf(req, body)) return true;
  send(res, 403, { ok: false, error: "CSRF rejected" });
  return false;
}

function taskListHtml(tasks) {
  if (!tasks.length) return emptyState("No tasks in this view.");
  return `<div class="list">${tasks
    .map(
      (t) => `<article class="item">
        <div class="id">${escapeHtml(t.id)}</div>
        <strong>${escapeHtml(t.title)}</strong>
        <p class="note">${escapeHtml(t.status)}${t.project_id ? ` · ${escapeHtml(t.project_id)}` : ""}</p>
        ${t.notes ? `<p>${escapeHtml(t.notes)}</p>` : ""}
      </article>`,
    )
    .join("")}</div>`;
}

function taskCommandPage(req, res, flash = "") {
  const commands = listTaskCommandsForTenant(c5Opts(req));
  const list = commands.length
    ? `<div class="list">${commands
        .map((c) => {
          const attention = c.humanAttentionRequired
            ? `<p class="bad"><strong>HUMAN ATTENTION REQUIRED</strong> — ${escapeHtml(c.human_attention_reason || "sensitive")}</p>`
            : "";
          return `<article class="item" id="${escapeHtml(c.id)}">
            <div class="id">${escapeHtml(c.id)}</div>
            <strong>${escapeHtml(c.raw_text)}</strong>
            <p class="note">${escapeHtml(c.lifecycle)} · ${escapeHtml(c.sensitivity)} · step ${escapeHtml(c.current_step)}</p>
            <p class="note">Agents: ${escapeHtml((c.assignedAgents || []).join(", ") || "—")} · Model: ${escapeHtml(c.model_provider || "—")}/${escapeHtml(c.model_id || "—")}</p>
            <p class="note">Tests: ${escapeHtml(c.tests_status)} · OpenAI: ${escapeHtml(c.openai_review_state)} · Repair: ${escapeHtml(String(c.repair_cycle))}</p>
            <p class="note">Workers: ${escapeHtml((c.childWorkers || []).join(", ") || "—")}</p>
            ${attention}
            ${c.completion_result ? `<p>Result: ${escapeHtml(c.completion_result)}</p>` : ""}
            ${
              !c.humanAttentionRequired && c.lifecycle !== "complete" && c.lifecycle !== "blocked"
                ? `<form method="post" action="/tasks/command/advance" class="inline">
                    <input type="hidden" name="csrf" value="${escapeHtml(getCsrf(req))}"/>
                    <input type="hidden" name="command_id" value="${escapeHtml(c.id)}"/>
                    <button type="submit">Advance lifecycle</button>
                  </form>`
                : ""
            }
          </article>`;
        })
        .join("")}</div>`
    : emptyState("No task commands yet. Submit a normal-language development task.");

  page(
    req,
    res,
    "Task Command",
    `<h1>Task Command</h1>
     <p class="lede">Submit a normal-language development task. Rick interprets, plans, routes permanent agents, and shows live lifecycle. Sensitive work requires human attention — no shell, keys, spend, publish, or deploy.</p>
     <form method="post" action="/tasks/command" class="form">
       <input type="hidden" name="csrf" value="${escapeHtml(getCsrf(req))}"/>
       <label>Task
         <textarea name="raw_text" rows="4" required placeholder="e.g. Add a development-only status note to Control Center Home"></textarea>
       </label>
       <button class="primary" type="submit">Submit task</button>
     </form>
     <h2>Live execution</h2>
     ${list}
     <p class="note"><a href="/ops">Live Ops</a> remains available for controller/escalation detail.</p>`,
    flash,
  );
}

function homePage(req, res) {
  const opts = c5Opts(req);
  const inbox = listTasksForTenant({ ...opts, status: "inbox" }).length;
  const queued = listTasksForTenant({ ...opts, status: "queued" }).length;
  const active = listTasksForTenant({ ...opts, status: "active" }).length;
  const pending = loadPendingApprovalFile();
  const approvalsPending = pending ? 1 : 0;
  page(
    req,
    res,
    "Command Center",
    renderModernHome(
      { inbox, queued, active, waitingHuman: approvalsPending },
      { approvalsPending, csrf: getCsrf(req) },
    ),
  );
}

function chatPage(req, res, flash) {
  const tenantOpts = {
    tenantContext: c5Context(req),
    allowLegacyUnbound: c5AllowLegacy(req),
  };
  const bind = resolveCallerTenantBindKey(tenantOpts);
  // Always ensure an ACTIVE USER thread before SSR so data-active-thread-id
  // is never empty (client missing_thread_provenance until New Chat).
  const active = ensureActiveUserThreadForPageLoad(bind);
  const sessions = listUserThreads(bind);
  page(
    req,
    res,
    "Chat with Rick",
    chatWithRickPageHtml({
      csrf: getCsrf(req),
      flash,
      activeThreadId: active.thread_id,
      sessions,
      tenantIsolationMode: chatTenantIsolationMode(bind),
      observationStorageScope: observationStorageScopeForBind(bind),
    }),
  );
}

function tasksHubPage(req, res, flash) {
  const opts = c5Opts(req);
  const u = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  page(
    req,
    res,
    "Tasks",
    tasksHubPageHtml({
      csrf: getCsrf(req),
      flash,
      projects: listProjectsForTenant(opts),
      filter: u.searchParams.get("filter") || "all",
    }),
  );
}

function activityPage(req, res) {
  const u = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  page(
    req,
    res,
    "Rick Activity",
    activityPageHtml({
      filter: {
        projectId: u.searchParams.get("project") || undefined,
        taskId: u.searchParams.get("task") || undefined,
        kind: u.searchParams.get("kind") || undefined,
      },
    }),
  );
}

/** Roadmap #9 Slice-1 — GET-only Evidence Browser list. */
function evidenceListPage(req, res) {
  const u = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const raw = Object.fromEntries(u.searchParams.entries());
  const filters = parseEvidenceFilters(raw);
  const listResult = listEvidence(filters, c5Opts(req));
  page(req, res, "Evidence", evidenceListPageHtml({ listResult, filters }));
}

/** Roadmap #9 Slice-1 — GET-only Evidence Browser detail. */
function evidenceDetailPage(req, res, sourceType, id) {
  const detailResult = getEvidence(sourceType, id, c5Opts(req));
  const status = detailResult.notFound ? 404 : 200;
  const body = evidenceDetailPageHtml({
    detailResult,
    sourceType,
    id,
  });
  const layoutHtml = layout({
    title: "Evidence detail",
    body,
    csrf: getCsrf(req),
    authed: isBrowserAuthed(req),
    flash: "",
    pathName: `/evidence/${sourceType}/${id}`,
  });
  send(res, status, layoutHtml);
}

function incomePage(req, res, flash) {
  page(
    req,
    res,
    "Income",
    incomePageHtml({ csrf: getCsrf(req), flash }),
  );
}

function moneyGoalsPage(req, res, flash) {
  page(
    req,
    res,
    "Money Goals",
    moneyGoalsPageHtml({ csrf: getCsrf(req), flash }),
  );
}

function budgetPage(req, res) {
  page(req, res, "Budget / Spending", budgetPageHtml());
}

function adsPage(req, res) {
  page(req, res, "Ads", adsPageHtml());
}

function systemHubPage(req, res) {
  page(req, res, "System", systemHubPageHtml());
}

function systemSyncPage(req, res) {
  page(req, res, "Sync & Repair", systemSyncPageHtml());
}

function multiAiPage(req, res) {
  recordMultiAgentViewed();
  const u = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  page(
    req,
    res,
    "Agents",
    multiAiPageHtml({ view: u.searchParams.get("view") || "grid" }),
  );
}

function multiAiAgentPage(req, res, id) {
  page(req, res, "Agent", multiAiAgentDetailHtml(id));
}

function multiAiRunPage(req, res, id) {
  page(req, res, "Collaboration run", multiAiRunDetailHtml(id));
}

function facAuthorityBanner(fac) {
  const a = fac?.authority || {};
  if (a.live === true) {
    return `<p class="note">State source: <strong>${escapeHtml(a.label || "LIVE Hermes AppData")}</strong> · <code>${escapeHtml(a.hermes_home || a.hermes_home_resolved || "")}</code></p>`;
  }
  return `<p class="bad" role="status"><strong>NOT LIVE</strong> - showing ${escapeHtml(a.label || "REPO FALLBACK (not live Windows Hermes state)")}. Set <code>HERMES_HOME</code> / launch with Hermes AppData bound, or ensure <code>/mnt/c/Users/falle/AppData/Local/hermes</code> exists.</p>`;
}

function facControllerPage(req, res) {
  const fac = loadFacSnapshot();
  const c = fac.controller;
  page(
    req,
    res,
    "Controller",
    `<h1>Controller</h1>
     <p class="lede">Deterministic Rick scheduler / liveness. Orchestrator AI is advisory only. Hourly polling OFF.</p>
     ${facAuthorityBanner(fac)}
     <div class="metrics">
       <div class="card"><h2>State</h2><div class="n">${escapeHtml(c.state || "—")}</div></div>
       <div class="card"><h2>Phase</h2><div class="n">${escapeHtml(c.phase || "—")}</div></div>
       <div class="card"><h2>Liveness</h2><div class="n">${escapeHtml(c.liveness || "—")}</div></div>
       <div class="card"><h2>Safety stop</h2><div class="n">${escapeHtml(String(c.safety_stop))}</div></div>
     </div>
     ${kvTable([
       ["Current action", c.state === "RUNNING_WORK" ? "worker run active" : "idle / waiting"],
       ["Last scheduler event", c.last_event],
       ["Active run", c.active_run],
       ["Hourly polling", c.hourly_polling],
       ["Updated", c.updated_at],
       ["Authority", fac.authority?.source],
     ])}
     <p class="note"><a href="/ops">Live Ops</a> · <a href="/event-stream">Event stream</a> · <a href="/roadmap">Roadmap</a></p>`,
  );
}

function facRoadmapPage(req, res) {
  const fac = loadFacSnapshot();
  const rows = (fac.roadmap.tasks || [])
    .map(
      (t) =>
        `<tr><td>${escapeHtml(t.task_id)}</td><td>${escapeHtml(t.title || t.roadmap_item)}</td><td>${escapeHtml(t.state)}</td><td>${escapeHtml(String(t.priority ?? ""))}</td><td>${escapeHtml(t.blocked_reason || "—")}</td></tr>`,
    )
    .join("");
  const emptyMsg =
    fac.authority?.live === false
      ? "No roadmap tasks in REPO FALLBACK (not live Windows Hermes state)."
      : "No roadmap tasks yet.";
  page(
    req,
    res,
    "Roadmap",
    `<h1>Roadmap</h1>
     <p class="lede">Durable task state machine. Cursor must not own this ledger.</p>
     ${facAuthorityBanner(fac)}
     ${kvTable([
       ["Active task", fac.roadmap.active_task_id],
       ["Parked", String((fac.roadmap.parked || []).length)],
       ["Waiting foreground", String((fac.roadmap.waiting_foreground || []).length)],
       ["Task count", String((fac.roadmap.tasks || []).length)],
       ["Authority", fac.authority?.source],
     ])}
     <table class="table"><thead><tr><th>ID</th><th>Title</th><th>State</th><th>Priority</th><th>Blocked</th></tr></thead>
     <tbody>${rows || `<tr><td colspan="5">${emptyState(emptyMsg)}</td></tr>`}</tbody></table>`,
  );
}

function facWorkersPage(req, res) {
  const fac = loadFacSnapshot();
  const rows = (fac.workers.jobs || [])
    .map(
      (j) =>
        `<tr><td>${escapeHtml(j.worker_job_id)}</td><td>${escapeHtml(j.worker_adapter)}</td><td>${escapeHtml(j.worker_agent_id || "—")}</td><td>${escapeHtml(j.provider_run_id || "—")}</td><td>${escapeHtml(j.state)}</td><td>${escapeHtml(String(j.attempt ?? ""))}</td></tr>`,
    )
    .join("");
  const runRows = (fac.workers.run_log || [])
    .map(
      (r) =>
        `<tr><td>${escapeHtml(String(r.run_number ?? ""))}</td><td>${escapeHtml(r.task_id || "—")}</td><td>${escapeHtml(r.provider || r.adapter_id || "—")}</td><td>${escapeHtml(r.duration_ms != null ? `${r.duration_ms}ms` : "—")}</td><td>${escapeHtml(r.outcome || "—")}</td><td>${escapeHtml(r.fallback_reason || "—")}</td></tr>`,
    )
    .join("");
  const order = (fac.workers.provider_order || []).join(" → ") || "cursor-cloud → claude-code → ollama-cloud";
  page(
    req,
    res,
    "Workers",
    `<h1>Workers</h1>
     <p class="lede">Coding workers: Cursor → Claude Code → Ollama. Cursor is one replaceable adapter. Merge only via Discord gate.</p>
     ${kvTable([
       ["Provider order", order],
       ["Rick run counter", String(fac.workers.run_counter ?? 0)],
       ["Jobs (durable)", String((fac.workers.jobs || []).length)],
     ])}
     <h2>Run log</h2>
     <table class="table"><thead><tr><th>#</th><th>Task</th><th>Provider</th><th>Duration</th><th>Outcome</th><th>Fallback</th></tr></thead>
     <tbody>${runRows || `<tr><td colspan="6">${emptyState("No coding-worker runs logged yet.")}</td></tr>`}</tbody></table>
     <h2>Worker jobs</h2>
     <table class="table"><thead><tr><th>Job</th><th>Adapter</th><th>Agent</th><th>Run</th><th>State</th><th>Attempt</th></tr></thead>
     <tbody>${rows || `<tr><td colspan="6">${emptyState("No worker jobs yet.")}</td></tr>`}</tbody></table>
     <p class="note"><a href="/permanent-ai-team">Permanent AI Team</a></p>`,
  );
}

function facPermanentAiTeamPage(req, res) {
  const fac = loadFacSnapshot();
  const orch = fac.permanent_ai_team.orchestrator;
  const rows = (fac.permanent_ai_team.agents || [])
    .map(
      (a) =>
        `<tr><td>${escapeHtml(a.DURABLE_AGENT_ID || a.id || "")}</td><td>${escapeHtml(a.DISPLAY_NAME || a.name || "")}</td><td>${escapeHtml(a.ROLE || a.role || "")}</td><td>${escapeHtml(a.HEALTH_STATUS || a.health || "—")}</td><td>${escapeHtml(a.DURABLE_STATE || a.state || "—")}</td></tr>`,
    )
    .join("");
  page(
    req,
    res,
    "Permanent AI Team",
    `<h1>Permanent AI Team</h1>
     <p class="lede">32 logical specialists. ORCHESTRATOR_AI advises; scheduler owns durable truth.</p>
     ${kvTable([
       ["Count", String(fac.permanent_ai_team.count)],
       ["Orchestrator AI", orch?.DURABLE_AGENT_ID || orch?.id || "—"],
       ["Orchestrator role", orch?.ROLE || orch?.LOGICAL_ROLE || "—"],
       ["Not durable scheduler", "YES"],
     ])}
     <table class="table"><thead><tr><th>ID</th><th>Name</th><th>Role</th><th>Health</th><th>State</th></tr></thead>
     <tbody>${rows || `<tr><td colspan="5">${emptyState("Registry unavailable.")}</td></tr>`}</tbody></table>
     <p class="note"><a href="/multi-ai">Classic Agents view</a> remains available.</p>`,
  );
}

function facEventStreamPage(req, res) {
  const fac = loadFacSnapshot();
  const rows = (fac.event_stream || [])
    .map(
      (e) =>
        `<tr><td>${escapeHtml(e.created_at || "")}</td><td>${escapeHtml(e.event_kind || "")}</td><td>${escapeHtml(e.task_id || "—")}</td><td>${escapeHtml(e.detail || "")}</td></tr>`,
    )
    .join("");
  page(
    req,
    res,
    "Event Stream",
    `<h1>Event Stream</h1>
     <p class="lede">Scheduler, wake, worker, approval, reconcile events (durable JSON).</p>
     <table class="table"><thead><tr><th>When</th><th>Kind</th><th>Task</th><th>Detail</th></tr></thead>
     <tbody>${rows || `<tr><td colspan="4">${emptyState("No scheduler events yet.")}</td></tr>`}</tbody></table>`,
  );
}

const bootRuntimeIdentity = readRuntimeIdentity();

function facHealthPage(req, res, flash = "") {
  const fac = loadFacSnapshot();
  const h = fac.health;
  const cc = readKeepaliveStatus();
  const backup = readNightlyBackupStatus();
  const reboot = readRebootRecoveryStatus();
  const code = buildHealthIdentity(bootRuntimeIdentity, readRuntimeIdentity());
  const fix = healthFixPlan(cc);
  const loop = readCursorLoopStatus();
  const port = process.env.PORT || "8788";
  const fixBlock =
    fix.action === "NONE"
      ? `<p class="note">Listener is up. No fix needed.</p>`
      : `<form method="post" action="/health/fix">
           <input type="hidden" name="csrf" value="${escapeHtml(getCsrf(req))}"/>
           <button type="submit">Fix</button>
           <p class="note">${escapeHtml(fix.reason)}</p>
         </form>`;
  page(
    req,
    res,
    "Health",
    `<h1>Health</h1>
     <p class="lede">Structural health of Controller, durable stores, worker providers. Live Windows/Discord labeled UNKNOWN in cloud.</p>
     ${fixBlock}
     ${kvTable([
       ["Command Center server", "UP 127.0.0.1:" + port],
       ["Running commit", code.runningShort || "UNKNOWN"],
       ["Synced commit", code.syncedShort || "UNKNOWN"],
       ["Code matches sync", code.codeMatchesSynced ? "YES" : "STALE"],
       [
         "Command Center autostart",
         cc.installed
           ? "INSTALLED hidden logon task " + (cc.task || "")
           : "NOT_INSTALLED",
       ],
       [
         "Keepalive listener",
         cc.installed ? (cc.listening ? "UP" : "DOWN") : "NO_STATUS",
       ],
       ["Keepalive updated", cc.updatedAt || "—"],
       ["Chat credential", cc.ollamaCredential || "UNKNOWN"],
       ["Last backup", backup.label],
       ["Last reboot recovered", reboot.label],
       ["Reboot components", reboot.componentsLabel],
       ["Update active hours", reboot.updateLabel],
       [
         "Backup retention",
         backup.retentionDays != null
           ? String(backup.retentionDays) + " days"
           : "14 days",
       ],
       ["Durable roadmap", String(h.durable_roadmap)],
       ["Worker jobs", String(h.worker_jobs)],
       ["Scheduler events", String(h.scheduler_events)],
       ["Permanent agents", String(h.permanent_agents)],
       ["BOG", h.walls?.BUSINESS_OPERATIONS_GATE],
       ["Hourly polling", h.walls?.HOURLY_UNATTENDED_POLLING],
       ["Cursor replaceable", h.walls?.CURSOR_IS_REPLACEABLE_WORKER],
       ["Rick brain without Cursor", h.walls?.REMOVING_CURSOR_MUST_NOT_REMOVE_RICK_BRAIN],
       [
         "Cursor launches today",
         loop.launchesToday + " / " + loop.dailyLaunchCap,
       ],
       ["Cursor spend cap", "$" + loop.spendCapUsd],
       ["Cursor one worker", loop.oneWorker ? "YES" : "NO"],
       ["Stop after failures", String(loop.stopAfterFailures)],
       ["Cursor key", loop.keyPresent],
       ["Next Cursor task", loop.nextRoadmapItem || "—"],
     ])}
     ${renderWorkerStatusHtml(readWorkerStatus())}
     <p class="note"><a href="/runtime-sync">Runtime / Health (sync)</a> · <a href="/controller">Controller</a></p>`,
    flash,
  );
}

function liveOpsPage(req, res) {
  const snap = loadDevelopmentSnapshot();
  const esc = snap.escalation;
  const usage = snap.controller?.usage || {};
  const limits = snap.controller?.knownLimitations || [];
  page(
    req,
    res,
    "Live Ops",
    `<h1>Live Operations</h1>
     <p class="lede">Current autonomous controller state. Refreshes via <code>/api/live</code> (no agent spawn).</p>
     <p class="note" id="live-stamp">Loading live stamp…</p>
     <div class="metrics">
       <div class="card"><h2>Phase</h2><div class="n">${escapeHtml(snap.controller?.phase || "—")}</div></div>
       <div class="card"><h2>Stage</h2><div class="n">${escapeHtml(snap.currentStageId || "—")}</div></div>
       <div class="card"><h2>Decision</h2><div class="n">${escapeHtml(String(snap.latestDecision || "—"))}</div></div>
       <div class="card"><h2>Repair</h2><div class="n">${escapeHtml(String(snap.controller?.revisionCycle ?? 0))}/${escapeHtml(String(snap.controller?.maxRevisionCycles ?? 3))}</div></div>
     </div>
     ${kvTable([
       ["Active run", snap.controller?.activeRunId],
       ["Active branch", snap.controller?.activeBranch],
       ["Active PR", snap.controller?.activePr],
       ["Last PASS stage", snap.controller?.lastPassStageId],
       ["Next stage", snap.controller?.nextStageId],
       ["OpenAI review", snap.latestReviewId],
       ["Diff hash", snap.latestReviewedDiffHash],
       ["Merged PR (evidence)", snap.prMergeStatus?.mergedPr],
       ["Merge commit", snap.prMergeStatus?.mergeCommit],
       ["Post-merge verification", snap.postMergeVerification],
       ["Controller updated", snap.controller?.updatedAt],
       ["Policy", snap.controller?.policyVersion],
     ])}
     <h2>Escalation</h2>
     ${
       esc
         ? kvTable([
             ["Kind", esc.kind],
             ["Stage", esc.stageId],
             ["Stopped", esc.whatStopped],
             ["Why", esc.why],
             ["Decision needed", esc.decisionNeeded],
             ["Last sent", esc.lastSentAt],
           ])
         : emptyState("No active escalation file.")
     }
     <h2>Usage (build-budget preview)</h2>
     ${kvTable([
       ["Cursor runs", usage.cursorRuns],
       ["OpenAI reviews", usage.openAIReviews],
       ["Repair cycles", usage.repairCycles],
       ["Tests", usage.tests],
       ["Duplicates avoided", usage.duplicatesAvoided],
       ["Resumes", usage.resumes],
       ["Spawns", usage.spawns],
     ])}
     <h2>Memory curator (context, not authority)</h2>
     <p class="note">Remembered/contextual information may inform decisions but never creates authority, overrides Instruction Precedence, manufactures approval, or widens Mutation Scope. Stale or conflicting high-impact memory escalates.</p>
     ${kvTable([
       ["Policy", "memory-curator/stage1"],
       ["Motto", "MEMORY IS CONTEXT, NOT AUTHORITY"],
       ["Controller stage", snap.controller?.activeStageId || snap.controller?.nextStageId || "—"],
     ])}
     <h2>Temporal validity</h2>
     <p class="note">Historical/fixture/cached evidence is never current live truth. Time-sensitive claims need sufficiently current evidence; high-impact stale/ambiguous evidence escalates.</p>
     ${kvTable([
       ["Policy", "research-temporal-validity/stage1"],
       ["Rule", "no historical as current · no fixture as live"],
     ])}
     <h2>Performance engine</h2>
     <p class="note">Optimization may reduce duplicate work; it may not remove required gates (OpenAI review, security tests, hash binding, temporal validity, action verification).</p>
     ${kvTable([
       ["Policy", "performance-engine/stage1"],
       ["Duplicates avoided", usage.duplicatesAvoided],
       ["Resumes", usage.resumes],
       ["Spawns", usage.spawns],
     ])}
     <h2>Multi-agent workers</h2>
     <p class="note">Workers may have capability without authority. No worker self-certifies as independent OpenAI review. Bounded concurrency; resume before spawn.</p>
     ${kvTable([
       ["Policy", "permanent-multi-agent-supervisor/stage1"],
       ["Motto", "CAPABILITY WITHOUT AUTHORITY"],
       ["Active run", snap.controller?.activeRunId || "—"],
     ])}
     <h2>Known limitations</h2>
     ${
       limits.length
         ? `<ul>${limits.map((x) => `<li>${escapeHtml(x)}</li>`).join("")}</ul>`
         : emptyState("None recorded on controller.")
     }
     <p class="note">Hourly polling remains OFF. This page only reads durable JSON.</p>`,
  );
}

function humanGatePolicyPage(req, res) {
  const view = loadHumanGatePolicyView();
  page(req, res, "Human-Gate Policy", renderHumanGatePolicyPageBody(view));
}

function nightShiftPage(req, res) {
  const ns = loadNightShiftObservability();
  const walls = ns.walls || {};
  page(
    req,
    res,
    "Night Shift",
    `<h1>Night Shift</h1>
     <p class="lede">Read-only observability for the autonomous Night Shift session. Does not start workers or change authority.</p>
     <div class="metrics">
       <div class="card"><h2>Status</h2><div class="n">${escapeHtml(ns.sessionStatus || "—")}</div></div>
       <div class="card"><h2>Ready</h2><div class="n">${escapeHtml(String(ns.queueDepthReady ?? 0))}</div></div>
       <div class="card"><h2>Parked</h2><div class="n">${escapeHtml(String(ns.queueDepthParkedHuman ?? 0))}</div></div>
       <div class="card"><h2>Blocked</h2><div class="n">${escapeHtml(String(ns.queueDepthBlocked ?? 0))}</div></div>
       <div class="card"><h2>Done</h2><div class="n">${escapeHtml(String(ns.completedTaskCount ?? 0))}</div></div>
       <div class="card"><h2>Fingerprints</h2><div class="n">${escapeHtml(String(ns.completedFingerprintCount ?? "—"))}</div></div>
     </div>
     <section class="dash-card">
       <h2>Autonomous merge capability</h2>
       <p><span class="badge warn">PARKED_HUMAN</span></p>
       <p class="note">NIGHT_SHIFT_ACTIVE = NO · REAL_OVERNIGHT_ACCEPTANCE = BLOCKED · BLOCKER = ORIGIN_TOKEN_SCOPE</p>
       <p class="note">Do not show PASS for merge capability while token scope remains blocked.</p>
     </section>
     ${kvTable([
       ["Session ID", ns.sessionId],
       ["Session start", ns.sessionStart],
       ["Generated at", ns.generatedAt],
       ["Active work ms", ns.activeWorkMs],
       ["Active work / 10h", ns.activeWorkProgressPct != null ? `${ns.activeWorkProgressPct}%` : null],
       ["Minimum active work met", ns.minimumActiveWorkMet == null ? null : ns.minimumActiveWorkMet ? "YES" : "NO"],
       ["Fingerprint PR range", Array.isArray(ns.completedPrRange) ? ns.completedPrRange.join("–") : null],
       ["Tip stack PR", ns.tipStackPr],
       ["Tip stack head", ns.tipStackHead],
       ["Merge stack parked", ns.mergeStackParked],
       ["SOURCE_PR_CREATION", ns.sourcePrCreation],
       ["TIMER_ARMED", ns.timerArmed],
       ["SESSION_CONTINUATION_TIMER_AUTH", ns.sessionContinuationTimerAuth],
       ["PROCESS_RESTART_TRIGGER", ns.processRestartTrigger],
       ["READY_FOR_UNATTENDED_10H", ns.nightShiftReadyForUnattended10h],
       ["NO_IDLE defect", ns.noIdleDefectStatus],
       ["POST_BLOCK_RESUME defect", ns.postBlockResumeDefectStatus],
       ["Lease-without-RUNNING", ns.leaseWithoutRunningWarning || "OK"],
       ["Current task", ns.currentTaskId],
       ["Current phase", ns.currentPhase],
       ["Active worker", ns.activeWorkerId],
       ["Branch", ns.currentBranch],
       ["PR", ns.currentPr],
       ["OpenAI review", ns.openaiReviewId],
       ["OpenAI decision", ns.openaiDecision],
       ["Active leases", ns.activeLeaseCount],
       ["Lease expires", ns.currentLeaseExpiresAt],
       ["Lease phase", ns.currentLeasePhase],
       ["Next selected", ns.nextSelectedTaskId],
       ["Parked task ids", (ns.parkedHumanTaskIds || []).join(", ") || "—"],
       ["Parked registry refs", (ns.parkedHumanRefs || []).join(", ") || "—"],
       ["Block reasons", (ns.blockReasons || []).join("; ") || "—"],
       ["HOURLY_POLLING", ns.hourlyPolling],
       ["Handoff", ns.handoffPath],
       ["Backlog present", ns.backlogPresent ? "YES" : "NO"],
       ["Fingerprints mirror", ns.fingerprintsMirrorPresent ? "YES" : "NO"],
     ])}
     <h2>Walls</h2>
     ${kvTable([
       ["STAGE_605_STATUS", walls.STAGE_605_STATUS],
       ["TI_D6C_STATUS", walls.TI_D6C_STATUS],
       ["TI_D6D_STATUS", walls.TI_D6D_STATUS],
       ["TI_D6E_STATUS", walls.TI_D6E_STATUS],
       ["TI_C2B_STATUS", walls.TI_C2B_STATUS],
       ["BUSINESS_OPERATIONS_GATE", walls.BUSINESS_OPERATIONS_GATE],
       ["TENANT_ISOLATION_VERIFIED", walls.TENANT_ISOLATION_VERIFIED],
       ["AUTHORITY_EXPANSION", walls.AUTHORITY_EXPANSION],
     ])}
     <h2>Handoff preview</h2>
     ${
       ns.handoffPreview
         ? `<pre class="note">${escapeHtml(ns.handoffPreview)}</pre>`
         : emptyState("No Night Shift handoff found.")
     }
     <p class="note">${escapeHtml(ns.note || "")}</p>`,
  );
}

function inboxPage(req, res, flash) {
  const opts = c5Opts(req);
  const tasks = listTasksForTenant({ ...opts, status: "inbox" });
  const projects = listProjectsForTenant(opts);
  page(
    req,
    res,
    "Task Inbox",
    `<h1>Task Inbox</h1>
     <p class="lede">Create a durable task with a canonical ID. Queue it when ready.</p>
     <form method="post" action="/inbox" class="form">
       <input type="hidden" name="csrf" value="${escapeHtml(getCsrf(req))}"/>
       <label>Title <input name="title" required maxlength="200"/></label>
       <label>Notes <textarea name="notes" rows="3"></textarea></label>
       <label>Project
         <select name="project_id">
           <option value="">(none)</option>
           ${projects.map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)}</option>`).join("")}
         </select>
       </label>
       <button class="primary" type="submit">Create task</button>
     </form>
     <h2>Inbox</h2>
     ${taskListHtml(tasks)}
     ${
       tasks.length
         ? `<form method="post" action="/inbox/queue" class="form" style="margin-top:1rem">
              <input type="hidden" name="csrf" value="${escapeHtml(getCsrf(req))}"/>
              <label>Queue task
                <select name="task_id">${tasks.map((t) => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.id)} — ${escapeHtml(t.title)}</option>`).join("")}</select>
              </label>
              <button class="primary" type="submit">Move to queue</button>
            </form>`
         : ""
     }`,
    flash,
  );
}

function queuePage(req, res, flash) {
  const tasks = listTasksForTenant({ ...c5Opts(req), status: "queued" });
  page(
    req,
    res,
    "Queue",
    `<h1>Queue</h1>
     <p class="lede">Queued work appears here in durable order. Activate a job when it should run.</p>
     ${taskListHtml(tasks)}
     ${
       tasks.length
         ? `<form method="post" action="/queue/activate" class="form">
              <input type="hidden" name="csrf" value="${escapeHtml(getCsrf(req))}"/>
              <label>Activate
                <select name="task_id">${tasks.map((t) => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.id)} — ${escapeHtml(t.title)}</option>`).join("")}</select>
              </label>
              <button class="primary" type="submit">Move to active jobs</button>
            </form>`
         : ""
     }`,
    flash,
  );
}

function jobsPage(req, res) {
  page(
    req,
    res,
    "Active Jobs",
    `<h1>Active Jobs</h1>
     <p class="lede">Currently running Control Center tasks (not Cursor agents).</p>
     ${taskListHtml(listTasksForTenant({ ...c5Opts(req), status: "active" }))}`,
  );
}

function approvalsPage(req, res, flash) {
  const u = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  page(
    req,
    res,
    "Approvals",
    approvalsInboxPageHtml({
      csrf: getCsrf(req),
      flash,
      filter: {
        project: u.searchParams.get("project") || undefined,
        status: u.searchParams.get("status") || undefined,
        authorityClass: u.searchParams.get("authority_class") || undefined,
        actionType: u.searchParams.get("action_type") || undefined,
      },
    }),
  );
}

function reportsPage(req, res, flash) {
  const u = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  page(
    req,
    res,
    "Reports",
    reportsPageHtml({
      csrf: getCsrf(req),
      flash,
      period: u.searchParams.get("period") || "TODAY",
      type: u.searchParams.get("type") || "EXECUTIVE",
      projectKey: u.searchParams.get("project") || "",
      goalId: u.searchParams.get("goal_id") || "",
    }),
  );
}

function projectsHubPage(req, res, flash) {
  page(
    req,
    res,
    "Projects",
    projectsHubPageHtml({ csrf: getCsrf(req), flash }),
  );
}

function projectDetailPage(req, res, key) {
  page(req, res, "Project", projectDetailPageHtml(key));
}

function opportunitiesPage(req, res, flash) {
  const u = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  page(
    req,
    res,
    "Opportunities",
    opportunitiesPageHtml({
      csrf: getCsrf(req),
      flash,
      filter: u.searchParams.get("filter") || "ALL",
    }),
  );
}

function opportunityDetailPage(req, res, id, flash) {
  page(
    req,
    res,
    "Opportunity",
    opportunityDetailPageHtml(id, { csrf: getCsrf(req), flash }),
  );
}

function reviewPage(req, res) {
  const snap = loadDevelopmentSnapshot();
  const reviews = snap.reviews || [];
  page(
    req,
    res,
    "OpenAI Review",
    `<h1>OpenAI Review</h1>
     <p class="lede">Independent Development Supervisor / auto-review state. Control Center does not bypass the reviewer.</p>
     ${kvTable([
       ["Decision", snap.latestDecision],
       ["Review ID", snap.latestReviewId],
       ["Diff hash", snap.latestReviewedDiffHash],
       ["Supervisor status", snap.supervisorStatus],
       ["Pending review", snap.pendingReview?.status],
     ])}
     <h2>Recent review files</h2>
     ${
       reviews.length
         ? `<div class="list">${reviews
             .map(
               (r) =>
                 `<article class="item"><div class="id">${escapeHtml(r.reviewId)}</div><p>${escapeHtml(r.decision || "—")} · ${escapeHtml(r.stageId || "")}</p></article>`,
             )
             .join("")}</div>`
         : emptyState("No review files yet.")
     }`,
  );
}

function auditsPage(req, res) {
  const snap = loadDevelopmentSnapshot();
  const audits = snap.audits || [];
  page(
    req,
    res,
    "Audits",
    `<h1>Major-stage audits</h1>
     <p class="lede">Permanent audits after major stages. Observational — does not pause continuous development.</p>
     ${kvTable([
       ["Controller phase", snap.controller?.phase],
       ["Last PASS stage", snap.controller?.lastPassStageId],
       ["Active stage", snap.controller?.activeStageId],
     ])}
     ${
       audits.length
         ? `<div class="list">${audits
             .map(
               (a) =>
                 `<article class="item"><div class="id">${escapeHtml(a.stageId)}</div><strong>${escapeHtml(a.title || a.stageId)}</strong><p class="note">${escapeHtml(a.completedAt || "")} · audit ${escapeHtml(a.auditId || "")}</p><p><a href="/audits/${encodeURIComponent(a.stageId)}">Open detail</a></p></article>`,
             )
             .join("")}</div>`
         : emptyState("No major-stage audits yet.")
     }`,
  );
}

function auditDetailPage(req, res, stageId, flash = "") {
  const snap = loadDevelopmentSnapshot();
  const audit = (snap.audits || []).find((a) => a.stageId === stageId);
  if (!audit) {
    page(req, res, "Audit", `<h1>Audit not found</h1>${emptyState(stageId)}`);
    return;
  }
  const cycles = (audit.revisionCycles || [])
    .map(
      (c) =>
        `<li>cycle ${escapeHtml(String(c.cycle))}: ${escapeHtml(c.decision)} · ${escapeHtml(c.reviewId)}</li>`,
    )
    .join("");
  const tests = Object.entries(audit.testResults || {})
    .map(([k, v]) => `<li>${escapeHtml(k)}: <strong>${escapeHtml(String(v))}</strong></li>`)
    .join("");
  const reviewHistory = (snap.reviews || [])
    .filter((r) => !r.stageId || r.stageId === stageId)
    .slice(0, 12)
    .map(
      (r) =>
        `<li><code>${escapeHtml(r.reviewId)}</code> · ${escapeHtml(r.decision || "—")} · ${escapeHtml(r.diffHash || "")}</li>`,
    )
    .join("");
  const asks = (snap.askQueue || [])
    .filter((a) => a.stageId === stageId)
    .slice(0, 10)
    .map(
      (a) =>
        `<li><span class="id">${escapeHtml(a.id)}</span> · ${escapeHtml(a.status)} · ${escapeHtml(a.createdAt)}<br/>${escapeHtml(a.question)}</li>`,
    )
    .join("");
  const receipts = listReceiptsForTenantFiltered({
    ...c5Opts(req),
    stageId,
    limit: 12,
  })
    .map(
      (r) =>
        `<li><code>${escapeHtml(r.id)}</code> · ${escapeHtml(r.action)} · req=${r.requested ? "Y" : "N"} att=${r.attempted ? "Y" : "N"} ver=${r.verified ? "Y" : "N"}</li>`,
    )
    .join("");
  page(
    req,
    res,
    `Audit ${stageId}`,
    `<h1>${escapeHtml(audit.title || stageId)}</h1>
     <p class="lede"><a href="/audits">← Audits</a></p>
     ${kvTable([
       ["Audit ID", audit.auditId],
       ["Completed", audit.completedAt],
       ["PR", audit.prNumber],
       ["Merge commit", audit.mergeCommit],
       ["Post-merge verification", audit.postMergeVerification],
       ["Reviewed hash", audit.reviewedDiffHash],
       ["Final hash", audit.finalDiffHash],
       ["OpenAI reviews", (audit.openAIReviewIds || []).join(", ")],
     ])}
     <h2>Revision / repair history</h2>
     ${cycles ? `<ul>${cycles}</ul>` : emptyState("No revision cycles recorded.")}
     <h2>OpenAI review history</h2>
     ${reviewHistory ? `<ul>${reviewHistory}</ul>` : emptyState("No matching review files.")}
     <h2>Verdict sources</h2>
     <p class="note">Builder self-assessment ≠ deterministic validation ≠ OpenAI independent review. Fixture evidence is never live certification.</p>
     ${kvTable([
       ["Builder result", "labeled BUILDER (non-external)"],
       ["Deterministic validation", "labeled DETERMINISTIC_VALIDATION"],
       ["OpenAI independent review", snap.latestReviewId ? `OPENAI_INDEPENDENT_REVIEW · ${snap.latestReviewId}` : "—"],
       ["Latest decision (source)", snap.latestDecision],
     ])}
     <h2>Test evidence</h2>
     ${tests ? `<ul>${tests}</ul>` : emptyState("No tests recorded.")}
     <h2>Receipts</h2>
     ${receipts ? `<ul>${receipts}</ul>` : emptyState("No stage-linked receipts yet.")}
     <h2>Known limitations</h2>
     ${(audit.knownLimitations || []).length
       ? `<ul>${(audit.knownLimitations || []).map((x) => `<li>${escapeHtml(x)}</li>`).join("")}</ul>`
       : emptyState("None")}
     <h2>Ask OpenAI about this audit</h2>
     <p class="note">Observational only — queued durably, does <strong>not</strong> pause continuous development, and does not change roadmap direction unless Michael explicitly does so.</p>
     <form method="post" action="/audits/${encodeURIComponent(stageId)}/ask" class="form">
       <input type="hidden" name="csrf" value="${escapeHtml(getCsrf(req))}"/>
       <label>Question <textarea name="question" rows="3" required maxlength="2000" placeholder="What should I know about this audit?"></textarea></label>
       <button class="primary" type="submit">Ask OpenAI (queued / observational)</button>
     </form>
     <h3>Prior asks for this audit</h3>
     ${asks ? `<ul>${asks}</ul>` : emptyState("No prior observational asks.")}`,
    flash,
  );
}

function projectsPage(req, res, flash) {
  const projects = listProjectsForTenant(c5Opts(req));
  page(
    req,
    res,
    "Projects",
    `<h1>Projects</h1>
     <form method="post" action="/projects" class="form">
       <input type="hidden" name="csrf" value="${escapeHtml(getCsrf(req))}"/>
       <label>Name <input name="name" required maxlength="120"/></label>
       <label>Notes <textarea name="notes" rows="2"></textarea></label>
       <button class="primary" type="submit">Create project</button>
     </form>
     ${
       projects.length
         ? `<div class="list">${projects
             .map(
               (p) =>
                 `<article class="item"><div class="id">${escapeHtml(p.id)}</div><strong>${escapeHtml(p.name)}</strong><p class="note">${escapeHtml(p.notes || "")}</p></article>`,
             )
             .join("")}</div>`
         : emptyState("No projects yet.")
     }`,
    flash,
  );
}

function statusPage(req, res) {
  const snap = loadDevelopmentSnapshot();
  page(
    req,
    res,
    "Status",
    `<h1>Development status</h1>
     <p class="lede">Reads orchestrator + supervisor durable state. No production-control actions.</p>
     ${kvTable([
       ["Stage", snap.currentStageId],
       ["Run / execution", snap.executionStatus],
       ["PASS/FAIL/BLOCKED/REVIEW", snap.externalStageStatus],
       ["OpenAI decision", snap.latestDecision],
       ["Review ID", snap.latestReviewId],
       ["Diff hash", snap.latestReviewedDiffHash],
       ["Automation", snap.automation?.state],
       ["Last run", snap.lastRun?.runId],
       ["Last run status", snap.lastRun?.status],
       ["Spend", SAFETY.spend],
       ["Publish", SAFETY.publish],
       ["Deploy", SAFETY.deploy],
       ["BUSINESS_OPERATIONS_GATE", String(SAFETY.businessOperationsGate)],
     ])}
     <h2>Instruction precedence (read-only)</h2>
     <p class="note">Resolves conflicts deterministically. Does not expand authority. Recency only when same authorityClass AND same policyClass. Gates remain non-overridable.</p>
     ${kvTable([
       ["Policy", snap.instructionPrecedence?.policyVersion],
       ["Last outcome", snap.instructionPrecedence?.outcome],
       ["Reason", snap.instructionPrecedence?.reason],
       ["Winner", snap.instructionPrecedence?.winnerId],
       ["Loser (superseded, not live)", snap.instructionPrecedence?.loserId],
       ["Used recency", snap.instructionPrecedence?.usedRecency ? "yes" : "no"],
       ["Escalated", snap.instructionPrecedence?.escalated ? "WAITING_HUMAN" : "no"],
       ["Note", snap.instructionPrecedence?.note],
     ])}
     <h2>Linear fallback / bridge</h2>
     ${
       snap.linear?.length
         ? `<div class="list">${snap.linear
             .map(
               (l) =>
                 `<article class="item"><div class="id">${escapeHtml(l.identifier || l.stageId)}</div><p>${escapeHtml(l.status)} · canonical ${escapeHtml(l.canonicalStatus)}</p></article>`,
             )
             .join("")}</div>`
         : emptyState("No Linear issue files.")
     }
     <p class="note">${escapeHtml(snap.linearFallback)}</p>`,
  );
}

function perimeterPage(req, res) {
  const report = buildExternalOpsPlaceholderReport();
  const vm = buildPerimeterStatusView(report);
  page(
    req,
    res,
    "HOST PERIMETER STATUS",
    `${renderPerimeterStatusSection(vm)}
     <p class="note">GET-only. No Fix Firewall / Open Port / Apply Remediation actions. HP-C/D/E NOT_AUTHORIZED.</p>`,
  );
}

function workerIsolationPage(req, res) {
  const report = buildWorkerIsolationPlaceholderReport();
  const vm = buildWorkerIsolationStatusView(report);
  page(
    req,
    res,
    "WORKER ISOLATION STATUS",
    `${renderWorkerIsolationStatusSection(vm)}
     <p class="note">GET-only. No Increase Worker Access / Enable Shell / Apply Sandbox Hardening. WS-C/D/E NOT_AUTHORIZED. TENANT_ISOLATION_VERIFIED=NO.</p>`,
  );
}

function cloudLocalTransportPage(req, res) {
  const report = buildCloudLocalTransportPlaceholderReport();
  const vm = buildCloudLocalTransportStatusView(report);
  page(
    req,
    res,
    "CLOUD ↔ LOCAL TRANSPORT STATUS",
    `${renderCloudLocalTransportStatusSection(vm)}
     <p class="note">GET-only. No Enable Live Transport / Connect Now / Create Tunnel / Provision Credential. CL-C/D/E/F NOT_AUTHORIZED. CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED=NO.</p>`,
  );
}

function monitoringPage(req, res) {
  const report = buildMonitoringPlaceholderReport();
  const vm = buildMonitoringStatusView(report);
  page(
    req,
    res,
    "MONITORING STATUS",
    `${renderMonitoringStatusSection(vm)}
     <p class="note">GET-only. No Open BOG / Bypass Approval / Publish Customer Status. FIXTURE placeholders never certify live health. BUSINESS_OPERATIONS_GATE=CLOSED.</p>`,
  );
}

function recoveryPage(req, res) {
  const report = buildRecoveryPlaceholderReport();
  const vm = buildRecoveryStatusView(report);
  page(
    req,
    res,
    "RECOVERY STATUS",
    `${renderRecoveryStatusSection(vm)}
     <p class="note">GET-only. No Restore Production / Restore Local Rick / Delete Current State / Reset Server / Rollback Production / Restore Credentials / Force Recovery. FIXTURE placeholders never certify live recovery. LIVE_RECOVERY_AUTHORIZED=NO. BUSINESS_OPERATIONS_GATE=CLOSED.</p>`,
  );
}

function tenantIsolationPage(req, res) {
  const report = buildTenantIsolationPlaceholderReport();
  const vm = buildTenantIsolationStatusView(report);
  const verified = vm.TENANT_ISOLATION_VERIFIED || "NO";
  const bog =
    vm.authority?.BUSINESS_OPERATIONS_GATE_STATE || "CLOSED";
  page(
    req,
    res,
    "TENANT ISOLATION STATUS",
    `${renderTenantIsolationStatusSection(vm)}
     <p class="note">GET-only. No Create Tenant / Migrate Tenant / Grant Cross-Tenant Access / Disable Isolation / Merge Tenant Data / Impersonate Tenant / Move Credential / Force Cross-Tenant Restore / Approve Production Tenant Use. Mutation controls denied. Live certification from durable GAP-04 / HRS only (fail-closed). TENANT_ISOLATION_VERIFIED=${escapeHtml(verified)}. BUSINESS_OPERATIONS_GATE=${escapeHtml(bog)}.</p>`,
  );
}

function runtimeSyncPage(req, res) {
  const vm = buildRuntimeSyncStatusView();
  const status = vm.RUNTIME_STATUS || "UNKNOWN";
  page(
    req,
    res,
    "RUNTIME SYNC STATUS",
    `${renderRuntimeSyncStatusSection(vm)}
     <p class="note">GET-only Slice A3 anti-stale STATUS. No Force Resync / Discord auto-update / BOG open / Decision D / Multi-Agent / secret rotation. RUNTIME_STATUS=${escapeHtml(status)}. DISCORD_AUTO_UPDATE=NO. BUSINESS_OPERATIONS_GATE=CLOSED.</p>`,
  );
}

function logsPage(req, res) {
  const events = listAuditForTenant({ ...c5Opts(req), limit: 80 });
  page(
    req,
    res,
    "Logs",
    `<h1>Audit logs</h1>
     <p class="lede">Privileged actions only. Secrets are never written here.</p>
     ${
       events.length
         ? `<div class="list">${events
             .map(
               (e) =>
                 `<article class="item"><div class="id">${escapeHtml(e.at)}</div><strong>${escapeHtml(e.action)}</strong> · ${escapeHtml(e.actor)}<p class="note">${escapeHtml(e.target || "")} ${escapeHtml(e.detail || "")}</p></article>`,
             )
             .join("")}</div>`
         : emptyState("No audit events yet.")
     }`,
  );
}

function receiptsPage(req, res) {
  const rows = listReceiptsForTenant({ ...c5Opts(req) }).slice(0, 80);
  page(
    req,
    res,
    "Receipts",
    `<h1>Receipts</h1>
     <p class="lede">Honest action claims: requested ≠ attempted ≠ verified.</p>
     ${
       rows.length
         ? `<div class="list">${rows
             .map((r) => {
               const flags = [
                 r.requested ? "requested" : null,
                 r.attempted ? "attempted" : null,
                 r.verified ? "verified" : "not-verified",
               ]
                 .filter(Boolean)
                 .join(" · ");
               return `<article class="item"><div class="id">${escapeHtml(r.id)}</div><strong>${escapeHtml(r.action)}</strong> ${escapeHtml(r.target || "")}<p class="note">${escapeHtml(flags)} · ${escapeHtml(r.detail || "")}</p></article>`;
             })
             .join("")}</div>`
         : emptyState("No receipts yet.")
     }`,
  );
}

function settingsPage(req, res, flash) {
  const sessions = listSessionsForTenant(c5Opts(req));
  const current = getSession(req);
  page(
    req,
    res,
    "Settings",
    `<h1>Settings</h1>
     <p class="lede">Session and device controls. Remote sign-out is available. HTTPS-ready cookies. No secrets shown.</p>
     ${kvTable([
       ["Setup", setupState()],
       ["Current session", current?.sid],
       ["Remote sign-out", "available"],
     ])}
     <h2>Sessions / devices</h2>
     <div class="list">${sessions
       .map((s) => {
         const revoked = s.revoked_at ? "revoked" : "active";
         return `<article class="item">
           <div class="id">${escapeHtml(s.sid)}</div>
           <p>${escapeHtml(revoked)} · ${escapeHtml(s.ip)} · ${escapeHtml((s.user_agent || "").slice(0, 80))}</p>
           ${
             s.revoked_at
               ? ""
               : `<form method="post" action="/settings/revoke" class="inline">
                    <input type="hidden" name="csrf" value="${escapeHtml(getCsrf(req))}"/>
                    <input type="hidden" name="sid" value="${escapeHtml(s.sid)}"/>
                    <button type="submit" class="danger">Revoke</button>
                  </form>`
           }
         </article>`;
       })
       .join("")}</div>
     <form method="post" action="/settings/signout-all" class="form" style="margin-top:1rem">
       <input type="hidden" name="csrf" value="${escapeHtml(getCsrf(req))}"/>
       <button class="danger" type="submit">Sign out all sessions</button>
     </form>
     <p class="note">Voice/camera/native wrapper is Stage 1 forbidden. Unrestricted shell is forbidden. Secrets are never displayed.</p>`,
    flash,
  );
}

const server = http.createServer(async (req, res) => {
  applySecurityHeaders(req, res);
  const access = phoneAccessAllowed(clientIp(req));
  if (!access.allow) {
    send(res, 403, "Command Center is only available on this PC and on Tailscale.");
    return;
  }
  const url = new URL(req.url || "/", `http://${req.headers.host || "local"}`);
  const p = url.pathname;
  const method = req.method || "GET";

  const staticPath = staticFile(p);
  if (staticPath && method === "GET") {
    const ext = path.extname(staticPath);
    send(res, 200, readFileSync(staticPath), { "Content-Type": MIME[ext] || "application/octet-stream" });
    return;
  }

  if (p === "/api/health" && method === "GET") {
    // Loopback-safe read-only health for desktop supervisor / ops probes.
    // No secrets, no tenant data, no auth bypass.
    let identity = {
      version: "1.0.0",
      commit: null,
      shortCommit: null,
      label: "v1.0.0 @ unknown-commit",
    };
    let synced = identity;
    try {
      synced = readRuntimeIdentity();
      identity = bootRuntimeIdentity.commit ? bootRuntimeIdentity : synced;
    } catch {
      /* health must still answer */
    }
    const code = buildHealthIdentity(bootRuntimeIdentity, synced);
    send(res, 200, {
      ok: true,
      status: "ok",
      service: "rick-control-center",
      stage: 3,
      version: identity.version || "1.0.0",
      commit: code.runningCommit,
      shortCommit: code.runningShort,
      syncedCommit: code.syncedCommit,
      syncedShortCommit: code.syncedShort,
      codeMatchesSynced: code.codeMatchesSynced,
      buildLabel: identity.label || null,
      host: HOST,
      port: PORT,
    });
    return;
  }

  if (p === "/api/task-commands" && method === "GET") {
    if (!attachC5Api(req, res)) return;
    send(res, 200, { ok: true, commands: listTaskCommandsForTenant(c5Opts(req)) });
    return;
  }

  if (p === "/api/live" && method === "GET") {
    if (!attachC5Api(req, res)) return;
    // Host-ops snapshot only — no tenant DB dump (C5-T22).
    const payload = loadLiveOpsPayload();
    send(res, 200, {
      ...payload,
      tenantMode: req.rickC5.mode,
      tenantScoped: true,
      // never include cross-tenant task/receipt lists here
    });
    return;
  }

  // Roadmap #10 Slice-2 — open USER thread read-only (no active-pointer mutation).
  if (method === "GET" && p.startsWith("/api/chat/threads/")) {
    if (!attachC5Api(req, res)) return;
    const rawId = decodeURIComponent(
      p.slice("/api/chat/threads/".length).split("/")[0] || "",
    );
    if (!rawId) {
      send(res, 404, { ok: false, error: CHAT_THREAD_NOT_FOUND });
      return;
    }
    try {
      const opened = openUserThreadReadOnly(rawId, {
        tenantContext: c5Context(req),
        allowLegacyUnbound: c5AllowLegacy(req),
      });
      writeAudit({
        actor: "michael",
        action: "CHAT_THREAD_OPENED",
        target: opened.thread.threadId,
        detail: `readonly=${opened.readOnly}|archived=${opened.archivedBanner}|msgs=${opened.messages.length}`,
        ip: clientIp(req),
        tenantContext: c5Context(req),
        allowLegacyUnbound: c5AllowLegacy(req),
      });
      send(res, 200, {
        ok: true,
        ...opened,
        grantsSensitiveAuthority: false,
        stage2aExecuted: false,
        fabricated: false,
      });
    } catch (e) {
      const code = e?.code || e?.errorCode || e?.message;
      const status =
        code === CHAT_THREAD_NOT_FOUND || code === CHAT_THREAD_NOT_USER
          ? 404
          : code === CHAT_THREAD_TENANT_MISMATCH
            ? 403
            : 400;
      send(res, status, {
        ok: false,
        error: code || "CHAT_THREAD_OPEN_FAILED",
        readOnly: true,
        writable: false,
      });
    }
    return;
  }

  // Roadmap #10 Slice-1 — New Chat (archive + mint + active pointer). Atomic.
  if (p === "/api/chat/ensure-active" && method === "POST") {
    if (!attachC5Api(req, res)) return;
    const body = await readBody(req);
    if (!csrfOrFailJson(req, res, body)) return;
    // Ensure-only: never archive, never trust client thread ids as authority.
    void body.threadId;
    void body.thread_id;
    void body.expectedThreadId;
    void body.tenant_bind_key;
    void body.tenantBindKey;
    try {
      const bind = resolveCallerTenantBindKey({
        tenantContext: c5Context(req),
        allowLegacyUnbound: c5AllowLegacy(req),
      });
      const active = ensureActiveUserThreadForPageLoad(bind);
      send(res, 200, {
        ok: true,
        ensured: true,
        threadId: active.thread_id,
        activeThreadId: active.thread_id,
        sessions: listUserThreads(bind),
        tenantIsolationMode: chatTenantIsolationMode(bind),
        walls: CHAT_THREAD_WALLS,
        fabricated: false,
        grantsSensitiveAuthority: false,
        archived: false,
      });
    } catch (e) {
      send(res, 500, {
        ok: false,
        error: "CHAT_ENSURE_ACTIVE_FAILED",
        errorCode: "CHAT_ENSURE_ACTIVE_FAILED",
        detail: e && e.message ? String(e.message) : "ensure_failed",
        retriable: true,
        fabricated: false,
        grantsSensitiveAuthority: false,
      });
    }
    return;
  }

  if (p === "/api/chat/new" && method === "POST") {
    if (!attachC5Api(req, res)) return;
    const body = await readBody(req);
    if (!csrfOrFailJson(req, res, body)) return;
    // Never trust client threadId / tenant_bind_key as archive/create authority.
    void body.threadId;
    void body.thread_id;
    void body.tenant_bind_key;
    void body.tenantBindKey;
    // Repair-4/11: expectedThreadId is COMPARE-ONLY; preserve original type —
    // never String()-coerce before typed validation in performNewChat.
    const expectedThreadId =
      body.expectedThreadId === undefined ? null : body.expectedThreadId;
    // Coordination hint only (Repair-3/5) — never selects which thread to archive.
    // Pass both aliases through; performNewChat fails closed on conflict/invalid.
    const coordinatingClientRequestId =
      body.coordinatingClientRequestId != null
        ? body.coordinatingClientRequestId
        : null;
    const activeClientRequestId =
      body.activeClientRequestId != null ? body.activeClientRequestId : null;
    try {
      const result = performNewChat({
        expectedThreadId,
        requireExpectedThreadId: true,
        userFacingNewChat: true,
        coordinatingClientRequestId,
        activeClientRequestId,
        tenantOpts: {
          tenantContext: c5Context(req),
          allowLegacyUnbound: c5AllowLegacy(req),
        },
        auditOpts: {
          actor: "michael",
          ip: clientIp(req),
          tenantContext: c5Context(req),
          allowLegacyUnbound: c5AllowLegacy(req),
        },
      });
      const bind = resolveCallerTenantBindKey({
        tenantContext: c5Context(req),
        allowLegacyUnbound: c5AllowLegacy(req),
      });
      send(res, 200, {
        ok: true,
        noop: !!result.noop,
        reason: result.reason || null,
        threadId: result.threadId,
        archivedThreadId: result.archivedThreadId,
        createdThreadId: result.createdThreadId,
        sessions: listUserThreads(bind),
        tenantIsolationMode: chatTenantIsolationMode(bind),
        walls: CHAT_THREAD_WALLS,
        fabricated: false,
        grantsSensitiveAuthority: false,
      });
    } catch (e) {
      const code = e && e.code;
      if (code === CHAT_IDENTITY_TYPE_INVALID) {
        send(res, 400, {
          ok: false,
          error: CHAT_IDENTITY_TYPE_INVALID,
          errorCode: CHAT_IDENTITY_TYPE_INVALID,
          retriable: false,
          executed: false,
          fabricated: false,
          grantsSensitiveAuthority: false,
        });
        return;
      }
      if (code === CHAT_EXPECTED_THREAD_REQUIRED) {
        send(res, 400, {
          ok: false,
          error: CHAT_EXPECTED_THREAD_REQUIRED,
          errorCode: CHAT_EXPECTED_THREAD_REQUIRED,
          retriable: false,
          executed: false,
          fabricated: false,
          grantsSensitiveAuthority: false,
        });
        return;
      }
      if (
        code === "CHAT_COORDINATION_ID_INVALID" ||
        code === "CHAT_COORDINATION_ID_CONFLICT"
      ) {
        send(res, 400, {
          ok: false,
          error: code,
          errorCode: code,
          retriable: false,
          executed: false,
          fabricated: false,
          grantsSensitiveAuthority: false,
        });
        return;
      }
      if (code === CHAT_REQUEST_NOT_ACCEPTED_YET) {
        send(res, 409, {
          ok: false,
          error: CHAT_REQUEST_NOT_ACCEPTED_YET,
          errorCode: CHAT_REQUEST_NOT_ACCEPTED_YET,
          retriable: true,
          clientRequestId: e.clientRequestId || coordinatingClientRequestId || null,
          activeThreadId: e.activeThreadId || null,
          fabricated: false,
          grantsSensitiveAuthority: false,
        });
        return;
      }
      if (code === CHAT_STALE_THREAD) {
        send(res, 409, {
          ok: false,
          error: CHAT_STALE_THREAD,
          errorCode: CHAT_STALE_THREAD,
          aliasCode: CHAT_ACTIVE_THREAD_CHANGED,
          expectedThreadId: e.expectedThreadId || expectedThreadId || null,
          activeThreadId: e.activeThreadId || null,
          retriable: false,
          fabricated: false,
          grantsSensitiveAuthority: false,
        });
        return;
      }
      const status =
        code === CHAT_THREAD_TENANT_MISMATCH
          ? 403
          : code === CHAT_THREAD_ARCHIVED_READONLY ||
              code === CHAT_THREAD_OPS_PROTECTED
            ? 409
            : 500;
      send(res, status, {
        ok: false,
        error: sanitizeCcErrorMessage(e, c5Opts(req).tenantId),
        errorCode: code || "CHAT_NEW_CHAT_FAILED",
        fabricated: false,
        grantsSensitiveAuthority: false,
      });
    }
    return;
  }

  // Async Rick Chat lifecycle — durable request identity + idempotent claim.
  // Renderer may request a send; authority/sensitivity/diagnostics/actions stay server-side.
  if (p === "/api/chat" && method === "POST") {
    if (!attachC5Api(req, res)) return;
    const body = await readBody(req);
    if (!csrfOrFailJson(req, res, body)) return;
    // SECURITY: client threadId never selects write target.
    // expectedThreadId is compare-only (Repair-3/11); preserve original type —
    // never String()-coerce before typed validation in sendRickChat.
    void body.threadId;
    void body.thread_id;
    void body.tenant_bind_key;
    void body.tenantBindKey;
    const expectedThreadId =
      body.expectedThreadId === undefined ? null : body.expectedThreadId;
    const idCheck = validateClientRequestId(body.clientRequestId);
    if (!idCheck.ok) {
      const errorCode = idCheck.code || "CHAT_REQUEST_ID_INVALID";
      send(res, 400, {
        ok: false,
        error: idCheck.error || "clientRequestId required",
        errorCode,
        retriable: false,
        executed: false,
        fabricated: false,
        grantsSensitiveAuthority: false,
      });
      return;
    }
    try {
      const result = await sendRickChat({
        message: body.message,
        clientRequestId: idCheck.id,
        // Compare-only precondition — never write-target authority.
        expectedThreadId,
        userFacingSend: true,
        requireExpectedThreadId: true,
        tenantOpts: {
          tenantContext: c5Context(req),
          allowLegacyUnbound: c5AllowLegacy(req),
        },
      });
      const isReplay = !!result.replay;
      const inProgress = !!result.inProgress;
      // CHAT_SEND only for proven terminal completion — never UNKNOWN/RUNNING/QUEUED/replay.
      if (mayWriteChatSendCompletionAudit(result)) {
        writeAudit({
          actor: "michael",
          action: "CHAT_SEND",
          target: result.reply?.message_id || result.taskCreated || result.requestId || "chat",
          detail: `${result.connection}|async|${result.routeKind || "unknown"}|req=${result.requestId || ""}|attempts=${result.attemptCount || 0}|state=${result.state || ""}`,
          ip: clientIp(req),
          tenantContext: c5Context(req),
          allowLegacyUnbound: c5AllowLegacy(req),
        });
      } else {
        writeAudit({
          actor: "michael",
          action: "CHAT_REQUEST_STATUS",
          target: result.requestId || idCheck.id,
          detail: `state=${result.state}|replay=${isReplay}|inProgress=${inProgress}|unknown=${!!result.unknown}`,
          ip: clientIp(req),
          tenantContext: c5Context(req),
          allowLegacyUnbound: c5AllowLegacy(req),
        });
      }
      const safeError =
        result.error != null
          ? sanitizeCcErrorMessage(result.error, c5Opts(req).tenantId)
          : undefined;
      send(res, 200, {
        ok: result.ok !== false,
        connection: result.connection,
        durationMs: result.durationMs,
        routeKind: result.routeKind,
        activityLabel:
          result.activityLabel ||
          chatActivityLabelForRoute(result.routeKind || "llm"),
        userMessage: serializeChatMessage(result.userMessage),
        reply: result.reply ? serializeChatMessage(result.reply) : null,
        fabricated: false,
        grantsSensitiveAuthority: false,
        taskCreated: result.taskCreated || null,
        localAction: !!result.localAction,
        localDiagnostics: !!result.localDiagnostics,
        localReport: !!result.localReport,
        approvalHint: !!result.approvalHint,
        error: safeError,
        requestId: result.requestId || null,
        clientRequestId: result.clientRequestId || idCheck.id,
        threadId: result.threadId || null,
        state: result.state || null,
        attemptCount: result.attemptCount || 0,
        inProgress,
        unknown: !!result.unknown,
        replay: isReplay,
        chatRequest: result.chatRequest || null,
      });
    } catch (e) {
      const code = e && e.code;
      if (code === CHAT_REQUEST_BIND_CONFLICT) {
        send(res, 409, {
          ok: false,
          error: CHAT_REQUEST_BIND_CONFLICT,
          errorCode: CHAT_REQUEST_BIND_CONFLICT,
          fabricated: false,
          grantsSensitiveAuthority: false,
        });
        return;
      }
      if (code === CHAT_STALE_THREAD) {
        send(res, 409, {
          ok: false,
          error: CHAT_STALE_THREAD,
          errorCode: CHAT_STALE_THREAD,
          aliasCode: CHAT_ACTIVE_THREAD_CHANGED,
          expectedThreadId: e.expectedThreadId || expectedThreadId || null,
          activeThreadId: e.activeThreadId || null,
          executed: false,
          fabricated: false,
          grantsSensitiveAuthority: false,
        });
        return;
      }
      if (code === CHAT_EXPECTED_THREAD_REQUIRED) {
        send(res, 400, {
          ok: false,
          error: CHAT_EXPECTED_THREAD_REQUIRED,
          errorCode: CHAT_EXPECTED_THREAD_REQUIRED,
          executed: false,
          fabricated: false,
          grantsSensitiveAuthority: false,
        });
        return;
      }
      if (
        code === CHAT_IDENTITY_TYPE_INVALID ||
        code === "CHAT_REQUEST_ID_INVALID"
      ) {
        send(res, 400, {
          ok: false,
          error: code,
          errorCode: code,
          retriable: false,
          executed: false,
          fabricated: false,
          grantsSensitiveAuthority: false,
        });
        return;
      }
      send(res, 500, {
        ok: false,
        error: sanitizeCcErrorMessage(e, c5Opts(req).tenantId),
        fabricated: false,
        grantsSensitiveAuthority: false,
      });
    }
    return;
  }

  // Observation-only chat request status — never triggers execution.
  if (method === "GET" && p.startsWith("/api/chat/request/")) {
    if (!attachC5Api(req, res)) return;
    const rawId = decodeURIComponent(p.slice("/api/chat/request/".length).split("/")[0] || "");
    if (!rawId || rawId.length > 200) {
      send(res, 400, { ok: false, error: "request id required" });
      return;
    }
    let row = getChatRequestById(rawId);
    if (!row) row = getChatRequestByClientId(rawId);
    if (!row) {
      send(res, 404, chatRequestStatusNotFoundBody());
      return;
    }
    // C5: exact tenant bind — request id alone is not authorization.
    const callerBind = tenantBindKeyFromOpts(c5Opts(req));
    const access = authorizeChatRequestObservation(row, callerBind);
    if (!access.ok) {
      // Internal mismatch reason only — public body must match not-found (no existence oracle).
      writeAudit({
        actor: "system",
        action: "CHAT_REQUEST_STATUS_DENIED",
        target: row.request_id,
        detail: `code=${access.code}|client=${row.client_request_id}`,
        ip: clientIp(req),
        tenantContext: c5Context(req),
        allowLegacyUnbound: c5AllowLegacy(req),
      });
      send(res, 404, chatRequestStatusNotFoundBody());
      return;
    }
    const userMessage = row.user_message_id
      ? getDbInternal()
          .prepare("SELECT * FROM chat_messages WHERE message_id = ?")
          .get(row.user_message_id)
      : null;
    const reply = row.assistant_message_id
      ? getDbInternal()
          .prepare("SELECT * FROM chat_messages WHERE message_id = ?")
          .get(row.assistant_message_id)
      : null;
    send(res, 200, {
      ok: true,
      observationOnly: true,
      ...serializeChatRequestStatus(row, {
        userMessage: serializeChatMessage(userMessage),
        reply: serializeChatMessage(reply),
      }),
    });
    return;
  }

  // Chat session-open: once-fire Stage 1 READ-ONLY acceptance probes (trusted path).
  // Not attached to GET /chat SSR, /api/live polls, or ordinary message sends.
  if (p === "/api/chat/session-open" && method === "POST") {
    if (!attachC5Api(req, res)) return;
    const body = await readBody(req);
    if (!csrfOrFailJson(req, res, body)) return;
    try {
      void body.threadId;
      void body.thread_id;
      const result = await runChatSessionOpenDiagnostics({
        force: body && body.force === true,
        tenantOpts: {
          tenantContext: c5Context(req),
          allowLegacyUnbound: c5AllowLegacy(req),
        },
      });
      const vaultContext = loadVaultSessionContext();
      writeAudit({
        actor: "michael",
        action: "CHAT_SESSION_OPEN_DIAGNOSTICS",
        target: result.reply?.message_id || result.opsThreadId || "session-open",
        detail: `${result.skipped ? "skipped" : result.ok ? "ran" : "error"}|${result.routeKind || CHAT_SESSION_OPEN_ROUTE_KIND}|ops=${result.opsThreadId || "cc_chat_ops"}`,
        ip: clientIp(req),
        tenantContext: c5Context(req),
        allowLegacyUnbound: c5AllowLegacy(req),
      });
      send(res, 200, {
        ok: result.ok !== false,
        skipped: !!result.skipped,
        reason: result.reason || null,
        chatUsable: result.chatUsable !== false,
        durationMs: result.durationMs ?? null,
        routeKind: result.routeKind || CHAT_SESSION_OPEN_ROUTE_KIND,
        activityLabel: chatActivityLabelForRoute(
          result.routeKind || CHAT_SESSION_OPEN_ROUTE_KIND,
        ),
        reply: serializeChatMessage(result.reply),
        localDiagnostics: !!result.localDiagnostics,
        sessionOpen: true,
        opsThreadId: result.opsThreadId || "cc_chat_ops",
        userThreadMutated: false,
        stage2aExecuted: false,
        writeOrRepair: false,
        arbitraryShell: false,
        fabricated: false,
        grantsSensitiveAuthority: false,
        error: result.error ? true : undefined,
        vaultContext,
      });
    } catch (e) {
      // Fail closed but keep Chat usable — never block session open on probe crash.
      send(res, 200, {
        ok: false,
        skipped: false,
        chatUsable: true,
        routeKind: CHAT_SESSION_OPEN_ROUTE_KIND,
        reply: null,
        localDiagnostics: false,
        sessionOpen: true,
        stage2aExecuted: false,
        writeOrRepair: false,
        arbitraryShell: false,
        fabricated: false,
        grantsSensitiveAuthority: false,
        error: sanitizeCcErrorMessage(e, c5Opts(req).tenantId),
      });
    }
    return;
  }

  if (!isConfigured() && p !== "/setup") {
    if (p === "/login") {
      redirect(res, "/setup");
      return;
    }
    if (method === "GET") {
      redirect(res, "/setup");
      return;
    }
  }

  if (p === "/setup" && method === "GET") {
    if (isConfigured()) {
      redirect(res, isBrowserAuthed(req) ? "/" : "/login");
      return;
    }
    page(
      req,
      res,
      "Setup",
      `<h1>First-run setup</h1>
       <p class="lede">Password is stored as a scrypt hash. Session secret is generated server-side and never shown.</p>
       <form method="post" action="/setup" class="form">
         <label>Password (min 12 chars) <input type="password" name="password" minlength="12" required autocomplete="new-password"/></label>
         <label>Confirm <input type="password" name="password2" minlength="12" required autocomplete="new-password"/></label>
         <button class="primary" type="submit">Save</button>
       </form>`,
    );
    return;
  }

  if (p === "/setup" && method === "POST") {
    const body = await readBody(req);
    const r = completeSetup(body);
    if (!r.ok) {
      page(req, res, "Setup", `<h1>Setup</h1><p class="bad">${escapeHtml(r.reason)}</p>`);
      return;
    }
    redirect(res, "/login");
    return;
  }

  if (p === "/login" && method === "GET") {
    if (isBrowserAuthed(req)) {
      redirect(res, "/");
      return;
    }
    page(
      req,
      res,
      "Sign in",
      `<h1>Sign in</h1>
       <form method="post" action="/login" class="form">
         <label>Password <input type="password" name="password" required autocomplete="current-password"/></label>
         <button class="primary" type="submit">Sign in</button>
       </form>
       <p class="note">A session lasts 12 hours. Eight wrong passwords lock this address for 15 minutes. Off this PC, only a Tailscale address can connect.</p>`,
    );
    return;
  }

  if (p === "/login" && method === "POST") {
    const body = await readBody(req);
    // C2A forge reject on login body (tenant keys)
    const forge = rejectClientTenantForge(body || {});
    if (!forge.ok) {
      send(res, 403, `Tenant Isolation C2A: ${forge.reason}`);
      return;
    }
    let loginOpts;
    try {
      loginOpts = buildLoginTenantContext();
    } catch (e) {
      send(res, 403, sanitizeCcErrorMessage(e));
      return;
    }
    const r = tryLogin(req, res, body.password, loginOpts);
    if (!r.ok) {
      send(res, 401, layout({ title: "Sign in", body: `<h1>Sign in</h1><p class="bad">${escapeHtml(r.reason)}</p>` }));
      return;
    }
    redirect(res, "/");
    return;
  }

  if (p === "/logout" && method === "POST") {
    const body = await readBody(req);
    if (!csrfOrFail(req, res, body)) return;
    const s = getSession(req);
    if (s?.sid) revokeSession(s.sid);
    clearSessionCookie(res, req);
    writeAudit({ actor: "michael", action: "LOGOUT", ip: clientIp(req) });
    redirect(res, "/login");
    return;
  }

  if (!requireAuth(req, res)) return;

  if (p === "/kill-switch" && method === "POST") {
    const body = await readBody(req);
    if (!csrfOrFail(req, res, body)) return;
    const enabled = body.enabled === "1";
    writeKillSwitch(enabled);
    writeAudit({
      actor: "michael",
      action: enabled ? "KILL_SWITCH_ON" : "KILL_SWITCH_OFF",
      ip: clientIp(req),
      tenantContext: c5Context(req),
      allowLegacyUnbound: c5AllowLegacy(req),
    });
    redirect(res, "/");
    return;
  }

  if (p === "/" && method === "GET") return homePage(req, res);
  if (p === "/chat" && method === "GET") return chatPage(req, res);
  if (p === "/chat" && method === "POST") {
    const body = await readBody(req);
    if (!csrfOrFail(req, res, body)) return;
    // Repair-4/11: legacy full-page send gets the same compare-only ACTIVE guard.
    // expectedThreadId NEVER selects write target; preserve original type.
    void body.threadId;
    void body.thread_id;
    const expectedThreadId =
      body.expectedThreadId === undefined ? null : body.expectedThreadId;
    try {
      const result = await sendRickChat({
        message: body.message,
        mintClientRequestIdIfMissing: true,
        expectedThreadId,
        userFacingSend: true,
        requireExpectedThreadId: true,
        tenantOpts: {
          tenantContext: c5Context(req),
          allowLegacyUnbound: c5AllowLegacy(req),
        },
      });
      if (mayWriteChatSendCompletionAudit(result)) {
        writeAudit({
          actor: "michael",
          action: "CHAT_SEND",
          target: result.reply?.message_id || result.taskCreated || result.requestId || "chat",
          detail: `${result.connection}|legacy|req=${result.requestId || ""}|state=${result.state || ""}`,
          ip: clientIp(req),
          tenantContext: c5Context(req),
          allowLegacyUnbound: c5AllowLegacy(req),
        });
      } else {
        writeAudit({
          actor: "michael",
          action: "CHAT_REQUEST_STATUS",
          target: result.requestId || "chat",
          detail: `state=${result.state}|replay=${!!result.replay}|legacy=1`,
          ip: clientIp(req),
          tenantContext: c5Context(req),
          allowLegacyUnbound: c5AllowLegacy(req),
        });
      }
      const flash = result.taskCreated
        ? `Task created ${result.taskCreated}`
        : result.ok
          ? "Message sent"
          : result.connection === "UNAVAILABLE"
            ? "RICK CONNECTION UNAVAILABLE"
            : "Chat backend error";
      chatPage(req, res, flash);
    } catch (e) {
      const code = e && e.code;
      const flash =
        code === CHAT_STALE_THREAD
          ? "CHAT_STALE_THREAD — active chat changed before this message was accepted. No action was executed."
          : code === CHAT_EXPECTED_THREAD_REQUIRED
            ? "CHAT_EXPECTED_THREAD_REQUIRED — missing compare-only thread precondition. No action was executed."
            : code === CHAT_IDENTITY_TYPE_INVALID
              ? "CHAT_IDENTITY_TYPE_INVALID — request/thread identity must be a string. No action was executed."
              : sanitizeCcErrorMessage(e, c5Opts(req).tenantId);
      chatPage(req, res, flash);
    }
    return;
  }
  if (p === "/tasks" && method === "GET") return tasksHubPage(req, res);
  if (p === "/tasks" && method === "POST") {
    const body = await readBody(req);
    if (!csrfOrFail(req, res, body)) return;
    try {
      const t = createManagedTask(
        {
          title: body.title,
          description: body.description,
          notes: body.notes,
          priority: body.priority,
          projectId: body.project_id || null,
          whenText: body.when_text,
          goalId: body.goal_id || null,
          authorityClass: body.authority_class,
          ready: body.ready === "1",
        },
        {
          tenantContext: c5Context(req),
          allowLegacyUnbound: c5AllowLegacy(req),
        },
      );
      writeAudit({
        actor: "michael",
        action: "TASK_MANAGED_CREATE",
        target: t.id,
        detail: t.workflowState,
        ip: clientIp(req),
        tenantContext: c5Context(req),
        allowLegacyUnbound: c5AllowLegacy(req),
      });
      tasksHubPage(
        req,
        res,
        t.approvalRequired
          ? `Created ${t.id} — WAITING FOR YOU`
          : `Created ${t.id} · ${t.workflowState}`,
      );
    } catch (e) {
      tasksHubPage(req, res, sanitizeCcErrorMessage(e, c5Opts(req).tenantId));
    }
    return;
  }
  if (p === "/tasks/transition" && method === "POST") {
    const body = await readBody(req);
    if (!csrfOrFail(req, res, body)) return;
    try {
      const t = transitionTask(body.task_id, body.to_state, {
        actor: "michael",
        reason: body.reason || null,
      });
      writeAudit({
        actor: "michael",
        action: "TASK_TRANSITION",
        target: t.id,
        detail: t.workflowState,
        ip: clientIp(req),
        tenantContext: c5Context(req),
        allowLegacyUnbound: c5AllowLegacy(req),
      });
      tasksHubPage(req, res, `Task ${t.id} → ${t.workflowState} (no authority granted)`);
    } catch (e) {
      tasksHubPage(req, res, sanitizeCcErrorMessage(e, c5Opts(req).tenantId));
    }
    return;
  }
  if (p === "/activity" && method === "GET") return activityPage(req, res);

  // Roadmap #9 Slice-1 — Searchable Evidence Browser (GET-only)
  if (p === "/evidence" || p.startsWith("/evidence/")) {
    if (method !== "GET") {
      send(
        res,
        405,
        "Evidence Browser is read-only — mutation methods not allowed",
      );
      return;
    }
    if (p === "/evidence") {
      return evidenceListPage(req, res);
    }
    const rest = p.slice("/evidence/".length);
    const parts = rest.split("/").filter(Boolean);
    if (parts.length >= 2) {
      const sourceType = decodeURIComponent(parts[0] || "");
      const id = decodeURIComponent(parts.slice(1).join("/") || "");
      if (!SOURCE_TYPES.includes(sourceType)) {
        send(res, 404, "Unknown evidence source type");
        return;
      }
      return evidenceDetailPage(req, res, sourceType, id);
    }
    send(res, 404, "Not found");
    return;
  }

  if (p === "/export" && method === "GET") {
    try {
      const kind = String(url.searchParams.get("kind") || "income_summary");
      const format = String(url.searchParams.get("format") || "json");
      const out = exportAs(kind, format, {
        period: url.searchParams.get("period") || undefined,
        projectKey: url.searchParams.get("project") || undefined,
        goalId: url.searchParams.get("goal_id") || undefined,
      });
      res.writeHead(200, {
        "Content-Type": out.contentType,
        "Content-Disposition": `attachment; filename="${out.filename}"`,
        "Cache-Control": "no-store",
      });
      res.end(out.body);
    } catch (e) {
      send(res, 400, "text/plain; charset=utf-8", String(e.message || e));
    }
    return;
  }
  if (p === "/reports" && method === "GET") return reportsPage(req, res);
  if (p === "/opportunities" && method === "GET") return opportunitiesPage(req, res);
  if (p.startsWith("/opportunities/") && method === "GET") {
    const id = decodeURIComponent(p.slice("/opportunities/".length).split("/")[0] || "");
    if (
      id &&
      id !== "scan" &&
      id !== "task" &&
      id !== "disposition" &&
      id !== "intake"
    ) {
      return opportunityDetailPage(req, res, id);
    }
  }
  if (p === "/opportunities/intake" && method === "POST") {
    const body = await readBody(req);
    if (!csrfOrFail(req, res, body)) return;
    try {
      const tenantBindKey = tenantBindKeyFromOpts(c5Opts(req));
      if (isCcMultiTenantEnforced()) {
        if (!tenantBindKey.startsWith("BOUND:") || tenantBindKey === "BOUND:") {
          throw new Error("WAKE_TENANT_BIND_REQUIRED:MULTI_TENANT_ENFORCEMENT");
        }
      }
      const result = createOpportunityIntake({
        description: body.description,
        title: body.title,
        source: body.source,
        notes: body.notes,
        category: body.category || body.lane,
        priority: body.priority,
        wakeContext: { tenantBindKey },
      });
      writeAudit({
        actor: "michael",
        action: "OPPORTUNITY_INTAKE",
        target: result.opportunityId,
        detail: result.created
          ? `created=1 disposition=${result.disposition} wake=${result.wakeEvent ? 1 : 0}`
          : `duplicate=1 rejected=${result.rejected ? 1 : 0} parked=${result.parked ? 1 : 0}`,
        ip: clientIp(req),
        tenantContext: c5Context(req),
        allowLegacyUnbound: c5AllowLegacy(req),
      });
      if (result.created && result.wakeEvent) {
        try {
          writeAudit({
            actor: "system",
            action: "WAKE_MARKER_WRITTEN",
            target: result.opportunityId,
            detail: JSON.stringify({
              eventId: result.wakeEvent.eventId,
              eventType: result.wakeEvent.eventType,
              targetKey: result.wakeEvent.targetKey,
              tenantBindKey: result.wakeEvent.tenantBindKey,
            }),
            ip: clientIp(req),
            tenantContext: c5Context(req),
            allowLegacyUnbound: c5AllowLegacy(req),
          });
        } catch {
          /* marker audit best-effort; opportunity already durable */
        }
        try {
          projectIntakeWakeAndRequestDrain(result);
        } catch (projErr) {
          writeAudit({
            actor: "system",
            action: "WAKE_DELIVERY_DEGRADED",
            target: result.opportunityId,
            detail: String(projErr?.message || projErr).slice(0, 400),
            ip: clientIp(req),
            tenantContext: c5Context(req),
            allowLegacyUnbound: c5AllowLegacy(req),
          });
        }
      }
      const flash = result.created
        ? `Added ${result.opportunityId} to queue (NEW · IDEA_ONLY). Saved for later analysis — no research/agents started.`
        : `Already queued as ${result.opportunityId}${result.rejected ? " (REJECTED — not reopened)" : result.parked ? " (PARKED — not reopened)" : ""}`;
      opportunitiesPage(req, res, flash);
    } catch (e) {
      opportunitiesPage(req, res, sanitizeCcErrorMessage(e, c5Opts(req).tenantId));
    }
    return;
  }
  if (p === "/opportunities/scan" && method === "POST") {
    const body = await readBody(req);
    if (!csrfOrFail(req, res, body)) return;
    try {
      const receipt = runOpportunityScan({
        seedQuestion: body.seed_question,
        lane: body.lane || undefined,
      });
      writeAudit({
        actor: "michael",
        action: "OPPORTUNITY_SCAN",
        target: receipt.SCAN_ID,
        detail: `new=${receipt.OPPORTUNITIES_NEW} dup=${receipt.DUPLICATES_SUPPRESSED}`,
        ip: clientIp(req),
        tenantContext: c5Context(req),
        allowLegacyUnbound: c5AllowLegacy(req),
      });
      opportunitiesPage(
        req,
        res,
        `Scan ${receipt.SCAN_ID}: new ${receipt.OPPORTUNITIES_NEW}, updated ${receipt.OPPORTUNITIES_UPDATED}, duplicates ${receipt.DUPLICATES_SUPPRESSED}${receipt.HEURISTIC_ONLY ? " (HEURISTIC_ONLY)" : ""}`,
      );
    } catch (e) {
      opportunitiesPage(req, res, sanitizeCcErrorMessage(e, c5Opts(req).tenantId));
    }
    return;
  }
  if (p === "/opportunities/task" && method === "POST") {
    const body = await readBody(req);
    if (!csrfOrFail(req, res, body)) return;
    const oid = String(body.opportunity_id || "");
    try {
      const { task } = createTaskFromOpportunity(oid, c5Opts(req));
      writeAudit({
        actor: "michael",
        action: "OPPORTUNITY_TO_TASK",
        target: oid,
        detail: task.id,
        ip: clientIp(req),
        tenantContext: c5Context(req),
        allowLegacyUnbound: c5AllowLegacy(req),
      });
      opportunityDetailPage(
        req,
        res,
        oid,
        `Created task ${task.id} (canonical store — no authority bypass)`,
      );
    } catch (e) {
      opportunityDetailPage(
        req,
        res,
        oid,
        sanitizeCcErrorMessage(e, c5Opts(req).tenantId),
      );
    }
    return;
  }
  if (p === "/opportunities/disposition" && method === "POST") {
    const body = await readBody(req);
    if (!csrfOrFail(req, res, body)) return;
    const oid = String(body.opportunity_id || "");
    try {
      const detail = setOpportunityDisposition(oid, body.disposition);
      writeAudit({
        actor: "michael",
        action: "OPPORTUNITY_DISPOSITION",
        target: oid,
        detail: String(body.disposition || ""),
        ip: clientIp(req),
        tenantContext: c5Context(req),
        allowLegacyUnbound: c5AllowLegacy(req),
      });
      opportunityDetailPage(
        req,
        res,
        oid,
        `Disposition → ${detail?.disposition || body.disposition}`,
      );
    } catch (e) {
      opportunityDetailPage(
        req,
        res,
        oid,
        sanitizeCcErrorMessage(e, c5Opts(req).tenantId),
      );
    }
    return;
  }
  if (p === "/reports/snapshot" && method === "POST") {
    const body = await readBody(req);
    if (!csrfOrFail(req, res, body)) return;
    try {
      const reportType = String(body.report_type || "EXECUTIVE").toUpperCase();
      const period = body.period || "THIS_MONTH";
      const snap = createReportSnapshot(reportType, {
        period,
        projectKey: body.project_key || undefined,
        goalId: body.goal_id || undefined,
      });
      writeAudit({
        actor: "michael",
        action: "REPORT_SNAPSHOT_CREATE",
        target: snap.snapshotId,
        detail: reportType,
        ip: clientIp(req),
        tenantContext: c5Context(req),
        allowLegacyUnbound: c5AllowLegacy(req),
      });
      page(
        req,
        res,
        "Reports",
        reportsPageHtml({
          csrf: getCsrf(req),
          flash: `Snapshot ${snap.snapshotId} saved (evidence only)`,
          period,
          type: reportType,
          projectKey: body.project_key || "",
          goalId: body.goal_id || "",
        }),
      );
    } catch (e) {
      page(
        req,
        res,
        "Reports",
        reportsPageHtml({
          csrf: getCsrf(req),
          flash: sanitizeCcErrorMessage(e, c5Opts(req).tenantId),
          period: body.period || "THIS_MONTH",
          type: body.report_type || "EXECUTIVE",
          projectKey: body.project_key || "",
          goalId: body.goal_id || "",
        }),
      );
    }
    return;
  }
  if (p === "/reports/executive" && method === "GET") {
    try {
      const period = String(url.searchParams.get("period") || "THIS_MONTH");
      const report = buildExecutiveReport(period);
      send(res, 200, "application/json; charset=utf-8", JSON.stringify(report, null, 2));
    } catch (e) {
      send(res, 400, "text/plain; charset=utf-8", String(e.message || e));
    }
    return;
  }
  if (p === "/reports/goal" && method === "GET") {
    try {
      const report = buildGoalPerformanceReport(url.searchParams.get("goal_id") || undefined);
      send(res, 200, "application/json; charset=utf-8", JSON.stringify(report, null, 2));
    } catch (e) {
      send(res, 400, "text/plain; charset=utf-8", String(e.message || e));
    }
    return;
  }
  if (p === "/reports/project" && method === "GET") {
    try {
      const report = buildProjectPerformanceReport(
        url.searchParams.get("project") || "",
        url.searchParams.get("period") || "THIS_MONTH",
      );
      send(res, 200, "application/json; charset=utf-8", JSON.stringify(report, null, 2));
    } catch (e) {
      send(res, 400, "text/plain; charset=utf-8", String(e.message || e));
    }
    return;
  }
  if (p === "/market" && method === "GET") {
    page(req, res, "Market", marketPageHtml());
    return;
  }
  if (p === "/income" && method === "GET") return incomePage(req, res);
  if (p === "/income/sync" && method === "POST") {
    const body = await readBody(req);
    if (!csrfOrFail(req, res, body)) return;
    try {
      const result = await syncProvider(body.source_id, {
        allowFixture: process.env.RICK_CC_PROVIDER_FIXTURE === "1",
      });
      writeAudit({
        actor: "michael",
        action: "INCOME_PROVIDER_SYNC",
        target: body.source_id,
        detail: result.syncId,
        ip: clientIp(req),
        tenantContext: c5Context(req),
        allowLegacyUnbound: c5AllowLegacy(req),
      });
      incomePage(
        req,
        res,
        result.isDemo
          ? `Synced ${body.source_id} (DEMO DATA) — not production settled`
          : `Synced ${body.source_id} (read-only)`,
      );
    } catch (e) {
      incomePage(req, res, sanitizeCcErrorMessage(e, c5Opts(req).tenantId));
    }
    return;
  }
  if (p === "/income/manual" && method === "POST") {
    const body = await readBody(req);
    if (!csrfOrFail(req, res, body)) return;
    try {
      const entry = createManualIncomeEntry({
        sourceLabel: body.source_label,
        amount: body.amount,
        entryDate: body.entry_date,
        revenueKind: body.revenue_kind,
        expenseAmount: body.expense_amount,
        notes: body.notes,
      });
      writeAudit({
        actor: "michael",
        action: "MANUAL_INCOME_CREATE",
        target: entry.entry_id,
        detail: entry.revenue_kind,
        ip: clientIp(req),
        tenantContext: c5Context(req),
        allowLegacyUnbound: c5AllowLegacy(req),
      });
      incomePage(req, res, `Added MANUAL entry ${entry.entry_id}`);
    } catch (e) {
      incomePage(req, res, sanitizeCcErrorMessage(e, c5Opts(req).tenantId));
    }
    return;
  }
  if (p === "/money-goals" && method === "GET") return moneyGoalsPage(req, res);
  if (p === "/money-goals" && method === "POST") {
    const body = await readBody(req);
    if (!csrfOrFail(req, res, body)) return;
    try {
      const g = createMoneyGoal({
        goalName: body.goal_name,
        targetAmount: body.target_amount,
        timePeriod: body.time_period,
        startDate: body.start_date || null,
        deadline: body.deadline || null,
        scope: body.scope,
        scopeRef: body.scope_ref || null,
        status: "ACTIVE",
      });
      writeAudit({
        actor: "michael",
        action: "MONEY_GOAL_CREATE",
        target: g.goalId,
        ip: clientIp(req),
        tenantContext: c5Context(req),
        allowLegacyUnbound: c5AllowLegacy(req),
      });
      moneyGoalsPage(req, res, `Created goal ${g.goalId}`);
    } catch (e) {
      moneyGoalsPage(req, res, sanitizeCcErrorMessage(e, c5Opts(req).tenantId));
    }
    return;
  }
  if (p === "/money-goals/status" && method === "POST") {
    const body = await readBody(req);
    if (!csrfOrFail(req, res, body)) return;
    try {
      const g = setGoalStatus(body.goal_id, body.status);
      writeAudit({
        actor: "michael",
        action: "MONEY_GOAL_STATUS",
        target: g.goalId,
        detail: g.status,
        ip: clientIp(req),
        tenantContext: c5Context(req),
        allowLegacyUnbound: c5AllowLegacy(req),
      });
      moneyGoalsPage(req, res, `Goal ${g.goalId} → ${g.status}`);
    } catch (e) {
      moneyGoalsPage(req, res, sanitizeCcErrorMessage(e, c5Opts(req).tenantId));
    }
    return;
  }
  if (p === "/budget" && method === "GET") return budgetPage(req, res);
  if (p === "/ads" && method === "GET") return adsPage(req, res);
  if (p === "/system" && method === "GET") return systemHubPage(req, res);
  if (p === "/system/sync" && method === "GET") return systemSyncPage(req, res);
  if (p === "/system/sync" && method !== "GET") {
    send(
      res,
      405,
      "SYNC & REPAIR UI is read-only — mutation methods not allowed from Control Center",
    );
    return;
  }
  if (p === "/multi-ai" && method === "GET") return multiAiPage(req, res);
  if (p.startsWith("/multi-ai/agents/") && method === "GET") {
    const id = decodeURIComponent(p.slice("/multi-ai/agents/".length).split("/")[0] || "");
    return multiAiAgentPage(req, res, id);
  }
  if (p.startsWith("/multi-ai/runs/") && method === "GET") {
    const id = decodeURIComponent(p.slice("/multi-ai/runs/".length).split("/")[0] || "");
    return multiAiRunPage(req, res, id);
  }
  if (p.startsWith("/multi-ai/") && method !== "GET") {
    send(
      res,
      405,
      "MULTI-AI surface is read-only from Control Center — mutations require auth/CSRF via canonical runtimes only",
    );
    return;
  }
  if (p === "/controller" && method === "GET") return facControllerPage(req, res);
  if (p === "/roadmap" && method === "GET") return facRoadmapPage(req, res);
  if (p === "/workers" && method === "GET") return facWorkersPage(req, res);
  if (p === "/permanent-ai-team" && method === "GET") return facPermanentAiTeamPage(req, res);
  if (p === "/event-stream" && method === "GET") return facEventStreamPage(req, res);
  if (p === "/health" && method === "GET") return facHealthPage(req, res);
  if (p === "/api/fac" && method === "GET") {
    send(res, 200, loadFacSnapshot());
    return;
  }
  if (p === "/ops" && method === "GET") return liveOpsPage(req, res);
  if (p === "/human-gate-policy" && method === "GET") {
    return humanGatePolicyPage(req, res);
  }
  if (p === "/human-gate-policy" && method !== "GET") {
    send(res, 405, "Human-Gate Policy is read-only");
    return;
  }
  if (p === "/night-shift" && method === "GET") return nightShiftPage(req, res);
  if (p === "/night-shift" && method !== "GET") {
    send(res, 405, "NIGHT SHIFT STATUS is read-only — mutation methods not allowed");
    return;
  }
  if (p === "/perimeter" && method === "GET") return perimeterPage(req, res);
  if (p === "/perimeter" && method !== "GET") {
    send(res, 405, "HOST PERIMETER STATUS is read-only — mutation methods not allowed");
    return;
  }
  if (p === "/worker-isolation" && method === "GET") return workerIsolationPage(req, res);
  if (p === "/worker-isolation" && method !== "GET") {
    send(res, 405, "WORKER ISOLATION STATUS is read-only — mutation methods not allowed");
    return;
  }
  if (p === "/cloud-local-transport" && method === "GET") {
    return cloudLocalTransportPage(req, res);
  }
  if (p === "/cloud-local-transport" && method !== "GET") {
    send(
      res,
      405,
      "CLOUD ↔ LOCAL TRANSPORT STATUS is read-only — mutation methods not allowed",
    );
    return;
  }
  if (p === "/monitoring" && method === "GET") return monitoringPage(req, res);
  if (p === "/monitoring" && method !== "GET") {
    send(
      res,
      405,
      "MONITORING STATUS is read-only — mutation methods not allowed",
    );
    return;
  }
  if (p === "/recovery" && method === "GET") return recoveryPage(req, res);
  if (p === "/recovery" && method !== "GET") {
    send(
      res,
      405,
      "RECOVERY STATUS is read-only — mutation methods not allowed",
    );
    return;
  }
  if (p === "/tenant-isolation" && method === "GET") {
    return tenantIsolationPage(req, res);
  }
  if (p === "/tenant-isolation" && method !== "GET") {
    send(
      res,
      405,
      "TENANT ISOLATION STATUS is read-only — mutation methods not allowed",
    );
    return;
  }
  if (p === "/runtime-sync" && method === "GET") {
    return runtimeSyncPage(req, res);
  }
  if (p === "/runtime-sync" && method !== "GET") {
    send(
      res,
      405,
      "RUNTIME SYNC STATUS is read-only — mutation methods not allowed",
    );
    return;
  }
  if (p === "/tasks/command" && method === "GET") return taskCommandPage(req, res);
  if (p === "/tasks/command" && method === "POST") {
    const body = await readBody(req);
    if (!csrfOrFail(req, res, body)) return;
    try {
      const cmd = createTaskCommand({
        rawText: body.raw_text,
        projectId: body.project_id || null,
        tenantContext: c5Context(req),
        allowLegacyUnbound: c5AllowLegacy(req),
      });
      writeAudit({
        actor: "michael",
        action: "TASK_COMMAND_CREATE",
        target: cmd.id,
        detail: cmd.sensitivity,
        ip: clientIp(req),
        tenantContext: c5Context(req),
        allowLegacyUnbound: c5AllowLegacy(req),
      });
      const flash = cmd.humanAttentionRequired
        ? `Submitted ${cmd.id} — HUMAN ATTENTION REQUIRED (${cmd.human_attention_reason})`
        : `Submitted ${cmd.id} · lifecycle ${cmd.lifecycle}`;
      taskCommandPage(req, res, flash);
    } catch (e) {
      taskCommandPage(req, res, sanitizeCcErrorMessage(e, c5Opts(req).tenantId));
    }
    return;
  }
  if (p === "/tasks/command/advance" && method === "POST") {
    const body = await readBody(req);
    if (!csrfOrFail(req, res, body)) return;
    const gated = requireTaskCommandForTenant(body.command_id, c5Opts(req));
    const cmd = gated
      ? advanceTaskCommand(body.command_id, {
          openAiDecision: body.openai_decision || "approve",
          testsPass: body.tests_pass !== "false",
        })
      : null;
    writeAudit({
      actor: "michael",
      action: "TASK_COMMAND_ADVANCE",
      target: cmd?.id || "denied",
      detail: cmd?.lifecycle || "not_found",
      ip: clientIp(req),
      tenantContext: c5Context(req),
      allowLegacyUnbound: c5AllowLegacy(req),
    });
    taskCommandPage(
      req,
      res,
      cmd ? `Advanced ${cmd.id} → ${cmd.lifecycle}` : "Not found",
    );
    return;
  }
  if (p === "/inbox" && method === "GET") return inboxPage(req, res);
  if (p === "/inbox" && method === "POST") {
    const body = await readBody(req);
    if (!csrfOrFail(req, res, body)) return;
    try {
      const t = createTask({
        title: body.title,
        notes: body.notes,
        projectId: body.project_id || null,
        tenantContext: c5Context(req),
        allowLegacyUnbound: c5AllowLegacy(req),
      });
      writeAudit({
        actor: "michael",
        action: "TASK_CREATE",
        target: t.id,
        ip: clientIp(req),
        tenantContext: c5Context(req),
        allowLegacyUnbound: c5AllowLegacy(req),
      });
      inboxPage(req, res, `Created ${t.id}`);
    } catch (e) {
      inboxPage(req, res, sanitizeCcErrorMessage(e, c5Opts(req).tenantId));
    }
    return;
  }
  if (p === "/inbox/queue" && method === "POST") {
    const body = await readBody(req);
    if (!csrfOrFail(req, res, body)) return;
    const t = updateTaskStatusForTenant(body.task_id, "queued", c5Opts(req));
    writeAudit({
      actor: "michael",
      action: "TASK_QUEUE",
      target: t?.id || "denied",
      ip: clientIp(req),
      tenantContext: c5Context(req),
      allowLegacyUnbound: c5AllowLegacy(req),
    });
    redirect(res, t ? "/queue" : "/inbox");
    return;
  }
  if (p === "/queue" && method === "GET") return queuePage(req, res);
  if (p === "/queue/activate" && method === "POST") {
    const body = await readBody(req);
    if (!csrfOrFail(req, res, body)) return;
    const t = updateTaskStatusForTenant(body.task_id, "active", c5Opts(req));
    writeAudit({
      actor: "michael",
      action: "TASK_ACTIVATE",
      target: t?.id || "denied",
      ip: clientIp(req),
      tenantContext: c5Context(req),
      allowLegacyUnbound: c5AllowLegacy(req),
    });
    redirect(res, t ? "/jobs" : "/queue");
    return;
  }
  if (p === "/jobs" && method === "GET") return jobsPage(req, res);
  if (p === "/approvals" && method === "GET") return approvalsPage(req, res);
  if (p === "/approvals/bound" && method === "POST") {
    const body = await readBody(req);
    if (!csrfOrFail(req, res, body)) return;
    const decision = String(body.decision || "").toUpperCase();
    const approvalId = String(body.approval_id || "");
    const expectedBind = {
      expectedStatus: body.expected_status,
      expectedActionType: body.expected_action_type,
      expectedResourceTarget: body.expected_resource_target,
      prHead: body.pr_head,
      diffHash: body.diff_hash,
      reviewId: body.review_id,
    };
    const auditBind = {
      actionType: normalizeApprovalBindField(body.expected_action_type),
      resourceTarget: normalizeApprovalBindField(body.expected_resource_target),
      prHead: normalizeApprovalBindField(body.pr_head),
      diffHash: normalizeApprovalBindField(body.diff_hash),
      reviewId: normalizeApprovalBindField(body.review_id),
      expectedStatus: normalizeApprovalBindField(body.expected_status),
    };
    let previousState = null;
    try {
      // Authoritative decision-time recheck — exact rendered bind identity.
      const recheck = recheckBoundApprovalForDecision(approvalId, expectedBind);
      previousState = recheck.approval?.status || null;
      if (!recheck.ok) {
        writeAudit({
          actor: "michael",
          action: "BOUND_APPROVAL_DECISION",
          target: approvalId || "missing",
          detail: JSON.stringify({
            humanAction: decision,
            previousState,
            resultingState: previousState,
            success: false,
            failureReason: recheck.reason || "STALE_CONFLICT",
            ...auditBind,
            currentActionType: recheck.approval?.actionType ?? null,
            currentResourceTarget: recheck.approval?.resourceTarget ?? null,
            currentPrHead: recheck.approval?.prHead ?? null,
            currentDiffHash: recheck.approval?.diffHash ?? null,
            currentReviewId: recheck.approval?.reviewId ?? null,
          }),
          ip: clientIp(req),
          tenantContext: c5Context(req),
          allowLegacyUnbound: c5AllowLegacy(req),
        });
        approvalsPage(
          req,
          res,
          `STALE/CONFLICT: ${recheck.reason || "bind mismatch"} — refresh the view`,
        );
        return;
      }
      previousState = recheck.approval.status;
      const a = recordApprovalDecision(approvalId, decision, {
        actor: "michael",
        expectedActionType: normalizeApprovalBindField(body.expected_action_type) || undefined,
        expectedResourceTarget:
          normalizeApprovalBindField(body.expected_resource_target) || undefined,
        // Tip fields: pass through even when null so recordApprovalDecision tip
        // revalidation sees presence; empty normalized nulls omit tipBind keys.
        ...(normalizeApprovalBindField(body.pr_head) != null
          ? { prHead: normalizeApprovalBindField(body.pr_head) }
          : {}),
        ...(normalizeApprovalBindField(body.diff_hash) != null
          ? { diffHash: normalizeApprovalBindField(body.diff_hash) }
          : {}),
        ...(normalizeApprovalBindField(body.review_id) != null
          ? { reviewId: normalizeApprovalBindField(body.review_id) }
          : {}),
      });
      writeAudit({
        actor: "michael",
        action: "BOUND_APPROVAL_DECISION",
        target: a.approvalId,
        detail: JSON.stringify({
          humanAction: decision,
          previousState,
          resultingState: a.status,
          success: true,
          actionType: a.actionType,
          resourceTarget: a.resourceTarget,
          prHead: a.prHead ?? null,
          diffHash: a.diffHash ?? null,
          reviewId: a.reviewId ?? null,
          requestedAction: a.requestedAction,
        }),
        ip: clientIp(req),
        tenantContext: c5Context(req),
        allowLegacyUnbound: c5AllowLegacy(req),
      });
      approvalsPage(
        req,
        res,
        `Decision ${decision} recorded for ${a.approvalId} — execution NOT performed`,
      );
    } catch (e) {
      const msg = sanitizeCcErrorMessage(e, c5Opts(req).tenantId);
      writeAudit({
        actor: "michael",
        action: "BOUND_APPROVAL_DECISION",
        target: approvalId || "unknown",
        detail: JSON.stringify({
          humanAction: decision,
          previousState,
          resultingState: previousState,
          success: false,
          failureReason: msg,
          ...auditBind,
        }),
        ip: clientIp(req),
        tenantContext: c5Context(req),
        allowLegacyUnbound: c5AllowLegacy(req),
      });
      approvalsPage(req, res, `STALE/CONFLICT: ${msg}`);
    }
    return;
  }
  if (p === "/health/fix" && method === "POST") {
    const body = await readBody(req);
    if (!csrfOrFail(req, res, body)) return;
    const result = runHealthFix({ status: readKeepaliveStatus() });
    const flash = result.ok
      ? `Fix ${result.action}: ${result.note}. This page did not merge.`
      : `Fix refused: ${result.note}`;
    facHealthPage(req, res, flash);
    return;
  }
  if (p === "/approvals/discord-gate" && method === "POST") {
    const body = await readBody(req);
    if (!csrfOrFail(req, res, body)) return;
    const result = decideDiscordGate({
      gateId: body.gate_id,
      decision: body.decision,
      actor: "michael",
    });
    const flash = result.ok
      ? `${result.status} recorded on ${result.gateId}. Rick merges from that gate. This page did not merge.`
      : `Refused: ${result.reason}`;
    approvalsPage(req, res, flash);
    return;
  }
  if (p === "/approvals/approve" && method === "POST") {
    const body = await readBody(req);
    if (!csrfOrFail(req, res, body)) return;
    const result = approveBound({
      boundStageId: body.stage_id,
      boundTaskId: body.task_id,
      boundApprovalId: body.approval_id,
      actor: "michael",
      ip: clientIp(req),
      stage: stageFlagsForApprove(body.stage_id),
      tenantContext: c5Context(req),
      allowLegacyUnbound: c5AllowLegacy(req),
    });
    const flash = result.ok
      ? `APPROVE consumed (${result.receipt?.id}) requested/attempted/verified`
      : `APPROVE refused: ${result.reason}`;
    approvalsPage(req, res, flash);
    return;
  }
  if (p === "/review" && method === "GET") return reviewPage(req, res);
  if (p === "/audits" && method === "GET") return auditsPage(req, res);
  if (p.startsWith("/audits/") && method === "GET") {
    const stageId = decodeURIComponent(p.slice("/audits/".length).split("/")[0] || "");
    return auditDetailPage(req, res, stageId);
  }
  if (p.startsWith("/audits/") && p.endsWith("/ask") && method === "POST") {
    const body = await readBody(req);
    if (!csrfOrFail(req, res, body)) return;
    const stageId = decodeURIComponent(
      p.slice("/audits/".length).replace(/\/ask$/, ""),
    );
    const queued = appendAuditAsk({
      stageId,
      question: body.question,
      actor: "michael",
    });
    writeAudit({
      actor: "michael",
      action: "AUDIT_ASK_OPENAI",
      target: stageId,
      detail: `${queued.id}: ${String(body.question || "").slice(0, 400)}`,
      ip: clientIp(req),
    });
    insertSystemEvent(
      "AUDIT_ASK",
      `stage=${stageId} id=${queued.id} q=${String(body.question || "").slice(0, 120)}`,
    );
    auditDetailPage(
      req,
      res,
      stageId,
      `Observational ask ${queued.id} queued — continuous development not paused`,
    );
    return;
  }
  if (p === "/projects" && method === "GET") return projectsHubPage(req, res);
  if (p.startsWith("/projects/") && method === "GET") {
    const key = decodeURIComponent(p.slice("/projects/".length).split("/")[0] || "");
    if (key) return projectDetailPage(req, res, key);
  }
  if (p === "/projects" && method === "POST") {
    const body = await readBody(req);
    if (!csrfOrFail(req, res, body)) return;
    try {
      const p0 = createProject({
        name: body.name,
        notes: body.notes,
        tenantContext: c5Context(req),
        allowLegacyUnbound: c5AllowLegacy(req),
      });
      projectsHubPage(req, res, `Created ${p0.id}`);
    } catch (e) {
      projectsHubPage(req, res, sanitizeCcErrorMessage(e, c5Opts(req).tenantId));
    }
    return;
  }
  if (p === "/status" && method === "GET") return statusPage(req, res);
  if (p === "/logs" && method === "GET") return logsPage(req, res);
  if (p === "/receipts" && method === "GET") return receiptsPage(req, res);
  if (p === "/settings" && method === "GET") return settingsPage(req, res);
  if (p === "/settings/revoke" && method === "POST") {
    const body = await readBody(req);
    if (!csrfOrFail(req, res, body)) return;
    const ok = revokeSessionForTenant(body.sid, c5Opts(req));
    writeAudit({
      actor: "michael",
      action: "SESSION_REVOKE",
      target: ok ? body.sid : "denied",
      ip: clientIp(req),
      tenantContext: c5Context(req),
      allowLegacyUnbound: c5AllowLegacy(req),
    });
    settingsPage(req, res, ok ? "Session revoked" : "Not found");
    return;
  }
  if (p === "/settings/signout-all" && method === "POST") {
    const body = await readBody(req);
    if (!csrfOrFail(req, res, body)) return;
    const scope = revokeAllSessionsForTenant(c5Opts(req));
    clearSessionCookie(res, req);
    writeAudit({
      actor: "michael",
      action: "SIGNOUT_ALL",
      detail: scope.revokedScope,
      ip: clientIp(req),
      tenantContext: c5Context(req),
      allowLegacyUnbound: c5AllowLegacy(req),
    });
    redirect(res, "/login");
    return;
  }

  send(res, 404, "Not found");
});

server.listen(PORT, HOST, () => {
  console.log(`Rick Control Center Stage 1 http://${HOST}:${PORT}`);
  // Item #8: arm wake consumer ONLY after exclusive listen ownership.
  // Ready (drain/claim) stays false until runWakeStartupRecovery finishes
  // reconcile+orphan — HTTP intake may project+defer drain during that window.
  try {
    armWakeConsumerAfterExclusiveListen();
    runWakeStartupRecovery().catch((err) => {
      console.error(
        "wake startup recovery failed:",
        err && err.message ? err.message : err,
      );
    });
  } catch (err) {
    console.error(
      "wake consumer arm failed:",
      err && err.message ? err.message : err,
    );
  }
});

function shutdown() {
  server.close();
  closeDb();
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

export { server, getDb };
