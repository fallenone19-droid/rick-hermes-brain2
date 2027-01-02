/**
 * Rick Control Center — Stage 3 core + Stage A shell + Stage B usable day-to-day.
 * Development control surface only. No spend / publish / deploy / shell.
 * Multi-Agent Slice A STARTED (IN_PROGRESS). BOG CLOSED. Decision D NOT_AUTHORIZED.
 */
import { subscribeChatStream, chatInFlight } from "./lib/chat-stream.js";
import { requestStop } from "./lib/guardrails.js";
import { stopWorkersFor } from "./lib/build-plan.js";
import { askMorty } from "./lib/morty-client.js";
import { mortyChatPageHtml } from "./lib/morty-chat-page.js";
import { assistantId, assistantName, claimJob, bindClaim, listReceipts, getReceipt, deleteReceipt, STATUS_LABELS } from "./lib/job-receipts.js";
import { saveJobExample } from "./lib/job-examples.js";
import { serversByUrl } from "./lib/run-harness.js";
import { auditedSandboxDecision, sandboxSummary } from "./lib/chat-sandbox.js";
import { executeRickSecurityTool } from "./lib/rick-security-tools.js";
import { startInspection, jobInspectionInFlight, plainReason, MAX_ROUNDS, JOB_INSPECT_NOT_BUILT, JOB_INSPECT_BUSY, JOB_INSPECT_BUILDING } from "./lib/job-inspector.js";
import { saveChatFile, readChatFileBytes, readRawBody, serveHeaders, MAX_FILE_BYTES, CHAT_FILE_ERRORS } from "./lib/chat-files.js";
import { serveDelivery } from "./lib/deliver.js";
import { applyShelfAction, listThreadsForView, shelfCounts, purgeExpiredTrash, CHAT_THREAD_ACTIVE_PROTECTED } from "./lib/chat-thread-shelf.js";
import { recordMichaelActivity } from "./lib/michael-time.js";
import { plainWorkerNote } from "./lib/plain-english.js";
import { assertNotLivePort } from "./lib/live-port-guard.js";
import { bindHostsOrExit } from "./lib/bind-host.js";
import http from "node:http";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { webSearch } from "./lib/web-search.js";
import { askDirect } from "./lib/stronger-model.js";
import { gradeDirect } from "./lib/design-grader.js";
import path from "node:path";
import { loadEnvFile, appRoot, dataDir } from "./lib/env.js";
// Rick never asks himself to search the web (lib/web-search.js rickSearchBridge): he has his own key.
process.env.RICK_WEB_SEARCH_SELF = "1";
// The token Morty needs to ask Rick to search is made at startup, so it exists before the first call.
setTimeout(() => { try { rickInternalToken(); } catch { /* data dir not writable: the route still makes it on first use */ } }, 0);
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
import { handleAppApi } from "./lib/app-api.js";
import { rightNowPayload } from "./lib/right-now.js";
import { detailsBlock, plainName, readLoopView, renderLoopSummaryHtml } from "./lib/loop-view.js";

function mirrorDir() {
  return (
    process.env.RICK_LINUX_MIRROR ||
    "/mnt/c/Users/falle/AppData/Local/hermes/rick-linux-mirror"
  );
}

// Shared secret for the loopback-only /api/internal/* routes (Morty asking Rick to search the web for him).
// Generated once and kept next to the DB, mode 600. Not a provider key: it only lets a process on this PC call the route.
let _rickInternalTokenCache = null;
function rickInternalToken() {
  if (_rickInternalTokenCache) return _rickInternalTokenCache;
  const dir = dataDir();
  const file = path.join(dir, "internal-token.txt");
  try {
    _rickInternalTokenCache = readFileSync(file, "utf8").trim();
    if (_rickInternalTokenCache) return _rickInternalTokenCache;
  } catch {
    /* not made yet */
  }
  mkdirSync(dir, { recursive: true });
  _rickInternalTokenCache = randomBytes(32).toString("hex");
  writeFileSync(file, _rickInternalTokenCache, { mode: 0o600 });
  return _rickInternalTokenCache;
}

function readJsonSafe(file) {
  try {
    return JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  } catch {
    return null;
  }
}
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
import { appendApprovalSecurityAudit } from "./lib/approval-security-audit.js";
import { approverActorFromCcSession } from "./lib/approval-security-integrity.js";
import { approveNightShiftBulk, currentNightShiftReport, readNightShiftConfig, writeNightShiftConfig } from "./lib/night-shift-batch.js";
import { nightShiftPageHtml } from "./lib/night-shift-page.js";
import { createStudioJob, gpuStatus, listStudioJobs, studioGallery, studioResultFile } from "./lib/studio.js";
import { studioPageHtml } from "./lib/studio-page.js";
import { loadFacSnapshot } from "./lib/fac-orchestrator.js";
import { readNightlyBackupStatus } from "./lib/nightly-backup-status.js";
import { readRebootRecoveryStatus } from "./lib/reboot-recovery.js";
import { runHealthFix } from "./lib/health-fix.js";
import { readHealthOps, renderHealthOpsHtml } from "./lib/health-ops-status.js";
import { readCursorLoopStatus } from "./lib/cursor-loop-status.js";
import {
  readLauncherConcurrencyState,
  effectiveWorkerConcurrencyLimit,
  CLEAN_LANDS_TO_RAISE,
  LAUNCHER_CONCURRENCY_ABSOLUTE_MAX,
} from "./lib/income-manager-launcher.js";
import { budgetHermesHome, buildBudgetView, saveBudgetReading } from "./lib/budget-view.js";
import { renderPermanentAiTeamPageHtml } from "./lib/permanent-ai-team-page.js";
import { readWorkerStatus, renderWorkerStatusHtml } from "./lib/worker-status.js";
import { addInboxEntry, readRoadmapList, renderRoadmapListBody, syncRoadmapMd } from "./lib/roadmap-list.js";
import { taskProjectChoices } from "./lib/projects-view.js";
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
import { warmPcStats } from "./lib/pc-stats.js";
import { enableHeavySnapshot } from "./lib/home-snapshot.js";
import { renderHomeDocument, spendPanel } from "./lib/modern-home.js";
import { picturePath as appTestLabPicture, readAppTestLab, renderAppTestLabHtml, renderAppTestLabRunHtml, requestRun as requestAppTestLabRun } from "./lib/app-test-lab.js";
import { launchNextTask } from "./lib/loop-launch.js";
import { loadTheme, themeStylesheet } from "./lib/theme.js";
import { marketPageHtml } from "./lib/market-page.js";
import { incomeExperimentsPageHtml } from "./lib/income-experiments-page.js";
import {
  createIncomeExperiment,
  recordIncomeExperimentDecision,
} from "./lib/income-experiment-tracker.js";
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
  jobDetailPageHtml,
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
  insertChatMessage,
  serializeChatMessage,
  chatActivityLabelForRoute,
  chatConnectionStatus,
  RICK_CHAT_MODEL,
  RICK_CHAT_PROVIDER,
  CHAT_MESSAGE_GRANTS_SENSITIVE_AUTHORITY,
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
  continueUserThread,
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
import {
  createJob,
  listJobs,
  getJob,
  addJobNote,
  listJobNotes,
  findLatestJobForSourceThread,
  archiveJob,
  JOB_NAME_REQUIRED,
  JOB_NAME_TOO_LONG,
  JOB_NOT_FOUND,
  JOB_TENANT_MISMATCH,
  JOB_REPO_INIT_FAILED,
  JOB_NOTE_REQUIRED,
} from "./lib/chat-jobs.js";
import {
  startBuildTurn,
  recoverInterruptedBuilds,
  jobBuildInFlight,
  startJobPreview,
  stopJobPreview,
  previewStatusFor,
  proxyJobPreview,
  JOB_BUILD_INSTRUCTION_REQUIRED,
  JOB_BUILD_STOPPED,
  JOB_BUILD_ALREADY_RUNNING,
  JOB_PREVIEW_STOPPED,
} from "./lib/job-builder-api.js";
import { createZip, collectZipEntries } from "./lib/zip-writer.js";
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
  runWeeklyIncomeOpportunityScan,
  approveWeeklyOpportunityExperiment,
} from "./lib/income-opportunity-engine.js";
import {
  projectIntakeWakeAndRequestDrain,
  armWakeConsumerAfterExclusiveListen,
  runWakeStartupRecovery,
} from "./lib/wake-intents.js";

assertNotLivePort(); // before anything touches a database or a port
loadEnvFile();
// Where this server may listen (Michael, 2026-10-20): this PC and its own Tailscale address only. A refused HOST exits (code 4) BEFORE the database, the BOOT row and any listener.
const BIND = bindHostsOrExit(process.env.HOST);
const HOST = BIND.hosts.join(",");
runMigrations();
reconcileStaleRunningChatRequests();
insertSystemEvent("BOOT", `schema ready setup=${setupState()}`);

