/**
 * Deterministic Command Center scheduler / liveness loop.
 * Event-driven; HOURLY_UNATTENDED_POLLING=OFF.
 * Orchestrator AI is advisory only — this module owns durable truth.
 */
import path from "node:path";
import { appendSchedulerEvent, listSchedulerEvents } from "./events";
import { ingestWorkerObservation } from "./result-ingest";
import {
  createRoadmapTask,
  hasActiveWorkerRun,
  loadTaskLedger,
  refreshDependencyStates,
  repairTerminalJobTaskSkew,
  selectRunnableTasks,
  transitionTask,
} from "./task-state";
import {
  clearWorkerAdaptersForTests,
  getWorkerAdapter,
  listWorkerAdapters,
  registerWorkerAdapter,
  selectCompatibleAdapter,
} from "./worker-adapter";
import { createLocalMockWorkerAdapter } from "./adapters/local-mock-worker-adapter";
import { createLocalProcessWorkerAdapter } from "./adapters/local-process-worker-adapter";
import { createCursorCloudWorkerAdapter } from "./adapters/cursor-cloud-worker-adapter";
import { resolveWorkerResultsDir } from "./hermes-fac-paths";
import {
  createWorkerJob,
  listActiveWorkerJobs,
  listWorkerJobs,
  loadWorkerJob,
  updateWorkerJob,
} from "./worker-job-store";
import { globalSafetyStop, WORKER_ORCHESTRATOR_WALLS } from "./walls";
import type { RoadmapTask, WorkerJobState } from "./types";

export type SchedulerTickOutcome = {
  ok: boolean;
  liveness_enforced: "YES";
  hourly_unattended_polling: "OFF";
  safety_stop: boolean;
  selected_task_id: string | null;
  launched_job_id: string | null;
  ingested_jobs: string[];
  next_action:
    | "LAUNCHED"
    | "WAITING_ACTIVE_WORKER"
    | "NO_RUNNABLE"
    | "NO_COMPATIBLE_WORKER"
    | "SAFETY_STOP"
    | "HUMAN_GATED_CONTINUE"
    | "RECONCILED"
    | "SELECTED_ONLY";
  detail: string;
  walls: typeof WORKER_ORCHESTRATOR_WALLS;
};

let defaultsRegistered = false;

export function ensureDefaultAdapters(opts?: {
  preferMock?: boolean;
  preferLocalProcess?: boolean;
  cursorEnabled?: boolean;
  /** When false, do not register local-mock (Cursor-removal / no-fallback tests). */
  allowMockFallback?: boolean;
  /** When false, do not register local-process. */
  allowLocalProcess?: boolean;
}): void {
  const allowMock = opts?.allowMockFallback !== false;
  const allowLocalProcess = opts?.allowLocalProcess !== false;
  if (
    defaultsRegistered &&
    !opts?.preferMock &&
    !opts?.preferLocalProcess &&
    opts?.allowMockFallback !== false &&
    opts?.allowLocalProcess !== false
  ) {
    if (listWorkerAdapters().length) return;
  }
  if (opts?.preferMock) {
    // Do not clobber a test-registered local-mock (e.g. failUntilAttempt).
    if (!getWorkerAdapter("local-mock")) {
      registerWorkerAdapter(createLocalMockWorkerAdapter());
    }
    defaultsRegistered = true;
    return;
  }
  if (opts?.preferLocalProcess) {
    clearWorkerAdaptersForTests();
    registerWorkerAdapter(createLocalProcessWorkerAdapter());
    defaultsRegistered = true;
    return;
  }
  if (opts?.cursorEnabled === false && opts?.allowMockFallback === false) {
    clearWorkerAdaptersForTests();
    registerWorkerAdapter(
      createCursorCloudWorkerAdapter({ enabled: false }),
    );
    // Cursor-removal brain-retention test: no mock and no local-process.
    defaultsRegistered = true;
    return;
  }
  if (allowLocalProcess && !getWorkerAdapter("local-process")) {
    registerWorkerAdapter(createLocalProcessWorkerAdapter());
  }
  if (!getWorkerAdapter("cursor-cloud")) {
    registerWorkerAdapter(
      createCursorCloudWorkerAdapter({ enabled: opts?.cursorEnabled !== false }),
    );
  }
  if (allowMock && !getWorkerAdapter("local-mock")) {
    registerWorkerAdapter(createLocalMockWorkerAdapter());
  }
  defaultsRegistered = true;
}

