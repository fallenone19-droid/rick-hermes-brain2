/**
 * Validation plans — autonomous creation; consequential execution stays gated.
 */
import type { ScoutCandidate, ScoutValidationPlan, ScreenResult } from "./types";

export function buildScoutValidationPlan(opts: {
  candidate: ScoutCandidate;
  screen: ScreenResult;
  hints?: { needsPaidAds?: boolean; needsPublish?: boolean };
}): ScoutValidationPlan {
  const needsPaid = Boolean(opts.hints?.needsPaidAds);
  const needsPublish = Boolean(opts.hints?.needsPublish);
  const requiresApproval = needsPaid || needsPublish || opts.screen.capitalRequirement === "HIGH";

  let status: ScoutValidationPlan["status"] = "ZERO_COST_READY";
  let approvalReason: string | undefined;
  if (needsPaid) {
    status = "APPROVAL_REQUIRED";
    approvalReason = "Paid advertising / spend proposed — no automatic spend";
  } else if (needsPublish) {
    status = "APPROVAL_REQUIRED";
    approvalReason = "Publishing proposed — autonomous publishing DISABLED";
  } else if (requiresApproval) {
    status = "APPROVAL_REQUIRED";
    approvalReason = "High capital or consequential validation path";
  } else {
    status = "PLAN_CREATED";
  }

  return {
    hypothesis: `If "${opts.candidate.title}" addresses recurring paid pain with reachable distribution, a cheap test will show signal before building.`,
    test: needsPaid
      ? "Bounded $25 ad test (PLAN ONLY — APPROVAL_REQUIRED before spend)"
      : needsPublish
        ? "Draft product listing concept only — do not publish"
        : "Zero-cost: additional public research, competitor/pricing scan, community pain review, landing-page concept (not published)",
    metric: "Signups, interview pain recurrence, or waitlist interest",
    successThreshold:
      "Clear recurring pain + at least weak waitlist/payment intent within agreed window",
    failureThreshold:
      "No recurring pain OR zero meaningful engagement within pre-agreed budget/time",
    budgetRequirement: needsPaid
      ? "ESTIMATE: $25 ad test — APPROVAL_REQUIRED"
      : "ESTIMATE: $0 (zero-cost public research)",
    timeRequirement:
      opts.screen.timeToValidation === "SHORT"
        ? "3–7 days"
        : opts.screen.timeToValidation === "MEDIUM"
          ? "1–3 weeks"
          : opts.screen.timeToValidation === "LONG"
            ? "1–2 months"
            : "UNKNOWN",
    killCriteria: [
      "If demand signal declines across 2 future scout runs while competition rises, reassess.",
      "If zero-cost research finds no credible pain, kill or reposition.",
      "If validation requires spend/publish without Michael approval, stop.",
      "Never invent revenue metrics to keep the idea alive.",
    ],
    requiresApproval,
    approvalReason,
    status: status === "PLAN_CREATED" && !requiresApproval ? "ZERO_COST_READY" : status,
  };
}
