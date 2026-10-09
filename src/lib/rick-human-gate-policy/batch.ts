/**
 * Same-kind gate batching helpers.
 * One Discord message lists the set; one Approve covers exactly that listed set.
 * Failed revalidation drops only that item (never silently include).
 */
import { createHash, randomBytes } from "node:crypto";
import type {
  GatedPolicyKind,
  HumanGateBatch,
  HumanGateBatchMember,
} from "./types";
import { policyKindFromRequestedAction } from "./policy";

export function newBatchId(): string {
  return `hgb_${randomBytes(16).toString("hex")}`;
}

export type BatchableGateLike = {
  gate_id: string;
  requested_action?: string | null;
  gate_type?: string | null;
  status?: string | null;
  discord_message_id?: string | null;
  pr_number?: number | null;
  branch?: string | null;
  bound_head?: string | null;
  bound_base_ref?: string | null;
  bound_base_sha?: string | null;
  bound_diff_sha256?: string | null;
  supervisor_review_id?: string | null;
  supervisor_verdict?: string | null;
  roadmap_item?: string | null;
  stage_id?: string | null;
  run_id?: string | null;
};

export function policyKindForGate(g: BatchableGateLike): GatedPolicyKind {
  return policyKindFromRequestedAction(g.requested_action, g.gate_type);
}

export function toBatchMember(g: BatchableGateLike): HumanGateBatchMember {
  return {
    gate_id: g.gate_id,
    pr_number: g.pr_number ?? null,
    branch: g.branch ?? null,
    bound_head: g.bound_head ?? null,
    bound_base_ref: g.bound_base_ref ?? null,
    bound_base_sha: g.bound_base_sha ?? null,
    bound_diff_sha256: g.bound_diff_sha256 ?? null,
    supervisor_review_id: g.supervisor_review_id ?? null,
    supervisor_verdict: g.supervisor_verdict ?? null,
    roadmap_item: g.roadmap_item ?? null,
    stage_id: g.stage_id ?? null,
    run_id: g.run_id ?? null,
  };
}

/**
 * Group pending, unposted gates by policy kind. Only same-kind sets batch.
 */
export function groupSameKindForBatch(
  gates: BatchableGateLike[],
): Map<GatedPolicyKind, BatchableGateLike[]> {
  const map = new Map<GatedPolicyKind, BatchableGateLike[]>();
  for (const g of gates) {
    if (g.status && g.status !== "PENDING") continue;
    if (g.discord_message_id) continue;
    const kind = policyKindForGate(g);
    const list = map.get(kind) || [];
    list.push(g);
    map.set(kind, list);
  }
  return map;
}

export function buildHumanGateBatch(opts: {
  policyKind: GatedPolicyKind;
  gates: BatchableGateLike[];
  status?: HumanGateBatch["status"];
  now?: Date;
}): HumanGateBatch {
  const members = opts.gates.map(toBatchMember);
  const ids = members.map((m) => m.gate_id);
  return {
    schemaVersion: 1,
    kind: "rick_human_gate_batch_v1",
    batch_id: newBatchId(),
    policy_kind: opts.policyKind,
    member_gate_ids: ids,
    members,
    created_at: (opts.now || new Date()).toISOString(),
    status: opts.status || "READY_TO_POST",
    discord_message_id: null,
    posted_at: null,
    approved_by: null,
    approved_at: null,
    dropped_gate_ids: [],
    drop_reasons: {},
  };
}

/**
 * Apply revalidation outcomes: drop failures from the approved set.
 * Never silently include a failed item.
 */
export function applyBatchRevalidationDrops(
  batch: HumanGateBatch,
  outcomes: Array<{ gate_id: string; ok: boolean; reason?: string }>,
): {
  batch: HumanGateBatch;
  approvedGateIds: string[];
  droppedGateIds: string[];
} {
  const byId = new Map(outcomes.map((o) => [o.gate_id, o]));
  const approvedGateIds: string[] = [];
  const droppedGateIds: string[] = [];
  const drop_reasons: Record<string, string> = { ...batch.drop_reasons };

  for (const id of batch.member_gate_ids) {
    const o = byId.get(id);
    if (!o) {
      // Missing outcome ⇒ fail closed (drop)
      droppedGateIds.push(id);
      drop_reasons[id] = "REVALIDATE_OUTCOME_MISSING";
      continue;
    }
    if (o.ok) {
      approvedGateIds.push(id);
    } else {
      droppedGateIds.push(id);
      drop_reasons[id] = o.reason || "REVALIDATE_FAILED";
    }
  }

  // Forbid silent inclusion of ids not listed on the batch
  for (const o of outcomes) {
    if (!batch.member_gate_ids.includes(o.gate_id) && o.ok) {
      droppedGateIds.push(o.gate_id);
      drop_reasons[o.gate_id] = "NOT_IN_LISTED_BATCH_SET";
      const idx = approvedGateIds.indexOf(o.gate_id);
      if (idx >= 0) approvedGateIds.splice(idx, 1);
    }
  }

  const status: HumanGateBatch["status"] =
    droppedGateIds.length === 0
      ? "APPROVED"
      : approvedGateIds.length === 0
        ? "DENIED"
        : "PARTIAL";

  return {
    batch: {
      ...batch,
      status,
      dropped_gate_ids: [
        ...new Set([...batch.dropped_gate_ids, ...droppedGateIds]),
      ],
      drop_reasons,
      approved_at: new Date().toISOString(),
    },
    approvedGateIds,
    droppedGateIds,
  };
}

/** Discord message body for a same-kind batch. */
export function buildBatchGateMessageContent(batch: HumanGateBatch): string {
  const lines: string[] = [
    "**RICK HUMAN GATE BATCH**",
    "",
    `Policy kind: \`${batch.policy_kind}\``,
    `batch_id=\`${batch.batch_id}\``,
    `Items: ${batch.members.length} (one Approve covers exactly this listed set)`,
    "",
  ];
  for (let i = 0; i < batch.members.length; i++) {
    const m = batch.members[i];
    lines.push(`### ${i + 1}. gate_id=\`${m.gate_id}\``);
    lines.push(`PR: ${m.pr_number ?? "n/a"} · Branch: ${m.branch || "n/a"}`);
    lines.push(`HEAD: \`${(m.bound_head || "").slice(0, 12)}\``);
    lines.push(`BASE: \`${m.bound_base_ref || "main"}\` @ \`${(m.bound_base_sha || "").slice(0, 12)}\``);
    lines.push(
      `COMPLETE: \`${(m.bound_diff_sha256 || "").slice(0, 16)}…\``,
    );
    lines.push(
      `Supervisor: ${m.supervisor_verdict || "n/a"} (${m.supervisor_review_id || "n/a"})`,
    );
    lines.push("");
  }
  lines.push(
    "APPROVE authorizes only the exact binds listed above after fresh revalidation.",
  );
  lines.push(
    "If any item fails revalidation, only that item is dropped and re-gated — never silently included.",
  );
  lines.push("DETAILS never authorizes. DENY blocks the whole listed set.");
  return lines.join("\n");
}

export function batchContentSha256(batch: HumanGateBatch): string {
  return createHash("sha256")
    .update(buildBatchGateMessageContent(batch), "utf8")
    .digest("hex");
}
