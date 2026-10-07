/**
 * Deterministic local mock adapter for scenario acceptance (no Cursor spend).
 */
import type { WorkerAdapter } from "../worker-adapter";
import type {
  LaunchRequest,
  LaunchResult,
  ObserveResult,
  NormalizedWorkerResult,
  WorkerJob,
} from "../types";

const store = new Map<
  string,
  { status: string; succeed: boolean; attempt: number }
>();

export function resetMockWorkerStore(): void {
  store.clear();
}

export function createLocalMockWorkerAdapter(opts?: {
  failUntilAttempt?: number;
}): WorkerAdapter {
  const failUntil = opts?.failUntilAttempt ?? 0;
  return {
    id: "local-mock",
    provider: "local-mock",
    canHandle() {
      return true;
    },
    async launch(req: LaunchRequest): Promise<LaunchResult> {
      const runId = `mockrun_${req.idempotency_key.slice(0, 12)}`;
      const agentId = `mockagent_${req.task.task_id.slice(0, 10)}`;
      const prev = store.get(runId);
      const attempt = (prev?.attempt || 0) + 1;
      const succeed = attempt > failUntil;
      store.set(runId, {
        status: succeed ? "FINISHED" : "FAILED",
        succeed,
        attempt,
      });
      return {
        ok: true,
        worker_agent_id: agentId,
        provider_run_id: runId,
        state: "RUNNING",
        error_type: null,
        error_message: null,
        raw_status: "RUNNING",
      };
    },
    async observe(job: WorkerJob): Promise<ObserveResult> {
      const runId = job.provider_run_id;
      if (!runId || !store.has(runId)) {
        return {
          ok: false,
          worker_agent_id: job.worker_agent_id,
          provider_run_id: runId,
          provider_status: "UNKNOWN",
          terminal: false,
          succeeded: null,
          error_type: "UNKNOWN_RECONCILE_REQUIRED",
          error_message: "mock run missing",
          metadata: {},
        };
      }
      const s = store.get(runId)!;
      return {
        ok: true,
        worker_agent_id: job.worker_agent_id,
        provider_run_id: runId,
        provider_status: s.status,
        terminal: true,
        succeeded: s.succeed,
        error_type: s.succeed ? null : "MOCK_RETRYABLE",
        error_message: s.succeed ? null : "mock failure",
        metadata: { attempt: s.attempt },
      };
    },
    async reconcile(job: WorkerJob): Promise<ObserveResult> {
      return this.observe(job);
    },
    normalizeResult(job: WorkerJob, observe: ObserveResult): NormalizedWorkerResult {
      return {
        worker_job_id: job.worker_job_id,
        task_id: job.task_id,
        succeeded: Boolean(observe.succeeded),
        retryable: !observe.succeeded,
        summary: observe.succeeded ? "mock success" : "mock failure",
        provider_run_id: observe.provider_run_id,
        worker_agent_id: observe.worker_agent_id,
        metadata: observe.metadata,
      };
    },
  };
}
