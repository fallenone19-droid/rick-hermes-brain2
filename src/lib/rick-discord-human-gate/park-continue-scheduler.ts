/**
 * Park/continue scheduler — wires waiting ledger + wake inbox + task selector
 * into one coherent human-gate continuation capability (not a second controller).
 */
import { loadHumanGate } from "./gate-store";
import {
  canEnterApprovedResume,
  describeSafeBoundary,
  type SafeBoundaryState,
} from "./safe-boundary";
import {
  selectNextEligibleSafeTask,
  type SelectableTask,
  type TaskSelectionResult,
} from "./task-selector";
import {
  acknowledgeWakeEvent,
  classifyWakeAgainstGate,
  enqueueControllerWake,
  listPendingWakeEvents,
  type ControllerWakeEvent,
} from "./wake-inbox";
import {
  beginForegroundHumanWait,
  listByKind,
  loadWaitingLedger,
  markApprovedPendingResume,
  parkExpiredForegroundWaits,
  type WaitingTask,
  type WaitingTaskLedger,
} from "./waiting-tasks";

export type SchedulerTickResult = {
  ok: boolean;
  parked: WaitingTask[];
  wakes_processed: string[];
  wakes_rejected: { event_id: string; reason: string }[];
  approved_pending_resume: WaitingTask[];
  selection: TaskSelectionResult | null;
  safe_boundary: SafeBoundaryState;
  may_enter_approved_resume: boolean;
  next_action:
    | "CONTINUE_ACTIVE"
    | "ENTER_APPROVED_RESUME"
    | "SELECT_ELIGIBLE"
    | "NO_ELIGIBLE_INDEPENDENT_WORK"
    | "WAIT_FOREGROUND"
    | "WAIT_SAFE_BOUNDARY";
  detail: string;
};

/**
 * Begin task-local human wait after gate dispatch.
 * Controller remains able to select other work after park / in parallel policy.
 */
export async function armForegroundHumanGateWait(opts: {
  task_id: string;
  stage_id: string | null;
  run_id: string | null;
  gate_id: string;
  reason: string;
  dispatched_at?: string;
}): Promise<WaitingTask> {
  const row = await beginForegroundHumanWait(opts);
  // Durable one-shot deadline arm (crash/restart safe). Not sleep(600). Not hourly poll.
  try {
    const { armForegroundDeadlineWake } = await import("./deadline-arm");
    if (row.dispatched_at && row.foreground_wait_deadline_at) {
      await armForegroundDeadlineWake({
        gate_id: row.gate_id || opts.gate_id,
        task_id: row.task_id,
        dispatched_at: row.dispatched_at,
        foreground_wait_deadline_at: row.foreground_wait_deadline_at,
      });
    }
  } catch {
    /* arm persistence best-effort; waiting row remains authoritative for park */
  }
  return row;
}

/**
 * One scheduler tick: park expired waits, consume wake inbox, select next work.
 * Does not execute merges — only schedules / resumes readiness.
 */
