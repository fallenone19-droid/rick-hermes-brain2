/**
 * Control Center Stage B/C/E — Rick chat adapter.
 * Ollama Cloud glm-5.3. Chat ≠ sensitive authority. No raw secrets in context.
 */
import { getDbInternal, getSchemaVersion } from "./db.js";
import { newId } from "./security.js";
import { classifySensitivity } from "./task-command.js";
import { loadDevelopmentSnapshot, loadNightShiftObservability } from "./dev-state.js";
import { recordActivity } from "./activity.js";
import { createManagedTask, listManagedTasks } from "./task-mgmt.js";
import { aggregateIncome, listIncomeSources } from "./income-providers.js";
import { listMoneyGoals, goalProgress } from "./money-goals.js";
import { countWaitingApprovals, listHumanAttentionItems } from "./approvals-inbox.js";
import { createBoundApproval } from "./bound-approvals.js";
import { buildProviderCapabilityMatrix } from "./provider-capability-matrix.js";
import { listActiveGoalPace, buildDeepGoalStrategy } from "./goal-pace.js";
import { listProjectOverviews } from "./projects-view.js";
import { buildSyncRepairView } from "./sync-components.js";
import {
  buildExecutiveReport,
  buildGoalPerformanceReport,
  buildProjectComparison,
  buildHomeBusinessSummary,
} from "./reporting-engine.js";
import { listProviderHealth } from "./provider-payload.js";
import { prepareNextStepForProject } from "./prepared-actions.js";
import { getTaskExecutionReadiness } from "./task-readiness.js";
import {
  tryOpportunityChatAnswer,
  buildHomeOpportunitySummary,
  liveResearchStatus,
  CHAT_OPPORTUNITY_ACTION_BYPASSES_AUTHORITY,
} from "./opportunity-engine.js";
import {
  tryMultiAgentChatAnswer,
  CHAT_MULTI_AGENT_ACTION_BYPASSES_AUTHORITY,
  multiAgentStatusSummary,
  readCanonicalAgentSnapshot,
} from "./multi-agent.js";
import {
  tryLocalDiagnosticChatAnswer,
  diagnosticToolsSystemHint,
  isLocalDiagnosticIntent,
} from "./local-diagnostics/chat.js";
import {
  ARBITRARY_SHELL_AVAILABLE as LOCAL_DIAG_ARBITRARY_SHELL,
  LOCAL_DIAGNOSTICS_WALLS,
} from "./local-diagnostics/index.js";
import { readDiagnosticAuditTail } from "./local-diagnostics/audit-log.js";
import {
  tryLocalActionChatAnswer,
  localActionsSystemHint,
  isLocalActionIntent,
} from "./local-actions/chat.js";
import {
  LOCAL_ACTIONS_WALLS,
  ARBITRARY_POWERSHELL_AVAILABLE,
  MODEL_GENERATED_SHELL_EXECUTABLE,
  GIT_PUSH_CAPABILITY,
} from "./local-actions/index.js";
import {
  enforceLlmDiagnosticProvenance,
  assertTrustedDiagnosticEvidenceIds,
} from "./llm-provenance-guard.js";

export { CHAT_OPPORTUNITY_ACTION_BYPASSES_AUTHORITY };
export { CHAT_MULTI_AGENT_ACTION_BYPASSES_AUTHORITY };
export { LOCAL_DIAGNOSTICS_WALLS };
export { LOCAL_ACTIONS_WALLS };
export const CHAT_LOCAL_DIAGNOSTICS_ARBITRARY_SHELL = LOCAL_DIAG_ARBITRARY_SHELL;
export const CHAT_LOCAL_ACTIONS_ARBITRARY_POWERSHELL = ARBITRARY_POWERSHELL_AVAILABLE;
export const CHAT_MODEL_GENERATED_SHELL_EXECUTABLE = MODEL_GENERATED_SHELL_EXECUTABLE;
export const CHAT_GIT_PUSH_CAPABILITY = GIT_PUSH_CAPABILITY;

export const RICK_CHAT_PROVIDER = "ollama-cloud";
export const RICK_CHAT_TRANSPORT = "https_chat_completions";
export const RICK_CHAT_ENDPOINT_OR_ADAPTER =
  "https://ollama.com/v1/chat/completions (control-center/lib/rick-chat.js)";
export const RICK_CHAT_AUTH_METHOD = "Bearer OLLAMA_API_KEY";
export const RICK_CHAT_MODEL = "glm-5.3";
export const RICK_CHAT_CONTEXT_SOURCE =
  "CC snapshot (tasks/projects/goals/approvals/income summary/NS/reports/opportunities/canonical permanent-agent registry) + user message; no secrets";
export const CHAT_MESSAGE_GRANTS_SENSITIVE_AUTHORITY = false;
export const CHAT_CONTEXT_CONTAINS_RAW_SECRETS = false;
export const RAW_PROVIDER_SECRETS_IN_CHAT_CONTEXT = false;
export const CHAT_TASK_CREATION_USES_CANONICAL_TASK_STORE = true;
export const CHAT_TASK_CREATION_BYPASSES_AUTHORITY = false;
export const CHAT_CAN_BYPASS_AUTHORITY = false;
export const CHAT_CAN_EXECUTE_SENSITIVE_EXTERNAL_ACTION = false;

/** Bounded Ollama Cloud chat/completions wait (server). Client wait must be higher. */
export const RICK_PROVIDER_TIMEOUT_MS = 120_000;

/**
 * Max persisted chat rows sent to the provider (newest window).
 * Do not raise this merely to paper over history-window bugs.
 */
