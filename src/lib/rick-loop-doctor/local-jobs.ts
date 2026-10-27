/**
 * The doctor's view of LOCAL worker jobs (worker_agent_id starts with "localagent_"). Cursor jobs are read and stopped through the Cursor API; a local
 * job has no Cursor run: its runner leaves a result file, and ending it means ending the runner process (its box ends with it).
 * These are small pure-ish helpers so the doctor script only calls them; each is tested with fakes.
 */
import type { WorkerAdapter } from "../rick-worker-orchestrator/worker-adapter";
import type { WorkerJob } from "../rick-worker-orchestrator/types";
import { isLocalAgentId, localRunForDoctor, localRunStatus, stopLocalRun } from "../rick-worker-orchestrator/adapters/local-agent-worker-adapter";

export { isLocalAgentId };

export type RunView = { status: string; prNumber: number | null; branch: string };

/** The job's state as the doctor reads it: from the local runner for a local job, else from `cursor()`. */
export async function jobRunView(job: Pick<WorkerJob, "worker_agent_id"> & WorkerJob, adapter: WorkerAdapter | null, cursor: () => Promise<RunView | null>): Promise<RunView | null> {
  if (!isLocalAgentId(job.worker_agent_id)) return cursor();
  return adapter ? localRunForDoctor(job, adapter) : null;
}

/** End a run: the runner process for a local job, else `cursor()`. True only when it is really over. */
export async function stopRun(agentId: string, runId: string | null, cursor: () => Promise<boolean>): Promise<boolean> {
  if (!isLocalAgentId(agentId)) return cursor();
  return runId ? stopLocalRun(runId) : false;
}

/** Read the run back after a stop: CANCELLED once a local runner is gone, else `cursor()`. */
export async function runStatusAfterStop(agentId: string, runId: string | null, cursor: () => Promise<string | null>): Promise<string | null> {
  if (!isLocalAgentId(agentId)) return cursor();
  return runId ? localRunStatus(runId) : null;
}

/** What the doctor writes on a local job once its runner has opened a pull request or a branch: where it came from, and the first progress time (written once). */
export function localJobPatch(run: RunView | null, lastProgressAt: string | null | undefined, nowIso: string): { result_metadata: { source: "local_agent"; pr_number: number | null; branch: string }; last_progress_at?: string } | null {
  if (!run || (!run.prNumber && !run.branch)) return null;
  return { result_metadata: { source: "local_agent", pr_number: run.prNumber, branch: run.branch }, ...(lastProgressAt ? {} : { last_progress_at: nowIso }) };
}