export async function tickParkContinueScheduler(opts: {
  controllerPhase: string;
  candidates: SelectableTask[];
  completedIds?: string[];
  alreadySelected?: string[];
  boundedUnitCompleted?: boolean;
  now?: Date;
}): Promise<SchedulerTickResult> {
  const boundary = describeSafeBoundary({
    phase: opts.controllerPhase,
    boundedUnitCompleted: opts.boundedUnitCompleted,
  });

  // Fire durable deadline arms first (idempotent); then park from ledger.
  try {
    const { fireOverdueDeadlineArms, acknowledgeFiredDeadlineArms } =
      await import("./deadline-arm");
    await fireOverdueDeadlineArms({ now: opts.now });
    await acknowledgeFiredDeadlineArms();
  } catch {
    /* continue — parkExpiredForegroundWaits remains crash-safe fallback */
  }

  const { parked } = await parkExpiredForegroundWaits({ now: opts.now });
  for (const p of parked) {
    await enqueueControllerWake({
      wake_reason: "HUMAN_GATE_FOREGROUND_WAIT_EXPIRED",
      gate_id: p.gate_id || null,
      task_id: p.task_id,
      source: "park_continue_scheduler",
    });
  }

  const wakes_processed: string[] = [];
  const wakes_rejected: { event_id: string; reason: string }[] = [];
  const pending = await listPendingWakeEvents();

  for (const { event } of pending) {
    const handled = await handleWakeEvent(event);
    if (handled.ok) {
      wakes_processed.push(event.event_id);
      await acknowledgeWakeEvent(event.event_id);
    } else {
      wakes_rejected.push({ event_id: event.event_id, reason: handled.reason });
      // Malformed / stale / reject-status: still ack to avoid poison loops
      if (
        handled.reason.startsWith("REJECT_") ||
        handled.reason === "STALE" ||
        handled.reason === "WAKE_EVENT_MALFORMED"
      ) {
        await acknowledgeWakeEvent(event.event_id);
      }
    }
  }

  const ledger = await loadWaitingLedger();
  const approved_pending_resume = listByKind(ledger, "APPROVED_PENDING_RESUME");

  // Priority: approved resume over new eligible work — but only at safe boundary
  if (approved_pending_resume.length > 0) {
    if (!boundary.may_resume_approved) {
      return {
        ok: true,
        parked,
        wakes_processed,
        wakes_rejected,
        approved_pending_resume,
        selection: null,
        safe_boundary: boundary.state,
        may_enter_approved_resume: false,
        next_action: "WAIT_SAFE_BOUNDARY",
        detail: boundary.reason,
      };
    }
    // Deterministic: earliest approved_at, then task_id
    const ordered = [...approved_pending_resume].sort((a, b) => {
      const aa = a.approved_at || a.created_at;
      const bb = b.approved_at || b.created_at;
      return aa.localeCompare(bb) || a.task_id.localeCompare(b.task_id);
    });
    const top = ordered[0];
    return {
      ok: true,
      parked,
      wakes_processed,
      wakes_rejected,
      approved_pending_resume,
      selection: {
        ok: true,
        selected: {
          task_id: top.task_id,
          stage_id: top.stage_id,
          run_id: top.run_id,
          owner_priority: -1_000_000,
          depends_on: [],
          safe_eligible: true,
        },
        waiting_tasks: ledger.tasks,
        roadmap_exhausted: false,
        reason: `APPROVED_PENDING_RESUME priority for ${top.task_id} gate=${top.gate_id}`,
      },
      safe_boundary: boundary.state,
      may_enter_approved_resume: true,
      next_action: "ENTER_APPROVED_RESUME",
      detail: `Resume ${top.task_id} after safe boundary`,
    };
  }

  // Still in foreground wait with no other work? report WAIT_FOREGROUND when
  // all incomplete candidates are waiting and none parked eligible elsewhere.
  const selection = selectNextEligibleSafeTask({
    candidates: opts.candidates,
    waiting: ledger,
    already_selected: opts.alreadySelected,
    completed_ids: opts.completedIds,
  });

  if (selection.ok) {
    return {
      ok: true,
      parked,
      wakes_processed,
      wakes_rejected,
      approved_pending_resume,
      selection,
      safe_boundary: boundary.state,
      may_enter_approved_resume: canEnterApprovedResume({
        phase: opts.controllerPhase,
        boundedUnitCompleted: opts.boundedUnitCompleted,
      }),
      next_action: "SELECT_ELIGIBLE",
      detail: selection.reason,
    };
  }

  const foreground = [
    ...listByKind(ledger, "WAITING_HUMAN"),
    ...listByKind(ledger, "WAITING_HUMAN_FOREGROUND"),
  ];
  if (foreground.length > 0 && !selection.ok) {
    return {
      ok: true,
      parked,
      wakes_processed,
      wakes_rejected,
      approved_pending_resume,
      selection,
      safe_boundary: boundary.state,
      may_enter_approved_resume: false,
      next_action: selection.reason.includes("NO_ELIGIBLE")
        ? "NO_ELIGIBLE_INDEPENDENT_WORK"
        : "WAIT_FOREGROUND",
      detail: selection.reason,
    };
  }

  return {
    ok: true,
    parked,
    wakes_processed,
    wakes_rejected,
    approved_pending_resume,
    selection,
    safe_boundary: boundary.state,
    may_enter_approved_resume: false,
    next_action: selection.roadmap_exhausted
      ? "NO_ELIGIBLE_INDEPENDENT_WORK"
      : "NO_ELIGIBLE_INDEPENDENT_WORK",
    detail: selection.reason.includes("ROADMAP_EXHAUSTED")
      ? selection.reason
      : selection.reason || "NO_ELIGIBLE_INDEPENDENT_WORK",
  };
}