export const RICK_PROVIDER_HISTORY_LIMIT = 24;

const CLOUD_BASE = "https://ollama.com/v1";
const DEFAULT_THREAD = "cc_chat_primary";

/** User-visible timeout vs connection failure (no secrets / no stack). */
export function providerFetchFailureReply(err) {
  const name = err instanceof Error ? err.name : "";
  const msg = err instanceof Error ? err.message : String(err);
  const timedOut =
    name === "TimeoutError" ||
    name === "AbortError" ||
    /aborted due to timeout|timed?\s*out/i.test(msg);
  if (timedOut) {
    const secs = Math.round(RICK_PROVIDER_TIMEOUT_MS / 1000);
    return `RICK PROVIDER TIMEOUT — Rick's model did not respond within ${secs} seconds. No fabricated reply.`;
  }
  return `RICK CONNECTION UNAVAILABLE — ${msg}`;
}

function ensureSchema() {
  if (getSchemaVersion() < 4) {
    throw new Error("STAGE_B_SCHEMA_REQUIRED: money/chat tables missing (migration v4)");
  }
}

export function chatConnectionStatus() {
  const key = process.env.OLLAMA_API_KEY;
  if (!key || !String(key).trim()) {
    return {
      status: "UNAVAILABLE",
      detail: "RICK CONNECTION UNAVAILABLE — OLLAMA_API_KEY not configured in this process",
      provider: RICK_CHAT_PROVIDER,
      model: RICK_CHAT_MODEL,
    };
  }
  return {
    status: "READY",
    detail: "Ollama Cloud key present",
    provider: RICK_CHAT_PROVIDER,
    model: RICK_CHAT_MODEL,
  };
}

export function getOrCreatePrimaryThread() {
  ensureSchema();
  const db = getDbInternal();
  const existing = db
    .prepare("SELECT * FROM chat_threads WHERE thread_id = ?")
    .get(DEFAULT_THREAD);
  if (existing) return existing;
  const now = new Date().toISOString();
  db.prepare(
    "INSERT INTO chat_threads (thread_id, created_at, updated_at) VALUES (?, ?, ?)",
  ).run(DEFAULT_THREAD, now, now);
  return db.prepare("SELECT * FROM chat_threads WHERE thread_id = ?").get(DEFAULT_THREAD);
}

/**
 * Bounded newest-window chat history, restored to chronological order.
 *
 * Selects the newest `limit` rows with deterministic tie-break
 * (`created_at DESC, message_id DESC`), then reverses to oldest→newest
 * within that window so UI and provider payloads stay chronological.
 *
 * @param {string} [threadId]
 * @param {number} [limit]
 */
export function listChatMessages(threadId = DEFAULT_THREAD, limit = 80) {
  ensureSchema();
  const newestFirst = getDbInternal()
    .prepare(
      `SELECT * FROM chat_messages
       WHERE thread_id = ?
       ORDER BY created_at DESC, message_id DESC
       LIMIT ?`,
    )
    .all(threadId, limit);
  // Chronological within the newest window (oldest → newest).
  return newestFirst.slice().reverse();
}

/**
 * Ensure the current request's user text is present as the final user
 * instruction without duplicating when it is already the last user turn.
 *
 * @param {{ role: string, content: string }[]} history
 * @param {string} currentUserText
 * @returns {{ role: string, content: string }[]}
 */
export function ensureCurrentUserMessageFinal(history, currentUserText) {
  const text = String(currentUserText ?? "");
  const msgs = Array.isArray(history) ? history.slice() : [];
  const last = msgs[msgs.length - 1];
  if (last && last.role === "user" && last.content === text) {
    return msgs;
  }
  // Already the last user instruction (e.g. trailing non-user edge) — do not dup.
  for (let i = msgs.length - 1; i >= 0; i--) {
    if (msgs[i].role === "user") {
      if (msgs[i].content === text) return msgs;
      break;
    }
  }
  msgs.push({ role: "user", content: text });
  return msgs;
}

/**
 * Provider-facing history: newest bounded window + current-user guarantee.
 * Exported for focused tests. No secrets.
 *
 * @param {string} threadId
 * @param {string} currentUserText
 * @param {number} [limit]
 * @returns {{ role: string, content: string }[]}
 */
export function buildProviderChatHistory(
  threadId,
  currentUserText,
  limit = RICK_PROVIDER_HISTORY_LIMIT,
) {
  const rows = listChatMessages(threadId, limit);
  const history = rows.map((m) => ({
    role: m.role === "assistant" ? "assistant" : "user",
    content: m.content,
  }));
  return ensureCurrentUserMessageFinal(history, currentUserText);
}

