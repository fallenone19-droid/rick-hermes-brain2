/**
 * Provider completion → normalize → durable job terminal → task update → WORKER_RUN_FINISHED.
 * Never treats worker result as consequential authority.
 */
import { appendSchedulerEvent } from "./events";
import { getWorkerAdapter } from "./worker-adapter";
import { loadWorkerJob, updateWorkerJob } from "./worker-job-store";
import { getTask, transitionTask } from "./task-state";
import { AUTO_REPAIR_MAX_CYCLES } from "./types";
import type { NormalizedWorkerResult, ObserveResult } from "./types";
import { WORKER_ORCHESTRATOR_WALLS } from "./walls";

/**
 * Notification-only wake + best-effort wake-once launch.
 * Without the launch, finished jobs sit until a manual wake (PR442 gap).
 */
async function enqueueWorkerFinishedWake(taskId: string): Promise<void> {
  try {
    const { enqueueControllerWake } = await import(
      "@/lib/rick-discord-human-gate/wake-inbox"
    );
    await enqueueControllerWake({
      wake_reason: "WORKER_FINISHED",
      task_id: taskId,
      source: "worker_orchestrator",
    });
  } catch {
    /* non-fatal — durable WORKER_RUN_FINISHED event already recorded */
  }
  try {
    const { triggerControllerWakeOnce } = await import("./trigger-wake-once");
    await triggerControllerWakeOnce({
      wake_reason: "WORKER_FINISHED",
      task_id: taskId,
    });
  } catch {
    /* non-fatal — inbox event remains for next wake */
  }
}

async function notifyApprovalsChannel(text: string): Promise<void> {
  try {
    const { createDiscordNotifier } = await import(
      "@/lib/rick-dev-orchestrator/discord-notifier"
    );
    const n = createDiscordNotifier();
    await n.send(text.slice(0, 1800));
  } catch {
    /* non-fatal */
  }
}

export type IngestResult = {
  ok: boolean;
  normalized: NormalizedWorkerResult | null;
  task_state: string | null;
  job_state: string | null;
  escalated: boolean;
  detail: string;
  walls: typeof WORKER_ORCHESTRATOR_WALLS;
};