export async function reconcileActiveJobs(): Promise<string[]> {
  const active = await listActiveWorkerJobs();
  const ingested: string[] = [];
  for (const job of active) {
    const adapter = getWorkerAdapter(job.worker_adapter);
    if (!adapter) {
      await updateWorkerJob(job.worker_job_id, {
        state: "UNKNOWN_RECONCILE_REQUIRED",
      });
      continue;
    }
    const obs = await adapter.reconcile(job);
    if (obs.terminal) {
      await ingestWorkerObservation({
        worker_job_id: job.worker_job_id,
        observe: obs,
      });
      ingested.push(job.worker_job_id);
    } else if (obs.ok) {
      await updateWorkerJob(job.worker_job_id, {
        state: "RUNNING",
        provider_run_id: obs.provider_run_id || job.provider_run_id,
        worker_agent_id: obs.worker_agent_id || job.worker_agent_id,
      });
    }
  }
  return ingested;
}

/**
 * Liveness invariant:
 * IF dependency-safe runnable work exists
 * AND no active worker for selected unit
 * AND no global safety stop
 * THEN automatically launch work.
 */
export async function tickWorkerOrchestratorScheduler(opts?: {
  preferMock?: boolean;
  preferLocalProcess?: boolean;
  cursorEnabled?: boolean;
  allowMockFallback?: boolean;
  allowLocalProcess?: boolean;
  promptForTask?: (t: RoadmapTask) => string;
  /** Selection-only: pick READY work, never launch a worker (no Cursor). */
  selectOnly?: boolean;
}): Promise<SchedulerTickOutcome> {
  ensureDefaultAdapters({
    preferMock: opts?.preferMock,
    preferLocalProcess: opts?.preferLocalProcess,
    cursorEnabled: opts?.cursorEnabled,
    allowMockFallback: opts?.allowMockFallback,
    allowLocalProcess: opts?.allowLocalProcess,
  });

  if (globalSafetyStop()) {
    await appendSchedulerEvent({
      event_kind: "SAFETY_STOP",
      detail: "global safety stop — no launch",
    });
    return {
      ok: true,
      liveness_enforced: "YES",
      hourly_unattended_polling: "OFF",
      safety_stop: true,
      selected_task_id: null,
      launched_job_id: null,
      ingested_jobs: [],
      next_action: "SAFETY_STOP",
      detail: "RICK_GLOBAL_SAFETY_STOP",
      walls: WORKER_ORCHESTRATOR_WALLS,
    };
  }

  const ingested = await reconcileActiveJobs();
  await refreshDependencyStates();
  const ledger = await loadTaskLedger();
  const activeJobs = await listActiveWorkerJobs();

  if (hasActiveWorkerRun(ledger.tasks) || activeJobs.length > 0) {
    return {
      ok: true,
      liveness_enforced: "YES",
      hourly_unattended_polling: "OFF",
      safety_stop: false,
      selected_task_id: null,
      launched_job_id: null,
      ingested_jobs: ingested,
      next_action: "WAITING_ACTIVE_WORKER",
      detail:
        activeJobs.length > 0
          ? "active non-terminal worker job(s) — reconcile only"
          : "active RUNNING worker — wait for completion ingest",
      walls: WORKER_ORCHESTRATOR_WALLS,
    };
  }

  const runnable = selectRunnableTasks(ledger.tasks);
  if (!runnable.length) {
    const waitingFg = ledger.tasks.some(
      (t) => t.state === "WAITING_HUMAN_FOREGROUND",
    );
    return {
      ok: true,
      liveness_enforced: "YES",
      hourly_unattended_polling: "OFF",
      safety_stop: false,
      selected_task_id: null,
      launched_job_id: null,
      ingested_jobs: ingested,
      next_action: waitingFg ? "HUMAN_GATED_CONTINUE" : "NO_RUNNABLE",
      detail: waitingFg
        ? "foreground human wait — park/continue may select other work"
        : "no dependency-safe runnable tasks",
      walls: WORKER_ORCHESTRATOR_WALLS,
    };
  }

  const selected = runnable[0]!;

  if (opts?.selectOnly) {
    await appendSchedulerEvent({
      event_kind: "SELECTED_ONLY",
      task_id: selected.task_id,
      detail: "selectOnly — no worker launch (Cursor disabled for this tick)",
    });
    return {
      ok: true,
      liveness_enforced: "YES",
      hourly_unattended_polling: "OFF",
      safety_stop: false,
      selected_task_id: selected.task_id,
      launched_job_id: null,
      ingested_jobs: ingested,
      next_action: "SELECTED_ONLY",
      detail: `selected ${selected.task_id} roadmap_item=${selected.roadmap_item} — no launch`,
      walls: WORKER_ORCHESTRATOR_WALLS,
    };
  }

  const prompt =
    opts?.promptForTask?.(selected) ||
    `[Rick worker job] ${selected.title}\nroadmap_item=${selected.roadmap_item}\ntask_id=${selected.task_id}`;

  const priorForTask = (await listWorkerJobs()).filter(
    (j) => j.task_id === selected.task_id,
  );
  const launchReq = {
    task: selected,
    prompt_text: prompt,
    idempotency_key: `launch:${selected.task_id}:a${selected.repair_cycles + 1}:n${priorForTask.length + 1}`,
  };

  const preferred = opts?.preferMock
    ? ["local-mock"]
    : opts?.preferLocalProcess
      ? ["local-process"]
      : ["local-process", "cursor-cloud", "local-mock"];
  const adapter = await selectCompatibleAdapter(launchReq, preferred);
  if (!adapter) {
    await appendSchedulerEvent({
      event_kind: "NO_COMPATIBLE_WORKER_AVAILABLE",
      task_id: selected.task_id,
      detail: "no adapter canHandle — Rick brain retained",
    });
    return {
      ok: true,
      liveness_enforced: "YES",
      hourly_unattended_polling: "OFF",
      safety_stop: false,
      selected_task_id: selected.task_id,
      launched_job_id: null,
      ingested_jobs: ingested,
      next_action: "NO_COMPATIBLE_WORKER",
      detail: "NO_COMPATIBLE_WORKER_AVAILABLE",
      walls: WORKER_ORCHESTRATOR_WALLS,
    };
  }

  const existingJobs = priorForTask;
  const activeForTask = existingJobs.find((j) =>
    (["QUEUED", "LAUNCHING", "RUNNING", "UNKNOWN_RECONCILE_REQUIRED"] as WorkerJobState[]).includes(
      j.state,
    ),
  );
  if (activeForTask) {
    const adapterActive = getWorkerAdapter(activeForTask.worker_adapter);
    if (adapterActive) {
      const obs = await adapterActive.reconcile(activeForTask);
      if (obs.terminal) {
        await ingestWorkerObservation({
          worker_job_id: activeForTask.worker_job_id,
          observe: obs,
        });
        ingested.push(activeForTask.worker_job_id);
      }
    }
    return {
      ok: true,
      liveness_enforced: "YES",
      hourly_unattended_polling: "OFF",
      safety_stop: false,
      selected_task_id: selected.task_id,
      launched_job_id: activeForTask.worker_job_id,
      ingested_jobs: ingested,
      next_action: "WAITING_ACTIVE_WORKER",
      detail: "existing non-terminal job — no duplicate launch",
      walls: WORKER_ORCHESTRATOR_WALLS,
    };
  }

  const priorSameKey = existingJobs.find(
    (j) => j.idempotency_key === launchReq.idempotency_key,
  );
  if (
    priorSameKey &&
    ["SUCCEEDED", "FAILED_TERMINAL", "CANCELLED"].includes(priorSameKey.state)
  ) {
    return {
      ok: true,
      liveness_enforced: "YES",
      hourly_unattended_polling: "OFF",
      safety_stop: false,
      selected_task_id: selected.task_id,
      launched_job_id: priorSameKey.worker_job_id,
      ingested_jobs: ingested,
      next_action: "RECONCILED",
      detail: "idempotent terminal job — skip re-launch",
      walls: WORKER_ORCHESTRATOR_WALLS,
    };
  }

  // Claim task before provider launch (single-flight).
  await transitionTask(selected.task_id, "RUNNING", {
    active_worker_job_id: null,
  });

  const job = await createWorkerJob({
    task_id: selected.task_id,
    roadmap_item: selected.roadmap_item,
    worker_adapter: adapter.id,
    worker_provider: adapter.provider,
    idempotency_key: launchReq.idempotency_key,
    input_hash: selected.input_hash,
    task_bind: selected.task_id,
    attempt: selected.repair_cycles + 1,
  });

  // If create returned an already-active job (race), reconcile only.
  const fresh = await loadWorkerJob(job.worker_job_id);
  if (
    fresh &&
    fresh.state !== "QUEUED" &&
    ["LAUNCHING", "RUNNING", "UNKNOWN_RECONCILE_REQUIRED"].includes(fresh.state)
  ) {
    return {
      ok: true,
      liveness_enforced: "YES",
      hourly_unattended_polling: "OFF",
      safety_stop: false,
      selected_task_id: selected.task_id,
      launched_job_id: job.worker_job_id,
      ingested_jobs: ingested,
      next_action: "WAITING_ACTIVE_WORKER",
      detail: "job already in-flight after create",
      walls: WORKER_ORCHESTRATOR_WALLS,
    };
  }

  await updateWorkerJob(job.worker_job_id, { state: "LAUNCHING" });
  const resultLocation = path.join(
    resolveWorkerResultsDir(),
    `${job.worker_job_id}.json`,
  );
  const attemptId = `att_${job.worker_job_id}_${job.attempt}`;
  const launched = await adapter.launch({
    ...launchReq,
    worker_job_id: job.worker_job_id,
    attempt_id: attemptId,
    result_location: resultLocation,
    timeout_ms: Number(process.env.RICK_LOCAL_PROCESS_TIMEOUT_MS || 120000),
    workdir: path.join(
      process.env.RICK_LOCAL_PROCESS_WORKDIR ||
        path.join(resolveWorkerResultsDir(), "work"),
      job.worker_job_id,
    ),
  });
  if (!launched.ok) {
    const failState: WorkerJobState =
      launched.error_type === "NO_COMPATIBLE_WORKER_AVAILABLE" ||
      launched.error_type === "LIVE_LAUNCH_DISABLED"
        ? "FAILED_TERMINAL"
        : "FAILED_RETRYABLE";
    await updateWorkerJob(job.worker_job_id, {
      state: failState,
      failure_metadata: {
        error_type: launched.error_type,
        error_message: launched.error_message,
      },
    });
    await appendSchedulerEvent({
      event_kind: "WORKER_RETRYABLE_FAILURE",
      task_id: selected.task_id,
      worker_job_id: job.worker_job_id,
      detail: `launch failed: ${launched.error_type || "unknown"}`,
      payload: {
        error_type: launched.error_type,
        error_message: launched.error_message,
      },
    });
    // Release claim so alternate adapter / retry can proceed.
    await transitionTask(selected.task_id, "READY", {
      active_worker_job_id: null,
      last_error: launched.error_message,
    });
    return {
      ok: true,
      liveness_enforced: "YES",
      hourly_unattended_polling: "OFF",
      safety_stop: false,
      selected_task_id: selected.task_id,
      launched_job_id: job.worker_job_id,
      ingested_jobs: ingested,
      next_action:
        launched.error_type === "NO_COMPATIBLE_WORKER_AVAILABLE" ||
        launched.error_type === "LIVE_LAUNCH_DISABLED"
          ? "NO_COMPATIBLE_WORKER"
          : "RECONCILED",
      detail: launched.error_type || "launch failed",
      walls: WORKER_ORCHESTRATOR_WALLS,
    };
  }

  await updateWorkerJob(job.worker_job_id, {
    state: "RUNNING",
    started_at: new Date().toISOString(),
    worker_agent_id: launched.worker_agent_id,
    provider_run_id: launched.provider_run_id,
  });
  await transitionTask(selected.task_id, "RUNNING", {
    active_worker_job_id: job.worker_job_id,
  });

  // Mock adapters complete synchronously on next observe — ingest immediately for auto-chain.
  const obs = await adapter.observe({
    ...job,
    state: "RUNNING",
    worker_agent_id: launched.worker_agent_id,
    provider_run_id: launched.provider_run_id,
  });
  if (obs.terminal) {
    await ingestWorkerObservation({
      worker_job_id: job.worker_job_id,
      observe: obs,
    });
    ingested.push(job.worker_job_id);
  }

  return {
    ok: true,
    liveness_enforced: "YES",
    hourly_unattended_polling: "OFF",
    safety_stop: false,
    selected_task_id: selected.task_id,
    launched_job_id: job.worker_job_id,
    ingested_jobs: ingested,
    next_action: "LAUNCHED",
    detail: `launched via ${adapter.id}`,
    walls: WORKER_ORCHESTRATOR_WALLS,
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/** Auto-chain: after finish, keep selecting until idle or human gate. */
export async function runAutoChain(opts?: {
  preferMock?: boolean;
  preferLocalProcess?: boolean;
  cursorEnabled?: boolean;
  allowLocalProcess?: boolean;
  maxSteps?: number;
  /** When set, poll/reconcile active real workers instead of stopping. */
  waitForActiveWorkerMs?: number;
  activeWorkerPollMs?: number;
}): Promise<SchedulerTickOutcome[]> {
  const max = opts?.maxSteps ?? 20;
  const waitMs = opts?.waitForActiveWorkerMs ?? 0;
  const pollMs = opts?.activeWorkerPollMs ?? 100;
  const outcomes: SchedulerTickOutcome[] = [];
  let waited = 0;
  for (let i = 0; i < max; i++) {
    const o = await tickWorkerOrchestratorScheduler({
      preferMock: opts?.preferMock,
      preferLocalProcess: opts?.preferLocalProcess,
      cursorEnabled: opts?.cursorEnabled,
      allowLocalProcess: opts?.allowLocalProcess,
    });
    outcomes.push(o);
    if (o.next_action === "WAITING_ACTIVE_WORKER" && waitMs > 0 && waited < waitMs) {
      await sleep(pollMs);
      waited += pollMs;
      continue;
    }
    if (
      o.next_action === "NO_RUNNABLE" ||
      o.next_action === "SAFETY_STOP" ||
      o.next_action === "NO_COMPATIBLE_WORKER" ||
      o.next_action === "WAITING_ACTIVE_WORKER" ||
      o.next_action === "HUMAN_GATED_CONTINUE"
    ) {
      break;
    }
    waited = 0;
  }
  return outcomes;
}

export async function controllerStartupReconcile(): Promise<{
  event_id: string;
  ingested: string[];
  skew_repaired: number;
}> {
  ensureDefaultAdapters();
  const allJobs = await listWorkerJobs();
  const skew_repaired = await repairTerminalJobTaskSkew(
    allJobs.map((j) => ({
      worker_job_id: j.worker_job_id,
      task_id: j.task_id,
      state: j.state,
    })),
  );
  const ingested = await reconcileActiveJobs();
  await refreshDependencyStates();
  const ev = await appendSchedulerEvent({
    event_kind: "CONTROLLER_STARTUP",
    detail: "startup reconcile — recover jobs/tasks; no duplicate launch",
    payload: { ingested, skew_repaired },
  });
  return { event_id: ev.event_id, ingested, skew_repaired };
}

export { createRoadmapTask, loadTaskLedger, listSchedulerEvents };
