/**
 * Startup reconcile recovery for APPROVED gates that lack a pending wake.
 * Wake is notification-only; durable APPROVED gate remains authority.
 * Does NOT remint. Does NOT re-approve. Does NOT manually merge.
 */
import { listApprovedUnconsumedGates } from "./gate-store";
import {
  enqueueControllerWake,
  listPendingWakeEvents,
} from "./wake-inbox";
import type { DiscordHumanGate } from "./types";

export type OfflineApprovedRecoveryResult = {
  ok: true;
  scanned: number;
  enqueued: string[];
  already_pending: string[];
  skipped: Array<{ gate_id: string; reason: string }>;
  gate_sources: Array<{ gate_id: string; path: string; sourceDir: string }>;
};

/**
 * For each APPROVED+unconsumed gate with no pending HUMAN_GATE_APPROVED wake,
 * enqueue a recovery wake so park-continue can create APPROVED_PENDING_RESUME.
 */
export async function enqueueOfflineApprovedRecoveries(): Promise<OfflineApprovedRecoveryResult> {
  const approved = await listApprovedUnconsumedGates();
  const pending = await listPendingWakeEvents();
  const pendingApprovedGateIds = new Set(
    pending
      .filter((p) => p.event.wake_reason === "HUMAN_GATE_APPROVED" && p.event.gate_id)
      .map((p) => p.event.gate_id as string),
  );

  const enqueued: string[] = [];
  const already_pending: string[] = [];
  const skipped: Array<{ gate_id: string; reason: string }> = [];
  const gate_sources: Array<{ gate_id: string; path: string; sourceDir: string }> =
    [];

  for (const row of approved) {
    const g = row.gate;
    gate_sources.push({
      gate_id: g.gate_id,
      path: row.path,
      sourceDir: row.sourceDir,
    });
    if (g.requested_action !== "MERGE_APPROVED_PR") {
      skipped.push({
        gate_id: g.gate_id,
        reason: "REQUESTED_ACTION_NOT_MERGE",
      });
      continue;
    }
    if (pendingApprovedGateIds.has(g.gate_id)) {
      already_pending.push(g.gate_id);
      continue;
    }
    const r = await enqueueControllerWake({
      wake_reason: "HUMAN_GATE_APPROVED",
      gate_id: g.gate_id,
      task_id: g.task_id || `resume_${g.gate_id}`,
      source: "offline_approved_startup_reconcile",
    });
    if (r.ok) {
      enqueued.push(g.gate_id);
      pendingApprovedGateIds.add(g.gate_id);
    } else {
      skipped.push({ gate_id: g.gate_id, reason: r.reason || "ENQUEUE_FAILED" });
    }
  }

  return {
    ok: true,
    scanned: approved.length,
    enqueued,
    already_pending,
    skipped,
    gate_sources,
  };
}

export type OfflineApprovedGateRow = {
  gate: DiscordHumanGate;
  path: string;
  sourceDir: string;
};
