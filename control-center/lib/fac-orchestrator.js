/**
 * FAC read-model bridge for Command Center panes.
 * Loads durable JSON + optional TS read-model via dynamic import when available.
 *
 * Live state = Windows Hermes AppData when present (see hermes-durable-state.js).
 * Repo .hermes/development is fallback only and labeled NOT live.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  durableRoots,
  resolveHermesHome,
  preferHermesDurableState,
} from "./hermes-durable-state.js";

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
  let roadmap = {
    tasks: [],
    hourly_unattended_polling: "OFF",
    liveness_invariant_enforced: "YES",
  };
  let jobs = [];
  let events = [];
  let waiting = { tasks: [] };
  let controller = {};
  const roots = durableRoots();
  const primary = roots[0] || null;
  let authoritySource = primary?.kind || "REPO_HERMES_FALLBACK";
  let authorityLive = primary?.live === true;
  let authorityLabel =
    primary?.label || "REPO FALLBACK (not live Windows Hermes state)";
  let hermesHomeUsed = primary?.hermesHome || null;

  if (primary) {
    // When Hermes is primary, always bind to it (even if empty) — do not
    // fall through to repo and present that as live.
    const r = readJson(primary.roadmap, null);
    if (r && Array.isArray(r.tasks)) {
      roadmap = r;
    } else if (!authorityLive) {
      // Repo fallback with missing roadmap stays empty.
      roadmap = {
        tasks: [],
        hourly_unattended_polling: "OFF",
        liveness_invariant_enforced: "YES",
      };
    } else {
      roadmap = {
        tasks: [],
        hourly_unattended_polling: "OFF",
        liveness_invariant_enforced: "YES",
        note: "HERMES_ROADMAP_MISSING_OR_UNREADABLE",
      };
    }
    jobs = listJsonDir(primary.jobs, "wj_");
    events = listJsonDir(primary.events).sort((a, b) =>
      String(b.created_at || "").localeCompare(String(a.created_at || "")),
    );
    waiting = readJson(primary.waiting, { tasks: [] });
    controller = readJson(primary.controller, {});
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
  const hh = resolveHermesHome();
  return {
    generated_at: new Date().toISOString(),
    authority: {
      source: authoritySource,
      live: authorityLive,
      label: authorityLabel,
      hermes_home: hermesHomeUsed,
      hermes_home_resolved: hh,
      hermes_preferred: preferHermesDurableState(hh),
      historical_probes_are_not_authority: true,
      stale_probe_cannot_override_current: true,
      repo_fallback_is_not_live: authoritySource === "REPO_HERMES_FALLBACK",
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
    workers: {
      jobs: jobs.slice(0, 50),
      provider_order: String(
        process.env.RICK_CODING_WORKER_PROVIDER_ORDER ||
          "cursor-cloud,claude-code,ollama-cloud",
      )
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      run_counter: (() => {
        try {
          const counterPath = primary
            ? path.join(
                path.dirname(primary.jobs),
                "..",
                "rick-worker-run-log",
                "RUN_COUNTER.json",
              )
            : path.join(
                REPO,
                ".hermes",
                "development",
                "worker-run-log",
                "RUN_COUNTER.json",
              );
          // Hermes jobs dir is rick-worker-jobs; sibling is rick-worker-run-log
          const hermesHome = primary?.hermesHome || resolveHermesHome();
          const cands = [];
          if (hermesHome) {
            cands.push(
              path.join(hermesHome, "rick-worker-run-log", "RUN_COUNTER.json"),
            );
          }
          cands.push(
            path.join(
              REPO,
              ".hermes",
              "development",
              "worker-run-log",
              "RUN_COUNTER.json",
            ),
          );
          for (const c of cands) {
            const j = readJson(c, null);
            if (j && typeof j.total_runs === "number") return j.total_runs;
          }
          void counterPath;
          return 0;
        } catch {
          return 0;
        }
      })(),
      run_log: (() => {
        try {
          const hermesHome = primary?.hermesHome || resolveHermesHome();
          const dirs = [];
          if (hermesHome) {
            dirs.push(path.join(hermesHome, "rick-worker-run-log"));
          }
          dirs.push(
            path.join(REPO, ".hermes", "development", "worker-run-log"),
          );
          for (const d of dirs) {
            const rows = listJsonDir(d, "wrl_");
            if (rows.length) {
              return rows
                .sort(
                  (a, b) =>
                    Number(b.run_number || 0) - Number(a.run_number || 0),
                )
                .slice(0, 40);
            }
          }
          return [];
        } catch {
          return [];
        }
      })(),
    },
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
