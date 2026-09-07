/**
 * Opportunity validation brief — research ≠ proven customer behavior.
 * Every brief must include kill criteria (falsification, not confirmation bias).
 */
import type {
  CandidateOpportunityAssessment,
  OppCandidate,
  OpportunityValidationBrief,
  OpportunityUserConstraints,
} from "@/lib/rick-opportunity/types";

export function buildValidationBrief(opts: {
  candidate: OppCandidate;
  assessment?: CandidateOpportunityAssessment;
  constraints?: OpportunityUserConstraints;
}): OpportunityValidationBrief {
  const title = opts.candidate.title;
  const budget =
    opts.constraints?.budgetLimitUsd != null
      ? `≤ $${opts.constraints.budgetLimitUsd} (user constraint)`
      : "Minimal — prefer free/manual first; Michael L3 before any spend";

  const gaps = opts.assessment?.criticalGaps ?? [];
  const cheapest =
    gaps.some((g) => /pain|demand|wtp|willingness/i.test(g))
      ? "Manual concierge / 5–10 customer interviews or waitlist landing page before product build"
      : "Landing page + waitlist or manual service prototype before full product build";

  const killCriteria = [
    "If 20 targeted interviews (or equivalent outreach) produce no recurring pain signal, kill or reposition.",
    "If a bounded waitlist/landing test yields 0 meaningful signups after the planned traffic budget, reassess offer/market.",
    "If estimated test CAC exceeds economics compatible with the stated revenue goal (when goal set), stop spend and revisit.",
    "If required primary/policy evidence remains unavailable after one research follow-up, do not claim research-backed readiness.",
    "Never invent revenue or metrics to keep the idea alive.",
  ];

  if (!killCriteria.length) {
    throw new Error("Validation brief must include kill criteria");
  }

  return {
    hypothesis: `If ${title} addresses a recurring paid pain with reachable distribution, a cheap test will show signup/interview demand before building the full product.`,
    keyAssumptions: [
      "Target customers experience the stated pain repeatedly",
      "Some willingness-to-pay exists (or can be discovered)",
      "Rick/Michael can reach a sample without large ad spend",
      ...(opts.assessment?.unknowns.slice(0, 3).map((u) => `Unresolved: ${u}`) ??
        []),
    ],
    cheapestTest: cheapest,
    successMetric:
      "Bounded test produces clear evidence of recurring pain AND at least a weak payment/waitlist signal (exact N defined with Michael before spend).",
    failureMetric:
      "No recurring pain in interviews OR zero meaningful engagement/signups within the pre-agreed traffic/time budget.",
    killCriteria,
    timeBudget: "7–14 days learning experiment (not a full product build)",
    moneyBudget: budget,
    doNotBuildFullProductYet: true,
  };
}

export function assertValidationHasKillCriteria(
  brief: OpportunityValidationBrief,
): void {
  if (!brief.killCriteria?.length) {
    throw new Error("FAIL: validation brief missing kill criteria");
  }
  if (!brief.failureMetric?.trim()) {
    throw new Error("FAIL: validation brief missing failure metric");
  }
  if (!brief.doNotBuildFullProductYet) {
    throw new Error("FAIL: validation must defer full product build");
  }
}