export async function ingestWorkerObservation(opts: {
  worker_job_id: string;
  observe: ObserveResult;
}): Promise<IngestResult> {
  const job = await loadWorkerJob(opts.worker_job_id);
  if (!job) {
    return {
      ok: false,
      normalized: null,
      task_state: null,
      job_state: null,
      escalated: false,
      detail: "WORKER_JOB_NOT_FOUND",
      walls: WORKER_ORCHESTRATOR_WALLS,
    };
  }
  // Idempotent: already terminal → reject replay mutation of task
  if (
    ["SUCCEEDED", "FAILED_TERMINAL", "CANCELLED"].includes(job.state) ||
    (job.state === "FAILED_RETRYABLE" && job.finished_at)
  ) {
    const task = await getTask(job.task_id);
    return {
      ok: true,
      normalized: null,
      task_state: task?.state || null,
      job_state: job.state,
      escalated: task?.state === "ESCALATED",
      detail: "DUPLICATE_RESULT_REJECTED",
      walls: WORKER_ORCHESTRATOR_WALLS,
    };
  }

  if (!opts.observe.terminal) {
    await updateWorkerJob(job.worker_job_id, {
      state: "RUNNING",
      worker_agent_id: opts.observe.worker_agent_id || job.worker_agent_id,
      provider_run_id: opts.observe.provider_run_id || job.provider_run_id,
    });
    return {
      ok: true,
      normalized: null,
      task_state: (await getTask(job.task_id))?.state || null,
      job_state: "RUNNING",
      escalated: false,
      detail: "NOT_TERMINAL",
      walls: WORKER_ORCHESTRATOR_WALLS,
    };
  }

  const adapter = getWorkerAdapter(job.worker_adapter);
  const normalized = adapter
    ? adapter.normalizeResult(job, opts.observe)
    : {
        worker_job_id: job.worker_job_id,
        task_id: job.task_id,
        succeeded: Boolean(opts.observe.succeeded),
        retryable: !opts.observe.succeeded,
        summary: opts.observe.error_message || "no adapter",
        provider_run_id: opts.observe.provider_run_id,
        worker_agent_id: opts.observe.worker_agent_id,
        metadata: opts.observe.metadata,
      };

  const task = await getTask(job.task_id);
  if (!task) {
    await updateWorkerJob(job.worker_job_id, {
      state: normalized.succeeded ? "SUCCEEDED" : "FAILED_TERMINAL",
      result_metadata: normalized.metadata,
      failure_metadata: normalized.succeeded
        ? null
        : { summary: normalized.summary },
    });
    return {
      ok: false,
      normalized,
      task_state: null,
      job_state: normalized.succeeded ? "SUCCEEDED" : "FAILED_TERMINAL",
      escalated: false,
      detail: "TASK_MISSING",
      walls: WORKER_ORCHESTRATOR_WALLS,
    };
  }

  if (normalized.succeeded) {
    // Task transition before job terminal write — crash leaves RUNNING+non-terminal
    // job (reconcile can finish) rather than SUCCEEDED job + stuck RUNNING task.
    const next = await transitionTask(task.task_id, "DONE", {
      active_worker_job_id: null,
      last_error: null,
    });
    await updateWorkerJob(job.worker_job_id, {
      state: "SUCCEEDED",
      result_metadata: {
        cursor_model: job.result_metadata?.cursor_model,
        cursor_model_reason: job.result_metadata?.cursor_model_reason,
        cursor_job_type: job.result_metadata?.cursor_job_type,
        cursor_est_cost_usd: job.result_metadata?.cursor_est_cost_usd,
        summary: normalized.summary,
        ...normalized.metadata,
      },
      failure_metadata: null,
      provider_run_id: normalized.provider_run_id,
      worker_agent_id: normalized.worker_agent_id,
    });
    await appendSchedulerEvent({
      event_kind: "WORKER_RUN_FINISHED",
      task_id: task.task_id,
      worker_job_id: job.worker_job_id,
      detail: "worker succeeded — task DONE",
      payload: { succeeded: true },
    });
    await enqueueWorkerFinishedWake(task.task_id);
    return {
      ok: true,
      normalized,
      task_state: next.state,
      job_state: "SUCCEEDED",
      escalated: false,
      detail: "INGEST_SUCCESS",
      walls: WORKER_ORCHESTRATOR_WALLS,
    };
  }

  // A local job that only waited for the model server (the 3090 was stopped for training or a server test) is neither a failure nor a repair cycle: the job is cancelled and the task goes back to READY.
  if ((normalized.metadata as { local_waiting?: boolean } | undefined)?.local_waiting === true) {
    await updateWorkerJob(job.worker_job_id, { state: "CANCELLED", failure_metadata: { summary: normalized.summary, waiting: true } });
    const next = await transitionTask(task.task_id, "READY", { active_worker_job_id: null, last_error: null });
    await appendSchedulerEvent({ event_kind: "WORKER_RUN_FINISHED", task_id: task.task_id, worker_job_id: job.worker_job_id, detail: "local worker waited for the model server: not a failure", payload: { succeeded: false, waiting: true } });
    return { ok: true, normalized, task_state: next.state, job_state: "CANCELLED", escalated: false, detail: "INGEST_LOCAL_WAITING", walls: WORKER_ORCHESTRATOR_WALLS };
  }

  const cycles = task.repair_cycles + 1;
  if (normalized.retryable && cycles <= AUTO_REPAIR_MAX_CYCLES) {
    await updateWorkerJob(job.worker_job_id, {
      state: "FAILED_RETRYABLE",
      failure_metadata: { summary: normalized.summary, cycle: cycles },
      result_metadata: {
        cursor_model: job.result_metadata?.cursor_model,
        cursor_model_reason: job.result_metadata?.cursor_model_reason,
        cursor_job_type: job.result_metadata?.cursor_job_type,
        cursor_est_cost_usd: job.result_metadata?.cursor_est_cost_usd,
      },
    });
    const next = await transitionTask(task.task_id, "FAILED_RETRYABLE", {
      repair_cycles: cycles,
      active_worker_job_id: null,
      last_error: normalized.summary,
    });
    await appendSchedulerEvent({
      event_kind: "WORKER_RETRYABLE_FAILURE",
      task_id: task.task_id,
      worker_job_id: job.worker_job_id,
      detail: `retryable failure cycle ${cycles}/${AUTO_REPAIR_MAX_CYCLES}`,
      payload: { cycles },
    });
    await appendSchedulerEvent({
      event_kind: "WORKER_RUN_FINISHED",
      task_id: task.task_id,
      worker_job_id: job.worker_job_id,
      detail: "worker finished with retryable failure",
      payload: { succeeded: false, retryable: true },
    });
    await enqueueWorkerFinishedWake(task.task_id);
    return {
      ok: true,
      normalized,
      task_state: next.state,
      job_state: "FAILED_RETRYABLE",
      escalated: false,
      detail: "INGEST_RETRYABLE",
      walls: WORKER_ORCHESTRATOR_WALLS,
    };
  }

  await updateWorkerJob(job.worker_job_id, {
    state: "FAILED_TERMINAL",
    failure_metadata: {
      summary: normalized.summary,
      cycles,
      exhausted: true,
    },
    result_metadata: {
      cursor_model: job.result_metadata?.cursor_model,
      cursor_model_reason: job.result_metadata?.cursor_model_reason,
        cursor_job_type: job.result_metadata?.cursor_job_type,
        cursor_est_cost_usd: job.result_metadata?.cursor_est_cost_usd,
    },
  });
  const next = await transitionTask(task.task_id, "ESCALATED", {
    repair_cycles: cycles,
    active_worker_job_id: null,
    last_error: normalized.summary,
  });
  await appendSchedulerEvent({
    event_kind: "WORKER_RUN_FINISHED",
    task_id: task.task_id,
    worker_job_id: job.worker_job_id,
    detail: "repair cycles exhausted — ESCALATED (unrelated work continues)",
    payload: { succeeded: false, escalated: true },
  });
  await enqueueWorkerFinishedWake(task.task_id);
  await notifyApprovalsChannel(
    `[Rick] CIRCUIT_BREAKER task=${task.task_id} ESCALATED after ${cycles} failures ` +
      `(provider=${job.worker_provider}). Unrelated work continues. Check /workers.`,
  );
  return {
    ok: true,
    normalized,
    task_state: next.state,
    job_state: "FAILED_TERMINAL",
    escalated: true,
    detail: "INGEST_ESCALATED",
    walls: WORKER_ORCHESTRATOR_WALLS,
  };
}
