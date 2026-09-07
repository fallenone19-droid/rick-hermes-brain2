/**
 * Bounded concurrency — no runaway swarm.
 */
import type { ConcurrencyLimits, WorkerDefinition, WorkerTask } from "./types";
import { DEFAULT_CONCURRENCY } from "./types";

export type ConcurrencySnapshot = {
  runningGlobal: number;
  runningByWorker: Record<string, number>;
  runningByProject: Record<string, number>;
  runningResearch: number;
  runningExecution: number;
  queued: number;
};

export function snapshotConcurrency(
  tasks: WorkerTask[],
  limits: ConcurrencyLimits = DEFAULT_CONCURRENCY,
): ConcurrencySnapshot & { limits: ConcurrencyLimits } {
  const active = tasks.filter((t) =>
    ["ASSIGNED", "RUNNING", "WAITING"].includes(t.status),
  );
  const runningByWorker: Record<string, number> = {};
  const runningByProject: Record<string, number> = {};
  let runningResearch = 0;
  let runningExecution = 0;
  for (const t of active) {
    if (t.assignedWorkerId) {
      runningByWorker[t.assignedWorkerId] =
        (runningByWorker[t.assignedWorkerId] ?? 0) + 1;
    }
    if (t.projectId) {
      runningByProject[t.projectId] = (runningByProject[t.projectId] ?? 0) + 1;
    }
    if (t.workerType === "RESEARCH") runningResearch += 1;
    if (t.workerType === "CODING" || t.workerType === "VERIFICATION") {
      runningExecution += 1;
    }
  }
  return {
    runningGlobal: active.length,
    runningByWorker,
    runningByProject,
    runningResearch,
    runningExecution,
    queued: tasks.filter((t) => t.status === "QUEUED").length,
    limits,
  };
}

export function canStartTask(opts: {
  task: WorkerTask;
  worker: WorkerDefinition;
  allTasks: WorkerTask[];
  limits?: ConcurrencyLimits;
}): { ok: true } | { ok: false; reason: string } {
  const limits = opts.limits ?? DEFAULT_CONCURRENCY;
  const snap = snapshotConcurrency(opts.allTasks, limits);

  if (snap.runningGlobal >= limits.globalMaxWorkers) {
    return { ok: false, reason: "GLOBAL_WORKER_CAP" };
  }
  const perWorker = snap.runningByWorker[opts.worker.id] ?? 0;
  if (perWorker >= Math.min(opts.worker.maxConcurrentTasks, limits.maxTasksPerWorker)) {
    return { ok: false, reason: "PER_WORKER_CAP" };
  }
  if (opts.task.projectId) {
    const pp = snap.runningByProject[opts.task.projectId] ?? 0;
    if (pp >= limits.maxWorkersPerProject) {
      return { ok: false, reason: "PER_PROJECT_CAP" };
    }
  }
  if (
    opts.task.workerType === "RESEARCH" &&
    snap.runningResearch >= limits.maxConcurrentResearch
  ) {
    return { ok: false, reason: "RESEARCH_CAP" };
  }
  if (
    (opts.task.workerType === "CODING" ||
      opts.task.workerType === "VERIFICATION") &&
    snap.runningExecution >= limits.maxConcurrentExecution
  ) {
    return { ok: false, reason: "EXECUTION_CAP" };
  }
  if (opts.task.depth > limits.maxWorkerTaskDepth) {
    return { ok: false, reason: "MAX_DEPTH" };
  }
  return { ok: true };
}

export function dependenciesSatisfied(
  task: WorkerTask,
  allTasks: WorkerTask[],
): boolean {
  if (!task.dependsOn.length) return true;
  return task.dependsOn.every((id) => {
    const dep = allTasks.find((t) => t.id === id);
    return dep?.status === "COMPLETED" && dep.acceptance === "ACCEPTED";
  });
}

export function countChildren(
  parentId: string,
  allTasks: WorkerTask[],
): number {
  return allTasks.filter((t) => t.parentTaskId === parentId).length;
}

export function countTasksToday(allTasks: WorkerTask[], now = new Date()): number {
  const day = now.toISOString().slice(0, 10);
  return allTasks.filter((t) => t.createdAt.startsWith(day)).length;
}
