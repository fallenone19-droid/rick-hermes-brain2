/**
 * Persistent work-task system for Scout / safe research jobs.
 * Survives process restart. Distinct from Phase-0 checklist tasks.
 */
import fs from "node:fs/promises";
import path from "node:path";
import type {
  WorkTask,
  WorkTaskPriority,
  WorkTaskStatus,
  WorkTaskType,
} from "./types";

const STORE_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-work-tasks.json",
);

type Store = { version: 1; tasks: WorkTask[] };

function nowIso() {
  return new Date().toISOString();
}

function newId(prefix: string) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

async function load(): Promise<Store> {
  try {
    const raw = await fs.readFile(STORE_PATH, "utf8");
    const parsed = JSON.parse(raw) as Store;
    return { version: 1, tasks: parsed.tasks ?? [] };
  } catch {
    return { version: 1, tasks: [] };
  }
}

async function save(store: Store): Promise<void> {
  await fs.mkdir(path.dirname(STORE_PATH), { recursive: true });
  await fs.writeFile(STORE_PATH, `${JSON.stringify(store, null, 2)}\n`, "utf8");
}

export async function listWorkTasks(filter?: {
  status?: WorkTaskStatus | WorkTaskStatus[];
  type?: WorkTaskType;
  scoutRunId?: string;
}): Promise<WorkTask[]> {
  const store = await load();
  return store.tasks.filter((t) => {
    if (filter?.status) {
      const statuses = Array.isArray(filter.status) ? filter.status : [filter.status];
      if (!statuses.includes(t.status)) return false;
    }
    if (filter?.type && t.type !== filter.type) return false;
    if (filter?.scoutRunId && t.scoutRunId !== filter.scoutRunId) return false;
    return true;
  });
}

export async function getWorkTask(taskId: string): Promise<WorkTask | null> {
  const store = await load();
  return store.tasks.find((t) => t.taskId === taskId) ?? null;
}

export async function createWorkTask(input: {
  title: string;
  description?: string;
  type: WorkTaskType;
  priority?: WorkTaskPriority;
  projectId?: string;
  opportunityId?: string;
  researchRunId?: string;
  scoutRunId?: string;
  scheduledFor?: string;
  parentTaskId?: string;
  dependencies?: string[];
  depth?: number;
  origin?: WorkTask["origin"];
  maxRetries?: number;
  status?: WorkTaskStatus;
  assignedWorkerType?: string;
}): Promise<WorkTask> {
  const store = await load();
  const now = nowIso();
  const task: WorkTask = {
    taskId: newId("wtask"),
    title: input.title.trim(),
    description: input.description?.trim() ?? "",
    type: input.type,
    projectId: input.projectId,
    opportunityId: input.opportunityId,
    researchRunId: input.researchRunId,
    scoutRunId: input.scoutRunId,
    priority: input.priority ?? "NORMAL",
    status: input.status ?? (input.scheduledFor ? "SCHEDULED" : "QUEUED"),
    createdAt: now,
    updatedAt: now,
    scheduledFor: input.scheduledFor,
    retryCount: 0,
    maxRetries: input.maxRetries ?? 2,
    parentTaskId: input.parentTaskId,
    dependencies: input.dependencies ?? [],
    depth: input.depth ?? 0,
    origin: input.origin ?? "system",
    assignedWorkerType: input.assignedWorkerType,
  };
  store.tasks.push(task);
  await save(store);
  return task;
}

export async function updateWorkTask(
  taskId: string,
  patch: Partial<
    Pick<
      WorkTask,
      | "title"
      | "description"
      | "status"
      | "priority"
      | "scheduledFor"
      | "startedAt"
      | "completedAt"
      | "retryCount"
      | "blockedReason"
      | "resultRef"
      | "researchRunId"
      | "opportunityId"
      | "scoutRunId"
      | "leaseExpiresAt"
      | "lastError"
    >
  >,
): Promise<WorkTask | null> {
  const store = await load();
  const task = store.tasks.find((t) => t.taskId === taskId);
  if (!task) return null;
  Object.assign(task, patch, { updatedAt: nowIso() });
  await save(store);
  return task;
}

