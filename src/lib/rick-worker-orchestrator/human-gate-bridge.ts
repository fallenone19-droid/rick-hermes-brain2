/**
 * Bridge Discord human-gate park/continue ledger → durable roadmap task SM.
 * Discord task_id is the durable roadmap task_id (no mint mismatch).
 */
import {
  createRoadmapTask,
  getTask,
  loadTaskLedger,
  transitionTask,
} from "./task-state";
import { appendSchedulerEvent } from "./events";
import type { RoadmapTaskState } from "./types";

async function resolveByGateOrId(opts: {
  task_id?: string | null;
  gate_id?: string | null;
}) {
  if (opts.task_id) {
    const t = await getTask(opts.task_id);
    if (t) return t;
  }
  if (opts.gate_id) {
    const ledger = await loadTaskLedger();
    return ledger.tasks.find((t) => t.gate_id === opts.gate_id) || null;
  }
  return null;
}

export async function mirrorForegroundHumanWait(opts: {
  task_id: string;
  roadmap_item: string;
  title: string;
  gate_id: string;
}): Promise<void> {
  let task = await getTask(opts.task_id);
  if (!task) {
    task = await createRoadmapTask({
      task_id: opts.task_id,
      roadmap_item: opts.roadmap_item,
      title: opts.title,
      idempotency_key: `hg:${opts.task_id}`,
      state: "WAITING_HUMAN_FOREGROUND",
      gate_id: opts.gate_id,
    });
    await appendSchedulerEvent({
      event_kind: "ROADMAP_TASK_CREATED",
      task_id: task.task_id,
      gate_id: opts.gate_id,
      detail: "mirrored WAITING_HUMAN_FOREGROUND (dispatch)",
      payload: { phase: "dispatch" },
    });
    return;
  }
  if (
    task.state === "RUNNING" ||
    task.state === "READY" ||
    task.state === "FAILED_RETRYABLE"
  ) {
    await transitionTask(task.task_id, "WAITING_HUMAN_FOREGROUND", {
      gate_id: opts.gate_id,
    });
  }
}

export async function mirrorParkAwaitingHuman(taskId: string): Promise<void> {
  const task = await getTask(taskId);
  if (!task) return;
  if (
    task.state === "WAITING_HUMAN_FOREGROUND" ||
    // legacy alias rows if ever persisted under READY wait
    (task.state as string) === "WAITING_HUMAN"
  ) {
    await transitionTask(task.task_id, "PARKED_AWAITING_HUMAN");
    await appendSchedulerEvent({
      event_kind: "HUMAN_GATE_DEADLINE",
      task_id: task.task_id,
      gate_id: task.gate_id,
      detail: "deadline → PARKED_AWAITING_HUMAN",
    });
  }
}

export async function mirrorApprovedPendingResume(opts: {
  task_id?: string | null;
  gate_id: string;
}): Promise<void> {
  const task = await resolveByGateOrId({
    task_id: opts.task_id,
    gate_id: opts.gate_id,
  });
  if (!task) return;
  const from = task.state as RoadmapTaskState;
  if (
    from === "PARKED_AWAITING_HUMAN" ||
    from === "WAITING_HUMAN_FOREGROUND"
  ) {
    await transitionTask(task.task_id, "APPROVED_PENDING_RESUME", {
      gate_id: opts.gate_id,
    });
    await appendSchedulerEvent({
      event_kind: "HUMAN_GATE_APPROVED",
      task_id: task.task_id,
      gate_id: opts.gate_id,
      detail: "approval → APPROVED_PENDING_RESUME",
    });
  }
}
