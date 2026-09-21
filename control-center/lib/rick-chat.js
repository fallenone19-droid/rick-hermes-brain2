/**
 * Control Center Stage B/C — Rick chat adapter.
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
import { countWaitingApprovals } from "./approvals-inbox.js";
import { createBoundApproval } from "./bound-approvals.js";
import { buildProviderCapabilityMatrix } from "./provider-capability-matrix.js";
import { listActiveGoalPace, buildDeepGoalStrategy } from "./goal-pace.js";
import { listProjectOverviews } from "./projects-view.js";
import { buildSyncRepairView } from "./sync-components.js";

export const RICK_CHAT_PROVIDER = "ollama-cloud";
export const RICK_CHAT_TRANSPORT = "https_chat_completions";
export const RICK_CHAT_ENDPOINT_OR_ADAPTER =
  "https://ollama.com/v1/chat/completions (control-center/lib/rick-chat.js)";
export const RICK_CHAT_AUTH_METHOD = "Bearer OLLAMA_API_KEY";
export const RICK_CHAT_MODEL = "glm-5.3";
export const RICK_CHAT_CONTEXT_SOURCE =
  "CC snapshot (tasks/projects/goals/approvals/income summary/NS) + user message; no secrets";
export const CHAT_MESSAGE_GRANTS_SENSITIVE_AUTHORITY = false;
export const CHAT_CONTEXT_CONTAINS_RAW_SECRETS = false;
export const RAW_PROVIDER_SECRETS_IN_CHAT_CONTEXT = false;
export const CHAT_TASK_CREATION_USES_CANONICAL_TASK_STORE = true;
export const CHAT_TASK_CREATION_BYPASSES_AUTHORITY = false;
export const CHAT_CAN_BYPASS_AUTHORITY = false;

const CLOUD_BASE = "https://ollama.com/v1";
const DEFAULT_THREAD = "cc_chat_primary";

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

export function listChatMessages(threadId = DEFAULT_THREAD, limit = 80) {
  ensureSchema();
  return getDbInternal()
    .prepare(
      "SELECT * FROM chat_messages WHERE thread_id = ? ORDER BY created_at ASC LIMIT ?",
    )
    .all(threadId, limit);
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

function buildContextSystem() {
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
  } catch {
    /* schema mid-boot */
  }
  const working = tasks.find((t) => t.workflowState === "WORKING");
  const waiting = tasks.filter((t) => t.workflowState === "WAITING_FOR_YOU").length;
  const blocked = tasks.filter(
    (t) => t.workflowState === "BLOCKED" || t.workflowState === "RECONCILE_REQUIRED",
  ).length;

  return [
    "You are Rick, Michael's Hermes agent, speaking inside Rick Control Center.",
    "Be concise, plain-English, and helpful. Do not expose hidden chain-of-thought.",
    "Chat does NOT grant spending, publishing, BOG, Decision D, Multi-Agent, credentials, provider write, or deploy authority.",
    "CHAT_CAN_BYPASS_AUTHORITY = NO. If Michael asks for sensitive work, require Approvals / human gate.",
    "Never invent revenue numbers. Prefer NO DATA / NOT CONNECTED / NOT_AVAILABLE when unknown.",
    "Never ask for or repeat API keys or secrets. Say WAITING_FOR_HUMAN_CONFIGURATION and name the secret NAME only.",
    "Distinguish RECOMMENDED vs AUTHORIZED actions explicitly.",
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
    `Providers: ${providerLine}`,
    `Projects: ${projectLine}`,
    `System components: ${systemLine}`,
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
export async function sendRickChat(opts) {
  ensureSchema();
  const text = String(opts.message || "").trim();
  if (!text) throw new Error("message required");
  if (text.length > 8000) throw new Error("message too long");

  const thread = getOrCreatePrimaryThread();
  const threadId = opts.threadId || thread.thread_id;
  insertMessage(threadId, "user", text);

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
      return {
        ok: true,
        connection: chatConnectionStatus().status,
        reply: msg,
        fabricated: false,
        grantsSensitiveAuthority: false,
        taskCreated: created.task.id,
      };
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
    return {
      ok: true,
      connection: chatConnectionStatus().status,
      reply: msg,
      fabricated: false,
      grantsSensitiveAuthority: false,
      approvalHint: true,
    };
  }

  const conn = chatConnectionStatus();
  if (conn.status !== "READY") {
    const reply =
      "RICK CONNECTION UNAVAILABLE — Ollama Cloud is not configured in this Control Center process. " +
      "I did not invent a reply. Configure OLLAMA_API_KEY (same as Hermes) to enable live chat.";
    const msg = insertMessage(threadId, "assistant", reply, {
      connectionUnavailable: true,
    });
    return {
      ok: false,
      connection: "UNAVAILABLE",
      reply: msg,
      fabricated: false,
      grantsSensitiveAuthority: false,
      error: conn.detail,
    };
  }

  const history = listChatMessages(threadId, 24).map((m) => ({
    role: m.role === "assistant" ? "assistant" : "user",
    content: m.content,
  }));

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
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) {
      const errText = await res.text();
      const reply = `Rick backend error (${res.status}). No fabricated reply.`;
      const msg = insertMessage(threadId, "assistant", reply, {
        providerError: true,
        status: res.status,
      });
      return {
        ok: false,
        connection: "ERROR",
        reply: msg,
        fabricated: false,
        grantsSensitiveAuthority: false,
        error: errText.slice(0, 200),
      };
    }
    data = await res.json();
  } catch (e) {
    const reply = `RICK CONNECTION UNAVAILABLE — ${e instanceof Error ? e.message : String(e)}`;
    const msg = insertMessage(threadId, "assistant", reply, {
      connectionUnavailable: true,
    });
    return {
      ok: false,
      connection: "UNAVAILABLE",
      reply: msg,
      fabricated: false,
      grantsSensitiveAuthority: false,
      error: reply,
    };
  }

  const content =
    data?.choices?.[0]?.message?.content?.trim() ||
    "(empty model response)";
  const msg = insertMessage(threadId, "assistant", content, {
    model: RICK_CHAT_MODEL,
    provider: RICK_CHAT_PROVIDER,
    grantsAuthority: false,
  });
  recordActivity({
    kind: "chat_reply",
    summary: "Rick replied in Control Center chat",
  });
  return {
    ok: true,
    connection: "READY",
    reply: msg,
    fabricated: false,
    grantsSensitiveAuthority: false,
  };
}
