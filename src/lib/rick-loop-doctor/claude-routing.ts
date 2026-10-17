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
import { loadTaskLedger, saveTaskLedger } from "../rick-worker-orchestrator/task-state";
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

/** Parks every such task in the ledger. Returns the roadmap items newly parked (so the doctor can say so once). */
export async function parkLoopTasksForClaude(now: Date = new Date()): Promise<string[]> {
  const ledger = await loadTaskLedger();
  const parked: string[] = [];
  for (const t of tasksToPark(ledger.tasks)) {
    t.state = "PARKED_AWAITING_HUMAN";
    t.blocked_reason = FOR_CLAUDE_REASON;
    t.active_worker_job_id = null;
    t.updated_at = now.toISOString();
    parked.push(t.roadmap_item);
  }
  if (parked.length) {
    ledger.updated_at = now.toISOString();
    await saveTaskLedger(ledger);
  }
  return parked;
}

export type ClaudeQueueEntry = { task_id: string; roadmap_item: string; title: string; since: string | null };

/** The queue Claude Code reads: every task parked FOR_CLAUDE_CODE, oldest first. */
export async function readClaudeQueue(): Promise<ClaudeQueueEntry[]> {
  const ledger = await loadTaskLedger();
  return ledger.tasks
    .filter((t) => t.state === "PARKED_AWAITING_HUMAN" && String(t.blocked_reason || "").startsWith("FOR_CLAUDE_CODE"))
    .map((t) => ({ task_id: t.task_id, roadmap_item: t.roadmap_item, title: String(t.title).split("\n")[0].slice(0, 160), since: t.updated_at ?? null }))
    .sort((a, b) => String(a.since).localeCompare(String(b.since)));
}

export async function writeClaudeQueueFile(hermesHome: string, now: Date = new Date()): Promise<ClaudeQueueEntry[]> {
  const queue = await readClaudeQueue();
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
  t.state = "DONE";
  t.blocked_reason = null;
  t.last_error = null;
  t.finished_at = now.toISOString();
  t.updated_at = now.toISOString();
  (t as { claude_note?: string }).claude_note = note.slice(0, 200);
  ledger.updated_at = now.toISOString();
  await saveTaskLedger(ledger);
  return true;
}
