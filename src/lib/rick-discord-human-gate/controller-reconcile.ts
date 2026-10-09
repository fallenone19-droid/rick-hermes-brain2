/**
 * Bounded reconciliation for stale AUTONOMOUS_CONTROLLER.json.
 * Does NOT invent resume from handoff Markdown.
 * Evidence-driven: waiting ledger, wake inbox, roadmap position, gate files.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { writeAtomicJson } from "@/lib/rick-dev-orchestrator/atomic";
import { DEV_ROOT } from "@/lib/rick-dev-orchestrator/persistence";
import {
  resolveControllerStatePath,
  loadControllerState,
  saveControllerState,
  type ControllerPersistedState,
} from "@/lib/rick-development-supervisor/continuous-controller";
import { snapshotHumanGateScheduler } from "./park-continue-scheduler";
import { parkExpiredForegroundWaits } from "./waiting-tasks";
import { enforceHumanGatePolicy } from "@/lib/rick-human-gate-policy";

export type ReconcileEvidence = {
  waiting_task_count: number;
  parked_count: number;
  approved_resume_count: number;
  foreground_count: number;
  pending_wake_count: number;
  roadmap_position_path: string;
  roadmap_position_present: boolean;
  prior_phase: string;
  prior_updated_at: string;
};

export type ReconcileResult = {
  ok: boolean;
  changed: boolean;
  before: ControllerPersistedState;
  after: ControllerPersistedState;
  evidence: ReconcileEvidence;
  reason: string;
  /** Never true from handoff alone. */
  controller_resumed_proven: boolean;
  handoff_cannot_authorize_resume: true;
};

/**
 * Reconcile durable controller with parking/wake reality.
 * - If global WAITING_HUMAN but only task-local parks/waits exist → move to SELECT_NEXT
 *   (controller can continue eligible work) while preserving interruption detail.
 * - Does not clear STOPPED_BLOCK / STOPPED_ESCALATE / ROADMAP_EXHAUSTED without evidence.
 * - Never reads Markdown handoff as authority.
 */
export async function reconcileAutonomousControllerState(opts?: {
  now?: Date;
}): Promise<ReconcileResult> {
  // Alone + logged (policy SSOT): controller reconcile / recovery work.
  // Best-effort — activity log must never block reconcile.
  try {
    await enforceHumanGatePolicy({
      actionKind: "SYNC_RECOVERY_RERUN",
      summary: "Controller reconcile / park-continue recovery tick",
      textBlob: "park-continue error recovery re-run stuck jobs",
    });
  } catch {
    /* ignore */
  }
  await parkExpiredForegroundWaits({ now: opts?.now });
  const snap = await snapshotHumanGateScheduler();
  const before = await loadControllerState();

  const roadmapPath = path.join(DEV_ROOT, "ROADMAP_POSITION.json");
  let roadmapPresent = false;
  try {
    await fs.access(roadmapPath);
    roadmapPresent = true;
  } catch {
    roadmapPresent = false;
  }

  const evidence: ReconcileEvidence = {
    waiting_task_count: snap.ledger.tasks.length,
    parked_count: snap.parked_awaiting_human.length,
    approved_resume_count: snap.approved_pending_resume.length,
    foreground_count: snap.waiting_human_foreground.length,
    pending_wake_count: snap.pending_wake_events.length,
    roadmap_position_path: roadmapPath,
    roadmap_position_present: roadmapPresent,
    prior_phase: before.phase,
    prior_updated_at: before.updatedAt,
  };

  const after: ControllerPersistedState = {
    ...before,
  };

  let changed = false;
  let reason = "NO_CHANGE";
  let controller_resumed_proven = false;

  // Stale global WAITING_HUMAN with task-local human-gate ledger → demote to
  // SELECT_NEXT so park/continue can run. Preserve interruption as audit trail.
  if (before.phase === "WAITING_HUMAN") {
    const hasTaskLocal =
      evidence.parked_count +
        evidence.foreground_count +
        evidence.approved_resume_count >
      0;
    const staleGlobalOnly =
      !hasTaskLocal &&
      evidence.waiting_task_count === 0 &&
      // Very old interruption with null active work — allow SELECT_NEXT recovery
      before.activeStageId == null &&
      before.activeRunId == null;

    if (hasTaskLocal || staleGlobalOnly) {
      after.phase = "SELECT_NEXT";
      after.knownLimitations = [
        ...new Set([
          ...(after.knownLimitations || []),
          "ENUM:RECONCILED_FROM_GLOBAL_WAITING_HUMAN_TO_TASK_LOCAL",
          "ENUM:HANDOFF_NOT_AUTHORITY",
        ]),
      ];
      changed = true;
      reason = hasTaskLocal
        ? "DEMOTED_GLOBAL_WAITING_HUMAN_TASK_LOCAL_ACTIVE"
        : "DEMOTED_STALE_GLOBAL_WAITING_HUMAN_NO_ACTIVE_WORK";
      controller_resumed_proven = true;
    }
  }

  if (evidence.approved_resume_count > 0 && after.phase === "SELECT_NEXT") {
    reason = `${reason}|APPROVED_PENDING_RESUME_VISIBLE`;
  }

  if (changed) {
    await saveControllerState(after);
  }

  // Write reconcile receipt (machine evidence, not handoff)
  const receiptDir = path.join(DEV_ROOT, "controller-reconcile-receipts");
  await fs.mkdir(receiptDir, { recursive: true });
  const receiptId = `cr_${Date.now().toString(36)}`;
  await writeAtomicJson(path.join(receiptDir, `${receiptId}.json`), {
    schemaVersion: 1,
    kind: "controller_reconcile_receipt_v1",
    receipt_id: receiptId,
    CONTROLLER_STATE_PATH: resolveControllerStatePath(),
    before_phase: before.phase,
    after_phase: after.phase,
    changed,
    reason,
    controller_resumed_proven,
    handoff_cannot_authorize_resume: true,
    evidence,
    created_at: new Date().toISOString(),
  });

  return {
    ok: true,
    changed,
    before,
    after: changed ? await loadControllerState() : before,
    evidence,
    reason,
    controller_resumed_proven,
    handoff_cannot_authorize_resume: true,
  };
}