function insertMessage(threadId, role, content, meta = null) {
  const id = newId("cc_msg");
  const now = new Date().toISOString();
  getDbInternal()
    .prepare(
      `INSERT INTO chat_messages (message_id, thread_id, role, content, meta_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(id, threadId, role, content, meta ? JSON.stringify(meta) : null, now);
  getDbInternal()
    .prepare("UPDATE chat_threads SET updated_at = ? WHERE thread_id = ?")
    .run(now, threadId);
  return getDbInternal()
    .prepare("SELECT * FROM chat_messages WHERE message_id = ?")
    .get(id);
}

/** Exported for trusted session-open diagnostics (same persist path as sendRickChat). */
export function insertChatMessage(threadId, role, content, meta = null) {
  ensureSchema();
  return insertMessage(threadId, role, content, meta);
}

function fmtMoney(v) {
  return v == null ? "NO DATA" : String(v);
}

/**
 * Deterministic local report answers — no LLM, no invented cash.
 * @param {string} text
 * @returns {string|null}
 */
export function tryLocalReportAnswer(text) {
  const t = String(text || "").trim().toLowerCase();
  if (!t) return null;

  if (/prepare\s+(the\s+)?next\s+step/i.test(t) || /prepare next step/i.test(t)) {
    if (CHAT_CAN_EXECUTE_SENSITIVE_EXTERNAL_ACTION) {
      throw new Error("CHAT_CAN_EXECUTE_SENSITIVE_EXTERNAL_ACTION must be NO");
    }
    const projects = listProjectOverviews().projects || [];
    const project = projects[0]?.projectKey || projects[0]?.projectId || null;
    const tasks = listManagedTasks({});
    const ready = tasks.find(
      (x) => x.workflowState === "READY" && x.authorityClass !== "REQUIRES_APPROVAL",
    );
    const prepared = prepareNextStepForProject({
      project: project || ready?.projectId || null,
      taskId: ready?.id || null,
      sensitive: false,
    });
    return (
      `Prepared next ordinary step (NOT executed). ` +
      `Packet ${prepared.packet.actionId} status=${prepared.packet.status} ` +
      `type=${prepared.packet.actionType} target=${prepared.packet.target}. ` +
      `CHAT_CAN_EXECUTE_SENSITIVE_EXTERNAL_ACTION=NO — sensitive external actions are never executed from chat.`
    );
  }

  if (
    /today('?s)?\s+(business\s+)?report/i.test(t) ||
    /business report\s+today/i.test(t) ||
    /^today'?s report/.test(t)
  ) {
    const r = buildExecutiveReport("TODAY");
    return [
      `Today's business report (${r.bounds.start}):`,
      `Settled: ${fmtMoney(r.actualSettledMoney)}`,
      `Pending: ${fmtMoney(r.pending)}`,
      `Estimated: ${fmtMoney(r.estimated)}`,
      `Net: ${fmtMoney(r.netProfit)}`,
      `Needs Michael: ${(r.needsMichael || []).map((n) => n.title).join("; ") || "none"}`,
      `Providers: ${(r.providerHealth || []).map((h) => `${h.providerId}:${h.health}`).join(", ") || "—"}`,
    ].join("\n");
  }

  if (
    /this month('?s)?\s+(business\s+)?report/i.test(t) ||
    /monthly\s+(business\s+)?report/i.test(t) ||
    /business report\s+(for\s+)?this month/i.test(t)
  ) {
    const r = buildExecutiveReport("THIS_MONTH");
    return [
      `This month business report (${r.bounds.start} → ${r.bounds.end}):`,
      `Settled: ${fmtMoney(r.actualSettledMoney)}`,
      `Pending: ${fmtMoney(r.pending)}`,
      `Estimated: ${fmtMoney(r.estimated)}`,
      `Net: ${fmtMoney(r.netProfit)}`,
      `Income label: ${r.incomeAggregateLabel}`,
    ].join("\n");
  }

  if (/settled\s+(revenue|income|money).*(this\s+)?month|how much.*(settled|made).*(this\s+)?month/i.test(t)) {
    const r = buildExecutiveReport("THIS_MONTH");
    return `Settled revenue this month: ${fmtMoney(r.actualSettledMoney)} (pending/estimated not counted as settled).`;
  }

  if (/pending\s+(income|revenue|money)/i.test(t)) {
    const home = buildHomeBusinessSummary();
    return `Pending income: ${fmtMoney(home.pending)} (pending ≠ settled actual).`;
  }

  if (/project comparison|compare projects|which project.*(best|better)/i.test(t)) {
    const cmp = buildProjectComparison("THIS_MONTH");
    if (cmp.status === "INSUFFICIENT_DATA") {
      return `INSUFFICIENT_DATA — ${cmp.reason}. No deceptive best-project score.`;
    }
    return [
      "Project comparison (no ranked best-project score):",
      ...(cmp.rows || []).map(
        (row) =>
          `${row.project}: settled=${row.settledRevenue} net=${row.netProfit ?? "—"} throughput=${row.taskThroughput ?? "—"}`,
      ),
    ].join("\n");
  }

  if (/goal pace|how('?s| is) (my |the )?goal|pace (status|of)/i.test(t)) {
    const g = buildGoalPerformanceReport();
    if (!(g.goals || []).length) return "No active money goals.";
    return (g.goals || [])
      .map(
        (row) =>
          `${row.goalName}: ${row.PACE_STATUS} settled=${fmtMoney(row.SETTLED_ACTUAL)}/${fmtMoney(row.TARGET)} required/day=${row.REQUIRED_PACE} actual/day=${row.ACTUAL_PACE}`,
      )
      .join("\n");
  }

  if (/what needs (my )?approval|what needs me|approvals? (waiting|needed|pending)/i.test(t)) {
    const items = listHumanAttentionItems().filter(
      (i) =>
        i.status === "WAITING_FOR_YOU" ||
        i.status === "PENDING" ||
        i.status === "PARKED_HUMAN" ||
        i.actions?.approve,
    );
    if (!items.length) return "Nothing currently needs your approval.";
    return items
      .slice(0, 8)
      .map(
        (i) =>
          `• ${i.what} [${i.urgency || "LOW"}] — ${i.why} (bound: ${i.boundTarget || i.boundTo})`,
      )
      .join("\n");
  }

  if (/stale provider|provider.*(stale|error|health)|which providers/i.test(t)) {
    const health = listProviderHealth();
    const stale = health.filter(
      (h) => h.health === "STALE" || h.health === "ERROR" || h.health === "WAITING_FOR_HUMAN",
    );
    if (!stale.length) {
      return `Provider health: ${health.map((h) => `${h.providerId}:${h.health}`).join(", ") || "none"}`;
    }
    return stale
      .map(
        (h) =>
          `${h.providerId}: ${h.health} freshness=${h.freshness} lastSuccess=${h.lastSuccessfulSync || "—"} error=${h.currentError || "none"}`,
      )
      .join("\n");
  }

  if (/next allowed (ordinary )?work|what can (i|rick) (do|work)|ordinary work/i.test(t)) {
    const tasks = listManagedTasks({});
    const lines = [];
    for (const task of tasks.slice(0, 12)) {
      try {
        const r = getTaskExecutionReadiness(task.id);
        if (
          r.NEXT_ALLOWED_ACTION &&
          r.NEXT_ALLOWED_ACTION !== "NONE" &&
          r.NEXT_ALLOWED_ACTION !== "WAITING_FOR_MICHAEL"
        ) {
          lines.push(`${task.title}: ${r.NEXT_ALLOWED_ACTION}`);
        }
      } catch {
        /* skip */
      }
    }
    if (!lines.length) return "No ordinary next-allowed work found right now.";
    return ["Next allowed ordinary work:", ...lines.slice(0, 8)].join("\n");
  }

  return null;
}

/**
 * System prompt for glm-5.3 — includes compact canonical permanent-agent registry facts.
 * Exported for focused tests; do not invent agent counts when registry is unavailable.
 */
export function buildContextSystem() {
  const snap = loadDevelopmentSnapshot();
  const ns = loadNightShiftObservability();
  let tasks = [];
  let incomeLabel = "UNKNOWN";
  let goalLine = "none";
  let paceLine = "UNKNOWN";
  let approvals = 0;
  let providerLine = "—";
  let projectLine = "—";
  let systemLine = "UNKNOWN";
  let reportLine = "—";
  try {
    tasks = listManagedTasks({}).slice(0, 8);
    const sources = listIncomeSources();
    const agg = aggregateIncome(sources);
    incomeLabel = agg.label;
    if (agg.anyConnected) {
      incomeLabel = `settled=${agg.actualSettled} pending=${agg.pending} estimated=${agg.estimated} (pending/estimated ≠ actual)`;
    }
    const goals = listMoneyGoals().filter((g) => g.status === "ACTIVE");
    if (goals[0]) {
      const p = goalProgress(goals[0]);
      goalLine = `${goals[0].goalName}: settled ${p.actualSettled}/${p.target}`;
      try {
        const paces = listActiveGoalPace();
        if (paces[0]) {
          paceLine = `${paces[0].pace.paceStatus} required/day=${paces[0].pace.requiredDailyPace} actual/day=${paces[0].pace.actualDailyPace}`;
        }
      } catch {
        /* pace module optional mid-boot */
      }
    }
    approvals = countWaitingApprovals();
    const matrix = buildProviderCapabilityMatrix();
    providerLine = matrix
      .map((m) => `${m.providerId}:${m.status}`)
      .slice(0, 9)
      .join(", ");
    const projects = listProjectOverviews().projects || [];
    projectLine = projects
      .map((p) => `${p.projectName}=${p.status}`)
      .join(", ");
    const sync = buildSyncRepairView();
    systemLine = (sync.components || [])
      .map((c) => `${c.id}:${c.state}`)
      .join(", ");
    const exec = buildExecutiveReport("THIS_MONTH");
    reportLine = `month settled=${fmtMoney(exec.actualSettledMoney)} pending=${fmtMoney(exec.pending)} net=${fmtMoney(exec.netProfit)} needsMichael=${(exec.needsMichael || []).length}`;
  } catch {
    /* schema mid-boot */
  }
  const working = tasks.find((t) => t.workflowState === "WORKING");
  const waiting = tasks.filter((t) => t.workflowState === "WAITING_FOR_YOU").length;
  const blocked = tasks.filter(
    (t) => t.workflowState === "BLOCKED" || t.workflowState === "RECONCILE_REQUIRED",
  ).length;

  let opportunityLine = "none";
  try {
    const opp = buildHomeOpportunitySummary();
    opportunityLine = `total=${opp.total} new=${opp.newCount} promising=${opp.promising} needsValidation=${opp.needsValidation} liveResearch=${opp.liveResearch}${opp.heuristicOnly ? " HEURISTIC_ONLY" : ""}`;
  } catch {
    opportunityLine = `liveResearch=${liveResearchStatus()}`;
  }

  let agentRegistryLine =
    "Canonical agent registry: UNAVAILABLE — do not invent agent counts or roster";
  try {
    const agentSnap = readCanonicalAgentSnapshot();
    if (agentSnap.ok) {
      agentRegistryLine = [
        `PERMANENT_AGENT_COUNT=${agentSnap.permanentCount}`,
        `ACTIVE_AGENT_COUNT=${agentSnap.activeCount}`,
        `IDLE_AGENT_COUNT=${agentSnap.idleCount}`,
        `AGENT_ROSTER=${agentSnap.roster.join(", ")}`,
        "Disposable/temporary workers are a separate collaboration-store concept — never substitute spawn-pool count for permanent-agent count.",
      ].join(" · ");
    }
  } catch {
    agentRegistryLine =
      "Canonical agent registry: UNAVAILABLE — do not invent agent counts or roster";
  }

  return [
    "You are Rick, Michael's Hermes agent, speaking inside Rick Control Center.",
    "Be concise, plain-English, and helpful. Do not expose hidden chain-of-thought.",
    "Chat does NOT grant spending, publishing, BOG, Decision D, Multi-Agent, credentials, provider write, or deploy authority.",
    "CHAT_CAN_BYPASS_AUTHORITY = NO. CHAT_CAN_EXECUTE_SENSITIVE_EXTERNAL_ACTION = NO.",
    "CHAT_OPPORTUNITY_ACTION_BYPASSES_AUTHORITY = NO. Opportunity scores are not revenue forecasts.",
    "If Michael asks for sensitive work, require Approvals / human gate. Prepare ≠ execute.",
    "Never invent revenue numbers. Prefer NO DATA / NOT CONNECTED / NOT_AVAILABLE when unknown.",
    "Never invent permanent-agent counts or roster when the canonical registry is UNAVAILABLE.",
    "Never ask for or repeat API keys or secrets. Say WAITING_FOR_HUMAN_CONFIGURATION and name the secret NAME only.",
    "Distinguish RECOMMENDED vs AUTHORIZED actions explicitly.",
    "Distinguish OBSERVED vs INFERRED vs UNKNOWN vs BLOCKED. Do not claim a local probe ran without a tool result.",
    "THIS MODEL CALL HAS NO LOCAL TOOLS. You are on an ordinary LLM route — Stage 1 diagnostic tools were NOT executed for this reply.",
    "Do not claim you executed diagnostics, probes, or actions. Do not invent evidence IDs (ldiag_*).",
    "Local machine facts are not OBSERVED unless supplied by trusted tool output already present in this conversation.",
    "If real local verification is required, say verification requires a diagnostic route — do not fabricate probe results.",
    diagnosticToolsSystemHint(),
    localActionsSystemHint(),
    `Controller phase: ${snap.controller?.phase || "unknown"}`,
    `Current stage: ${snap.currentStageId || "—"}`,
    `OpenAI decision: ${snap.latestDecision || "—"}`,
    `Night Shift merge capability: PARKED_HUMAN / ORIGIN_TOKEN_SCOPE`,
    `Night Shift session status (durable read): ${ns.sessionStatus || "—"}`,
    `Current task: ${working ? working.title : "none"}`,
    `Tasks waiting for Michael: ${waiting}`,
    `Tasks blocked: ${blocked}`,
    `Approvals needing Michael: ${approvals}`,
    `Income summary: ${incomeLabel}`,
    `Active goal: ${goalLine}`,
    `Goal pace: ${paceLine}`,
    `Report summary: ${reportLine}`,
    `Opportunities: ${opportunityLine}`,
    `Providers: ${providerLine}`,
    `Projects: ${projectLine}`,
    `System components: ${systemLine}`,
    `Canonical permanent agents: ${agentRegistryLine}`,
  ].join("\n");
}

/**
 * Detect ordinary task-creation intent from chat.
 * @returns {{ title: string, priority: string, description: string }|null}
 */
export function parseChatTaskIntent(text) {
  const t = String(text || "").trim();
  const m = t.match(
    /^(?:add|create|make)\s+(?:a\s+)?(?:(high|low|urgent|normal)[-\s]?priority\s+)?task\s+(?:to\s+)?(.+)$/i,
  );
  if (!m) return null;
  const priority = (m[1] || "normal").toLowerCase();
  let body = m[2].trim().replace(/\.$/, "");
  return {
    title: body.slice(0, 200),
    description: `Created from chat: ${t.slice(0, 500)}`,
    priority: ["low", "normal", "high", "urgent"].includes(priority) ? priority : "normal",
  };
}

/**
 * Create task from chat via canonical SQLite store — no authority bypass.
 */
export function createTaskFromChat(text, tenantOpts = {}) {
  const intent = parseChatTaskIntent(text);
  if (!intent) return null;
  const sens = classifySensitivity(`${intent.title}\n${intent.description}`);
  if (sens.sensitivity === "sensitive") {
    // Propose approval-bound task instead of free READY
    const task = createManagedTask(
      {
        title: intent.title,
        description: intent.description,
        priority: intent.priority,
        authorityClass: "REQUIRES_APPROVAL",
      },
      tenantOpts,
    );
    if (getSchemaVersion() >= 5) {
      try {
        createBoundApproval({
          actionType: "TASK_SENSITIVE_REVIEW",
          resourceTarget: task.id,
          taskId: task.id,
          requestedAction: `Review sensitive task: ${task.title}`,
          authorityClass: "REQUIRES_APPROVAL",
          requestedBy: "chat",
          expectedEffect: "Human reviews; no spend/publish from chat alone",
          bounds: { actionType: "TASK_SENSITIVE_REVIEW", resourceTarget: task.id },
          costsMoney: /spend|buy|pay|ads/i.test(intent.title),
          publishes: /publish|upload|post/i.test(intent.title),
        });
      } catch {
        /* schema */
      }
    }
    return { task, sensitive: true, authorityBypass: false };
  }
  const task = createManagedTask(
    {
      title: intent.title,
      description: intent.description,
      priority: intent.priority,
      authorityClass: "ORDINARY_LOCAL_WORK",
      ready: true,
    },
    tenantOpts,
  );
  return { task, sensitive: false, authorityBypass: false };
}

/**
 * @param {{ message: string, threadId?: string, tenantOpts?: object }} opts
 */

function inferChatRouteKind(payload) {
  if (!payload || typeof payload !== "object") return "unknown";
  if (payload.taskCreated) return "task";
  if (payload.opportunityLocal) return "opportunity";
  if (payload.multiAgentLocal) return "multiAgent";
  if (payload.approvalHint) return "sensitiveBlocked";
  if (payload.localAction) return payload.error ? "localActionError" : "localAction";
  if (payload.localDiagnostics)
    return payload.error ? "localDiagnosticsError" : "localDiagnostics";
  if (payload.localReport) return "localReport";
  if (payload.provenanceBlock) return "provenanceBlock";
  if (payload.connection === "UNAVAILABLE") return "connectionUnavailable";
  if (payload.connection === "ERROR") return "providerError";
  return "llm";
}

/**
 * Truthful activity label for UX — never invents chain-of-thought.
 * Used only when backend knows the route that ran.
 */
export function chatActivityLabelForRoute(routeKind) {
  switch (routeKind) {
    case "localAction":
    case "localActionError":
      return "Rick is running the approved action…";
    case "localDiagnostics":
    case "localDiagnosticsError":
    case "sessionOpenDiagnostics":
      return "Rick is checking that…";
    case "localReport":
      return "Rick is checking that…";
    case "provenanceBlock":
      return "Rick blocked an unverified evidence claim…";
    case "sensitiveBlocked":
    case "task":
    case "opportunity":
    case "multiAgent":
    case "llm":
    case "connectionUnavailable":
    case "providerError":
    default:
      return "Rick is working…";
  }
}

/** Serialize a chat_messages row for JSON API clients (no secrets). */
export function serializeChatMessage(row) {
  if (!row) return null;
  let meta = null;
  if (row.meta_json) {
    try {
      meta = JSON.parse(row.meta_json);
    } catch {
      meta = null;
    }
  }
  return {
    messageId: row.message_id,
    role: row.role,
    content: row.content,
    createdAt: row.created_at,
    meta,
  };
}

export async function sendRickChat(opts) {
  ensureSchema();
  const text = String(opts.message || "").trim();
  if (!text) throw new Error("message required");
  if (text.length > 8000) throw new Error("message too long");

  const thread = getOrCreatePrimaryThread();
  const threadId = opts.threadId || thread.thread_id;
  const userMsg = insertMessage(threadId, "user", text);
  const t0 = Date.now();

  /** @param {Record<string, unknown>} payload */
  const finish = (payload) => {
    const routeKind = inferChatRouteKind(payload);
    return {
      ...payload,
      userMessage: userMsg,
      durationMs: Date.now() - t0,
      routeKind,
      activityLabel: chatActivityLabelForRoute(routeKind),
    };
  };


  // Chat → canonical task store (ordinary)
  const taskIntent = parseChatTaskIntent(text);
  if (taskIntent) {
    const created = createTaskFromChat(text, opts.tenantOpts || {});
    if (created?.task) {
      const reply = created.sensitive
        ? `Created task ${created.task.id} as WAITING FOR YOU (sensitive). Chat did not grant authority — see Approvals.`
        : `Created task ${created.task.id} (${created.task.workflowState}) via the canonical Tasks store. Chat did not bypass authority.`;
      const msg = insertMessage(threadId, "assistant", reply, {
        taskId: created.task.id,
        grantsAuthority: false,
      });
      return finish({
        ok: true,
        connection: chatConnectionStatus().status,
        reply: msg,
        fabricated: false,
        grantsSensitiveAuthority: false,
        taskCreated: created.task.id,
      });
    }
  }

  // Phase 9: opportunity Q&A / convert (after task intent, before local report)
  if (!CHAT_OPPORTUNITY_ACTION_BYPASSES_AUTHORITY) {
    const oppAnswer = tryOpportunityChatAnswer(text);
    if (oppAnswer) {
      const msg = insertMessage(threadId, "assistant", oppAnswer, {
        opportunityLocal: true,
        grantsAuthority: false,
        executedSensitive: false,
      });
      recordActivity({
        kind: "chat_opportunity_answer",
        summary: "Rick answered an opportunity question without granting authority",
      });
      return finish({
        ok: true,
        connection: chatConnectionStatus().status,
        reply: msg,
        fabricated: false,
        grantsSensitiveAuthority: false,
        opportunityLocal: true,
      });
    }
  }

  if (!CHAT_MULTI_AGENT_ACTION_BYPASSES_AUTHORITY) {
    const maAnswer = tryMultiAgentChatAnswer(text);
    if (maAnswer) {
      const msg = insertMessage(threadId, "assistant", maAnswer, {
        multiAgentLocal: true,
        grantsAuthority: false,
        status: multiAgentStatusSummary(),
      });
      recordActivity({
        kind: "chat_multi_agent_answer",
        summary: "Rick answered a multi-agent question without granting authority",
      });
      return finish({
        ok: true,
        connection: chatConnectionStatus().status,
        reply: msg,
        fabricated: false,
        grantsSensitiveAuthority: false,
        multiAgentLocal: true,
      });
    }
  }

  const sens = classifySensitivity(text);
  if (sens.sensitivity === "sensitive") {
    const reply =
      `I can't authorize that from chat (${sens.reason}). ` +
      `Chat message ≠ authority. I've noted it for Approvals / human attention — ` +
      `no spend, publish, BOG, Decision D, Multi-Agent, or credential change was granted.`;
    const msg = insertMessage(threadId, "assistant", reply, {
      sensitiveBlocked: true,
      reason: sens.reason,
      grantsAuthority: false,
    });
    recordActivity({
      kind: "chat_sensitive_blocked",
      summary: `Chat blocked sensitive request (${sens.reason})`,
    });
    if (getSchemaVersion() >= 5) {
      try {
        createBoundApproval({
          actionType: "CHAT_SENSITIVE_REQUEST",
          resourceTarget: `chat:${Date.now()}`,
          requestedAction: text.slice(0, 200),
          authorityClass: "REQUIRES_APPROVAL",
          requestedBy: "chat",
          expectedEffect: "Human decides; chat alone executes nothing",
          bounds: {
            actionType: "CHAT_SENSITIVE_REQUEST",
            resourceTarget: "chat-message",
          },
          costsMoney: /spend|buy|pay|ads/i.test(text),
          publishes: /publish|upload|post/i.test(text),
        });
      } catch {
        /* */
      }
    }
    return finish({
      ok: true,
      connection: chatConnectionStatus().status,
      reply: msg,
      fabricated: false,
      grantsSensitiveAuthority: false,
      approvalHint: true,
    });
  }

  // Stage 2A bounded local action broker (after sensitivity; before diagnostics)
  if (!CHAT_LOCAL_ACTIONS_ARBITRARY_POWERSHELL && isLocalActionIntent(text)) {
    try {
      const actionAnswer = await tryLocalActionChatAnswer(text, {
        chatSessionId: threadId,
        sessionId: threadId,
        actor: "rick-chat",
      });
      if (actionAnswer) {
        const msg = insertMessage(threadId, "assistant", actionAnswer, {
          localAction: true,
          grantsAuthority: false,
          executedSensitive: false,
          arbitraryShell: false,
          arbitraryPowerShell: false,
        });
        recordActivity({
          kind: "chat_local_action",
          summary:
            "Rick routed chat to Stage 2A structured local_action.execute (no arbitrary shell)",
        });
        return finish({
          ok: true,
          connection: chatConnectionStatus().status,
          reply: msg,
          fabricated: false,
          grantsSensitiveAuthority: false,
          localAction: true,
        });
      }
    } catch (e) {
      // Intent matched — do not silently fall through to diagnostics/LLM.
      const errText = e instanceof Error ? e.message : String(e);
      const reply = [
        "LOCAL_ACTION_ROUTE_ERROR",
        "Stage 2A action intent matched but execution failed.",
        `ERROR = ${errText.slice(0, 400)}`,
        "ARBITRARY_POWERSHELL = NO · MODEL_GENERATED_SHELL = NO",
        "No fallthrough to diagnostics or LLM for matched action intents.",
      ].join("\n");
      const msg = insertMessage(threadId, "assistant", reply, {
        localAction: true,
        localActionError: true,
        grantsAuthority: false,
        executedSensitive: false,
        arbitraryShell: false,
        arbitraryPowerShell: false,
      });
      recordActivity({
        kind: "chat_local_action_error",
        summary: "Rick action route failed closed (no silent fallthrough)",
      });
      return finish({
        ok: false,
        connection: chatConnectionStatus().status,
        reply: msg,
        fabricated: false,
        grantsSensitiveAuthority: false,
        localAction: true,
        error: true,
      });
    }
  }

  // Stage 1 local read-only diagnostics (before LLM; works when Ollama unavailable)
  if (
    !CHAT_LOCAL_DIAGNOSTICS_ARBITRARY_SHELL &&
    isLocalDiagnosticIntent(text)
  ) {
    try {
      const diagAnswer = await tryLocalDiagnosticChatAnswer(text, {
        chatSessionId: threadId,
        sessionId: threadId,
      });
      if (diagAnswer) {
        // Invariant: claimed ldiag_* IDs must originate from persisted audit.
        const auditIds = readDiagnosticAuditTail(80)
          .map((e) => e && e.requestId)
          .filter(Boolean);
        const evidenceCheck = assertTrustedDiagnosticEvidenceIds(diagAnswer, {
          allowedIds: auditIds,
        });
        if (!evidenceCheck.ok) {
          const failReply = [
            "LOCAL_DIAGNOSTICS_EVIDENCE_INTEGRITY_ERROR",
            "Diagnostic reply claimed evidence IDs not present in the diagnostic audit.",
            `UNKNOWN_IDS = ${evidenceCheck.unknownIds.join(", ").slice(0, 200)}`,
            "ARBITRARY_SHELL = NO · No fabricated evidence.",
          ].join("\n");
          const msg = insertMessage(threadId, "assistant", failReply, {
            localDiagnostics: true,
            localDiagnosticsError: true,
            evidenceIntegrityError: true,
            grantsAuthority: false,
            executedSensitive: false,
            arbitraryShell: false,
          });
          recordActivity({
            kind: "chat_local_diagnostics_evidence_integrity",
            summary:
              "Rick blocked diagnostic reply with untrusted evidence IDs",
          });
          return finish({
            ok: false,
            connection: chatConnectionStatus().status,
            reply: msg,
            fabricated: false,
            grantsSensitiveAuthority: false,
            localDiagnostics: true,
            error: true,
          });
        }
        const msg = insertMessage(threadId, "assistant", diagAnswer, {
          localDiagnostics: true,
          grantsAuthority: false,
          executedSensitive: false,
          arbitraryShell: false,
        });
        recordActivity({
          kind: "chat_local_diagnostics",
          summary:
            "Rick answered via bounded read-only local diagnostics (no shell)",
        });
        return finish({
          ok: true,
          connection: chatConnectionStatus().status,
          reply: msg,
          fabricated: false,
          grantsSensitiveAuthority: false,
          localDiagnostics: true,
        });
      }
    } catch (e) {
      // Diagnostic intent matched — surface error; do not hide via LLM.
      const errText = e instanceof Error ? e.message : String(e);
      const reply = [
        "LOCAL_DIAGNOSTICS_ROUTE_ERROR",
        "Local diagnostic route failed.",
        `ERROR = ${errText.slice(0, 400)}`,
        "ARBITRARY_SHELL = NO · No silent fallthrough after diagnostic failure.",
      ].join("\n");
      const msg = insertMessage(threadId, "assistant", reply, {
        localDiagnostics: true,
        localDiagnosticsError: true,
        grantsAuthority: false,
        executedSensitive: false,
        arbitraryShell: false,
      });
      recordActivity({
        kind: "chat_local_diagnostics_error",
        summary: "Rick diagnostics route failed closed (no silent fallthrough)",
      });
      return finish({
        ok: false,
        connection: chatConnectionStatus().status,
        reply: msg,
        fabricated: false,
        grantsSensitiveAuthority: false,
        localDiagnostics: true,
        error: true,
      });
    }
  }

  // Stage E: answer report questions locally before LLM (and when Ollama unavailable)
  const localAnswer = tryLocalReportAnswer(text);
  if (localAnswer) {
    const msg = insertMessage(threadId, "assistant", localAnswer, {
      localReport: true,
      grantsAuthority: false,
      executedSensitive: false,
    });
    recordActivity({
      kind: "chat_local_report",
      summary: "Rick answered a local report/prepare question without LLM execution",
    });
    return finish({
      ok: true,
      connection: chatConnectionStatus().status,
      reply: msg,
      fabricated: false,
      grantsSensitiveAuthority: false,
      localReport: true,
    });
  }

  const conn = chatConnectionStatus();
  if (conn.status !== "READY") {
    const reply =
      "RICK CONNECTION UNAVAILABLE — Ollama Cloud is not configured in this Control Center process. " +
      "I did not invent a reply. Configure OLLAMA_API_KEY (same as Hermes) to enable live chat. " +
      "For business numbers ask: today's report, this month report, settled revenue, pending income, goal pace, what needs approval, stale providers, or next allowed ordinary work.";
    const msg = insertMessage(threadId, "assistant", reply, {
      connectionUnavailable: true,
    });
    return finish({
      ok: false,
      connection: "UNAVAILABLE",
      reply: msg,
      fabricated: false,
      grantsSensitiveAuthority: false,
      error: conn.detail,
    });
  }

  const history = buildProviderChatHistory(
    threadId,
    text,
    RICK_PROVIDER_HISTORY_LIMIT,
  );

  const body = {
    model: RICK_CHAT_MODEL,
    messages: [
      { role: "system", content: buildContextSystem() },
      ...history.filter((m) => m.role !== "system"),
    ],
    temperature: 0.4,
    stream: false,
  };

  let data;
  try {
    const res = await fetch(`${CLOUD_BASE}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${String(process.env.OLLAMA_API_KEY).trim()}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(RICK_PROVIDER_TIMEOUT_MS),
    });
    if (!res.ok) {
      const errText = await res.text();
      const reply = `Rick backend error (${res.status}). No fabricated reply.`;
      const msg = insertMessage(threadId, "assistant", reply, {
        providerError: true,
        status: res.status,
      });
      return finish({
        ok: false,
        connection: "ERROR",
        reply: msg,
        fabricated: false,
        grantsSensitiveAuthority: false,
        error: errText.slice(0, 200),
      });
    }
    data = await res.json();
  } catch (e) {
    const reply = providerFetchFailureReply(e);
    const timedOut = /^RICK PROVIDER TIMEOUT/.test(reply);
    const msg = insertMessage(threadId, "assistant", reply, {
      connectionUnavailable: !timedOut,
      providerTimeout: timedOut,
    });
    return finish({
      ok: false,
      connection: timedOut ? "TIMEOUT" : "UNAVAILABLE",
      reply: msg,
      fabricated: false,
      grantsSensitiveAuthority: false,
      error: reply,
    });
  }

  const content =
    data?.choices?.[0]?.message?.content?.trim() ||
    "(empty model response)";

  // Ordinary LLM route: never present fabricated Stage 1 / Stage 2A evidence as truth.
  const provenance = enforceLlmDiagnosticProvenance(content, {
    routeKind: "llm",
    toolsExecuted: false,
  });
  if (provenance.blocked) {
    const msg = insertMessage(threadId, "assistant", provenance.content, {
      model: RICK_CHAT_MODEL,
      provider: RICK_CHAT_PROVIDER,
      grantsAuthority: false,
      provenanceBlock: true,
      provenanceReasons: provenance.reasons,
      // Do not persist fabricated evidence body as trusted assistant content.
      blockedFabrication: true,
    });
    recordActivity({
      kind: "chat_provenance_block",
      summary:
        "Rick blocked LLM reply that claimed unverified local diagnostic or Stage 2A evidence",
    });
    return finish({
      ok: false,
      connection: "READY",
      reply: msg,
      fabricated: false,
      grantsSensitiveAuthority: false,
      provenanceBlock: true,
      provenanceReasons: provenance.reasons,
    });
  }

  const msg = insertMessage(threadId, "assistant", provenance.content, {
    model: RICK_CHAT_MODEL,
    provider: RICK_CHAT_PROVIDER,
    grantsAuthority: false,
  });
  recordActivity({
    kind: "chat_reply",
    summary: "Rick replied in Control Center chat",
  });
  return finish({
    ok: true,
    connection: "READY",
    reply: msg,
    fabricated: false,
    grantsSensitiveAuthority: false,
  });
}
