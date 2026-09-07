/**
 * Control Deck read model for Multi-Agent Workers Stage 1.
 */
import { snapshotConcurrency } from "./concurrency";
import { listWorkerEvents } from "./events";
import {
  getPauseState,
  getTask,
  getWorker,
  listReliability,
  listResults,
  listTasks,
  listWorkers,
} from "./persistence";

export async function listWorkersRead() {
  return listWorkers();
}

export async function getWorkerRead(id: string) {
  return getWorker(id);
}

export async function listWorkerTasksRead(filter?: {
  status?: string;
  projectId?: string;
}) {
  const tasks = await listTasks({
    projectId: filter?.projectId,
  });
  if (!filter?.status) return tasks;
  return tasks.filter((t) => t.status === filter.status);
}

export async function getWorkerTaskRead(id: string) {
  return getTask(id);
}

export async function getWorkerReliabilityRead(workerId?: string) {
  const all = await listReliability();
  return workerId ? all.filter((r) => r.workerId === workerId) : all;
}

export async function getWorkersDashboard() {
  const workers = await listWorkers();
  const tasks = await listTasks();
  const results = await listResults();
  const events = await listWorkerEvents(30);
  const pause = await getPauseState();
  const concurrency = snapshotConcurrency(tasks);
  return {
    at: new Date().toISOString(),
    pause,
    workers: workers.map((w) => ({
      id: w.id,
      type: w.type,
      name: w.name,
      status: w.status,
      location: w.executionLocation,
      maxConcurrent: w.maxConcurrentTasks,
    })),
    tasks: {
      total: tasks.length,
      queued: tasks.filter((t) => t.status === "QUEUED").length,
      running: tasks.filter((t) => t.status === "RUNNING").length,
      completed: tasks.filter((t) => t.status === "COMPLETED").length,
      failed: tasks.filter((t) =>
        ["FAILED", "TIMEOUT", "STALLED", "REJECTED"].includes(t.status),
      ).length,
    },
    results: results.length,
    concurrency,
    recentEvents: events.slice(-12),
    REAL_MONEY_ACTIONS: "DISABLED",
    AUTONOMOUS_PUBLISHING: "DISABLED",
    PRODUCTION_DEPLOYMENT: "DISABLED",
    EXTERNAL_ACCOUNT_AUTOMATION: "DISABLED",
    note: "Multi-Agent Workers Stage 1 — Rick manager, bounded workers",
  };
}
