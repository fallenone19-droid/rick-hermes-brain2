/**
 * Deterministic Command Center scheduler / liveness loop.
 * Event-driven; HOURLY_UNATTENDED_POLLING=OFF.
 * Orchestrator AI is advisory only — this module owns durable truth.
 */
import path from "node:path";
import { buildWorkerLaunchPrompt } from "./worker-launch-prompt";

// Launch prompt embeds ${WORKER_PR_FILES_RULE} through buildWorkerLaunchPrompt.
import { taskHasPackOrPacksOff } from "../rick-skill-packs/no-pack";
import { chooseCursorWorkerModel, jobRefusedModel, jobShowsPremiumRefused, taskNeedsRealCoder } from "./cursor-model";
import { grokAllowance, readAvailableModelIds, readOtherModelsPct, readRoutingConfig } from "./model-routing";
import { resolveHermesHome } from "./hermes-fac-paths";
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
  SCRIPTED_WORKER_IDS,
} from "./worker-adapter";
import { createLocalMockWorkerAdapter } from "./adapters/local-mock-worker-adapter";
import { createLocalProcessWorkerAdapter } from "./adapters/local-process-worker-adapter";
import { createCursorCloudWorkerAdapter } from "./adapters/cursor-cloud-worker-adapter";
import { createClaudeCodeWorkerAdapter } from "./adapters/claude-code-worker-adapter";
import { createLocalAgentWorkerAdapter, localModelLabel, localRouting } from "./adapters/local-agent-worker-adapter";
import { readLocalWorkerConfig } from "@/lib/rick-local-worker/config";
import { createOllamaCloudWorkerAdapter } from "./adapters/ollama-cloud-worker-adapter";
import { resolveWorkerResultsDir } from "./hermes-fac-paths";
import {
  createWorkerJob,
  listActiveWorkerJobs,
  listWorkerJobs,
  loadWorkerJob,
  updateWorkerJob,
} from "./worker-job-store";
import { globalSafetyStop, WORKER_ORCHESTRATOR_WALLS } from "./walls";
import {
  classifyFallbackReason,
  isProviderFallbackError,
  LAUNCH_STUCK_MS,
  PROVIDER_RETRY_COOLDOWN_MS,
  plainLaunchReason,
  resolveCodingProviderOrder,
} from "./provider-chain";
import { appendWorkerRunLog } from "./run-log";
import { closeJobsForLandedGates } from "./landed-job-close";
import {
  effectiveWorkerConcurrencyLimit,
  readLauncherConcurrencyStateSync,
} from "./income-manager-launcher";
import { LAUNCHER_CONCURRENCY_ABSOLUTE_MAX } from "@/lib/rick-multi-agent-completion/income-manager-wiring";
import type { LaunchRequest, RoadmapTask, WorkerJobState } from "./types";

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
    | "SELECTED_ONLY"
    | "WAITING_MODEL_SERVER"
    | "WAITING_LOCAL_LIMIT"
    | "LAUNCH_FAILED";
  detail: string;
  /** A launch was tried and failed. launched_job_id stays null: nothing is running. */
  launch_error?: { job_id: string; provider: string; error_type: string | null; reason: string };
  /** Every provider in the order failed or is not available. Say why, per provider. */
  exhausted?: Array<{ provider: string; reason: string }>;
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
  // Coding fallback chain (config order). Cursor → Claude → Ollama by default.
  if (!getWorkerAdapter("cursor-cloud")) {
    registerWorkerAdapter(
      createCursorCloudWorkerAdapter({ enabled: opts?.cursorEnabled !== false }),
    );
  }
  if (!getWorkerAdapter("claude-code")) {
    registerWorkerAdapter(createClaudeCodeWorkerAdapter());
  }
  if (!getWorkerAdapter("ollama-cloud")) {
    registerWorkerAdapter(createOllamaCloudWorkerAdapter());
  }
  // The local lane is chosen by the task (see localRouting), never by fallback; it also does nothing until RICK_LOCAL_WORKERS.json says enabled.
  if (!getWorkerAdapter("local-agent")) {
    registerWorkerAdapter(createLocalAgentWorkerAdapter());
  }
  // local-process is opt-in stub (RICK_LOCAL_PROCESS_WORKER_ENABLED=1) or tests.
  if (allowLocalProcess && !getWorkerAdapter("local-process")) {
    registerWorkerAdapter(createLocalProcessWorkerAdapter());
  }
  if (allowMock && !getWorkerAdapter("local-mock")) {
    registerWorkerAdapter(createLocalMockWorkerAdapter());
  }
  defaultsRegistered = true;
}

