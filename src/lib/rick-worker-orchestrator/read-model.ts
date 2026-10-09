/**
 * Read-model snapshots for Command Center FAC panes.
 * Read-only — never mutates authority.
 */
import { listSchedulerEvents } from "./events";
import { loadTaskLedger } from "./task-state";
import { listWorkerJobs } from "./worker-job-store";
import { listWorkerAdapters } from "./worker-adapter";
import { buildPermanentAiTeam, getOrchestratorAi } from "./permanent-ai-team";
import { WORKER_ORCHESTRATOR_WALLS } from "./walls";
import { ensureDefaultAdapters } from "./scheduler";
import { getWorkerRunCounter, listWorkerRunLogs } from "./run-log";
import { resolveCodingProviderOrder } from "./provider-chain";

export async function buildFacReadModel() {
  ensureDefaultAdapters();
  const ledger = await loadTaskLedger();
  const jobs = await listWorkerJobs();
  const events = await listSchedulerEvents(50);
  const team = buildPermanentAiTeam();
  const orch = getOrchestratorAi();
  const active = ledger.tasks.find((t) => t.state === "RUNNING") || null;
  const parked = ledger.tasks.filter((t) => t.state === "PARKED_AWAITING_HUMAN");
  const waiting = ledger.tasks.filter(
    (t) => t.state === "WAITING_HUMAN_FOREGROUND",
  );
  const approvedPending = ledger.tasks.filter(
    (t) => t.state === "APPROVED_PENDING_RESUME",
  );
  const lastEvent = events[0] || null;

  const readyCount = ledger.tasks.filter((t) => t.state === "READY").length;
  const pendingGateCount = waiting.length + parked.length;
  const runLogs = await listWorkerRunLogs(40);
  const runCounter = await getWorkerRunCounter();
  return {
    schemaVersion: 1,
    kind: "fac_read_model_v1",
    generated_at: new Date().toISOString(),
    walls: WORKER_ORCHESTRATOR_WALLS,
    authority: {
      source: "CANONICAL_DURABLE_STATE",
      durable_stores: [
        "ROADMAP_TASKS.json",
        "worker-jobs/",
        "scheduler-events/",
        "waiting-tasks / discord-human-gates",
      ],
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
      state: active ? "RUNNING_WORK" : waiting.length ? "WAITING_HUMAN" : "IDLE",
      uptime_note: "process-local; durable state in ROADMAP_TASKS + worker-jobs",
      last_scheduler_event: lastEvent
        ? `${lastEvent.event_kind} @ ${lastEvent.created_at}`
        : null,
      current_action: active?.title || null,
      safety_stop: process.env.RICK_GLOBAL_SAFETY_STOP === "1",
      liveness_status: WORKER_ORCHESTRATOR_WALLS.LIVENESS_INVARIANT_ENFORCED,
      hourly_unattended_polling: "OFF",
    },
    roadmap: {
      tasks: ledger.tasks,
      active_task_id: active?.task_id || null,
      parked_task_ids: parked.map((t) => t.task_id),
      waiting_foreground: waiting.map((t) => t.task_id),
      approved_pending_resume: approvedPending.map((t) => t.task_id),
    },
    workers: {
      adapters: listWorkerAdapters().map((a) => ({
        id: a.id,
        provider: a.provider,
      })),
      provider_order: resolveCodingProviderOrder(),
      run_counter: runCounter.total_runs,
      run_log: runLogs,
      jobs: jobs.slice(0, 40),
    },
    permanent_ai_team: {
      count: team.length,
      orchestrator_ai: orch,
      agents: team,
    },
    approvals: {
      pending_foreground: waiting,
      parked,
      approved_pending_resume: approvedPending,
    },
    event_stream: events,
    health: {
      windows_hermes: "UNKNOWN_CLOUD",
      wsl: "UNKNOWN_CLOUD",
      discord: "UNKNOWN_CLOUD",
      controller: "OK_STRUCTURAL",
      worker_providers: listWorkerAdapters().map((a) => a.id),
      durable_stores: [
        "ROADMAP_TASKS.json",
        "worker-jobs/",
        "scheduler-events/",
      ],
      pending_reconciliation: jobs.filter(
        (j) => j.state === "UNKNOWN_RECONCILE_REQUIRED",
      ).length,
    },
  };
}