/** Anti-runaway: refuse child creation beyond depth/child caps. */
export async function createChildTask(opts: {
  parent: WorkTask;
  title: string;
  description?: string;
  type: WorkTaskType;
  maxDepth: number;
  maxChildren: number;
  scoutRunId?: string;
  opportunityId?: string;
}): Promise<WorkTask | { blocked: true; reason: string }> {
  if (opts.parent.depth + 1 > opts.maxDepth) {
    return {
      blocked: true,
      reason: `Task depth limit exceeded (max ${opts.maxDepth})`,
    };
  }
  const siblings = await listWorkTasks();
  const childCount = siblings.filter((t) => t.parentTaskId === opts.parent.taskId)
    .length;
  if (childCount >= opts.maxChildren) {
    return {
      blocked: true,
      reason: `Child-task limit exceeded (max ${opts.maxChildren})`,
    };
  }
  return createWorkTask({
    title: opts.title,
    description: opts.description,
    type: opts.type,
    parentTaskId: opts.parent.taskId,
    depth: opts.parent.depth + 1,
    origin: "child",
    scoutRunId: opts.scoutRunId ?? opts.parent.scoutRunId,
    opportunityId: opts.opportunityId,
    priority: "NORMAL",
    status: "QUEUED",
  });
}

const LEASE_MS = 15 * 60 * 1000;

export async function markTaskRunning(taskId: string): Promise<WorkTask | null> {
  const lease = new Date(Date.now() + LEASE_MS).toISOString();
  return updateWorkTask(taskId, {
    status: "RUNNING",
    startedAt: nowIso(),
    leaseExpiresAt: lease,
  });
}

export async function markTaskCompleted(
  taskId: string,
  resultRef?: string,
): Promise<WorkTask | null> {
  return updateWorkTask(taskId, {
    status: "COMPLETED",
    completedAt: nowIso(),
    resultRef,
    leaseExpiresAt: undefined,
  });
}

export async function markTaskFailed(
  taskId: string,
  error: string,
): Promise<WorkTask | null> {
  const task = await getWorkTask(taskId);
  if (!task) return null;
  const nextRetry = task.retryCount + 1;
  if (nextRetry <= task.maxRetries) {
    return updateWorkTask(taskId, {
      status: "RETRYING",
      retryCount: nextRetry,
      lastError: error,
      leaseExpiresAt: undefined,
    });
  }
  return updateWorkTask(taskId, {
    status: "FAILED",
    completedAt: nowIso(),
    lastError: error,
    leaseExpiresAt: undefined,
  });
}

/**
 * Crash recovery: orphaned RUNNING tasks with expired leases → RETRYING or FAILED.
 */
export async function recoverOrphanedTasks(): Promise<WorkTask[]> {
  const store = await load();
  const now = Date.now();
  const recovered: WorkTask[] = [];
  for (const task of store.tasks) {
    if (task.status !== "RUNNING") continue;
    const lease = task.leaseExpiresAt ? Date.parse(task.leaseExpiresAt) : 0;
    if (lease && lease > now) continue;
    const nextRetry = task.retryCount + 1;
    if (nextRetry <= task.maxRetries) {
      task.status = "RETRYING";
      task.retryCount = nextRetry;
      task.lastError = "Orphaned RUNNING task recovered after restart/lease expiry";
      task.leaseExpiresAt = undefined;
      task.updatedAt = nowIso();
    } else {
      task.status = "FAILED";
      task.completedAt = nowIso();
      task.lastError = "Orphaned RUNNING task failed after max retries";
      task.leaseExpiresAt = undefined;
      task.updatedAt = nowIso();
    }
    recovered.push({ ...task });
  }
  if (recovered.length) await save(store);
  return recovered;
}

/** Test helper — replace entire store. */
export async function __replaceWorkTaskStore(tasks: WorkTask[]): Promise<void> {
  await save({ version: 1, tasks });
}
