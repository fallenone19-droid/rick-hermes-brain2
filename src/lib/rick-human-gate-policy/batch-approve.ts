/**
 * Batch Approve: one Discord Approve covers exactly the listed set.
 * Revalidate each member; drop failures only (never silently include).
 */
import {
  applyBatchRevalidationDrops,
  type BatchableGateLike,
} from "./batch";
import { loadHumanGateBatch, saveHumanGateBatch } from "./queue";
import type { HumanGateBatch } from "./types";

export type BatchMemberRevalidateFn = (
  member: BatchableGateLike,
) => Promise<{ ok: boolean; reason?: string }>;

export type BatchApproveResult = {
  ok: boolean;
  batch: HumanGateBatch;
  approvedGateIds: string[];
  droppedGateIds: string[];
  reason: string;
};

/**
 * Apply Approve to a durable batch after per-member revalidation.
 * Does NOT merge. Caller applies Discord decision per approved gate_id.
 */
export async function approveHumanGateBatch(opts: {
  batch_id: string;
  actor: string;
  revalidate: BatchMemberRevalidateFn;
}): Promise<BatchApproveResult> {
  const batch = await loadHumanGateBatch(opts.batch_id);
  if (!batch) {
    return {
      ok: false,
      batch: {
        schemaVersion: 1,
        kind: "rick_human_gate_batch_v1",
        batch_id: opts.batch_id,
        policy_kind: "UNKNOWN_FAIL_CLOSED",
        member_gate_ids: [],
        members: [],
        created_at: new Date().toISOString(),
        status: "CANCELLED",
        discord_message_id: null,
        posted_at: null,
        approved_by: null,
        approved_at: null,
        dropped_gate_ids: [],
        drop_reasons: {},
      },
      approvedGateIds: [],
      droppedGateIds: [],
      reason: "BATCH_NOT_FOUND",
    };
  }

  const outcomes = await Promise.all(
    batch.members.map(async (m) => {
      const r = await opts.revalidate(m);
      return { gate_id: m.gate_id, ok: r.ok, reason: r.reason };
    }),
  );

  const applied = applyBatchRevalidationDrops(batch, outcomes);
  const updated: HumanGateBatch = {
    ...applied.batch,
    approved_by: opts.actor,
    approved_at: new Date().toISOString(),
  };
  await saveHumanGateBatch(updated);

  return {
    ok: applied.approvedGateIds.length > 0,
    batch: updated,
    approvedGateIds: applied.approvedGateIds,
    droppedGateIds: applied.droppedGateIds,
    reason:
      applied.approvedGateIds.length === 0
        ? "ALL_MEMBERS_FAILED_REVALIDATE"
        : applied.droppedGateIds.length > 0
          ? "PARTIAL_APPROVE_DROPS_FAILED"
          : "BATCH_APPROVE_ALL_PASS",
  };
}
