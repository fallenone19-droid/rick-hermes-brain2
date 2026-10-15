/**
 * A merge is allowed only when Michael approved the gate.
 * If main moved and the change is the same, that approval is carried onto the
 * successor. "Same" means the same `git patch-id --stable` when both sides have
 * one (a trivial rebase keeps it), else the same bound diff hash.
 * Any real change waits for a new approval.
 */

export const BASE_MOVED_STALE_REASON = "GATE_SUPERSEDED_BASE_NOT_ORIGIN_MAIN";
const BASE_MOVE_REASONS = new Set([
  BASE_MOVED_STALE_REASON,
  "STALE_BASE_ADVANCED",
]);

export type CarryGate = {
  gate_id: string;
  status: string;
  approved_by: string | null;
  stale_reason?: string | null;
  bound_diff_sha256: string | null;
  bound_base_sha: string | null;
  bound_head?: string | null;
  bound_patch_id?: string | null;
  consumed_at?: string | null;
  pr_number?: number | null;
  created_at?: string | null;
  /** The card's risk colour on that gate. A carried approval never covers a higher colour. */
  risk_color?: string | null;
};

const RISK_RANK: Record<string, number> = { GREEN: 1, AMBER: 2, RED: 3 };
const riskRank = (value: string | null | undefined): number => RISK_RANK[String(value || "").toUpperCase()] || 0;

export type CarryDecision =
  | {
      carry: true;
      approved_by: "michael";
      approval_carried_from: string;
      bound_diff_sha256: string;
      bound_base_sha: string;
    }
  | { carry: false; reason: "DIFF_CHANGED" | "PATCH_ID_CHANGED" | "NOT_MICHAEL" | "NOT_BASE_MOVE" | "RISK_RAISED" };

export function mergeAuthorizedByMichael(gate: {
  status?: string | null;
  approved_by?: string | null;
} | null): { ok: true } | { ok: false; reason: string } {
  if (!gate) return { ok: false, reason: "MERGE_REFUSED_NO_GATE" };
  if (gate.status !== "APPROVED") return { ok: false, reason: "MERGE_REFUSED_GATE_NOT_APPROVED" };
  if ((gate.approved_by || "").trim().toLowerCase() !== "michael") {
    return { ok: false, reason: "MERGE_REFUSED_APPROVED_BY" };
  }
  return { ok: true };
}

export function carryApprovalAfterBaseMove(opts: {
  previous: CarryGate | null;
  nextDiffSha256: string;
  nextBaseSha: string;
  /** `git patch-id --stable` of the new change. */
  nextPatchId?: string | null;
  /** Patch-id of the approved change when the old gate has none stored. */
  previousPatchId?: string | null;
  /** The new gate's risk colour. A higher colour than the approved one needs a fresh approval. */
  nextRisk?: string | null;
}): CarryDecision {
  const previous = opts.previous;
  if (!previous) return { carry: false, reason: "NOT_MICHAEL" };
  if ((previous.approved_by || "").trim().toLowerCase() !== "michael") {
    return { carry: false, reason: "NOT_MICHAEL" };
  }
  if (previous.consumed_at) return { carry: false, reason: "NOT_BASE_MOVE" };
  const nextDiff = opts.nextDiffSha256.toLowerCase();
  const oldPatch = (previous.bound_patch_id || opts.previousPatchId || "").toLowerCase();
  const nextPatch = (opts.nextPatchId || "").toLowerCase();
  if (oldPatch && nextPatch) {
    if (oldPatch !== nextPatch) return { carry: false, reason: "PATCH_ID_CHANGED" };
  } else {
    const oldDiff = (previous.bound_diff_sha256 || "").toLowerCase();
    if (!oldDiff || oldDiff !== nextDiff) return { carry: false, reason: "DIFF_CHANGED" };
  }
  // Same change, but the card now reads riskier than what Michael approved: he approves again.
  if (riskRank(opts.nextRisk) > riskRank(previous.risk_color) && riskRank(previous.risk_color) > 0) {
    return { carry: false, reason: "RISK_RAISED" };
  }
  const oldBase = (previous.bound_base_sha || "").toLowerCase();
  const nextBase = opts.nextBaseSha.toLowerCase();
  if (!oldBase || !nextBase || oldBase === nextBase) return { carry: false, reason: "NOT_BASE_MOVE" };
  const baseMove =
    previous.status === "APPROVED" ||
    (previous.status === "STALE" && BASE_MOVE_REASONS.has(previous.stale_reason || ""));
  if (!baseMove) return { carry: false, reason: "NOT_BASE_MOVE" };
  return {
    carry: true,
    approved_by: "michael",
    approval_carried_from: previous.gate_id,
    bound_diff_sha256: nextDiff,
    bound_base_sha: nextBase,
  };
}

/** Newest Michael approval for this PR that a base move could carry. */
export function selectCarrySource(gates: CarryGate[], prNumber: number | null): CarryGate | null {
  if (prNumber == null) return null;
  const rows = gates.filter((gate) => gate.pr_number === prNumber && !gate.consumed_at);
  rows.sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));
  return rows[0] || null;
}
