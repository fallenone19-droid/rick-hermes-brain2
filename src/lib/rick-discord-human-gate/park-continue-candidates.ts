/**
 * Build park-continue selectable candidates from:
 * 1) waiting ledger (park / foreground / approved-resume)
 * 2) durable ROADMAP_TASKS READY (and related runnable) rows NOT blocked by waiting
 *
 * Waiting ledger alone previously excluded independent READY work → false ROADMAP_EXHAUSTED.
 */
import type { SelectableTask } from "./task-selector";
import type { WaitingTask } from "./waiting-tasks";
import { loadTaskLedger } from "@/lib/rick-worker-orchestrator/task-state";
import { assertWakeRoadmapConfigOrThrow } from "@/lib/rick-worker-orchestrator/hermes-fac-paths";

const RUNNABLE_ROADMAP_STATES = new Set([
  "READY",
  "APPROVED_PENDING_RESUME",
  "FAILED_RETRYABLE",
]);

export async function buildParkContinueCandidates(opts: {
  waitingTasks: WaitingTask[];
}): Promise<{
  candidates: SelectableTask[];
  roadmap_tasks_path: string;
  roadmap_ready_count: number;
  waiting_count: number;
  HOURLY_UNATTENDED_POLLING: "OFF";
}> {
  const cfg = assertWakeRoadmapConfigOrThrow();
  const waiting = opts.waitingTasks || [];
  const waitingIds = new Set(waiting.map((t) => t.task_id));

  const fromWaiting: SelectableTask[] = waiting.map((t) => ({
    task_id: t.task_id,
    stage_id: t.stage_id,
    run_id: t.run_id,
    owner_priority: t.kind === "APPROVED_PENDING_RESUME" ? -1_000_000 : 100,
    depends_on: [] as string[],
    // Waiting rows are NOT selected as "independent" work — selector filters waitingIds.
    // Keep them so APPROVED_PENDING_RESUME priority path can see them via ledger kinds.
    safe_eligible: t.kind === "APPROVED_PENDING_RESUME",
    complete: false,
    active: false,
    authority_blocked: false,
  }));

  const ledger = await loadTaskLedger();
  const completed = new Set(
    ledger.tasks.filter((t) => t.state === "DONE").map((t) => t.task_id),
  );

  const fromRoadmap: SelectableTask[] = [];
  for (const t of ledger.tasks) {
    if (!RUNNABLE_ROADMAP_STATES.has(t.state)) continue;
    // Still in waiting ledger (foreground/parked) — do not treat as independent READY.
    if (waitingIds.has(t.task_id) && t.state !== "APPROVED_PENDING_RESUME") {
      continue;
    }
    if (fromWaiting.some((c) => c.task_id === t.task_id)) continue;
    fromRoadmap.push({
      task_id: t.task_id,
      stage_id: t.roadmap_item,
      run_id: null,
      owner_priority:
        t.state === "APPROVED_PENDING_RESUME"
          ? -1_000_000
          : typeof t.priority === "number"
            ? t.priority
            : 50,
      depends_on: t.depends_on || [],
      safe_eligible: true,
      complete: false,
      active: t.state === "RUNNING",
      authority_blocked: false,
    });
  }

  // Merge: waiting first (for identity), then roadmap READY independent work.
  const candidates = [...fromWaiting, ...fromRoadmap];
  // Annotate completed ids onto depends_on evaluation via completed set — selector uses completed_ids arg.
  void completed;

  return {
    candidates,
    roadmap_tasks_path: cfg.path,
    roadmap_ready_count: fromRoadmap.filter((c) => c.owner_priority > -1_000_000)
      .length,
    waiting_count: waiting.length,
    HOURLY_UNATTENDED_POLLING: "OFF",
  };
}
