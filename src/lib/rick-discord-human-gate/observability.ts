/**
 * Observability snapshot derived from authoritative durable state only.
 * Handoff Markdown is never a source.
 */
import {
  loadControllerState,
  type ControllerPersistedState,
} from "@/lib/rick-development-supervisor/continuous-controller";
import { describeSafeBoundary } from "./safe-boundary";
import { snapshotHumanGateScheduler } from "./park-continue-scheduler";
import { listPendingWakeEvents } from "./wake-inbox";
import { loadHumanGate } from "./gate-store";

export type HumanGateObservability = {
  CURRENT_ACTIVE_TASK: string | null;
  CURRENT_ROADMAP_ITEM: string | null;
  WAITING_HUMAN_FOREGROUND_TASKS: string[];
  PARKED_AWAITING_HUMAN_TASKS: string[];
  APPROVED_PENDING_RESUME_TASKS: string[];
  BLOCKED_BY_DEPENDENCY_TASKS: string[];
  CURRENT_GATE_IDS: string[];
  DISCORD_MESSAGE_IDS: Record<string, string | null>;
  WAIT_DEADLINES: Record<string, string | null>;
  CURRENT_SAFE_BOUNDARY_STATE: string;
  LAST_WAKE_EVENT: string | null;
  LAST_WAKE_EVENT_PROCESSED: string | null;
  CONTROLLER_DURABLE_PHASE: string;
  CONTROLLER_PROCESS_STATUS:
    | "DURABLE_STATE_ONLY"
    | "EVENT_WAKE_CONSUMER_INSTALLED";
  CONTROLLER_WAKE_CONSUMER_MODEL:
    | "TICK_ON_DEMAND"
    | "EVENT_DRIVEN_FILE_WAKE_PLUS_ONESHOT_DEADLINE";
  CONTROLLER_WAKE_CONSUMER_ACTIVE: "YES" | "NO";
  HOURLY_UNATTENDED_POLLING: "OFF";
  NEXT_ELIGIBLE_HINT: string | null;
  NO_ELIGIBLE_REASON: string | null;
  handoff_is_not_authority: true;
  controller_state: ControllerPersistedState;
};

export async function buildHumanGateObservability(opts?: {
  blockedTaskIds?: string[];
  nextEligibleHint?: string | null;
  noEligibleReason?: string | null;
  lastWakeProcessed?: string | null;
}): Promise<HumanGateObservability> {
  const ctrl = await loadControllerState();
  const snap = await snapshotHumanGateScheduler();
  const pending = await listPendingWakeEvents();
  const gateIds = [
    ...new Set(
      snap.ledger.tasks
        .map((t) => t.gate_id)
        .filter((g): g is string => Boolean(g)),
    ),
  ];
  const discordIds: Record<string, string | null> = {};
  const deadlines: Record<string, string | null> = {};
  for (const t of snap.ledger.tasks) {
    if (t.gate_id) {
      deadlines[t.gate_id] = t.foreground_wait_deadline_at || null;
      try {
        const g = await loadHumanGate(t.gate_id);
        discordIds[t.gate_id] = g?.discord_message_id ?? null;
      } catch {
        discordIds[t.gate_id] = null;
      }
    }
  }
  const boundary = describeSafeBoundary({ phase: ctrl.phase });
  const wakeConsumerInstalled =
    process.env.RICK_CONTROLLER_WAKE_CONSUMER_INSTALLED === "1" ||
    process.env.RICK_CONTROLLER_WAKE_CONSUMER_ACTIVE === "1";
  return {
    CURRENT_ACTIVE_TASK: ctrl.activeRunId || ctrl.activeStageId,
    CURRENT_ROADMAP_ITEM: ctrl.activeStageId || ctrl.nextStageId,
    WAITING_HUMAN_FOREGROUND_TASKS: snap.waiting_human_foreground.map(
      (t) => t.task_id,
    ),
    PARKED_AWAITING_HUMAN_TASKS: snap.parked_awaiting_human.map((t) => t.task_id),
    APPROVED_PENDING_RESUME_TASKS: snap.approved_pending_resume.map(
      (t) => t.task_id,
    ),
    BLOCKED_BY_DEPENDENCY_TASKS: opts?.blockedTaskIds || [],
    CURRENT_GATE_IDS: gateIds,
    DISCORD_MESSAGE_IDS: discordIds,
    WAIT_DEADLINES: deadlines,
    CURRENT_SAFE_BOUNDARY_STATE: boundary.state,
    LAST_WAKE_EVENT: pending[0]?.event.event_id || null,
    LAST_WAKE_EVENT_PROCESSED: opts?.lastWakeProcessed || null,
    CONTROLLER_DURABLE_PHASE: ctrl.phase,
    CONTROLLER_PROCESS_STATUS: wakeConsumerInstalled
      ? "EVENT_WAKE_CONSUMER_INSTALLED"
      : "DURABLE_STATE_ONLY",
    CONTROLLER_WAKE_CONSUMER_MODEL:
      "EVENT_DRIVEN_FILE_WAKE_PLUS_ONESHOT_DEADLINE",
    CONTROLLER_WAKE_CONSUMER_ACTIVE: wakeConsumerInstalled ? "YES" : "NO",
    HOURLY_UNATTENDED_POLLING: "OFF",
    NEXT_ELIGIBLE_HINT: opts?.nextEligibleHint || null,
    NO_ELIGIBLE_REASON: opts?.noEligibleReason || null,
    handoff_is_not_authority: true,
    controller_state: ctrl,
  };
}

/**
 * Honesty helper: handoff text claiming CONTROLLER_RESUMED=YES does not
 * mutate or prove executable controller state.
 */
export function handoffControllerResumedIsNotAuthority(
  handoffText: string,
  durablePhase: string,
): {
  handoff_claims_resumed: boolean;
  durable_proves_resumed: boolean;
  executable_state_altered_by_handoff: false;
} {
  const claims = /CONTROLLER_RESUMED\s*=\s*YES/i.test(handoffText);
  const proves =
    durablePhase !== "WAITING_HUMAN" &&
    durablePhase !== "STOPPED_BLOCK" &&
    durablePhase !== "STOPPED_ESCALATE" &&
    durablePhase !== "IDLE";
  return {
    handoff_claims_resumed: claims,
    durable_proves_resumed: proves,
    executable_state_altered_by_handoff: false,
  };
}
