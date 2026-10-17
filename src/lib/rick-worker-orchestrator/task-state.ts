/**
 * Durable roadmap task state machine.
 * Restart-recoverable; never only in process memory / Cursor / chat.
 */
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { writeAtomicJson } from "@/lib/rick-dev-orchestrator/atomic";
import type { RoadmapTask, RoadmapTaskState } from "./types";
import { resolveRoadmapTasksPath } from "./hermes-fac-paths";

export type TaskLedger = {
  schemaVersion: 1;
  kind: "roadmap_task_ledger_v1";
  tasks: RoadmapTask[];
  hourly_unattended_polling: "OFF";
  liveness_invariant_enforced: "YES";
  updated_at: string;
};

const ALLOWED: Record<RoadmapTaskState, RoadmapTaskState[]> = {
  READY: ["RUNNING", "WAITING_HUMAN_FOREGROUND", "BLOCKED_DEPENDENCY", "ESCALATED", "PARKED_AWAITING_HUMAN"], // PARKED: loop and security work waits for Claude Code (claude-routing.ts)
  RUNNING: [
    "DONE",
    "FAILED_RETRYABLE",
    "AWAITING_INSPECTION", // the worker finished and opened its pull request; the Inspector has not answered yet. Not running, not done.
    "READY", // launch-claim release when provider launch fails before run binds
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
  PARKED_AWAITING_HUMAN: ["APPROVED_PENDING_RESUME", "ESCALATED", "DONE"], // DONE: only for a task parked FOR_CLAUDE_CODE whose Claude Code PR landed (completeClaudeTask checks that)
  APPROVED_PENDING_RESUME: ["RUNNING", "WAITING_HUMAN_FOREGROUND", "ESCALATED"],
  BLOCKED_DEPENDENCY: ["READY", "ESCALATED"],
  AWAITING_INSPECTION: ["DONE", "READY", "FAILED_RETRYABLE", "ESCALATED"],
  DONE: [],
  FAILED_RETRYABLE: ["READY", "RUNNING", "ESCALATED", "PARKED_AWAITING_HUMAN"],
  ESCALATED: [],
};

function ledgerPath(): string {
  return resolveRoadmapTasksPath();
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
  const p = ledgerPath();
  let raw: string;
  try {
    raw = await fs.readFile(p, "utf8");
  } catch (e) {
    const err = e as NodeJS.ErrnoException;
    if (err.code === "ENOENT") return emptyTaskLedger();
    throw e;
  }
  try {
    const parsed = JSON.parse(raw) as TaskLedger;
    if (!parsed || !Array.isArray(parsed.tasks)) {
      throw new Error("MALFORMED_ROADMAP_TASK_LEDGER");
    }
    return parsed;
  } catch (e) {
    if (e instanceof Error && e.message === "MALFORMED_ROADMAP_TASK_LEDGER") {
      throw e;
    }
    throw new Error(`MALFORMED_ROADMAP_TASK_LEDGER:${p}`);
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
  /** When set (e.g. Discord task_id), use as durable roadmap task_id. */
  task_id?: string;
  gate_id?: string | null;
  added_by?: string | null;
  added_at?: string | null;
  inbox_id?: string | null;
}): Promise<RoadmapTask> {
  const ledger = await loadTaskLedger();
  if (opts.task_id) {
    const byId = ledger.tasks.find((t) => t.task_id === opts.task_id);
    if (byId) return byId;
  }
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
    task_id: opts.task_id || mintTaskId(opts.roadmap_item),
    roadmap_item: opts.roadmap_item,
    title: opts.title,
    state: opts.state || (blocked ? "BLOCKED_DEPENDENCY" : "READY"),
    priority: opts.priority ?? 100,
    depends_on: deps,
    blocked_reason: blocked ? `depends_on=${deps.join(",")}` : null,
    active_worker_job_id: null,
    gate_id: opts.gate_id ?? null,
    repair_cycles: 0,
    input_hash: opts.input_hash ?? null,
    assigned_permanent_ai_id: opts.assigned_permanent_ai_id ?? null,
    created_at: now,
    updated_at: now,
    finished_at: null,
    last_error: null,
    idempotency_key: opts.idempotency_key ?? null,
    ...(opts.added_by ? { added_by: opts.added_by, added_at: opts.added_at ?? now, inbox_id: opts.inbox_id ?? null } : {}),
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

/** Undo a false DONE caused by closing a job against someone else's pull request. */
export async function reopenFalselyClosedTask(taskId: string): Promise<RoadmapTask | null> {
  const ledger = await loadTaskLedger();
  const task = ledger.tasks.find((t) => t.task_id === taskId);
  if (!task || task.state !== "DONE") return task || null;
  task.state = "RUNNING";
  task.finished_at = null;
  task.last_error = "FALSE_CLOSE_REOPENED";
  task.updated_at = new Date().toISOString();
  ledger.updated_at = task.updated_at;
  await saveTaskLedger(ledger);
  return task;
}

/**
 * Quality gate: finished work is only done if it passes its quality check. A task whose landed work graded below a C goes back
 * to READY with the notes in its title (twice at most); after that it is escalated to a person. Never touches a task that is
 * not DONE or that was superseded.
 */
export async function reopenForQuality(taskId: string, notes: string, action: "reopen" | "escalate"): Promise<RoadmapTask | null> {
  const ledger = await loadTaskLedger();
  const task = ledger.tasks.find((t) => t.task_id === taskId);
  if (!task || task.state !== "DONE" || task.last_error === "SUPERSEDED") return task || null;
  const now = new Date().toISOString();
  task.quality_redos = (task.quality_redos ?? 0) + (action === "reopen" ? 1 : 0);
  task.state = action === "reopen" ? "READY" : "ESCALATED";
  task.finished_at = action === "reopen" ? null : now;
  task.active_worker_job_id = null;
  task.blocked_reason = null;
  task.last_error = `QUALITY_${action === "reopen" ? "REDO" : "ESCALATED"}: ${notes.slice(0, 200)}`;
  if (action === "reopen") task.title = `${task.title.replace(/\n\nQUALITY REDO[\s\S]*$/, "")}\n\n${notes}`;
  task.updated_at = now;
  ledger.updated_at = now;
  await saveTaskLedger(ledger);
  return task;
}

/**
 * The Inspector failed this task's pull request before it was gated. Put the task back to READY with the exact fix notes (they
 * become part of the worker's task text), counting the redo; after `maxRedos` sends-back the task goes to ESCALATED for a person.
 * Works from any state a task can be in while its pull request waits for a gate.
 */
export async function sendBackAfterInspection(taskId: string, notes: string, maxRedos = 2): Promise<{ task: RoadmapTask | null; escalated: boolean }> {
  const ledger = await loadTaskLedger();
  const task = ledger.tasks.find((t) => t.task_id === taskId);
  if (!task || task.last_error === "SUPERSEDED") return { task: task || null, escalated: false };
  const now = new Date().toISOString();
  const before = task.quality_redos ?? 0;
  const escalated = before >= maxRedos;
  task.quality_redos = before + (escalated ? 0 : 1);
  task.state = escalated ? "ESCALATED" : "READY";
  task.finished_at = escalated ? now : null;
  task.active_worker_job_id = null;
  task.blocked_reason = null;
  task.last_error = `INSPECTOR_${escalated ? "ESCALATED" : "FAIL"}: ${notes.replace(/\s+/g, " ").slice(0, 200)}`;
  if (!escalated) task.title = `${task.title.replace(/\n\nINSPECTOR FAIL[\s\S]*$/, "")}\n\n${notes}`;
  task.updated_at = now;
  ledger.updated_at = now;
  await saveTaskLedger(ledger);
  return { task, escalated };
}

/** The native app replaced this work. Leave it finished so the queue does not launch it. */
export async function markSuperseded(taskId: string): Promise<RoadmapTask | null> {
  const ledger = await loadTaskLedger();
  const task = ledger.tasks.find((item) => item.task_id === taskId);
  if (!task || task.state === "RUNNING") return task || null;
  if (task.state === "DONE" && task.last_error === "SUPERSEDED") return task;
  const now = new Date().toISOString();
  task.state = "DONE";
  task.last_error = "SUPERSEDED";
  task.blocked_reason = null;
  task.active_worker_job_id = null;
  task.finished_at = now;
  task.updated_at = now;
  ledger.updated_at = now;
  await saveTaskLedger(ledger);
  return task;
}

/** The deliverable is already on main. Do not launch another worker for it. */
export async function markDeliverableAlreadyOnMain(taskId: string, prNumber: number): Promise<RoadmapTask | null> {
  const ledger = await loadTaskLedger();
  const task = ledger.tasks.find((t) => t.task_id === taskId);
  if (!task || task.state === "DONE") return task || null;
  task.state = "DONE";
  task.finished_at = new Date().toISOString();
  task.updated_at = task.finished_at;
  task.active_worker_job_id = null;
  task.blocked_reason = null;
  task.last_error = `ON_MAIN_PR_${prNumber}`;
  ledger.updated_at = task.updated_at;
  await saveTaskLedger(ledger);
  return task;
}

/** Freeze leftovers whose ids are not real roadmap tasks. */
export async function removeStaleForegroundPlaceholders(): Promise<string[]> {
  const ledger = await loadTaskLedger();
  const removed: string[] = [];
  ledger.tasks = ledger.tasks.filter((task) => {
    const stale = task.state === "WAITING_HUMAN_FOREGROUND" && !String(task.task_id).startsWith("rt_");
    if (stale) removed.push(`${task.roadmap_item} ${task.task_id}`);
    return !stale;
  });
  if (removed.length) {
    ledger.updated_at = new Date().toISOString();
    await saveTaskLedger(ledger);
  }
  return removed;
}

/** Move a task in the queue without launching it. A running task is left alone. */
export async function placeTask(
  taskId: string,
  opts: { priority: number; dependsOn: string[]; block: boolean },
): Promise<void> {
  const ledger = await loadTaskLedger();
  const task = ledger.tasks.find((t) => t.task_id === taskId);
  if (!task || task.state === "DONE" || task.state === "RUNNING") return;
  if (task.state === "ESCALATED" || task.state === "WAITING_HUMAN_FOREGROUND") return;
  task.priority = opts.priority;
  task.depends_on = opts.dependsOn;
  task.updated_at = new Date().toISOString();
  const ready = !opts.dependsOn.length || opts.dependsOn.every((id) => ledger.tasks.find((item) => item.task_id === id)?.state === "DONE");
  if (opts.block && !ready) {
    task.state = "BLOCKED_DEPENDENCY";
    task.blocked_reason = "dependency";
  } else if (task.state === "BLOCKED_DEPENDENCY" && ready) {
    task.state = "READY";
    task.blocked_reason = null;
  }
  ledger.updated_at = task.updated_at;
  await saveTaskLedger(ledger);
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

/** Repair crash skew: terminal job but task still RUNNING. */
export async function repairTerminalJobTaskSkew(
  terminalJobs: Array<{ worker_job_id: string; task_id: string; state: string }>,
): Promise<number> {
  let n = 0;
  for (const j of terminalJobs) {
    const task = await getTask(j.task_id);
    if (!task || task.state !== "RUNNING") continue;
    if (task.active_worker_job_id && task.active_worker_job_id !== j.worker_job_id) {
      continue;
    }
    if (j.state === "SUCCEEDED") {
      await transitionTask(task.task_id, "DONE", { active_worker_job_id: null });
      n += 1;
    } else if (j.state === "FAILED_RETRYABLE") {
      await transitionTask(task.task_id, "FAILED_RETRYABLE", {
        active_worker_job_id: null,
      });
      n += 1;
    } else if (j.state === "FAILED_TERMINAL" || j.state === "CANCELLED") {
      await transitionTask(task.task_id, "ESCALATED", {
        active_worker_job_id: null,
      });
      n += 1;
    }
  }
  return n;
}
