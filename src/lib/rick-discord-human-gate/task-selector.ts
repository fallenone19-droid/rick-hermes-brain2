/**
 * Multi-task continuation — WAITING_* is task state, not global stop.
 * Safe sequential work-stealing: select next independent eligible safe task.
 * Does NOT claim ROADMAP_EXHAUSTED merely because one task is waiting.
 */
import {
  loadWaitingLedger,
  type WaitingKind,
  type WaitingTask,
  type WaitingTaskLedger,
} from "./waiting-tasks";

export type SelectableTask = {
  task_id: string;
  stage_id: string | null;
  run_id?: string | null;
  /** Owner priority rank — lower is higher priority */
  owner_priority: number;
  depends_on: string[];
  /** Already complete */
  complete?: boolean;
  /** Currently being worked (active) */
  active?: boolean;
  /** Authority boundary forbids autonomous selection */
  authority_blocked?: boolean;
  /** Safe ordinary development eligible */
  safe_eligible: boolean;
};

export type TaskSelectionResult =
  | {
      ok: true;
      selected: SelectableTask;
      waiting_tasks: WaitingTask[];
      roadmap_exhausted: false;
      reason: string;
    }
  | {
      ok: false;
      selected: null;
      waiting_tasks: WaitingTask[];
      roadmap_exhausted: boolean;
      reason: string;
    };

const WAITING_KINDS: WaitingKind[] = [
  "WAITING_HUMAN",
  "WAITING_HUMAN_FOREGROUND",
  "WAITING_SUPERVISOR",
  "WAITING_MERGE",
  "WAITING_EXTERNAL_DEPENDENCY",
  "WAITING_AUTHORIZATION",
  "PARKED_AWAITING_HUMAN",
  "APPROVED_PENDING_RESUME",
];

export function isWaitingKind(k: string): k is WaitingKind {
  return (WAITING_KINDS as string[]).includes(k);
}

/**
 * Select next independent eligible safe task while others may be WAITING_*.
 * Suppresses duplicates, respects deps / authority / active / complete.
 */
export function selectNextEligibleSafeTask(opts: {
  candidates: SelectableTask[];
  waiting?: WaitingTaskLedger | WaitingTask[];
  /** task_ids already selected this wake — suppress duplicates */
  already_selected?: string[];
  /** completed task_ids (also from deps) */
  completed_ids?: string[];
}): TaskSelectionResult {
  const waitingTasks = Array.isArray(opts.waiting)
    ? opts.waiting
    : opts.waiting?.tasks || [];
  const waitingIds = new Set(waitingTasks.map((t) => t.task_id));
  const completed = new Set(opts.completed_ids || []);
  for (const c of opts.candidates) {
    if (c.complete) completed.add(c.task_id);
  }
  const already = new Set(opts.already_selected || []);
  const activeIds = new Set(
    opts.candidates.filter((c) => c.active).map((c) => c.task_id),
  );

  const eligible = opts.candidates
    .filter((c) => !c.complete)
    .filter((c) => !c.active)
    .filter((c) => !c.authority_blocked)
    .filter((c) => c.safe_eligible)
    .filter((c) => !waitingIds.has(c.task_id))
    .filter((c) => !already.has(c.task_id))
    .filter((c) =>
      (c.depends_on || []).every(
        (d) => completed.has(d) || (!waitingIds.has(d) && !activeIds.has(d) && completed.has(d)),
      ),
    )
    // deps: all must be complete (strict)
    .filter((c) => (c.depends_on || []).every((d) => completed.has(d)))
    .sort((a, b) => a.owner_priority - b.owner_priority || a.task_id.localeCompare(b.task_id));

  if (eligible.length > 0) {
    return {
      ok: true,
      selected: eligible[0],
      waiting_tasks: waitingTasks,
      roadmap_exhausted: false,
      reason: waitingTasks.length
        ? `Selected independent safe task while ${waitingTasks.length} task(s) WAITING_*`
        : "Selected next eligible safe task",
    };
  }

  // Only exhausted when no eligible safe work remains AND no waiting work that could unblock
  const anyIncomplete = opts.candidates.some((c) => !c.complete);
  const onlyWaiting =
    anyIncomplete &&
    opts.candidates
      .filter((c) => !c.complete)
      .every(
        (c) =>
          waitingIds.has(c.task_id) ||
          c.active ||
          c.authority_blocked ||
          !c.safe_eligible ||
          !(c.depends_on || []).every((d) => completed.has(d)),
      );

  if (onlyWaiting && waitingTasks.length > 0) {
    const hasParkOrFg = waitingTasks.some(
      (t) =>
        t.kind === "WAITING_HUMAN" ||
        t.kind === "WAITING_HUMAN_FOREGROUND" ||
        t.kind === "PARKED_AWAITING_HUMAN" ||
        t.kind === "APPROVED_PENDING_RESUME",
    );
    return {
      ok: false,
      selected: null,
      waiting_tasks: waitingTasks,
      roadmap_exhausted: false,
      reason: hasParkOrFg
        ? "NO_ELIGIBLE_INDEPENDENT_WORK — not ROADMAP_EXHAUSTED"
        : "NO_ELIGIBLE_SAFE_TASK_WHILE_WAITING — not ROADMAP_EXHAUSTED",
    };
  }

  if (!anyIncomplete) {
    return {
      ok: false,
      selected: null,
      waiting_tasks: waitingTasks,
      roadmap_exhausted: true,
      reason: "ROADMAP_EXHAUSTED — no incomplete candidates remain",
    };
  }

  return {
    ok: false,
    selected: null,
    waiting_tasks: waitingTasks,
    roadmap_exhausted: false,
    reason: "NO_ELIGIBLE_SAFE_TASK — blocked by deps/authority/active (not exhausted)",
  };
}

export async function selectNextEligibleSafeTaskFromLedger(opts: {
  candidates: SelectableTask[];
  already_selected?: string[];
  completed_ids?: string[];
}): Promise<TaskSelectionResult> {
  const ledger = await loadWaitingLedger();
  return selectNextEligibleSafeTask({
    ...opts,
    waiting: ledger,
  });
}
