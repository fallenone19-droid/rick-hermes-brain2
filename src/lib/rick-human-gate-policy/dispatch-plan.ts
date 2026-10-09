/**
 * Same-kind dispatch planning + batch Discord custom_id helpers.
 */
import {
  buildHumanGateBatch,
  groupSameKindForBatch,
  buildBatchGateMessageContent,
  type BatchableGateLike,
} from "./batch";
import { mayPostGateNow } from "./quiet-hours";
import type { GatedPolicyKind, HumanGateBatch } from "./types";

export type SameKindDispatchPlan =
  | {
      action: "QUEUE_QUIET_HOURS";
      reason: "QUIET_HOURS_QUEUE";
      gates: BatchableGateLike[];
    }
  | {
      action: "DISPATCH_SINGLE";
      reason: "ONE_READY";
      gate: BatchableGateLike;
      policy_kind: GatedPolicyKind;
    }
  | {
      action: "DISPATCH_BATCH";
      reason: "SAME_KIND_BATCH";
      batch: HumanGateBatch;
      messageContent: string;
      policy_kind: GatedPolicyKind;
    }
  | {
      action: "SKIP";
      reason: "NO_PENDING_READY";
    };

/**
 * Plan Discord dispatch for pending unposted gates.
 * Quiet hours → queue (caller enqueues). Outside → single or same-kind batch.
 */
export function planSameKindDispatch(
  gates: BatchableGateLike[],
  now: Date = new Date(),
): SameKindDispatchPlan {
  const post = mayPostGateNow(now);
  const pending = gates.filter(
    (g) => (!g.status || g.status === "PENDING") && !g.discord_message_id,
  );
  if (pending.length === 0) {
    return { action: "SKIP", reason: "NO_PENDING_READY" };
  }
  if (!post.allow) {
    return {
      action: "QUEUE_QUIET_HOURS",
      reason: "QUIET_HOURS_QUEUE",
      gates: pending,
    };
  }
  const groups = groupSameKindForBatch(pending);
  // Prefer the largest same-kind group (stable: first kind with max size, insertion order)
  let bestKind: GatedPolicyKind | null = null;
  let best: BatchableGateLike[] = [];
  for (const [kind, list] of groups) {
    if (list.length > best.length) {
      bestKind = kind;
      best = list;
    }
  }
  if (!bestKind || best.length === 0) {
    return { action: "SKIP", reason: "NO_PENDING_READY" };
  }
  if (best.length === 1) {
    return {
      action: "DISPATCH_SINGLE",
      reason: "ONE_READY",
      gate: best[0],
      policy_kind: bestKind,
    };
  }
  const batch = buildHumanGateBatch({
    policyKind: bestKind,
    gates: best,
    status: "READY_TO_POST",
    now,
  });
  return {
    action: "DISPATCH_BATCH",
    reason: "SAME_KIND_BATCH",
    batch,
    messageContent: buildBatchGateMessageContent(batch),
    policy_kind: bestKind,
  };
}

/** Encode custom_id for batch buttons: rick_hgb:<batch_id>:<ACTION> */
export function encodeBatchCustomId(
  batchId: string,
  action: "APPROVE" | "DENY" | "DETAILS",
): string {
  const id = `rick_hgb:${batchId}:${action}`;
  if (id.length > 100) throw new Error("BATCH_CUSTOM_ID_TOO_LONG");
  return id;
}

export function decodeBatchCustomId(
  customId: string,
): { batch_id: string; interaction: "APPROVE" | "DENY" | "DETAILS" | "ALLOW" } | null {
  const m = /^rick_hgb:(hgb_[a-f0-9]+):(APPROVE|ALLOW|DENY|DETAILS)$/i.exec(
    String(customId || "").trim(),
  );
  if (!m) return null;
  const raw = m[2].toUpperCase();
  const interaction =
    raw === "ALLOW" ? ("ALLOW" as const) : (raw as "APPROVE" | "DENY" | "DETAILS");
  return { batch_id: m[1], interaction };
}

export function buildBatchGateComponents(batchId: string): unknown[] {
  return [
    {
      type: 1,
      components: [
        {
          type: 2,
          style: 3,
          label: "APPROVE",
          custom_id: encodeBatchCustomId(batchId, "APPROVE"),
        },
        {
          type: 2,
          style: 4,
          label: "DENY",
          custom_id: encodeBatchCustomId(batchId, "DENY"),
        },
        {
          type: 2,
          style: 2,
          label: "DETAILS",
          custom_id: encodeBatchCustomId(batchId, "DETAILS"),
        },
      ],
    },
  ];
}