export const WORKER_STALL_MS = 90 * 60 * 1000;

/**
 * Absolute ceiling for Rick launcher concurrency (raised only via clean-land streak).
 */
export const RICK_MAX_ACTIVE_WORKERS = LAUNCHER_CONCURRENCY_ABSOLUTE_MAX;

/** Callers may ask for fewer workers, never more than the durable launcher limit. */
export function effectiveMaxActiveWorkers(requested?: number): number {
  const cap = effectiveWorkerConcurrencyLimit(readLauncherConcurrencyStateSync());
  const asked = Number.isFinite(requested)
    ? Math.floor(requested as number)
    : cap;
  return Math.min(cap, Math.max(1, asked));
}

export function jobIsStalled(
  job: { started_at?: string | null },
  now: Date,
): boolean {
  const started = Date.parse(job.started_at || "");
  if (!Number.isFinite(started)) return false;
  return now.getTime() - started >= WORKER_STALL_MS;
}

export async function reconcileActiveJobs(now = new Date()): Promise<string[]> {
  const closed = await closeJobsForLandedGates();
  const active = await listActiveWorkerJobs();
  const ingested: string[] = [...closed];
  for (const job of active) {
    // A launch that never produced a running worker is a failed launch, not a quiet wait.
    if (
      (job.state === "QUEUED" || job.state === "LAUNCHING") &&
      !job.started_at &&
      now.getTime() - Date.parse(job.created_at || "") > LAUNCH_STUCK_MS
    ) {
      await updateWorkerJob(job.worker_job_id, {
        state: "FAILED_RETRYABLE",
        failure_metadata: {
          error_type: "LAUNCH_TIMEOUT",
          error_message: `No running worker ${Math.round(LAUNCH_STUCK_MS / 60000)} minutes after launch (${job.worker_adapter}).`,
          fallback_reason: classifyFallbackReason("LAUNCH_TIMEOUT"),
          fallback_eligible: true,
        },
      });
      try {
        await transitionTask(job.task_id, "READY", {
          active_worker_job_id: null,
          last_error: "LAUNCH_TIMEOUT",
        });
      } catch {
        /* the task already moved on */
      }
      continue;
    }
    const adapter = getWorkerAdapter(job.worker_adapter);
    if (!adapter) {
      await updateWorkerJob(job.worker_job_id, {
        state: "UNKNOWN_RECONCILE_REQUIRED",
      });
      continue;
    }
    const obs = await adapter.reconcile(job);
    const stalled = !obs.terminal && jobIsStalled(job, now);
    const observe = stalled
      ? {
          ...obs,
          ok: true,
          terminal: true,
          succeeded: false,
          provider_status: "STALLED",
          error_type: "STALLED_NO_GATE",
          error_message: "STALLED_NO_GATE",
          metadata: { ...(obs.metadata || {}), source: "stall" },
        }
      : obs;
    if (observe.terminal) {
      await ingestWorkerObservation({
        worker_job_id: job.worker_job_id,
        observe,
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
  /** How many workers may run at once (capped at RICK_MAX_ACTIVE_WORKERS). */
  maxActiveWorkers?: number;
  /** Selection-only: pick READY work, never launch a worker (no Cursor). */
  selectOnly?: boolean;
  /** Only tasks this accepts may start (night shift: nothing that touches the same files as work already waiting). */
  taskFilter?: (task: RoadmapTask) => boolean;
  /** The Pause is on but names these lanes: only they may launch (no fallback to any other). */
  onlyAdapters?: string[];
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
  const maxActive = effectiveMaxActiveWorkers(opts?.maxActiveWorkers);
  const runningCount = Math.max(
    activeJobs.length,
    ledger.tasks.filter((task) => task.state === "RUNNING" && task.active_worker_job_id).length,
  );

  if (runningCount >= maxActive) {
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

  // Loop and security tasks are Claude Code's, never a worker's (hybrid rule #22): whatever calls the scheduler, they are not selectable here.
  const routingHome = resolveHermesHome() || process.env.HERMES_HOME || "";
  const routingOn = routingHome ? readRoutingConfig(routingHome).enabled : false;
  const jobsForGrok = routingOn ? await listWorkerJobs() : [];
  // A local-lane task waits while the 3090's model server is not ready (taken by training or a server test); other tasks behind it keep going.
  const localLane = getWorkerAdapter("local-agent");
  const wantsLocal = Boolean(localLane?.readiness && routingHome && readLocalWorkerConfig(routingHome).enabled && ledger.tasks.some((t) => t.state === "READY" && localRouting(t, routingHome) === "local"));
  const localNotReady = wantsLocal ? await localLane!.readiness!({} as LaunchRequest) : ({ ok: true } as const);
  let skippedForLocal = 0;
  let skippedForLimit: string | null = null;
  const runnable = selectRunnableTasks(ledger.tasks)
    .filter((task) => !taskNeedsRealCoder(task.roadmap_item, task.title))
    .filter((task) => {
      if (localNotReady.ok || localRouting(task, routingHome) !== "local") return true;
      skippedForLocal += 1;
      return false;
    })
    // A local-lane task whose attempts for today are used, or while the lane has had its share of the 3090, waits for another day or hour; other tasks behind it keep going.
    .filter((task) => {
      if (!localLane?.taskReadiness || !routingHome || localRouting(task, routingHome) !== "local") return true;
      const t = localLane.taskReadiness(task);
      if (!t || t.ok) return true;
      skippedForLimit = t.reason;
      return false;
    })
    // A third try (Grok) after two Inspector fails waits for tomorrow once today's Grok allowance (2) is used (model-routing.ts).
    .filter((task) => grokAllowance({ enabled: routingOn, qualityRedos: task.quality_redos ?? 0, jobs: jobsForGrok, now: new Date() }).allowed)
    // NO PACK, NO JOB (when RICK_SKILL_PACKS.json is on): a task whose item type has no skill pack is never launched; it waits for a rubric.
    .filter((task) => taskHasPackOrPacksOff(task))
    .filter((task) => (opts?.taskFilter ? opts.taskFilter(task) : true));
  if (!runnable.length && skippedForLimit && localNotReady.ok) {
    return {
      ok: true,
      liveness_enforced: "YES",
      hourly_unattended_polling: "OFF",
      safety_stop: false,
      selected_task_id: null,
      launched_job_id: null,
      ingested_jobs: ingested,
      next_action: "WAITING_LOCAL_LIMIT",
      detail: skippedForLimit,
      walls: WORKER_ORCHESTRATOR_WALLS,
    };
  }
  if (!runnable.length && skippedForLocal > 0 && !localNotReady.ok) {
    return {
      ok: true,
      liveness_enforced: "YES",
      hourly_unattended_polling: "OFF",
      safety_stop: false,
      selected_task_id: null,
      launched_job_id: null,
      ingested_jobs: ingested,
      next_action: "WAITING_MODEL_SERVER",
      detail: localNotReady.reason,
      walls: WORKER_ORCHESTRATOR_WALLS,
    };
  }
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
    buildWorkerLaunchPrompt({
      title: selected.title,
      roadmap_item: selected.roadmap_item,
      task_id: selected.task_id,
    });

  const priorForTask = (await listWorkerJobs()).filter(
    (j) => j.task_id === selected.task_id,
  );
  const priorFailures =
    selected.repair_cycles +
    priorForTask.filter((job) => job.state === "FAILED_RETRYABLE" || job.state === "FAILED_TERMINAL").length;
  const allJobs = await listWorkerJobs();
  const cursorModel = chooseCursorWorkerModel({
    roadmapItem: selected.roadmap_item,
    title: selected.title,
    priorFailures,
    qualityRedos: selected.quality_redos ?? 0,
    premiumRefused: allJobs.some(jobShowsPremiumRefused),
    routing: (() => {
      const home = resolveHermesHome() || process.env.HERMES_HOME || "";
      const cfg = home ? readRoutingConfig(home) : { enabled: false, overrides: {} };
      return { enabled: cfg.enabled, overrides: cfg.overrides, available: home ? readAvailableModelIds(home) : null, otherModelsPct: home ? readOtherModelsPct(home) : null, refused: new Set(allJobs.map(jobRefusedModel).filter((x): x is string => Boolean(x))) };
    })(),
  });
  const launchReq = {
    task: selected,
    prompt_text: prompt,
    idempotency_key: `launch:${selected.task_id}:a${selected.repair_cycles + 1}:n${priorForTask.length + 1}`,
    cursor_model: { id: cursorModel.id, params: cursorModel.params },
  };

  const preferred = opts?.preferMock
    ? ["local-mock"]
    : opts?.preferLocalProcess
      ? ["local-process"]
      : (() => {
          const order = resolveCodingProviderOrder();
          // A task Michael tagged for the local lane tries it first; one the local lane already gave up on goes to Claude Code, not Cursor.
          const lane = localRouting(selected, resolveHermesHome() || process.env.HERMES_HOME || "");
          return lane === "local" ? ["local-agent", ...order] : lane === "claude" ? ["claude-code", ...order.filter((id) => id !== "claude-code")] : order;
        })();
  // Skip providers already tried for this task with infra/launch fallback.
  // Only recent failures count: after the cooldown the provider gets one more try (credits may be back).
  const nowMs = Date.now();
  const exhaustedProviders = new Set(
    priorForTask
      .filter((j) => {
        if (nowMs - Date.parse(j.updated_at || j.created_at || "") > PROVIDER_RETRY_COOLDOWN_MS) return false;
        const et = String(
          (j.failure_metadata as { error_type?: string } | null)?.error_type ||
            "",
        );
        return (
          (j.state === "FAILED_RETRYABLE" || j.state === "FAILED_TERMINAL") &&
          isProviderFallbackError(et) &&
          // Cursor only refused the premium model: the retry uses the cheap one, so Cursor is not "out".
          !jobShowsPremiumRefused(j)
        );
      })
      .map((j) => j.worker_adapter),
  );
  // Security and loop tasks never go to a scripted stand-in (it does no AI work).
  if (taskNeedsRealCoder(selected.roadmap_item, selected.title)) {
    for (const id of SCRIPTED_WORKER_IDS) exhaustedProviders.add(id);
  }
  const preferredFiltered = preferred.filter(
    (id) => !exhaustedProviders.has(id) && (!opts?.onlyAdapters || opts.onlyAdapters.includes(id)),
  );
  // Exhausted providers are excluded outright. Before, a fallback pass picked Cursor again
  // whenever Claude and Ollama were not switched on, and the same task relaunched forever.
  const adapter = await selectCompatibleAdapter(launchReq, preferredFiltered, exhaustedProviders, opts?.onlyAdapters);
  if (!adapter && exhaustedProviders.size > 0) {
    const failedBy = new Map<string, { type: string | null; message: string | null }>();
    for (const j of priorForTask) {
      if (!exhaustedProviders.has(j.worker_adapter)) continue;
      const f = (j.failure_metadata || {}) as { error_type?: string; error_message?: string };
      failedBy.set(j.worker_adapter, { type: f.error_type || null, message: f.error_message || null });
    }
    const exhausted = preferred.map((id) => {
      const failed = failedBy.get(id);
      if (failed) return { provider: id, reason: plainLaunchReason(failed.type, failed.message) };
      return { provider: id, reason: id === "claude-code" ? "not switched on" : id === "ollama-cloud" ? "not set up" : "not available" };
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
      detail: "ALL_PROVIDERS_EXHAUSTED",
      exhausted,
      walls: WORKER_ORCHESTRATOR_WALLS,
    };
  }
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
    // A local job never uses a Cursor model, so it carries no Cursor fields (the doctor's log would call it a Cursor model otherwise).
    result_metadata:
      adapter.id === "local-agent"
        ? { local_model: localModelLabel(readLocalWorkerConfig(resolveHermesHome() || process.env.HERMES_HOME || "")) }
        : {
            cursor_model: cursorModel.id,
            cursor_model_reason: cursorModel.reason,
            cursor_job_type: cursorModel.jobType ?? null,
            cursor_est_cost_usd: cursorModel.estCostUsd ?? null,
          },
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
  const launchStarted = Date.now();
  if (!launched.ok) {
    const fallbackEligible = isProviderFallbackError(launched.error_type);
    const failState: WorkerJobState = fallbackEligible
      ? "FAILED_RETRYABLE"
      : launched.error_type === "NO_COMPATIBLE_WORKER_AVAILABLE"
        ? "FAILED_TERMINAL"
        : "FAILED_RETRYABLE";
    const fallbackReason = fallbackEligible
      ? classifyFallbackReason(launched.error_type)
      : null;
    await updateWorkerJob(job.worker_job_id, {
      state: failState,
      failure_metadata: {
        error_type: launched.error_type,
        error_message: launched.error_message,
        fallback_reason: fallbackReason,
        fallback_eligible: fallbackEligible,
      },
    });
    await appendSchedulerEvent({
      event_kind: "WORKER_RETRYABLE_FAILURE",
      task_id: selected.task_id,
      worker_job_id: job.worker_job_id,
      detail: fallbackEligible
        ? `launch failed (fallback ${fallbackReason}): ${launched.error_type || "unknown"}`
        : `launch failed: ${launched.error_type || "unknown"}`,
      payload: {
        error_type: launched.error_type,
        error_message: launched.error_message,
        fallback_reason: fallbackReason,
      },
    });
    await appendWorkerRunLog({
      task_id: selected.task_id,
      roadmap_item: selected.roadmap_item,
      worker_job_id: job.worker_job_id,
      provider: adapter.provider,
      adapter_id: adapter.id,
      started_at: new Date(launchStarted).toISOString(),
      finished_at: new Date().toISOString(),
      duration_ms: Date.now() - launchStarted,
      outcome: fallbackEligible ? "FALLBACK" : "LAUNCH_FAILED",
      fallback_reason: fallbackReason,
      error_type: launched.error_type,
      summary: launched.error_message || launched.error_type || "launch failed",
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
      launched_job_id: null,
      ingested_jobs: ingested,
      next_action: "LAUNCH_FAILED",
      detail: fallbackEligible
        ? `FALLBACK_NEXT provider=${adapter.id} reason=${fallbackReason}`
        : launched.error_type || "launch failed",
      launch_error: {
        job_id: job.worker_job_id,
        provider: adapter.id,
        error_type: launched.error_type || null,
        reason: plainLaunchReason(launched.error_type, launched.error_message),
      },
      walls: WORKER_ORCHESTRATOR_WALLS,
    };
  }

  const startedAtIso = new Date().toISOString();
  await updateWorkerJob(job.worker_job_id, {
    state: "RUNNING",
    started_at: startedAtIso,
    worker_agent_id: launched.worker_agent_id,
    provider_run_id: launched.provider_run_id,
  });
  await transitionTask(selected.task_id, "RUNNING", {
    active_worker_job_id: job.worker_job_id,
  });

  await appendWorkerRunLog({
    task_id: selected.task_id,
    roadmap_item: selected.roadmap_item,
    worker_job_id: job.worker_job_id,
    provider: adapter.provider,
    adapter_id: adapter.id,
    started_at: startedAtIso,
    finished_at: null,
    duration_ms: null,
    outcome: "LAUNCHED",
    fallback_reason: exhaustedProviders.size
      ? classifyFallbackReason(
          String(
            (
              priorForTask.find((j) =>
                exhaustedProviders.has(j.worker_adapter),
              )?.failure_metadata as { error_type?: string } | null
            )?.error_type || "LAUNCH_FAILURE",
          ),
        )
      : null,
    error_type: null,
    summary: `launched via ${adapter.id}`,
  });

  // Mock / sync-terminal adapters complete on next observe — ingest for auto-chain.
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
    await appendWorkerRunLog({
      task_id: selected.task_id,
      roadmap_item: selected.roadmap_item,
      worker_job_id: job.worker_job_id,
      provider: adapter.provider,
      adapter_id: adapter.id,
      started_at: startedAtIso,
      finished_at: new Date().toISOString(),
      duration_ms: Date.now() - launchStarted,
      outcome: obs.succeeded ? "SUCCEEDED" : "FAILED",
      fallback_reason: null,
      error_type: obs.error_type,
      summary: obs.succeeded
        ? `succeeded via ${adapter.id}`
        : obs.error_message || `failed via ${adapter.id}`,
    });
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
      o.next_action === "WAITING_MODEL_SERVER" ||
      o.next_action === "WAITING_LOCAL_LIMIT" ||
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
