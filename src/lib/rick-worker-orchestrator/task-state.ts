/**
 * Durable roadmap task state machine.
 * Restart-recoverable; never only in process memory / Cursor / chat.
 */
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { writeAtomicJson } from "@/lib/rick-dev-orchestrator/atomic";
import type { RoadmapTask, RoadmapTaskState } from "./types";

export type TaskLedger = {
  schemaVersion: 1;
  kind: "roadmap_task_ledger_v1";
  tasks: RoadmapTask[];
  hourly_unattended_polling: "OFF";
  liveness_invariant_enforced: "YES";
  updated_at: string;
};

const ALLOWED: Record<RoadmapTaskState, RoadmapTaskState[]> = {
  READY: ["RUNNING", "WAITING_HUMAN_FOREGROUND", "BLOCKED_DEPENDENCY", "ESCALATED"],
  RUNNING: [
    "DONE",
    "FAILED_RETRYABLE",
    "WAITING_HUMAN_FOREGROUND",
    "ESCALATED",
    "BLOCKED_DEPENDENCY",
  ],
  WAITING_HUMAN_FOREGROUND: [
    "PARKED_AWAITING_HUMAN",
    "APPROVED_PENDING_RESUME",
    "RUNNING",
    "ESCALATED",
  ],
  PARKED_AWAITING_HUMAN: ["APPROVED_PENDING_RESUME", "ESCALATED"],
  APPROVED_PENDING_RESUME: ["RUNNING", "WAITING_HUMAN_FOREGROUND", "ESCALATED"],
  BLOCKED_DEPENDENCY: ["READY", "ESCALATED"],
  DONE: [],
  FAILED_RETRYABLE: ["READY", "RUNNING", "ESCALATED"],
  ESCALATED: [],
};

function ledgerPath(): string {
  if (process.env.RICK_ROADMAP_TASKS_PATH) {
    return path.resolve(process.env.RICK_ROADMAP_TASKS_PATH);
  }
  return path.join(process.cwd(), ".hermes", "development", "ROADMAP_TASKS.json");
}

export function emptyTaskLedger(): TaskLedger {
  return {
    schemaVersion: 1,
    kind: "roadmap_task_ledger_v1",
    tasks: [],
    hourly_unattended_polling: "OFF",
    liveness_invariant_enforced: "YES",
    updated_at: new Date().toISOString(),
  };
}

export async function loadTaskLedger(): Promise<TaskLedger> {
  try {
    const raw = await fs.readFile(ledgerPath(), "utf8");
    const parsed = JSON.parse(raw) as TaskLedger;
    if (!parsed || !Array.isArray(parsed.tasks)) return emptyTaskLedger();
    return parsed;
  } catch {
    return emptyTaskLedger();
  }
}

export async function saveTaskLedger(ledger: TaskLedger): Promise<void> {
  ledger.updated_at = new Date().toISOString();
  ledger.hourly_unattended_polling = "OFF";
  ledger.liveness_invariant_enforced = "YES";
  await writeAtomicJson(ledgerPath(), ledger);
}

export function mintTaskId(seed: string): string {
  const h = createHash("sha256")
    .update(`${seed}|${randomBytes(4).toString("hex")}`)
    .digest("hex")
    .slice(0, 12);
  return `rt_${h}`;
}

