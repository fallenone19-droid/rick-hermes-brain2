/**
 * External PASS authority — Rick cannot self-certify.
 */
import type {
  ExternalPassVerdict,
  SupervisorDecision,
  SupervisorReviewPacket,
  SupervisorReviewResult,
} from "./types";

export function evaluateExternalPass(opts: {
  packet: SupervisorReviewPacket;
  review: SupervisorReviewResult | null;
  currentDiffHash: string;
}): ExternalPassVerdict {
  const reasons: string[] = [];
  const review = opts.review;
  if (!review) {
    return {
      ok: false,
      externalStatus: "NOT_PASS",
      reasons: ["No supervisor review"],
      reviewedDiffHash: null,
      currentDiffHash: opts.currentDiffHash,
      supervisorDecision: null,
    };
  }

  if (review.decision !== "APPROVE") {
    reasons.push(`Supervisor decision is ${review.decision}, not APPROVE`);
  }
  if (!opts.packet.deterministicValidationPass) {
    reasons.push("Deterministic validation not PASS");
  }
  if (
    !opts.packet.scopeVerificationPass ||
    !opts.packet.scopeVerification.ok
  ) {
    reasons.push("Scope verification not PASS");
  }
  if (!opts.packet.requiredRegressionsPass) {
    reasons.push("Required regressions not PASS");
  }
  if (review.reviewedDiffHash !== opts.packet.diffHash) {
    reasons.push("Reviewed diff hash does not match packet diff hash");
  }
  if (opts.currentDiffHash !== review.reviewedDiffHash) {
    reasons.push("Source changed after APPROVE — review invalidated");
  }

  const ok = reasons.length === 0;
  return {
    ok,
    externalStatus: ok
      ? "PASS"
      : review.decision === "BLOCK"
        ? "BLOCKED"
        : "NOT_PASS",
    reasons: ok ? ["All external PASS gates satisfied"] : reasons,
    reviewedDiffHash: review.reviewedDiffHash,
    currentDiffHash: opts.currentDiffHash,
    supervisorDecision: review.decision as SupervisorDecision,
  };
}
