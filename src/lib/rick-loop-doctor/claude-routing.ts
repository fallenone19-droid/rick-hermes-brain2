/**
 * Loop and security work goes to Claude Code, not to a Cursor worker (Rick's hybrid rule #22, REVIEW 12:05).
 * Why: from 15:15Z on 10-17 Cursor workers took loop-repair-rick-morning-summary and loop-lesson-fix-l-004 and failed the Inspector four times in
 * 40 minutes (745, 746 on try 2 of 2); rick-sec-approvals earned three Cs (647, 722, 723). Cursor keeps income, product and research tasks.
 *
 * A task that needs a real coder (loop-*, loop-repair-*, anything that touches the core loop files, security) is never launched on Cursor. The
 * doctor parks it as PARKED_AWAITING_HUMAN with blocked_reason FOR_CLAUDE_CODE and lists it in rick-loop-doctor/for-claude-code.json, which Claude
 * Code reads at the start of every session. Claude Code builds it by hand and then marks it done here.
 */
import fs from "node:fs";
import path from "node:path";
import { taskNeedsRealCoder } from "../rick-worker-orchestrator/cursor-model";
import { loadTaskLedger, transitionTask } from "../rick-worker-orchestrator/task-state";
import type { RoadmapTask } from "../rick-worker-orchestrator/types";

export const FOR_CLAUDE_REASON = "FOR_CLAUDE_CODE: loop and security work is built by Claude Code, not by a Cursor worker";

type TaskLike = Pick<RoadmapTask, "roadmap_item" | "title" | "state" | "blocked_reason">;

/** Pure: does this task go to Claude Code? */
export function routesToClaude(task: Pick<RoadmapTask, "roadmap_item" | "title">): boolean {
  return taskNeedsRealCoder(task.roadmap_item, task.title);
}

/** Pure: the tasks that would be launched on Cursor if nothing stopped them, but must go to Claude. Running work is never touched. */
export function tasksToPark<T extends TaskLike>(tasks: readonly T[]): T[] {
  return tasks.filter((t) => (t.state === "READY" || t.state === "FAILED_RETRYABLE") && routesToClaude(t));
}

/** Pure: the launch filter. Cursor never gets a task that routes to Claude. */
export function cursorMayTake(task: Pick<RoadmapTask, "roadmap_item" | "title">): boolean {
  return !routesToClaude(task);
}

/** Pure: the launch filter the doctor composes: Cursor never gets a loop or security task; the clash rules still apply to the rest. */
export function routedLaunchFilter(clash: (task: { roadmap_item: string }) => boolean): (task: { roadmap_item: string; title?: string }) => boolean {
  return (task) => cursorMayTake({ roadmap_item: task.roadmap_item, title: task.title ?? "" }) && clash(task);
}

/** Parks every such task in the ledger (through the state machine). Returns the roadmap items newly parked (so the doctor can say so once). */
export async function parkLoopTasksForClaude(now: Date = new Date()): Promise<string[]> {
  const ledger = await loadTaskLedger();
  const parked: string[] = [];
  for (const t of tasksToPark(ledger.tasks)) {
    await transitionTask(t.task_id, "PARKED_AWAITING_HUMAN", { blocked_reason: FOR_CLAUDE_REASON, active_worker_job_id: null });
    parked.push(t.roadmap_item);
  }
  void now;
  return parked;
}

export const FOR_CLAUDE_BUCKET_REASON = "FOR_CLAUDE_CODE: a Cursor bucket is full (Rick never uses on-demand), so Claude Code takes this task";
/** How many tasks the full-bucket rule parks at once: it must never flood the Claude queue (and Claude Max). */
export const BUCKET_PARK_MAX = 3;

/** Pure: the next ready tasks (lowest priority number first) to hand to Claude while a Cursor bucket is full, keeping the queue at BUCKET_PARK_MAX. */
export function tasksToParkForBucket<T extends TaskLike & { priority: number }>(tasks: readonly T[], alreadyForClaude: number): T[] {
  const room = Math.max(0, BUCKET_PARK_MAX - alreadyForClaude);
  return tasks.filter((t) => t.state === "READY" || t.state === "FAILED_RETRYABLE").sort((a, b) => a.priority - b.priority).slice(0, room);
}

/** A Cursor bucket is full: park the next few ready tasks for Claude Code (through the state machine). Returns the roadmap items parked. */
export async function parkForFullBucket(): Promise<string[]> {
  const ledger = await loadTaskLedger();
  const already = ledger.tasks.filter((t) => t.state === "PARKED_AWAITING_HUMAN" && String(t.blocked_reason || "").startsWith("FOR_CLAUDE_CODE")).length;
  const parked: string[] = [];
  for (const t of tasksToParkForBucket(ledger.tasks as Array<RoadmapTask & { priority: number }>, already)) {
    await transitionTask(t.task_id, "PARKED_AWAITING_HUMAN", { blocked_reason: FOR_CLAUDE_BUCKET_REASON, active_worker_job_id: null });
    parked.push(t.roadmap_item);
  }
  return parked;
}