export async function createRoadmapTask(opts: {
  roadmap_item: string;
  title: string;
  priority?: number;
  depends_on?: string[];
  state?: RoadmapTaskState;
  input_hash?: string | null;
  idempotency_key?: string | null;
  assigned_permanent_ai_id?: string | null;
}): Promise<RoadmapTask> {
  const ledger = await loadTaskLedger();
  if (opts.idempotency_key) {
    const existing = ledger.tasks.find((t) => t.idempotency_key === opts.idempotency_key);
    if (existing) return existing;
  }
  const now = new Date().toISOString();
  const deps = opts.depends_on || [];
  const blocked = deps.length > 0;
  const task: RoadmapTask = {
    schemaVersion: 1,
    kind: "roadmap_task_v1",
    task_id: mintTaskId(opts.roadmap_item),
    roadmap_item: opts.roadmap_item,
    title: opts.title,
    state: opts.state || (blocked ? "BLOCKED_DEPENDENCY" : "READY"),
    priority: opts.priority ?? 100,
    depends_on: deps,
    blocked_reason: blocked ? `depends_on=${deps.join(",")}` : null,
    active_worker_job_id: null,
    gate_id: null,
    repair_cycles: 0,
    input_hash: opts.input_hash ?? null,
    assigned_permanent_ai_id: opts.assigned_permanent_ai_id ?? null,
    created_at: now,
    updated_at: now,
    finished_at: null,
    last_error: null,
    idempotency_key: opts.idempotency_key ?? null,
  };
  ledger.tasks.push(task);
  await saveTaskLedger(ledger);
  return task;
}

export function canTransition(from: RoadmapTaskState, to: RoadmapTaskState): boolean {
  if (from === to) return true;
  return (ALLOWED[from] || []).includes(to);
}

export async function transitionTask(
  taskId: string,
  to: RoadmapTaskState,
  patch: Partial<RoadmapTask> = {},
): Promise<RoadmapTask> {
  const ledger = await loadTaskLedger();
  const idx = ledger.tasks.findIndex((t) => t.task_id === taskId);
  if (idx < 0) throw new Error(`TASK_NOT_FOUND:${taskId}`);
  const cur = ledger.tasks[idx]!;
  if (!canTransition(cur.state, to)) {
    throw new Error(`ILLEGAL_TRANSITION:${cur.state}->${to}`);
  }
  const next: RoadmapTask = {
    ...cur,
    ...patch,
    state: to,
    updated_at: new Date().toISOString(),
    finished_at:
      to === "DONE" || to === "ESCALATED"
        ? patch.finished_at || new Date().toISOString()
        : cur.finished_at,
  };
  ledger.tasks[idx] = next;
  await saveTaskLedger(ledger);
  return next;
}

export async function getTask(taskId: string): Promise<RoadmapTask | null> {
  const ledger = await loadTaskLedger();
  return ledger.tasks.find((t) => t.task_id === taskId) || null;
}

export function dependenciesSatisfied(
  task: RoadmapTask,
  all: RoadmapTask[],
): boolean {
  if (!task.depends_on.length) return true;
  const byId = new Map(all.map((t) => [t.task_id, t]));
  return task.depends_on.every((id) => byId.get(id)?.state === "DONE");
}

export async function refreshDependencyStates(): Promise<RoadmapTask[]> {
  const ledger = await loadTaskLedger();
  let changed = false;
  for (const t of ledger.tasks) {
    if (t.state === "BLOCKED_DEPENDENCY" && dependenciesSatisfied(t, ledger.tasks)) {
      t.state = "READY";
      t.blocked_reason = null;
      t.updated_at = new Date().toISOString();
      changed = true;
    }
  }
  if (changed) await saveTaskLedger(ledger);
  return ledger.tasks;
}

export function selectRunnableTasks(tasks: RoadmapTask[]): RoadmapTask[] {
  return tasks
    .filter(
      (t) =>
        t.state === "READY" ||
        t.state === "APPROVED_PENDING_RESUME" ||
        t.state === "FAILED_RETRYABLE",
    )
    .sort((a, b) => {
      // Late-approved resume gets priority.
      const ap = (s: RoadmapTaskState) =>
        s === "APPROVED_PENDING_RESUME" ? 0 : s === "FAILED_RETRYABLE" ? 2 : 1;
      const d = ap(a.state) - ap(b.state);
      if (d !== 0) return d;
      return a.priority - b.priority || a.created_at.localeCompare(b.created_at);
    });
}

export function hasActiveWorkerRun(tasks: RoadmapTask[]): boolean {
  return tasks.some((t) => t.state === "RUNNING" && t.active_worker_job_id);
}
