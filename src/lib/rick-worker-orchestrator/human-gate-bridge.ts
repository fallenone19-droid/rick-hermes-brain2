/**
 * Bridge Discord human-gate park/continue ledger → durable roadmap task SM.
 * Does not execute merges; schedules state only.
 */
import {
  createRoadmapTask,
  getTask,
  loadTaskLedger,
  transitionTask,
} from "./task-state";
import { appendSchedulerEvent } from "./events";
import type { RoadmapTaskState } from "./types";

export async function mirrorForegroundHumanWait(opts: {
  task_id: string;
  roadmap_item: string;
  title: string;
  gate_id: string;
}): Promise<void> {
  let task = await getTask(opts.task_id);
  if (!task) {
    task = await createRoadmapTask({
      roadmap_item: opts.roadmap_item,
      title: opts.title,
      idempotency_key: `hg:${opts.task_id}`,
      state: "WAITING_HUMAN_FOREGROUND",
    });
    // createRoadmapTask mints new id — patch gate on created row by idempotency
    const ledger = await loadTaskLedger();
    const row = ledger.tasks.find((t) => t.idempotency_key === `hg:${opts.task_id}`);
    if (row) {
      await transitionTask(row.task_id, "WAITING_HUMAN_FOREGROUND", {
        gate_id: opts.gate_id,
      });
    }
    await appendSchedulerEvent({
      event_kind: "HUMAN_GATE_APPROVED",
      task_id: row?.task_id || opts.task_id,
      gate_id: opts.gate_id,
      detail: "mirrored WAITING_HUMAN_FOREGROUND (dispatch)",
      payload: { phase: "dispatch" },
    });
    return;
  }
  if (task.state === "RUNNING" || task.state === "READY") {
    await transitionTask(task.task_id, "WAITING_HUMAN_FOREGROUND", {
      gate_id: opts.gate_id,
    });
  }
}

export async function mirrorParkAwaitingHuman(taskId: string): Promise<void> {
  const task = await getTask(taskId);
  if (!task) return;
  if (task.state === "WAITING_HUMAN_FOREGROUND") {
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
  task_id: string;
  gate_id: string;
}): Promise<void> {
  const ledger = await loadTaskLedger();
  const task =
    (await getTask(opts.task_id)) ||
    ledger.tasks.find((t) => t.gate_id === opts.gate_id) ||
    null;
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