export type ClaudeQueueEntry = { task_id: string; roadmap_item: string; title: string; since: string | null; /** Level 1: the plan Rick wrote for this task, when its file exists in the repo checkout. */ plan?: string; planReady?: boolean };

/** The queue Claude Code reads: every task parked FOR_CLAUDE_CODE, oldest first. */
export async function readClaudeQueue(): Promise<ClaudeQueueEntry[]> {
  const ledger = await loadTaskLedger();
  return ledger.tasks
    .filter((t) => t.state === "PARKED_AWAITING_HUMAN" && String(t.blocked_reason || "").startsWith("FOR_CLAUDE_CODE"))
    .map((t) => ({ task_id: t.task_id, roadmap_item: t.roadmap_item, title: String(t.title).split("\n")[0].slice(0, 160), since: t.updated_at ?? null }))
    .sort((a, b) => String(a.since).localeCompare(String(b.since)));
}

export async function writeClaudeQueueFile(hermesHome: string, now: Date = new Date(), repoRoot?: string): Promise<ClaudeQueueEntry[]> {
  const queue = await readClaudeQueue();
  // Level 1: point Claude Code at the plan it is meant to build from.
  if (repoRoot) for (const q of queue) { const rel = `rick/plans/${q.roadmap_item}.md`; q.plan = rel; q.planReady = fs.existsSync(path.join(repoRoot, rel)); }
  const file = path.join(hermesHome, "rick-loop-doctor", "for-claude-code.json");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify({ at: now.toISOString(), count: queue.length, queue }, null, 1)}\n`, "utf8");
  return queue;
}

/** Claude Code finished the work (its pull request landed): close the task. Only a task parked FOR_CLAUDE_CODE can be closed this way. */
export async function completeClaudeTask(taskId: string, note: string, now: Date = new Date()): Promise<boolean> {
  const ledger = await loadTaskLedger();
  const t = ledger.tasks.find((x) => x.task_id === taskId);
  if (!t || t.state !== "PARKED_AWAITING_HUMAN" || !String(t.blocked_reason || "").startsWith("FOR_CLAUDE_CODE")) return false;
  await transitionTask(taskId, "DONE", { blocked_reason: null, last_error: null, finished_at: now.toISOString(), claude_note: note.slice(0, 200) } as never);
  return true;
}

export type LandedGate = { roadmap_item?: string | null; status?: string | null; pr_number?: number | null; consumed_at?: string | null; created_at?: string | null };

/**
 * Pure: the parked-for-Claude tasks whose Claude Code pull request has LANDED. Claude Code gates its pull request under the task's own roadmap
 * item (`--gate-pr <n> <branch> <item>`), so a CONSUMED gate with that item means the work landed, but ONLY a gate that landed AFTER the task was
 * parked counts: an earlier landed Cursor PR for the same item (a task the report card reopened after a landed C) must not close it as done.
 * `since` (the queue entry's parked time) is the cut-off; a gate with no usable landing time never counts.
 */
export function landedClaudeTasks(queue: ReadonlyArray<{ task_id: string; roadmap_item: string; since?: string | null }>, gates: ReadonlyArray<LandedGate>): Array<{ task_id: string; roadmap_item: string; pr: number | null }> {
  const out: Array<{ task_id: string; roadmap_item: string; pr: number | null }> = [];
  for (const q of queue) {
    const parkedAt = Date.parse(String(q.since ?? ""));
    const g = gates.find((x) => {
      if (x.roadmap_item !== q.roadmap_item || x.status !== "CONSUMED") return false;
      const landed = Date.parse(String(x.consumed_at ?? x.created_at ?? ""));
      return Number.isFinite(landed) && Number.isFinite(parkedAt) && landed > parkedAt;
    });
    if (g) out.push({ task_id: q.task_id, roadmap_item: q.roadmap_item, pr: g.pr_number ?? null });
  }
  return out;
}

/** Each pass: close every parked-for-Claude task whose pull request landed. Returns what was closed. */
export async function closeLandedClaudeTasks(gates: ReadonlyArray<LandedGate>): Promise<Array<{ roadmap_item: string; pr: number | null }>> {
  const closed: Array<{ roadmap_item: string; pr: number | null }> = [];
  for (const l of landedClaudeTasks(await readClaudeQueue(), gates)) {
    if (await completeClaudeTask(l.task_id, `PR ${l.pr ?? "?"} landed`)) closed.push({ roadmap_item: l.roadmap_item, pr: l.pr });
  }
  return closed;
}