const ROOT = appRoot();
const PUBLIC = path.join(ROOT, "public");
const PORT = Number(process.env.PORT || 8788);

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

/** Who is signed in on this request, for the audit log. Falls back to the one owner account. */
function sessionActor(req) {
  const c = c5Context(req) || {};
  return String(c.principalId || c.actor || c.sub || "michael").slice(0, 80);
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
/** decodeURIComponent that answers "" for a malformed percent code instead of throwing (a throw in an async route is an unhandled rejection). */
function safeDecode(raw) {
  try {
    return decodeURIComponent(raw);
  } catch {
    return "";
  }
}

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

function homePage(req, res, flash = "") {
  send(
    res,
    200,
    renderHomeDocument({ csrf: getCsrf(req), flash, pathName: "/" }),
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
  try {
    purgeExpiredTrash();
  } catch {
    /* a failed purge must never stop the chat page */
  }
  const qs = new URL(req.url || "/", "http://localhost").searchParams;
  const sessionsView = ["chats", "archived", "trash"].includes(qs.get("view")) ? qs.get("view") : "chats";
  const sessionsQuery = String(qs.get("q") || "").slice(0, 80);
  // The open chat always shows in the main list; Archived and Trash show only finished chats.
  const sessions =
    sessionsView === "chats"
      ? listThreadsForView(bind, "chats", sessionsQuery)
      : listThreadsForView(bind, sessionsView, sessionsQuery);
  page(
    req,
    res,
    "Chat with Rick",
    chatWithRickPageHtml({
      csrf: getCsrf(req),
      flash,
      activeThreadId: active.thread_id,
      sessions,
      sessionsView,
      sessionsQuery,
      shelfCounts: shelfCounts(bind),
      tenantIsolationMode: chatTenantIsolationMode(bind),
      observationStorageScope: observationStorageScopeForBind(bind),
      jobs: listJobs(bind),
      currentJobForChat: findLatestJobForSourceThread(active.thread_id, bind),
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
      projects: taskProjectChoices(listProjectsForTenant(opts)),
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

/** Jobs sidebar — one job's repo path + note log. */
function jobDetailPage(req, res, jobId, flash) {
  const bind = resolveCallerTenantBindKey({
    tenantContext: c5Context(req),
    allowLegacyUnbound: c5AllowLegacy(req),
  });
  try {
    const job = getJob(jobId, bind);
    page(
      req,
      res,
      job.name,
      jobDetailPageHtml({
        csrf: getCsrf(req),
        flash,
        job,
        jobs: listJobs(bind),
        notes: listJobNotes(jobId, bind),
        buildInFlight: jobBuildInFlight(jobId),
        previewRunning: previewStatusFor(jobId).running,
      }),
    );
  } catch (e) {
    const status = e?.code === JOB_TENANT_MISMATCH ? 403 : 404;
    send(res, status, layout({
      title: "Job",
      body: jobDetailPageHtml({ csrf: getCsrf(req), job: null }),
      csrf: getCsrf(req),
      authed: isBrowserAuthed(req),
      flash: flash || "",
      pathName: `/chat/jobs/${jobId}`,
    }));
  }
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

function incomeExperimentsPage(req, res, flash) {
  page(
    req,
    res,
    "Income experiments",
    incomeExperimentsPageHtml({ csrf: getCsrf(req), flash }),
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
  page(
    req,
    res,
    "Loop",
    `<h1>Loop</h1>
     <p class="lede">The reconciler is the current picture. The old controller is not.</p>
     ${renderLoopSummaryHtml()}
     <p class="note"><a href="/ops">Live Operations</a> · <a href="/roadmap">Roadmap</a></p>`,
  );
}

function facRoadmapPage(req, res, flash = "") {
  const list = readRoadmapList();
  syncRoadmapMd(list);
  page(req, res, "Roadmap", renderRoadmapListBody({ list, csrf: getCsrf(req), flash }));
}

function facWorkersPage(req, res) {
  const snap = readJsonSafe(path.join(mirrorDir(), "SNAPSHOT.json"));
  const jobs = (Array.isArray(snap?.jobs) ? snap.jobs : []).filter((job) =>
    ["RUNNING", "FAILED_RETRYABLE", "FAILED_TERMINAL"].includes(job.state),
  );
  const rows = jobs
    .map(
      (job) =>
        `<tr><td>${escapeHtml(plainName(job.roadmap_item))}</td><td>${escapeHtml(job.state === "RUNNING" ? "Running" : "Stopped")}</td><td>${escapeHtml(plainWorkerNote(job.error))}</td></tr>`,
    )
    .join("");
  page(
    req,
    res,
    "Workers",
    `<h1>Workers</h1>
     <p class="lede">Who is working, from the reconciler.</p>
     ${renderWorkerStatusHtml(readWorkerStatus())}
     <table class="data"><thead><tr><th>Work</th><th>Status</th><th>Note</th></tr></thead>
     <tbody>${rows || `<tr><td colspan="3">${emptyState("No running or failed workers in the snapshot.")}</td></tr>`}</tbody></table>
     ${detailsBlock(
       "Details",
       `<ul>${jobs.map((job) => `<li>${escapeHtml(job.worker_job_id || "")} · ${escapeHtml(job.task_id || "")}</li>`).join("")}</ul>`,
     )}`,
  );
}

function facPermanentAiTeamPage(req, res) {
  const fac = loadFacSnapshot();
  page(req, res, "Permanent AI Team", renderPermanentAiTeamPageHtml(fac));
}

function facEventStreamPage(req, res) {
  page(
    req,
    res,
    "Event Stream",
    `<h1>Event stream</h1>
     <p class="lede">This page showed the old scheduler. The live picture is on Live Operations.</p>
     ${renderLoopSummaryHtml()}`,
  );
}

const bootRuntimeIdentity = readRuntimeIdentity();

function facHealthPage(req, res, flash = "") {
  const fac = loadFacSnapshot();
  const h = fac.health;
  const ops = readHealthOps();
  const cc = ops.keepalive;
  const backup = readNightlyBackupStatus();
  const reboot = readRebootRecoveryStatus();
  const code = buildHealthIdentity(bootRuntimeIdentity, readRuntimeIdentity());
  const loop = readCursorLoopStatus();
  const launcher = readLauncherConcurrencyState();
  const workerLimit = effectiveWorkerConcurrencyLimit(launcher);
  const port = process.env.PORT || "8788";
  page(
    req,
    res,
    "Health",
    `<h1>Health</h1>
     <p class="lede">Is Command Center up, and is the loop moving?</p>
     ${renderLoopSummaryHtml()}
     ${spendPanel(process.env, getCsrf(req))}
     ${renderAppTestLabHtml(readAppTestLab(process.env), getCsrf(req))}
     ${renderHealthOpsHtml(ops, getCsrf(req))}
     ${detailsBlock("Server details", kvTable([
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
       ["Budget (display only)", buildBudgetView(budgetHermesHome()).services.map((x) => `${x.title}: ${x.rows.map((r) => `${r.label} ${r.text}`).join(", ")}${x.reading && !x.reading.live ? ` (last reading ${x.reading.label})` : ""}`).join(" | ")],
       ["Cursor spend cap", "$" + loop.spendCapUsd],
       ["Rick worker concurrency", String(workerLimit)],
       [
         "Clean-land streak",
         launcher.clean_land_streak + " / " + CLEAN_LANDS_TO_RAISE + " (max " + LAUNCHER_CONCURRENCY_ABSOLUTE_MAX + ")",
       ],
       ["Daily launch cap (launcher)", String(launcher.daily_launch_cap)],
       ["Spend cap (launcher)", "$" + launcher.spend_cap_usd],
       ["Cursor one worker", loop.oneWorker ? "YES" : "NO"],
       ["Stop after failures", String(loop.stopAfterFailures)],
       ["Cursor key", loop.keyPresent],
       ["Next Cursor task", loop.nextRoadmapItem || "—"],
     ]))}
     ${renderWorkerStatusHtml(readWorkerStatus())}
     <p class="note"><a href="/runtime-sync">Runtime / Health (sync)</a> · <a href="/controller">Controller</a></p>`,
    flash,
  );
}

function liveOpsPage(req, res) {
  const snap = loadDevelopmentSnapshot();
  const view = readLoopView();
  const older = kvTable([
    ["Phase", snap.controller?.phase],
    ["Stage", snap.currentStageId],
    ["Decision", snap.latestDecision],
    ["Next stage", snap.controller?.nextStageId],
    ["Merged PR", snap.prMergeStatus?.mergedPr],
    ["Controller updated", snap.controller?.updatedAt],
    ["Policy", snap.controller?.policyVersion],
  ]);
  const limits = (snap.controller?.knownLimitations || [])
    .map((item) => `<li>${escapeHtml(item)}</li>`)
    .join("");
  page(
    req,
    res,
    "Live Ops",
    `<h1>Live Operations</h1>
     <p class="lede">What the loop is doing right now.</p>
     <p class="note" id="live-stamp">${escapeHtml(view.writtenAt ? `Updated ${view.writtenAt}` : "Waiting for the reconciler")}</p>
     ${renderLoopSummaryHtml()}
     ${detailsBlock("Older controller record", `${older}${limits ? `<ul>${limits}</ul>` : ""}`)}`,
  );
}

function humanGatePolicyPage(req, res) {
  const view = loadHumanGatePolicyView();
  page(
    req,
    res,
    "Human-Gate Policy",
    `<h1>Human-Gate Policy</h1>
     <p class="lede">You approve landing code. Rick does the rest of the safe work alone.</p>
     <p><a href="/approvals">Open Approvals</a></p>
     ${detailsBlock("Details", renderHumanGatePolicyPageBody(view))}`,
  );
}

function nightShiftPage(req, res, flash = "") {
  const env = process.env;
  const report = currentNightShiftReport(env);
  page(req, res, "Night Shift", nightShiftPageHtml(report, { csrf: getCsrf(req), cfg: readNightShiftConfig(env) }), flash);
}

function studioPage(req, res, flash = "") {
  const env = process.env;
  page(req, res, "Studio", studioPageHtml({ jobs: listStudioJobs(env), gallery: studioGallery(env), gpu: gpuStatus(env), csrf: getCsrf(req), editorUrl: env.RICK_STUDIO_EDITOR_URL || "", notice: flash }), "");
}

function inboxPage(req, res, flash) {
  const opts = c5Opts(req);
  const tasks = listTasksForTenant({ ...opts, status: "inbox" });
  const projects = taskProjectChoices(listProjectsForTenant(opts));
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
         ? `<form method="post" action="/inbox/queue" class="form mt">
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

/** The Jobs page (Michael, 2026-12-27: "take it off of chat and put it in the jobs tab"): the receipts board with its buttons, filled by public/job-board.js. */
function jobsBoardPage(req, res) {
  const me = assistantName(assistantId());
  const other = me === "Morty" ? "Rick" : "Morty";
  page(
    req,
    res,
    "Jobs",
    `<h1>Jobs</h1>
     <p class="lede">Every job ${escapeHtml(me)} and ${escapeHtml(other)} hold, newest first. On ${escapeHtml(me)}'s own finished jobs: send it to the Inspector, put it in the library's example folder when it is correct, or delete it from this list.</p>
     <input type="hidden" id="jobs-page-csrf" value="${escapeHtml(getCsrf(req))}"/>
     <div id="jobs-page" class="jobs-page" data-me="${escapeHtml(me)}"><p class="note">Loading the jobs…</p></div>`,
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
      history: u.searchParams.get("view") === "history",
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
    `<h1>Older audits</h1>
     <p class="lede">These are records from earlier stages. They are not the live loop.</p>
     ${renderLoopSummaryHtml()}
     ${detailsBlock(
       "Older controller record",
       kvTable([
         ["Phase", snap.controller?.phase],
         ["Last pass", snap.controller?.lastPassStageId],
         ["Active stage", snap.controller?.activeStageId],
       ]),
     )}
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
     ${detailsBlock(
       "Known limitations",
       (audit.knownLimitations || []).length
         ? `<ul>${(audit.knownLimitations || []).map((x) => `<li>${escapeHtml(x)}</li>`).join("")}</ul>`
         : emptyState("None"),
     )}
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
     <h2 id="details">Details</h2>
     <p class="lede">Technical facts about Rick's chat, kept here so the chat page stays plain.</p>
     ${kvTable([
       ["Chat model", `${RICK_CHAT_MODEL} via ${RICK_CHAT_PROVIDER}`],
       ["Chat connection", `${chatConnectionStatus().status}${chatConnectionStatus().status === "READY" ? "" : ` (${chatConnectionStatus().detail})`}`],
       ["Chat can approve or spend", CHAT_MESSAGE_GRANTS_SENSITIVE_AUTHORITY ? "YES" : "NO (chat never grants authority)"],
       ["Conversation isolation", chatTenantIsolationMode(resolveCallerTenantBindKey({ tenantContext: c5Context(req), allowLegacyUnbound: c5AllowLegacy(req) }))],
       ["Controller phase", String(loadDevelopmentSnapshot().controller?.phase || "Idle")],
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
     <form method="post" action="/settings/signout-all" class="form">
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
  if (method === "POST") recordMichaelActivity();

  if (p.startsWith("/api/app/")) {
    if (await handleAppApi(req, res, { p, method, url })) return;
  }

  if (p === "/theme.css" && method === "GET") {
    send(res, 200, themeStylesheet(loadTheme()), {
      "Content-Type": "text/css; charset=utf-8",
      "Cache-Control": "no-cache",
    });
    return;
  }

  const staticPath = staticFile(p);
  if (staticPath && method === "GET") {
    const ext = path.extname(staticPath);
    // no-cache: the browser re-checks every file on each load, so an old copy of a style, script or sw.js never sticks.
    send(res, 200, readFileSync(staticPath), {
      "Content-Type": MIME[ext] || "application/octet-stream",
      "Cache-Control": "no-cache",
      ...(p === "/sw.js" ? { "Service-Worker-Allowed": "/" } : {}),
    });
    return;
  }

  // Self-service fix for a stuck browser: tells the browser to forget everything it saved for this site (old service
  // workers, caches, storage). Needs no sign in, changes nothing on the server, keeps the sign-in cookie.
  if (p === "/reset-site" && method === "GET") {
    send(
      res,
      200,
      layout({
        title: "Reset this browser",
        body: `<h1>Browser reset</h1><p>This browser has been told to forget the saved copy of this site (old service workers, cached files). Nothing on Rick changed.</p><p><a href="/">Open the Command Center</a></p>`,
        authed: false,
      }),
      { "Clear-Site-Data": '"cache", "storage"', "Cache-Control": "no-store" },
    );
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

  // "Right Now": what Rick is working on, read only. Same model as the phone app's /api/app/v1/right-now.
  if (p === "/api/right-now" && method === "GET") {
    if (!attachC5Api(req, res)) return;
    send(res, 200, { ok: true, ...rightNowPayload() }, { "Cache-Control": "no-store" });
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

  // Keep talking in an older chat (2027-01-01): Michael's own click makes it the current chat again.
  {
    const m = method === "POST" && /^\/api\/chat\/threads\/([^/]+)\/continue$/.exec(p);
    if (m) {
      if (!attachC5Api(req, res)) return;
      const body = await readBody(req);
      if (!csrfOrFailJson(req, res, body)) return;
      const tenantOpts = { tenantContext: c5Context(req), allowLegacyUnbound: c5AllowLegacy(req) };
      try {
        const out = continueUserThread({ threadId: safeDecode(m[1]), expectedThreadId: body.expectedThreadId, tenantOpts, auditOpts: { actor: "michael", ip: clientIp(req), ...tenantOpts } });
        send(res, 200, { ...out, fabricated: false, grantsSensitiveAuthority: false });
      } catch (e) {
        const code = e?.code || "CHAT_THREAD_CONTINUE_FAILED";
        send(res, code === CHAT_THREAD_NOT_FOUND ? 404 : code === CHAT_THREAD_TENANT_MISMATCH ? 403 : 409, { ok: false, error: code, errorCode: code });
      }
      return;
    }
  }

  // Conversations sidebar: move a finished chat (archive, unarchive, delete to trash, restore). Never the open chat.
  {
    const m = method === "POST" && /^\/api\/chat\/threads\/([^/]+)\/(archive|unarchive|delete|restore)$/.exec(p);
    if (m) {
      if (!attachC5Api(req, res)) return;
      const body = await readBody(req);
      if (!csrfOrFailJson(req, res, body)) return;
      const tenantOpts = { tenantContext: c5Context(req), allowLegacyUnbound: c5AllowLegacy(req) };
      try {
        const bind = resolveCallerTenantBindKey(tenantOpts);
        const out = applyShelfAction(m[2], safeDecode(m[1]), bind, {
          actor: "michael",
          ip: clientIp(req),
          tenantContext: c5Context(req),
          allowLegacyUnbound: c5AllowLegacy(req),
        });
        send(res, 200, { ok: true, ...out, counts: shelfCounts(bind), fabricated: false, grantsSensitiveAuthority: false });
      } catch (e) {
        const code = e?.code || "CHAT_THREAD_ACTION_FAILED";
        const status =
          code === CHAT_THREAD_NOT_FOUND ? 404 : code === CHAT_THREAD_TENANT_MISMATCH ? 403 : code === CHAT_THREAD_OPS_PROTECTED || code === CHAT_THREAD_ACTIVE_PROTECTED ? 409 : 400;
        send(res, status, { ok: false, error: code, errorCode: code });
      }
      return;
    }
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

  // Chat → Jobs auto-lane build watch: the chat auto-lane starts a build turn in the background and its
  // result (pass, fail, or a plain refusal like "model key isn't set up") lands as a chat message moments
  // after the Send response already went back to the browser — this is the client's way to pick that up
  // without a full page reload. Read-only, unaudited (a client may poll it every few seconds while a build
  // is in flight; an audit row per tick would flood the log for no reason — the build start/result themselves
  // are already audited via CHAT_SEND).
  // Job receipts board (job-receipts.js): every job Rick or Morty holds, and which of this assistant's jobs can be sent to the Inspector.
  // The preview pane (public/chat-preview.js) opens a dev-server link by itself only when this PC registered that server
  // (lib/run-harness.js dev_server); any other local link needs Michael's click (review, 12-27).
  if (p === "/api/chat/dev-servers" && method === "GET") {
    if (!attachC5Api(req, res)) return;
    const ports = [];
    try { for (const key of serversByUrl().keys()) { const port = Number(key.split(":").pop()); if (port && !ports.includes(port)) ports.push(port); } } catch { /* no registry yet */ }
    send(res, 200, { ok: true, ports });
    return;
  }
  if (p === "/api/jobs/board" && method === "GET") {
    if (!attachC5Api(req, res)) return;
    const me = assistantId();
    let receipts = [];
    try {
      receipts = listReceipts().slice(0, 40);
    } catch {
      receipts = [];
    }
    send(res, 200, {
      ok: true,
      me,
      meName: assistantName(me),
      maxRounds: MAX_ROUNDS,
      receipts: receipts.map((r) => ({
        owner: r.owner,
        ownerName: assistantName(r.owner),
        mine: r.owner === me,
        jobId: r.jobId,
        name: r.name,
        status: r.status,
        statusLabel: STATUS_LABELS[r.status] || r.status,
        round: r.round || 0,
        grade: r.grade || null,
        line: String(r.line || "").slice(0, 400),
        message: r.owner === me ? String(r.message || "").slice(0, 4000) : "",
        updatedAt: r.updatedAt,
        canInspect: r.owner === me && (r.status === "completed" || r.status === "needs_michael") && !jobInspectionInFlight(r.jobId) && !jobBuildInFlight(r.jobId),
        // Michael's Jobs page buttons (2026-12-27): a correct job can go to the library once it is not being built or inspected; Delete needs the same quiet.
        canExample: r.owner === me && !!r.repoPath && r.status !== "in_progress" && r.status !== "at_inspector" && !jobInspectionInFlight(r.jobId) && !jobBuildInFlight(r.jobId),
        canDelete: r.owner === me && !jobInspectionInFlight(r.jobId) && !jobBuildInFlight(r.jobId),
      })),
    });
    return;
  }
  // The Jobs page's Delete and "Put it in the example folder" buttons (public/job-board.js, Michael 2026-12-27).
  // Delete takes this assistant's receipt off the shared board (folder and chat untouched); the example button copies a
  // job Michael checked into the library's examples folder (lib/job-examples.js). Both need Michael's click and the CSRF token.
  if (method === "POST" && /^\/api\/jobs\/[^/]+\/(delete|example)$/.test(p)) {
    if (!attachC5Api(req, res)) return;
    const body = await readBody(req);
    if (!csrfOrFailJson(req, res, body)) return;
    const [, rawId, action] = /^\/api\/jobs\/([^/]+)\/(delete|example)$/.exec(p);
    const jobId = decodeURIComponent(rawId);
    const me = assistantId();
    const receipt = getReceipt(jobId);
    if (!receipt) {
      send(res, 404, { ok: false, error: "JOB_RECEIPT_NOT_FOUND", message: `${assistantName(me)} does not hold this job. If it belongs to the other assistant, use that one's Jobs page.` });
      return;
    }
    if (jobInspectionInFlight(jobId) || jobBuildInFlight(jobId)) {
      send(res, 409, { ok: false, error: "JOB_BUSY", message: "This job is being built or inspected right now. Wait for that to finish (or press Stop) first." });
      return;
    }
    const audit = (actionName, detail) => writeAudit({ actor: "michael", action: actionName, target: jobId, detail, ip: clientIp(req), tenantContext: c5Context(req), allowLegacyUnbound: c5AllowLegacy(req) });
    if (action === "delete") {
      deleteReceipt(jobId);
      audit("CHAT_JOB_RECEIPT_DELETED", `name=${receipt.name}`);
      send(res, 200, { ok: true, message: "Taken off the Jobs list. Its folder and its chat were not touched." });
      return;
    }
    let job = null;
    try { job = getJob(jobId, resolveCallerTenantBindKey({ tenantContext: c5Context(req), allowLegacyUnbound: c5AllowLegacy(req) })); } catch { job = null; }
    const saved = saveJobExample({ receipt, job, note: String(body?.note || "").slice(0, 600), who: assistantName(me) });
    if (!saved.ok) {
      send(res, 409, { ok: false, error: "JOB_EXAMPLE_FAILED", message: `Not saved: ${saved.reason}.` });
      return;
    }
    audit("CHAT_JOB_SAVED_AS_EXAMPLE", `name=${receipt.name} slug=${saved.slug} files=${saved.files}`);
    send(res, 200, { ok: true, slug: saved.slug, files: saved.files, leftOut: saved.leftOut, message: `Saved in the library as examples/${saved.slug} (${saved.files} file${saved.files === 1 ? "" : "s"}${saved.leftOut.length ? `; ${saved.leftOut.length} large file${saved.leftOut.length === 1 ? "" : "s"} left out` : ""}). The note beside it can be edited.` });
    return;
  }
  // The Sandbox button (lib/chat-sandbox.js): what the sandbox holds, and Michael's own keep / throw-away buttons.
  if (p === "/api/chat/sandbox" && method === "GET") {
    if (!attachC5Api(req, res)) return;
    send(res, 200, { ok: true, ...sandboxSummary() });
    return;
  }
  if (method === "POST" && (p === "/api/chat/sandbox/apply" || p === "/api/chat/sandbox/discard")) {
    if (!attachC5Api(req, res)) return;
    const body = await readBody(req);
    if (!csrfOrFailJson(req, res, body)) return;
    const apply = p.endsWith("/apply");
    const before = sandboxSummary().count;
    try {
      // The audit row is written FIRST; if it cannot be written, nothing is copied or thrown away.
      // The run uses the same code path as the chat tools, so a kept change is backed up and committed the same way.
      const detail = await auditedSandboxDecision({
        audit: () => writeAudit({ actor: sessionActor(req), action: apply ? "CHAT_SANDBOX_KEPT" : "CHAT_SANDBOX_THROWN_AWAY", target: "sandbox", detail: `files=${before}`, ip: clientIp(req), tenantContext: c5Context(req), allowLegacyUnbound: c5AllowLegacy(req) }),
        run: () => executeRickSecurityTool(apply ? "apply_sandbox_changes" : "discard_sandbox", {}, { fromButton: true }),
      });
      if (/^error\b/i.test(String(detail || ""))) throw new Error(String(detail).slice(0, 300)); // the tool reports its own failure as text
      const left = sandboxSummary().count;
      const copied = Number(/^Copied (\d+) change/.exec(String(detail || ""))?.[1] || 0);
      const notCopied = Number(/^(\d+) of these could not be copied/m.exec(String(detail || ""))?.[1] || 0);
      const message = !before
        ? "The sandbox was already empty."
        : apply
          ? /^Nothing was copied and the sandbox was left as it is/.test(String(detail || ""))
            ? "Nothing was copied. The sandbox only holds a commit made inside it, and a sandbox commit cannot be kept. Ask for the file changes again without committing, or throw the sandbox away."
            : notCopied
            ? `Copied ${copied} change${copied === 1 ? "" : "s"} onto the real PC. ${notCopied} could not be copied, so the sandbox was left as it is. Press Keep changes to try again.`
            : `Copied ${copied} change${copied === 1 ? "" : "s"} onto the real PC.`
          : left
            ? "The sandbox could not be emptied. The real PC was not touched. Try again."
          : `Threw away ${before} change${before === 1 ? "" : "s"}. The real PC was never touched.`;
      send(res, 200, { ok: true, message, count: left, detail: String(detail || "").slice(0, 4000) });
    } catch (e) {
      console.error("[chat-sandbox]", e);
      if (e?.code === "SANDBOX_AUDIT_FAILED") {
        send(res, 500, { ok: false, error: "Nothing was done, because the action could not be written to the audit log. Try again." });
        return;
      }
      send(res, 500, { ok: false, error: apply ? "The changes were not copied. Try again." : "The changes were not thrown away. Try again." });
    }
    return;
  }
  // The Inspect button: nothing is inspected unless Michael presses it (job-inspector.js).
  if (method === "POST" && p.startsWith("/api/chat/jobs/") && p.endsWith("/inspect")) {
    if (!attachC5Api(req, res)) return;
    const body = await readBody(req);
    if (!csrfOrFailJson(req, res, body)) return;
    const jobId = decodeURIComponent(p.slice("/api/chat/jobs/".length, -"/inspect".length));
    try {
      const bind = resolveCallerTenantBindKey({ tenantContext: c5Context(req), allowLegacyUnbound: c5AllowLegacy(req) });
      const job = getJob(jobId, bind);
      const post = (text) => {
        if (!job.sourceChatThreadId) return;
        insertChatMessage(job.sourceChatThreadId, "assistant", text, { jobId: job.jobId, inspection: true }, { callerBindKey: bind });
      };
      startInspection(jobId, bind, { post });
      writeAudit({ actor: "michael", action: "CHAT_JOB_SENT_TO_INSPECTOR", target: jobId, detail: `name=${job.name}`, ip: clientIp(req), tenantContext: c5Context(req), allowLegacyUnbound: c5AllowLegacy(req) });
      send(res, 200, { ok: true, started: true });
    } catch (e) {
      const known = {
        [JOB_INSPECT_NOT_BUILT]: [409, plainReason(e)],
        [JOB_INSPECT_BUSY]: [409, plainReason(e)],
        [JOB_INSPECT_BUILDING]: [409, plainReason(e)],
        [JOB_TENANT_MISMATCH]: [403, "That job is not yours."],
        [JOB_NOT_FOUND]: [404, "No such job."],
      }[e?.code];
      send(res, known ? known[0] : 500, { ok: false, error: e?.code || "JOB_INSPECT_FAILED", message: known ? known[1] : "Could not start the inspection." });
    }
    return;
  }
  if (method === "GET" && p.startsWith("/api/chat/jobs/") && p.endsWith("/watch")) {
    if (!attachC5Api(req, res)) return;
    const jobId = decodeURIComponent(
      p.slice("/api/chat/jobs/".length, -"/watch".length),
    );
    try {
      const bind = resolveCallerTenantBindKey({
        tenantContext: c5Context(req),
        allowLegacyUnbound: c5AllowLegacy(req),
      });
      const job = getJob(jobId, bind);
      const notes = listJobNotes(jobId, bind);
      const lastResult = [...notes].reverse().find((n) => n.role === "build-result") || null;
      send(res, 200, {
        ok: true,
        buildInFlight: jobBuildInFlight(jobId),
        jobName: job.name,
        lastResult: lastResult && {
          noteId: lastResult.noteId,
          content: lastResult.content,
          createdAt: lastResult.createdAt,
        },
      });
    } catch (e) {
      const status = e?.code === JOB_TENANT_MISMATCH ? 403 : 404;
      send(res, status, { ok: false, error: e?.code || JOB_NOT_FOUND });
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

  // Stop (item 10, 2026-12-23): the Stop button. Halts this tenant's running tool loop after its current step and stops
  // the workers. Same sign-in and CSRF checks as /api/chat; no effect when nothing is running.
  if (p === "/api/chat/stop" && method === "POST") {
    if (!attachC5Api(req, res)) return;
    const body = await readBody(req);
    if (!csrfOrFailJson(req, res, body)) return;
    const bind = resolveCallerTenantBindKey({ tenantContext: c5Context(req), allowLegacyUnbound: c5AllowLegacy(req) });
    const running = chatInFlight(bind);
    const workers = stopWorkersFor(bind);
    if (running) requestStop(bind, "michael");
    send(res, 200, { ok: true, stopped: running, workersStopped: workers, message: running ? `Stopping after the current step. Rick will report where things stand.` : workers ? `No reply was running; ${workers} background worker${workers === 1 ? "" : "s"} asked to stop.` : "Nothing is running." });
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
        sandbox: body.sandbox === true,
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

  // Files attached in chat: upload (raw bytes, name in the query, CSRF in a header) and download (owner only).
  if (p === "/api/chat/files" && method === "POST") {
    if (!attachC5Api(req, res)) return;
    if (!assertCsrf(req, { csrf: req.headers["x-csrf-token"] })) {
      send(res, 403, { ok: false, error: "CSRF rejected" });
      return;
    }
    const buffer = await readRawBody(req, MAX_FILE_BYTES);
    if (buffer === null) {
      send(res, 413, { ok: false, error: CHAT_FILE_ERRORS.TOO_BIG, errorCode: CHAT_FILE_ERRORS.TOO_BIG });
      return;
    }
    try {
      const bind = resolveCallerTenantBindKey({ tenantContext: c5Context(req), allowLegacyUnbound: c5AllowLegacy(req) });
      const file = saveChatFile({ tenantBindKey: bind, name: new URL(req.url || "/", "http://localhost").searchParams.get("name") || "", buffer });
      writeAudit({ actor: "michael", action: "CHAT_FILE_UPLOADED", target: file.id, detail: `kind=${file.kind}|bytes=${file.size}`, ip: clientIp(req), tenantContext: c5Context(req), allowLegacyUnbound: c5AllowLegacy(req) });
      send(res, 200, { ok: true, file });
    } catch (e) {
      const code = e?.code || "CHAT_FILE_FAILED";
      const known = Object.values(CHAT_FILE_ERRORS).includes(code);
      send(res, known ? (code === CHAT_FILE_ERRORS.TOO_BIG ? 413 : code === CHAT_FILE_ERRORS.QUOTA ? 507 : 400) : 500, { ok: false, error: known ? code : "CHAT_FILE_FAILED", errorCode: known ? code : "CHAT_FILE_FAILED" });
    }
    return;
  }
  if (method === "GET" && p.startsWith("/api/chat/files/")) {
    if (!attachC5Api(req, res)) return;
    const id = safeDecode(p.slice("/api/chat/files/".length).split("/")[0] || "");
    const bind = resolveCallerTenantBindKey({ tenantContext: c5Context(req), allowLegacyUnbound: c5AllowLegacy(req) });
    const got = readChatFileBytes(id, bind);
    if (!got) {
      send(res, 404, { ok: false, error: "CHAT_FILE_NOT_FOUND" });
      return;
    }
    res.writeHead(200, serveHeaders(got.row));
    res.end(got.bytes);
    return;
  }

  // Live typing side channel — observation only; POST /api/chat stays the authority.
  if (method === "GET" && p.startsWith("/api/chat/stream/")) {
    if (!attachC5Api(req, res)) return;
    const sid = safeDecode(p.slice("/api/chat/stream/".length).split("/")[0] || "");
    if (!sid || sid.length > 200) {
      send(res, 400, { ok: false, error: "request id required" });
      return;
    }
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
      Connection: "keep-alive",
    });
    const write = (ev) => {
      try {
        res.write(`data: ${JSON.stringify(ev)}\n\n`);
        if (ev.type === "end") res.end();
      } catch {
        /* client went away */
      }
    };
    const unsub = subscribeChatStream(sid, resolveCallerTenantBindKey(c5Opts(req)), write);
    req.on("close", unsub);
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

  // Open-web search for Morty (lib/web-search.js, 2026-12-22): loopback only, shared token in data/internal-token.txt.
  // Rick searches with his own Ollama key and returns the hits; the key never leaves this process.
  // Stronger model for Morty (lib/stronger-model.js, 2026-12-23): loopback only, shared token; Rick's key and Rick's
  // daily budget apply (caller "morty" in the ledger). Attachments were read on Morty's side with his own secret filter.
  if (p === "/api/internal/ask-model" && method === "POST") {
    try {
      const remote = req.socket?.remoteAddress || "";
      if (!(remote === "127.0.0.1" || remote === "::1" || remote === "::ffff:127.0.0.1")) return send(res, 403, { ok: false, error: "loopback_only" });
      if (String(req.headers["x-internal-token"] || "") !== rickInternalToken()) return send(res, 403, { ok: false, error: "bad_token" });
      if (Number(req.headers["content-length"] || 0) > 400_000) return send(res, 413, { ok: false, error: "body too large" });
      const body = await readBody(req);
      if (typeof body?.question !== "string" || !body.question.trim()) return send(res, 400, { ok: false, error: "question required" });
      const answer = await askDirect({ question: body.question, context: typeof body.context === "string" ? body.context : "", attachments: typeof body.attachments === "string" ? body.attachments.slice(0, 70_000) : "", caller: "morty", tenantBindKey: "BOUND:morty-bridge" });
      return send(res, 200, { ok: true, answer });
    } catch (e) {
      return send(res, 500, { ok: false, error: String(e?.message || e).slice(0, 200) });
    }
  }
  // Morty's polish question for the design check (lib/design-grader.js): Rick's cloud key grades the screenshot, Rick's ledger keeps the cost.
  if (p === "/api/internal/grade-design" && method === "POST") {
    try {
      const remote = req.socket?.remoteAddress || "";
      if (!(remote === "127.0.0.1" || remote === "::1" || remote === "::ffff:127.0.0.1")) return send(res, 403, { ok: false, error: "loopback_only" });
      if (String(req.headers["x-internal-token"] || "") !== rickInternalToken()) return send(res, 403, { ok: false, error: "bad_token" });
      if (Number(req.headers["content-length"] || 0) > 6_000_000) return send(res, 413, { ok: false, error: "body too large" });
      const body = await readBody(req);
      if (typeof body?.png !== "string" || !body.png || typeof body?.prompt !== "string" || !body.prompt.trim()) return send(res, 400, { ok: false, error: "png and prompt required" });
      const r = await gradeDirect({ png: Buffer.from(body.png, "base64"), prompt: body.prompt.slice(0, 20_000), who: "morty", tenantBindKey: "BOUND:morty-bridge", note: typeof body.note === "string" ? body.note : "" });
      return send(res, 200, r.error ? { ok: false, ...r } : { ok: true, ...r });
    } catch (e) {
      return send(res, 500, { ok: false, error: String(e?.message || e).slice(0, 200) });
    }
  }
  if (p === "/api/internal/web-search" && method === "POST") {
    try {
      const remote = req.socket?.remoteAddress || "";
      if (!(remote === "127.0.0.1" || remote === "::1" || remote === "::ffff:127.0.0.1")) return send(res, 403, { ok: false, error: "loopback_only" });
      if (String(req.headers["x-internal-token"] || "") !== rickInternalToken()) return send(res, 403, { ok: false, error: "bad_token" });
      if (Number(req.headers["content-length"] || 0) > 64_000) return send(res, 413, { ok: false, error: "body too large" });
      const body = await readBody(req);
      if (typeof body?.query !== "string" || !body.query.trim()) return send(res, 400, { ok: false, error: "query required" });
      const r = await webSearch({ query: body.query, focus: body.focus || "web", maxResults: body.maxResults, deep: false });
      return send(res, 200, { ok: true, results: r.results, sources: r.sources });
    } catch (e) {
      return send(res, 500, { ok: false, error: String(e?.message || e).slice(0, 200) });
    }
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

  if (p === "/budget/reading" && method === "POST") {
    const body = await readBody(req);
    if (!csrfOrFail(req, res, body)) return;
    const { service, csrf: _csrf, ...values } = body;
    const saved = saveBudgetReading(budgetHermesHome(), String(service || ""), values, new Date());
    if (saved.ok) writeAudit({ actor: "michael", action: "BUDGET_READING", detail: String(service), ip: clientIp(req), tenantContext: c5Context(req), allowLegacyUnbound: c5AllowLegacy(req) });
    redirect(res, "/");
    return;
  }

  if (p === "/roadmap/add" && method === "POST") {
    const body = await readBody(req);
    if (!csrfOrFail(req, res, body)) return;
    const result = addInboxEntry({
      title: body.title,
      description: body.description,
      position: body.position,
      afterItem: body.after_item,
      dependsOn: body.depends_on,
    });
    writeAudit({
      actor: "michael",
      action: result.ok ? "ROADMAP_INBOX_ADD" : "ROADMAP_INBOX_ADD_REFUSED",
      ip: clientIp(req),
      tenantContext: c5Context(req),
      allowLegacyUnbound: c5AllowLegacy(req),
    });
    facRoadmapPage(req, res, result.ok ? "Added. Rick will pick it up on his next pass." : result.error);
    return;
  }

  if (p === "/loop/launch-next" && method === "POST") {
    const body = await readBody(req);
    if (!csrfOrFail(req, res, body)) return;
    const result = await launchNextTask();
    writeAudit({
      actor: "michael",
      action: result.ok ? "LOOP_LAUNCH_NEXT" : "LOOP_LAUNCH_NEXT_REFUSED",
      ip: clientIp(req),
      tenantContext: c5Context(req),
      allowLegacyUnbound: c5AllowLegacy(req),
    });
    homePage(req, res, result.note);
    return;
  }

  if (p === "/" && method === "GET") return homePage(req, res);
  // Deliveries (lib/deliver.js): the list and the delivered web builds, signed-in only, same origin as the chat.
  if (p === "/deliveries" || p.startsWith("/deliveries/")) {
    if (!requireAuth(req, res)) return;
    if (serveDelivery(req, res, p)) return;
  }
  if (p === "/chat" && method === "GET") return chatPage(req, res);
  // Morty's page (morty-chat-page.js): a link to his own chat and a one-question box relayed to him on this PC.
  if (p === "/morty-chat" && method === "GET") {
    if (!isBrowserAuthed(req)) {
      redirect(res, "/login");
      return;
    }
    return page(req, res, "Morty", mortyChatPageHtml({ csrf: getCsrf(req) }));
  }
  if (p === "/api/morty-chat" && method === "POST") {
    if (!isBrowserAuthed(req)) {
      send(res, 401, { ok: false, error: "Sign in first." });
      return;
    }
    const body = await readBody(req);
    if (!csrfOrFailJson(req, res, body)) return;
    const message = typeof body.message === "string" ? body.message.trim() : "";
    if (!message || message.length > 20_000) {
      send(res, 400, { ok: false, error: message ? "That question is too long (20,000 characters at most)." : "Type a question first." });
      return;
    }
    const result = await askMorty(message);
    writeAudit({ actor: "michael", action: "MORTY_QUICK_ASK", target: "morty", detail: `ok=${result.ok}|chars=${message.length}`, ip: clientIp(req), tenantContext: c5Context(req), allowLegacyUnbound: c5AllowLegacy(req) });
    send(res, result.ok ? 200 : 502, result);
    return;
  }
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
  if (p === "/opportunities/weekly-scan" && method === "POST") {
    const body = await readBody(req);
    if (!csrfOrFail(req, res, body)) return;
    try {
      const force = String(body.force || "") === "1";
      const result = runWeeklyIncomeOpportunityScan({
        force,
        enabledOverride: force,
      });
      writeAudit({
        actor: "michael",
        action: "INCOME_OPPORTUNITY_WEEKLY_SCAN",
        target: result.weekId || "weekly",
        detail: result.status || "OK",
        ip: clientIp(req),
        tenantContext: c5Context(req),
        allowLegacyUnbound: c5AllowLegacy(req),
      });
      opportunitiesPage(
        req,
        res,
        result.status === "OK"
          ? `Weekly scout ${result.weekId}: pool ${result.poolSize}, top-3 proposed (HEURISTIC).`
          : `Weekly scout skipped: ${result.reason || result.status}`,
      );
    } catch (e) {
      opportunitiesPage(req, res, sanitizeCcErrorMessage(e, c5Opts(req).tenantId));
    }
    return;
  }
  if (p === "/opportunities/weekly-approve" && method === "POST") {
    const body = await readBody(req);
    if (!csrfOrFail(req, res, body)) return;
    const oid = String(body.opportunity_id || "");
    try {
      const out = approveWeeklyOpportunityExperiment(oid, {
        budgetUsd: body.budget_usd ? Number(body.budget_usd) : undefined,
        checkOn: body.check_on || undefined,
        scaleCriteria: body.scale_criteria || undefined,
        killCriteria: body.kill_criteria || undefined,
      });
      writeAudit({
        actor: "michael",
        action: "INCOME_OPPORTUNITY_WEEKLY_APPROVE",
        target: oid,
        detail: out.experiment.experimentId,
        ip: clientIp(req),
        tenantContext: c5Context(req),
        allowLegacyUnbound: c5AllowLegacy(req),
      });
      opportunitiesPage(
        req,
        res,
        `Approved ${oid} → experiment ${out.experiment.experimentId} (check ${out.checkOn}, budget $${out.budgetUsd}) — pool not auto-launched.`,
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
  if (p === "/income-experiments" && method === "GET") {
    return incomeExperimentsPage(req, res);
  }
  if (p === "/income-experiments" && method === "POST") {
    const body = await readBody(req);
    if (!csrfOrFail(req, res, body)) return;
    try {
      const exp = createIncomeExperiment({
        title: body.title,
        kind: body.kind,
        avenue: body.avenue,
        startedOn: body.started_on,
        refUrl: body.ref_url || null,
      });
      writeAudit({
        actor: "michael",
        action: "INCOME_EXPERIMENT_CREATE",
        target: exp.experimentId,
        ip: clientIp(req),
        tenantContext: c5Context(req),
        allowLegacyUnbound: c5AllowLegacy(req),
      });
      incomeExperimentsPage(req, res, `Tracking ${exp.title} — check ${exp.checkOn}`);
    } catch (e) {
      incomeExperimentsPage(
        req,
        res,
        sanitizeCcErrorMessage(e, c5Opts(req).tenantId),
      );
    }
    return;
  }
  if (p === "/income-experiments/decide" && method === "POST") {
    const body = await readBody(req);
    if (!csrfOrFail(req, res, body)) return;
    try {
      const { experiment, skillWrite } = recordIncomeExperimentDecision(
        body.experiment_id,
        body.decision,
        body.notes || "",
      );
      writeAudit({
        actor: "michael",
        action: "INCOME_EXPERIMENT_DECIDE",
        target: experiment.experimentId,
        detail: experiment.decision,
        ip: clientIp(req),
        tenantContext: c5Context(req),
        allowLegacyUnbound: c5AllowLegacy(req),
      });
      const note = skillWrite.wrote
        ? ` · skill note updated`
        : ` · skill note not written (vault path missing?)`;
      incomeExperimentsPage(
        req,
        res,
        `${experiment.decision}: ${experiment.title}${note}`,
      );
    } catch (e) {
      incomeExperimentsPage(
        req,
        res,
        sanitizeCcErrorMessage(e, c5Opts(req).tenantId),
      );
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
  // Health > App Test Lab: the run page, its pictures, and the one safe button (a request file; the doctor runs it in step 3).
  if (p === "/health/app-test-lab" && method === "GET") {
    return page(req, res, "App Test Lab", renderAppTestLabRunHtml(readAppTestLab(process.env)));
  }
  if (p === "/health/app-test-lab/picture" && method === "GET") {
    const q = new URL(req.url || "/", "http://local").searchParams;
    const file = appTestLabPicture(q.get("run"), q.get("name"), process.env);
    if (!file) return send(res, 404, "No such picture.");
    return send(res, 200, readFileSync(file), { "Content-Type": "image/png", "Cache-Control": "private, max-age=3600" });
  }
  if (p === "/health/app-test-lab/run" && method === "POST") {
    const body = await readBody(req);
    if (!csrfOrFail(req, res, body)) return;
    const asked = requestAppTestLabRun(process.env, new Date(), String(body.flow || "").slice(0, 80));
    writeAudit({ actor: "michael", action: "APP_TEST_LAB_RUN_REQUEST", detail: asked.ok ? `requested ${asked.flow}` : asked.reason, ip: clientIp(req) });
    return facHealthPage(req, res, asked.ok ? "Run requested. Rick runs the flows on the virtual phone and the result shows here." : asked.reason);
  }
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
  if (p === "/studio" && method === "GET") return studioPage(req, res);
  if (p === "/studio/create" && method === "POST") {
    const body = await readBody(req);
    if (!csrfOrFail(req, res, body)) return;
    const kind = body.kind === "image" ? "image" : "video";
    const out = createStudioJob({ kind, prompt: body.prompt, mode: body.mode, size: kind === "image" ? body.size_image : body.size_video, seconds: body.seconds, requestedBy: "michael" }, process.env);
    if (!out.ok) return studioPage(req, res, out.error);
    writeAudit({ actor: "michael", action: "STUDIO_JOB_CREATE", target: out.job.id, detail: `${out.job.kind}/${out.job.mode}`, ip: clientIp(req), tenantContext: c5Context(req), allowLegacyUnbound: c5AllowLegacy(req) });
    return studioPage(req, res, out.job.status === "waiting_for_gpu" ? "Saved. It is waiting for the GPU PC and will run as soon as it is ready." : "Added to the line.");
  }
  if (p.startsWith("/studio/file/") && method === "GET") {
    const f = studioResultFile(decodeURIComponent(p.slice("/studio/file/".length)), process.env);
    if (!f) return send(res, 404, "Not found");
    res.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Disposition": `attachment; filename="${f.name.replace(/[^A-Za-z0-9._-]/g, "_")}"`, "Cache-Control": "no-store" });
    return res.end(readFileSync(f.path));
  }
  if (p === "/night-shift" && method === "GET") return nightShiftPage(req, res);
  if (p === "/night-shift/approve-bulk" && method === "POST") {
    const body = await readBody(req);
    if (!csrfOrFail(req, res, body)) return;
    const bulkActor = approverActorFromCcSession(getSession(req));
    const out = approveNightShiftBulk({ env: process.env, actor: bulkActor });
    writeAudit({
      actor: "michael",
      action: "NIGHT_SHIFT_BULK_APPROVE",
      ip: clientIp(req),
      tenantContext: c5Context(req),
      allowLegacyUnbound: c5AllowLegacy(req),
    });
    const refused = out.results.filter((r) => !r.ok).length;
    nightShiftPage(
      req,
      res,
      `Approved ${out.approved} GREEN and AMBER item${out.approved === 1 ? "" : "s"}.${refused ? ` ${refused} could not be approved (changed since you looked).` : ""}${out.skippedRed ? ` ${out.skippedRed} RED item${out.skippedRed === 1 ? "" : "s"} still need your own tap.` : ""} Rick lands them in order.`,
    );
    return;
  }
  if (p === "/night-shift/switch" && method === "POST") {
    const body = await readBody(req);
    if (!csrfOrFail(req, res, body)) return;
    const on = String(body.enabled) === "1";
    writeNightShiftConfig({ enabled: on }, process.env);
    writeAudit({
      actor: "michael",
      action: on ? "NIGHT_SHIFT_ON" : "NIGHT_SHIFT_OFF",
      ip: clientIp(req),
      tenantContext: c5Context(req),
      allowLegacyUnbound: c5AllowLegacy(req),
    });
    nightShiftPage(req, res, on ? "Night shift is ON. Gates now wait quietly overnight and you get one report in the morning." : "Night shift is OFF. Rick behaves as before.");
    return;
  }
  if (p === "/night-shift/decide" && method === "POST") {
    const body = await readBody(req);
    if (!csrfOrFail(req, res, body)) return;
    const actor = approverActorFromCcSession(getSession(req));
    const result = decideDiscordGate({ gateId: body.gate_id, decision: body.decision, actor });
    nightShiftPage(req, res, result.ok ? `${result.status} recorded on ${result.gateId}.` : `Refused: ${result.reason}`);
    return;
  }
  if (p === "/night-shift" && method !== "GET") {
    send(res, 405, "Use the buttons on the Night Shift page");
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
  if (p === "/jobs-board" && method === "GET") return jobsBoardPage(req, res);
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
      appendApprovalSecurityAudit({
        event: "BOUND_APPROVAL_DECISION",
        actor: "michael",
        gate_id: a.approvalId,
        pr_number: null,
        bound_head: a.prHead ?? null,
        decision,
        outcome: "ok",
        reason: null,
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
    const target = String(body.target || "keepalive");
    const result = runHealthFix({ target, status: readHealthOps() });
    const flash = result.ok
      ? `Fix ${result.target} ${result.action}: ${result.note}. This page did not merge.`
      : `Fix refused: ${result.note}`;
    facHealthPage(req, res, flash);
    return;
  }
  if (p === "/approvals/discord-gate" && method === "POST") {
    const body = await readBody(req);
    if (!csrfOrFail(req, res, body)) return;
    const actor = approverActorFromCcSession(getSession(req));
    const result = decideDiscordGate({
      gateId: body.gate_id,
      decision: body.decision,
      actor,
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
  if (p === "/chat/jobs" && method === "POST") {
    const body = await readBody(req);
    if (!csrfOrFail(req, res, body)) return;
    const bind = resolveCallerTenantBindKey({
      tenantContext: c5Context(req),
      allowLegacyUnbound: c5AllowLegacy(req),
    });
    let claim = null;
    try {
      claim = claimJob(String(body.name || ""));
    } catch {
      claim = null;
    }
    if (claim && claim.ok === false) {
      chatPage(req, res, claim.message);
      return;
    }
    try {
      const job = createJob(bind, body.name, {
        auditOpts: { tenantContext: c5Context(req), allowLegacyUnbound: c5AllowLegacy(req), ip: clientIp(req) },
      });
      try {
        if (claim?.ok) bindClaim(claim.claimId, job);
      } catch {
        /* the first build writes the receipt */
      }
      redirect(res, `/chat/jobs/${encodeURIComponent(job.jobId)}`);
    } catch (e) {
      const msg =
        e?.code === JOB_NAME_REQUIRED
          ? "Give the job a name."
          : e?.code === JOB_NAME_TOO_LONG
            ? "Job name is too long."
            : e?.code === JOB_REPO_INIT_FAILED
              ? "Could not create that job's repo — is git installed?"
              : "Could not create that job.";
      chatPage(req, res, msg);
    }
    return;
  }
  if (p.startsWith("/chat/jobs/") && p.includes("/preview") && (method === "GET" || method === "HEAD")) {
    const afterJobs = p.slice("/chat/jobs/".length);
    const marker = afterJobs.indexOf("/preview");
    const jobId = decodeURIComponent(afterJobs.slice(0, marker));
    const subPath = afterJobs.slice(marker + "/preview".length) || "/";
    if (jobId && subPath !== "/start" && subPath !== "/stop") {
      const bind = resolveCallerTenantBindKey({
        tenantContext: c5Context(req),
        allowLegacyUnbound: c5AllowLegacy(req),
      });
      return proxyJobPreview(jobId, bind, subPath, req, res);
    }
  }
  if (p.startsWith("/chat/jobs/") && method === "GET") {
    const rest = p.slice("/chat/jobs/".length).split("/");
    const jobId = decodeURIComponent(rest[0] || "");
    if (jobId && rest.length === 1) return jobDetailPage(req, res, jobId);
  }
  if (p.startsWith("/chat/jobs/") && p.endsWith("/download.zip") && method === "GET") {
    const jobId = decodeURIComponent(p.slice("/chat/jobs/".length, -"/download.zip".length));
    const bind = resolveCallerTenantBindKey({
      tenantContext: c5Context(req),
      allowLegacyUnbound: c5AllowLegacy(req),
    });
    try {
      const job = getJob(jobId, bind);
      const entries = collectZipEntries(job.repoPath);
      const zipName = `${job.slug || "job"}.zip`;
      const zip = entries.length ? createZip(entries) : createZip([{ path: "README.txt", data: Buffer.from("Rick has not built anything in this job yet.") }]);
      res.writeHead(200, {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(zipName)}`,
        "Content-Length": String(zip.length),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      });
      res.end(zip);
    } catch (e) {
      const status = e?.code === JOB_TENANT_MISMATCH ? 403 : e?.code === JOB_NOT_FOUND ? 404 : 500;
      jobDetailPage(req, res, jobId, status === 403 ? "That job is not yours." : status === 404 ? "That job no longer exists." : "Could not build a download for this job right now.");
    }
    return;
  }
  if (p.startsWith("/chat/jobs/") && p.endsWith("/build") && method === "POST") {
    const jobId = decodeURIComponent(p.slice("/chat/jobs/".length, -"/build".length));
    const body = await readBody(req);
    if (!csrfOrFail(req, res, body)) return;
    const bind = resolveCallerTenantBindKey({
      tenantContext: c5Context(req),
      allowLegacyUnbound: c5AllowLegacy(req),
    });
    try {
      startBuildTurn(jobId, bind, body.instruction, {
        tenantContext: c5Context(req),
        allowLegacyUnbound: c5AllowLegacy(req),
        ip: clientIp(req),
      });
      redirect(res, `/chat/jobs/${encodeURIComponent(jobId)}`);
    } catch (e) {
      const msg =
        e?.code === JOB_BUILD_INSTRUCTION_REQUIRED
          ? "Tell Rick what to build first."
          : e?.code === JOB_BUILD_STOPPED
            ? "Rick is stopped (the kill switch is on) — nothing will build until you turn it back on."
            : e?.code === JOB_BUILD_ALREADY_RUNNING
              ? "Rick is already working on this job — wait for that to finish."
              : e?.code === JOB_NOT_FOUND || e?.code === JOB_TENANT_MISMATCH
                ? "That job no longer exists."
                : "Could not start that build.";
      jobDetailPage(req, res, jobId, msg);
    }
    return;
  }
  if (p.startsWith("/chat/jobs/") && p.endsWith("/archive") && method === "POST") {
    const jobId = decodeURIComponent(p.slice("/chat/jobs/".length, -"/archive".length));
    const body = await readBody(req);
    if (!csrfOrFail(req, res, body)) return;
    const bind = resolveCallerTenantBindKey({
      tenantContext: c5Context(req),
      allowLegacyUnbound: c5AllowLegacy(req),
    });
    try {
      archiveJob(jobId, bind, {
        auditOpts: {
          tenantContext: c5Context(req),
          allowLegacyUnbound: c5AllowLegacy(req),
          ip: clientIp(req),
        },
      });
      redirect(res, "/chat");
    } catch (e) {
      const status = e?.code === JOB_TENANT_MISMATCH ? 403 : 404;
      jobDetailPage(req, res, jobId, status === 403 ? "That job is not yours." : "That job no longer exists.");
    }
    return;
  }
  if (p.startsWith("/chat/jobs/") && p.endsWith("/preview/start") && method === "POST") {
    const jobId = decodeURIComponent(p.slice("/chat/jobs/".length, -"/preview/start".length));
    const body = await readBody(req);
    if (!csrfOrFail(req, res, body)) return;
    const bind = resolveCallerTenantBindKey({
      tenantContext: c5Context(req),
      allowLegacyUnbound: c5AllowLegacy(req),
    });
    try {
      const result = await startJobPreview(jobId, bind);
      if (result.started) {
        redirect(res, `/chat/jobs/${encodeURIComponent(jobId)}`);
      } else {
        jobDetailPage(req, res, jobId, `Could not start the preview: ${result.detail || "unknown error"}`);
      }
    } catch (e) {
      const msg = e?.code === JOB_PREVIEW_STOPPED ? "Rick is stopped (the kill switch is on)." : "Could not start the preview.";
      jobDetailPage(req, res, jobId, msg);
    }
    return;
  }
  if (p.startsWith("/chat/jobs/") && p.endsWith("/preview/stop") && method === "POST") {
    const jobId = decodeURIComponent(p.slice("/chat/jobs/".length, -"/preview/stop".length));
    const body = await readBody(req);
    if (!csrfOrFail(req, res, body)) return;
    const bind = resolveCallerTenantBindKey({
      tenantContext: c5Context(req),
      allowLegacyUnbound: c5AllowLegacy(req),
    });
    try {
      stopJobPreview(jobId, bind);
      redirect(res, `/chat/jobs/${encodeURIComponent(jobId)}`);
    } catch (e) {
      const status = e?.code === JOB_TENANT_MISMATCH ? 403 : 404;
      send(res, status, "that job no longer exists");
    }
    return;
  }
  if (p.startsWith("/chat/jobs/") && p.endsWith("/notes") && method === "POST") {
    const jobId = decodeURIComponent(p.slice("/chat/jobs/".length, -"/notes".length));
    const body = await readBody(req);
    if (!csrfOrFail(req, res, body)) return;
    const bind = resolveCallerTenantBindKey({
      tenantContext: c5Context(req),
      allowLegacyUnbound: c5AllowLegacy(req),
    });
    try {
      addJobNote(jobId, bind, body.content, {
        auditOpts: { tenantContext: c5Context(req), allowLegacyUnbound: c5AllowLegacy(req), ip: clientIp(req) },
      });
      redirect(res, `/chat/jobs/${encodeURIComponent(jobId)}`);
    } catch (e) {
      const msg =
        e?.code === JOB_NOTE_REQUIRED
          ? "Write something in the note first."
          : e?.code === JOB_NOT_FOUND || e?.code === JOB_TENANT_MISMATCH
            ? "That job no longer exists."
            : "Could not save that note.";
      jobDetailPage(req, res, jobId, msg);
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

const extraServers = [];
// The same request handler also listens on this PC's Tailscale address (a second server object; Node listens on one address per server). A failure there leaves the loopback server running.
for (const extra of BIND.hosts.slice(1)) {
  const second = http.createServer(server.listeners("request")[0]);
  second.on("error", (err) => console.error(`Tailscale listener on ${extra}:${PORT} failed (${err && err.code ? err.code : err}); loopback only`));
  second.listen(PORT, extra, () => console.log(`Rick Control Center also on http://${extra}:${PORT} (Tailscale)`));
  extraServers.push(second);
}
if (BIND.tailscale === "absent") console.log("Tailscale address not found: listening on 127.0.0.1 only");

server.listen(PORT, BIND.hosts[0], () => {
  warmPcStats();
  // A build the last run was in the middle of will never report back: say so in its job and its chat, once, at start.
  try {
    recoverInterruptedBuilds({
      post: (job, bind, content) => {
        if (job.sourceChatThreadId) insertChatMessage(job.sourceChatThreadId, "assistant", `"${job.name}" — ${content}`, { jobId: job.jobId, buildResult: true }, { callerBindKey: bind });
      },
    });
  } catch (err) {
    console.error("interrupted-build recovery failed:", err && err.message ? err.message : err);
  }
  if (process.env.RICK_CC_HOME_SNAPSHOT !== "0") enableHeavySnapshot();
  console.log(`Rick Control Center Stage 1 http://${BIND.hosts[0]}:${PORT}`);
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
  for (const s of extraServers) s.close();
  server.close();
  closeDb();
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

export { server, getDb };
