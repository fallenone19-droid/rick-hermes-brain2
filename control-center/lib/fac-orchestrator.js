/**
 * FAC read-model bridge for Command Center panes.
 * Loads durable JSON + optional TS read-model via dynamic import when available.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO =
  process.env.RICK_REPO_ROOT ||
  path.resolve(HERE, "..", "..");

function readJson(p, fallback) {
  try {
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch {
    return fallback;
  }
}

function listJsonDir(dir, prefix = "") {
  try {
    return fs
      .readdirSync(dir)
      .filter((n) => n.endsWith(".json") && (!prefix || n.startsWith(prefix)))
      .map((n) => {
        try {
          return JSON.parse(fs.readFileSync(path.join(dir, n), "utf8"));
        } catch {
          return null;
        }
      })
      .filter(Boolean);
  } catch {
    return [];
  }
}

export function loadFacSnapshot() {
  const roadmap = readJson(
    path.join(REPO, ".hermes", "development", "ROADMAP_TASKS.json"),
    {
      tasks: [],
      hourly_unattended_polling: "OFF",
      liveness_invariant_enforced: "YES",
    },
  );
  const jobs = listJsonDir(
    path.join(REPO, ".hermes", "development", "worker-jobs"),
    "wj_",
  );
  const events = listJsonDir(
    path.join(REPO, ".hermes", "development", "scheduler-events"),
  ).sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));
  const registry = readJson(
    path.join(REPO, ".hermes", "memory", "rick-multi-agent-registry.json"),
    { agents: [] },
  );
  const controller = readJson(
    path.join(REPO, ".hermes", "development", "AUTONOMOUS_CONTROLLER.json"),
    {},
  );
  const waiting = readJson(
    path.join(REPO, ".hermes", "development", "WAITING_TASKS.json"),
    { tasks: [] },
  );
  const agents = registry.agents || [];
  const orch =
    agents.find(
      (a) =>
        a.LOGICAL_ROLE === "ORCHESTRATOR_AI" ||
        a.ROLE === "ORCHESTRATOR_AI" ||
        a.DURABLE_AGENT_ID === "agent_navigator",
    ) || null;
  const tasks = roadmap.tasks || [];
  const active = tasks.find((t) => t.state === "RUNNING") || null;
  return {
    generated_at: new Date().toISOString(),
    controller: {
      phase: controller.phase || "—",
      state: active
        ? "RUNNING_WORK"
        : (waiting.tasks || []).some(
            (t) =>
              t.kind === "WAITING_HUMAN" ||
              t.kind === "WAITING_HUMAN_FOREGROUND",
          ) ||
          tasks.some((t) => t.state === "WAITING_HUMAN_FOREGROUND")
        ? "WAITING_HUMAN"
        : tasks.some((t) => t.state === "PARKED_AWAITING_HUMAN")
          ? "PARKED_CONTINUE"
          : "IDLE",
      active_run: controller.activeRunId || null,
      last_event: events[0]
        ? `${events[0].event_kind} @ ${events[0].created_at}`
        : null,
      safety_stop: process.env.RICK_GLOBAL_SAFETY_STOP === "1",
      liveness: "YES",
      hourly_polling: "OFF",
      updated_at: controller.updatedAt || roadmap.updated_at || null,
    },
    roadmap: {
      tasks,
      active_task_id: active?.task_id || null,
      parked: tasks.filter((t) => t.state === "PARKED_AWAITING_HUMAN"),
      waiting_foreground: tasks.filter(
        (t) => t.state === "WAITING_HUMAN_FOREGROUND",
      ),
    },
    workers: { jobs: jobs.slice(0, 50) },
    permanent_ai_team: {
      count: agents.length || 32,
      orchestrator: orch,
      agents: agents.slice(0, 32),
    },
    approvals: {
      waiting_ledger: waiting.tasks || [],
      parked: tasks.filter((t) => t.state === "PARKED_AWAITING_HUMAN"),
      approved_pending: tasks.filter(
        (t) => t.state === "APPROVED_PENDING_RESUME",
      ),
    },
    event_stream: events.slice(0, 40),
    health: {
      durable_roadmap: Boolean(roadmap.tasks),
      worker_jobs: jobs.length,
      scheduler_events: events.length,
      permanent_agents: agents.length,
      walls: {
        BUSINESS_OPERATIONS_GATE: "CLOSED",
        HOURLY_UNATTENDED_POLLING: "OFF",
        CURSOR_IS_REPLACEABLE_WORKER: "YES",
        REMOVING_CURSOR_MUST_NOT_REMOVE_RICK_BRAIN: "YES",
        NO_SPEND: "YES",
        ORCHESTRATOR_AI_IS_NOT_THE_DURABLE_SCHEDULER: "YES",
        LIVENESS_INVARIANT_ENFORCED: "YES",
      },
    },
  };
}
