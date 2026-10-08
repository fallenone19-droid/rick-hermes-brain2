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

function hermesHome() {
  if (process.env.HERMES_HOME) return process.env.HERMES_HOME;
  if (process.env.LOCALAPPDATA) {
    return path.join(process.env.LOCALAPPDATA, "hermes");
  }
  return null;
}

/** Prefer live Hermes durable stores when present; repo .hermes is fallback only. */
function durableRoots() {
  const roots = [];
  const hh = hermesHome();
  if (hh && process.env.RICK_CONTROLLER_USE_HERMES_STATE === "1") {
    roots.push({
      kind: "HERMES_APP_DATA",
      roadmap: process.env.RICK_ROADMAP_TASKS_PATH || path.join(hh, "rick-roadmap-tasks", "ROADMAP_TASKS.json"),
      jobs: process.env.RICK_WORKER_JOBS_DIR || path.join(hh, "rick-worker-jobs"),
      events: process.env.RICK_SCHEDULER_EVENTS_DIR || path.join(hh, "rick-scheduler-events"),
      waiting: path.join(hh, "rick-waiting-tasks", "WAITING_TASKS.json"),
      controller: path.join(hh, "rick-autonomous-controller", "AUTONOMOUS_CONTROLLER.json"),
    });
  }
  roots.push({
    kind: "REPO_HERMES_FALLBACK",
    roadmap: path.join(REPO, ".hermes", "development", "ROADMAP_TASKS.json"),
    jobs: path.join(REPO, ".hermes", "development", "worker-jobs"),
    events: path.join(REPO, ".hermes", "development", "scheduler-events"),
    waiting: path.join(REPO, ".hermes", "development", "WAITING_TASKS.json"),
    controller: path.join(REPO, ".hermes", "development", "AUTONOMOUS_CONTROLLER.json"),
  });
  return roots;
}

export function loadFacSnapshot() {
  let roadmap = {
    tasks: [],
    hourly_unattended_polling: "OFF",
    liveness_invariant_enforced: "YES",
  };
  let jobs = [];
  let events = [];
  let waiting = { tasks: [] };
  let controller = {};
  let authoritySource = "REPO_HERMES_FALLBACK";
  for (const root of durableRoots()) {
    const r = readJson(root.roadmap, null);
    if (r && Array.isArray(r.tasks)) {
      roadmap = r;
      jobs = listJsonDir(root.jobs, "wj_");
      events = listJsonDir(root.events).sort((a, b) =>
        String(b.created_at || "").localeCompare(String(a.created_at || "")),
      );
      waiting = readJson(root.waiting, { tasks: [] });
      controller = readJson(root.controller, {});
      authoritySource = root.kind;
      break;
    }
  }
  const registry = readJson(
    path.join(REPO, ".hermes", "memory", "rick-multi-agent-registry.json"),
    { agents: [] },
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
  const readyCount = tasks.filter((t) => t.state === "READY").length;
  const parked = tasks.filter((t) => t.state === "PARKED_AWAITING_HUMAN");
  const waitingFg = tasks.filter((t) => t.state === "WAITING_HUMAN_FOREGROUND");
  const pendingGateCount = parked.length + waitingFg.length;
  return {
    generated_at: new Date().toISOString(),
    authority: {
      source: authoritySource,
      historical_probes_are_not_authority: true,
      stale_probe_cannot_override_current: true,
    },
    self_model: {
      RICK_IS_THE_PERSISTENT_CONTROLLER: "YES",
      RICK_IS_ONLY_A_PLANNER: "NO",
      CURSOR_IS_REPLACEABLE_WORKER: "YES",
      MICHAEL_IS_CURSOR_BRIDGE: "NO",
      MICHAEL_IS_DEBUG_LOOP: "NO",
      PENDING_GATE_BLOCKS_ONLY_DEPENDENT_TASK: "YES",
      INDEPENDENT_SAFE_WORK_CONTINUES: "YES",
      ORDINARY_BOUNDED_DEVELOPMENT_CAN_AUTORUN: "YES",
      PROTECTED_ACTIONS_REQUIRE_HUMAN_APPROVAL: "YES",
      CURSOR_REMOVAL_MUST_NOT_REMOVE_RICK_BRAIN: "YES",
      PENDING_GATE_COUNT: pendingGateCount,
      READY_INDEPENDENT_COUNT: readyCount,
      GLOBAL_BLOCK_FROM_SINGLE_PENDING_GATE: "NO",
    },
    controller: {
      phase: controller.phase || "—",
      state: active
        ? "RUNNING_WORK"
        : (waiting.tasks || []).some(
            (t) =>
              t.kind === "WAITING_HUMAN" ||
              t.kind === "WAITING_HUMAN_FOREGROUND",
          ) ||
          waitingFg.length
        ? "WAITING_HUMAN"
        : parked.length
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
      parked,
      waiting_foreground: waitingFg,
    },
    workers: { jobs: jobs.slice(0, 50) },
    permanent_ai_team: {
      count: agents.length || 32,
      orchestrator: orch,
      agents: agents.slice(0, 32),
    },
    approvals: {
      waiting_ledger: waiting.tasks || [],
      parked,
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
        PENDING_GATE_BLOCKS_ONLY_DEPENDENT_TASK: "YES",
        GLOBAL_BLOCK_FROM_SINGLE_PENDING_GATE: "NO",
      },
    },
  };
}
