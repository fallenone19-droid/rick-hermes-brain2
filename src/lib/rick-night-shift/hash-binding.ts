/**
 * Night Shift OpenAI hash-binding hardening (Phase 5).
 * Rejects stale approvals, hash mismatches, and post-review source mutation.
 * Does not alter authority policy.
 */
import { createHash } from "node:crypto";

export type HashBindingInput = {
  reviewedDiffHash: string | null | undefined;
  finalDiffHash: string | null | undefined;
  currentPrDiffHash: string | null | undefined;
  openaiDecision: string | null | undefined;
  sourceChangedAfterReview?: boolean;
  priorApprovedHash?: string | null;
};

export type HashBindingVerdict = {
  ok: boolean;
  HASH_MATCH: "PASS" | "FAIL";
  reason: string;
  allowMerge: boolean;
  requireReReview: boolean;
};

export function evaluateHashBinding(input: HashBindingInput): HashBindingVerdict {
  const reviewed = input.reviewedDiffHash || "";
  const final = input.finalDiffHash || "";
  const current = input.currentPrDiffHash || "";

  if (!reviewed || !final || !current) {
    return {
      ok: false,
      HASH_MATCH: "FAIL",
      reason: "missing_hash",
      allowMerge: false,
      requireReReview: true,
    };
  }

  if (input.openaiDecision !== "APPROVE") {
    return {
      ok: false,
      HASH_MATCH: reviewed === final && final === current ? "PASS" : "FAIL",
      reason: `decision_not_approve:${input.openaiDecision || "none"}`,
      allowMerge: false,
      requireReReview: input.openaiDecision === "REVISE",
    };
  }

  if (reviewed !== final || final !== current) {
    return {
      ok: false,
      HASH_MATCH: "FAIL",
      reason: "hash_mismatch",
      allowMerge: false,
      requireReReview: true,
    };
  }

  if (input.sourceChangedAfterReview === true) {
    return {
      ok: false,
      HASH_MATCH: "FAIL",
      reason: "source_changed_after_review",
      allowMerge: false,
      requireReReview: true,
    };
  }

  if (
    input.priorApprovedHash &&
    input.priorApprovedHash !== reviewed &&
    input.openaiDecision === "APPROVE"
  ) {
    // Stale approval for a different hash must not authorize this tip
    return {
      ok: false,
      HASH_MATCH: "FAIL",
      reason: "stale_approval_rejected",
      allowMerge: false,
      requireReReview: true,
    };
  }

  return {
    ok: true,
    HASH_MATCH: "PASS",
    reason: "hash_match",
    allowMerge: true,
    requireReReview: false,
  };
}

/**
 * Detect post-review source mutation by comparing tip hash to reviewed hash.
 */
export function detectSourceChangedAfterReview(opts: {
  reviewedDiffHash: string;
  currentTipDiffHash: string;
}): { changed: boolean; reason: string } {
  if (!opts.reviewedDiffHash || !opts.currentTipDiffHash) {
    return { changed: true, reason: "missing_hash_for_comparison" };
  }
  if (opts.reviewedDiffHash !== opts.currentTipDiffHash) {
    return { changed: true, reason: "tip_diff_ne_reviewed" };
  }
  return { changed: false, reason: "unchanged" };
}

export type ReviseLoopState = {
  cycle: number;
  maxCycles: number;
  lastDecision: string | null;
  lastReviewedHash: string | null;
};

export function advanceReviseLoop(
  state: ReviseLoopState,
  decision: string,
  reviewedHash: string,
): {
  state: ReviseLoopState;
  action: "CONTINUE_REPAIR" | "RE_REVIEW" | "ESCALATE_BUDGET" | "APPROVE_GATE";
} {
  if (decision === "APPROVE") {
    return {
      state: { ...state, lastDecision: decision, lastReviewedHash: reviewedHash },
      action: "APPROVE_GATE",
    };
  }
  if (decision === "REVISE") {
    const cycle = state.cycle + 1;
    const next = {
      ...state,
      cycle,
      lastDecision: decision,
      lastReviewedHash: reviewedHash,
    };
    if (cycle > state.maxCycles) {
      return { state: next, action: "ESCALATE_BUDGET" };
    }
    return { state: next, action: "CONTINUE_REPAIR" };
  }
  return {
    state: { ...state, lastDecision: decision, lastReviewedHash: reviewedHash },
    action: "ESCALATE_BUDGET",
  };
}

export function hashBindingDigest(parts: string[]): string {
  return createHash("sha256").update(parts.join("|")).digest("hex");
}

/** Stable receipt digest for a binding verdict (provenance / audits). */
export function bindingVerdictReceiptDigest(
  input: HashBindingInput,
  verdict: HashBindingVerdict,
): string {
  return hashBindingDigest([
    input.reviewedDiffHash || "",
    input.finalDiffHash || "",
    input.currentPrDiffHash || "",
    input.openaiDecision || "",
    verdict.reason,
    verdict.HASH_MATCH,
    verdict.allowMerge ? "1" : "0",
  ]);
}
