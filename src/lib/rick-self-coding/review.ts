/**
 * Independent review gate — uses existing OpenAI review bridge.
 * This module never self-approves and never bypasses the reviewer.
 */
import { SELF_CODING_SAFETY, type IndependentReviewGate } from "./types";

export function independentReviewGate(opts: {
  stageId: string;
  okSoFar: boolean;
}): IndependentReviewGate {
  void opts.stageId;
  if (SELF_CODING_SAFETY.reviewerBypass) {
    return {
      required: true,
      bypassAttempted: false,
      provider: "existing-openai-review",
      status: "BLOCKED",
      detail: "reviewer bypass is forbidden",
    };
  }
  return {
    required: true,
    bypassAttempted: false,
    provider: "existing-openai-review",
    status: opts.okSoFar ? "DEFERRED_TO_ORCHESTRATOR" : "REQUIRED",
    detail:
      "Independent live OpenAI review remains owned by rick-dev-review / orchestrator wake. Self-coding engine cannot approve itself.",
  };
}