async function handleWakeEvent(
  event: ControllerWakeEvent,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (event.authority !== "NOTIFICATION_ONLY_NOT_AUTHORITY") {
    return { ok: false, reason: "REJECT_AUTHORITY_CLAIM" };
  }
  if (event.wake_reason === "HUMAN_GATE_APPROVED") {
    if (!event.gate_id) return { ok: false, reason: "REJECT_NO_GATE" };
    const gate = await loadHumanGate(event.gate_id);
    const cls = classifyWakeAgainstGate({
      event,
      gateStatus: gate?.status || null,
    });
    if (cls === "REJECT_NO_GATE") return { ok: false, reason: "REJECT_NO_GATE" };
    if (cls === "STALE") return { ok: false, reason: "STALE" };
    if (cls === "REJECT_STATUS") {
      return { ok: false, reason: "REJECT_STATUS" };
    }
    // Approval wins over deadline — cancel any ARMED one-shot timer.
    try {
      const { cancelForegroundDeadlineArm } = await import("./deadline-arm");
      await cancelForegroundDeadlineArm({
        gate_id: event.gate_id,
        reason: "CANCELLED_BY_APPROVAL_WAKE",
      });
    } catch {
      /* non-fatal */
    }
    // Wake without a matching waiting task: still accept notification;
    // controller may discover APPROVED gate via gate_id on next execute path.
    const marked = await markApprovedPendingResume({
      gate_id: event.gate_id,
      wake_event_id: event.event_id,
      approved_at: gate?.approved_at || event.created_at,
    });
    if (!marked) {
      // No waiting task row — create a resume placeholder so priority isn't lost
      const { persistWaitingTask } = await import("./waiting-tasks");
      await persistWaitingTask({
        task_id: event.task_id || `resume_${event.gate_id}`,
        stage_id: gate?.stage_id || null,
        run_id: gate?.run_id || null,
        kind: "APPROVED_PENDING_RESUME",
        reason: "WAKE_APPROVED_WITHOUT_PRIOR_WAIT_ROW",
        gate_id: event.gate_id,
        approved_wake_event_id: event.event_id,
        approved_at: gate?.approved_at || event.created_at,
      });
    }
    return { ok: true };
  }
  if (event.wake_reason === "HUMAN_GATE_FOREGROUND_WAIT_EXPIRED") {
    // Parking already applied in parkExpiredForegroundWaits; wake is observational.
    return { ok: true };
  }
  if (event.wake_reason === "HUMAN_GATE_DENIED") {
    return { ok: true };
  }
  if (event.wake_reason === "CONTROLLER_WAKE_REQUESTED") {
    return { ok: true };
  }
  if (event.wake_reason === "WORKER_FINISHED") {
    // Notification only — scheduler tick may select next READY / approved-resume.
    return { ok: true };
  }
  return { ok: false, reason: "REJECT_UNKNOWN_REASON" };
}

export async function snapshotHumanGateScheduler(): Promise<{
  ledger: WaitingTaskLedger;
  waiting_human_foreground: WaitingTask[];
  parked_awaiting_human: WaitingTask[];
  approved_pending_resume: WaitingTask[];
  pending_wake_events: ControllerWakeEvent[];
}> {
  const ledger = await loadWaitingLedger();
  const pending = await listPendingWakeEvents();
  return {
    ledger,
    waiting_human_foreground: [
      ...listByKind(ledger, "WAITING_HUMAN"),
      ...listByKind(ledger, "WAITING_HUMAN_FOREGROUND"),
    ],
    parked_awaiting_human: listByKind(ledger, "PARKED_AWAITING_HUMAN"),
    approved_pending_resume: listByKind(ledger, "APPROVED_PENDING_RESUME"),
    pending_wake_events: pending.map((p) => p.event),
  };
}
