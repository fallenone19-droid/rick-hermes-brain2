/**
 * Evidence-backed opportunity assessment from a ResearchRun + Stage 13 gate.
 * Does not invent demand/competition numbers without evidence.
 */
import type { ResearchRun } from "@/lib/rick-research/types";
import {
  canProduceResearchAnswer,
  verifyResearchRun,
} from "@/lib/rick-research/verification-gate";
import type {
  OppCandidate,
  CandidateOpportunityAssessment,
  OpportunityDimension,
  OpportunityDimensionAssessment,
  OpportunityDimensionLevel,
  OpportunityResearchStatus,
  OpportunityScoreBasis,
  OpportunityUserConstraints,
} from "@/lib/rick-opportunity/types";
import {
  assessAutomationPotential,
  assessPassiveIncomeRealism,
  etsyNativeAvailable,
  youtubeNativeAvailable,
} from "@/lib/rick-opportunity/capability-awareness";
import { buildValidationBrief } from "@/lib/rick-opportunity/validation";

function nowIso() {
  return new Date().toISOString();
}

function dim(
  dimension: OpportunityDimension,
  opts: {
    status: OpportunityDimensionAssessment["status"];
    level: OpportunityDimensionLevel;
    basis: OpportunityScoreBasis;
    explanation: string;
    evidenceIds?: string[];
    claimIds?: string[];
    synthesisIds?: string[];
    warnings?: string[];
    scoreValue?: number;
  },
): OpportunityDimensionAssessment {
  const out: OpportunityDimensionAssessment = {
    dimension,
    status: opts.status,
    level: opts.level,
    basis: opts.basis,
    explanation: opts.explanation,
    evidenceIds: opts.evidenceIds ?? [],
    claimIds: opts.claimIds ?? [],
    synthesisIds: opts.synthesisIds ?? [],
    warnings: opts.warnings ?? [],
  };
  if (
    opts.scoreValue != null &&
    opts.status !== "UNKNOWN" &&
    opts.basis === "RESEARCH_EVIDENCE"
  ) {
    out.score = {
      value: opts.scoreValue,
      basis: "RESEARCH_EVIDENCE",
      evidenceIds: out.evidenceIds,
      explanation: opts.explanation,
    };
  }
  return out;
}

function claimsFor(
  run: ResearchRun,
  categories: string[],
): { claimIds: string[]; evidenceIds: string[] } {
  const claims = (run.extractedClaims ?? []).filter((c) =>
    categories.includes((c.category ?? "").toUpperCase()),
  );
  return {
    claimIds: claims.map((c) => c.id),
    evidenceIds: [...new Set(claims.flatMap((c) => c.evidenceIds))],
  };
}

function communityEvidenceCount(run: ResearchRun): number {
  return (run.sourceCredibilityAssessments ?? []).filter((a) =>
    ["COMMUNITY", "FORUM", "SOCIAL"].includes(a.sourceClass),
  ).length;
}

function primaryEvidenceCount(run: ResearchRun): number {
  return (run.sourceCredibilityAssessments ?? []).filter((a) =>
    ["PRIMARY_OFFICIAL", "GOVERNMENT"].includes(a.sourceClass),
  ).length;
}

function unresolvedHighConflicts(run: ResearchRun): string[] {
  return (run.conflicts ?? [])
    .filter((c) => {
      const st = c.status === "unresolved" ? "UNRESOLVED" : c.status;
      return (
        (st === "UNRESOLVED" || st === "DETECTED") &&
        c.severity === "HIGH" &&
        c.conflictType !== "FORECAST"
      );
    })
    .map((c) => c.description);
}

/**
 * Map Stage 13 gate → opportunity research status.
 * BLOCKED / NEEDS_MORE_RESEARCH / INSUFFICIENT_EVIDENCE cannot be RESEARCH_READY.
 */
export function researchStatusFromGate(
  verificationStatus: string | undefined,
  hasLink: boolean,
): OpportunityResearchStatus {
  if (!hasLink || !verificationStatus) return "IDEA_ONLY";
  switch (verificationStatus) {
    case "READY":
      return "RESEARCH_READY";
    case "READY_WITH_WARNINGS":
      return "RESEARCH_READY"; // with warnings propagated separately
    case "NEEDS_MORE_RESEARCH":
    case "BLOCKED":
    case "INSUFFICIENT_EVIDENCE":
      return "RESEARCHED_WITH_GAPS";
    default:
      return "RESEARCHED_WITH_GAPS";
  }
}

/**
 * Whether evidence-backed ranking is permitted.
 */
export function mayEvidenceBackedRank(verificationStatus: string | undefined): {
  allowed: boolean;
  withWarnings: boolean;
  reason: string;
} {
  if (verificationStatus === "READY") {
    return { allowed: true, withWarnings: false, reason: "Stage 13 READY" };
  }
  if (verificationStatus === "READY_WITH_WARNINGS") {
    return {
      allowed: true,
      withWarnings: true,
      reason: "Stage 13 READY_WITH_WARNINGS — warnings mandatory",
    };
  }
  return {
    allowed: false,
    withWarnings: false,
    reason: `Stage 13 ${verificationStatus ?? "missing"} — cannot evidence-rank`,
  };
}

export function assessCandidateFromResearch(opts: {
  candidate: OppCandidate;
  run: ResearchRun;
  opportunityId: string;
  constraints?: OpportunityUserConstraints;
}): CandidateOpportunityAssessment {
  const { candidate, run, constraints } = opts;
  const gate = run.verification ?? verifyResearchRun(run);
  const verificationStatus = gate.status;
  const gateOk = mayEvidenceBackedRank(verificationStatus);
  const mandatoryWarnings = [...gate.mandatoryWarnings];
  const unknowns: string[] = [];
  const criticalGaps: string[] = [...gate.evidenceNeeds.slice(0, 8)];
  const risks: string[] = [];
  const strengths: string[] = [];
  const weaknesses: string[] = [];

  // Native capability honesty
  if (candidate.lane === "etsy") {
    const etsy = etsyNativeAvailable();
    if (!etsy.availableForLive) {
      mandatoryWarnings.push(
        "Public-web demand signals may be available. Marketplace-native sales/conversion metrics unavailable.",
      );
      unknowns.push("Native Etsy sales/conversion demand");
      criticalGaps.push("Need native marketplace demand data (ETSY_RESEARCH unavailable)");
    }
  }
  if (candidate.lane === "video") {
    const yt = youtubeNativeAvailable();
    if (!yt.availableForLive) {
      mandatoryWarnings.push(
        "YouTube native analytics unavailable — public-web signals only.",
      );
      unknowns.push("Native YouTube metrics");
    }
  }

  const dimensions: OpportunityDimensionAssessment[] = [];

  // DEMAND
  const demandClaims = claimsFor(run, ["PRICE", "TREND", "MARKET_SIZE", "NUMERIC"]);
  const painClaims = claimsFor(run, ["CUSTOMER_PAIN", "OPINION"]);
  const hasDemandSignal =
    demandClaims.claimIds.length > 0 || painClaims.claimIds.length > 0;
  if (!gateOk.allowed || !hasDemandSignal) {
    dimensions.push(
      dim("DEMAND", {
        status: "UNKNOWN",
        level: "UNKNOWN",
        basis: gateOk.allowed ? "RESEARCH_EVIDENCE" : "HEURISTIC",
        explanation: gateOk.allowed
          ? "No sufficient demand claims/evidence in linked ResearchRun — Demand remains UNKNOWN (not a fabricated score)."
          : "Research gate does not permit evidence-backed demand scoring.",
        warnings: ["Do not invent Demand: 72 without evidence"],
      }),
    );
    unknowns.push("Actual customer demand");
  } else {
    const level: OpportunityDimensionLevel =
      painClaims.claimIds.length >= 3
        ? "HIGH"
        : painClaims.claimIds.length >= 1
          ? "MEDIUM"
          : "LOW";
    dimensions.push(
      dim("DEMAND", {
        status: level === "LOW" ? "LIMITED" : "SUPPORTED",
        level,
        basis: "RESEARCH_EVIDENCE",
        explanation:
          level === "HIGH"
            ? "Multiple retrieved signals (pain/pricing/activity) support demand interest — not verified market demand."
            : "Limited public-web demand signals; not verified marketplace demand.",
        evidenceIds: [...demandClaims.evidenceIds, ...painClaims.evidenceIds],
        claimIds: [...demandClaims.claimIds, ...painClaims.claimIds],
        scoreValue: level === "HIGH" ? 4 : level === "MEDIUM" ? 3 : 2,
        warnings: mandatoryWarnings.filter((w) => /native|marketplace/i.test(w)),
      }),
    );
    strengths.push(`Demand signals: ${level} (research evidence)`);
  }

  // CUSTOMER_PAIN — community preferred
  const communityN = communityEvidenceCount(run);
  if (painClaims.claimIds.length === 0 || communityN === 0) {
    dimensions.push(
      dim("CUSTOMER_PAIN", {
        status: "UNKNOWN",
        level: "UNKNOWN",
        basis: "RESEARCH_EVIDENCE",
        explanation:
          communityN === 0
            ? "No community/forum firsthand evidence — corporate marketing alone cannot establish pain."
            : "No CUSTOMER_PAIN claims extracted.",
        warnings: ["Customer pain requires community/firsthand sources"],
      }),
    );
    if (gateOk.allowed) criticalGaps.push("Need community/firsthand seller reports for pain");
  } else {
    dimensions.push(
      dim("CUSTOMER_PAIN", {
        status: communityN >= 3 ? "SUPPORTED" : "LIMITED",
        level: communityN >= 4 ? "HIGH" : "MEDIUM",
        basis: "RESEARCH_EVIDENCE",
        explanation: `Several retrieved community reports describe related pain (${communityN} community-class sources). Scope limited to retrieved reports — not a population-wide claim.`,
        evidenceIds: painClaims.evidenceIds,
        claimIds: painClaims.claimIds,
        scoreValue: communityN >= 4 ? 4 : 3,
      }),
    );
    strengths.push("Customer pain supported by community reports");
  }

  // COMPETITION
  const featureClaims = claimsFor(run, ["FEATURE", "PRICE"]);
  if (!gateOk.allowed || featureClaims.claimIds.length === 0) {
    dimensions.push(
      dim("COMPETITION", {
        status: "UNKNOWN",
        level: "UNKNOWN",
        basis: "RESEARCH_EVIDENCE",
        explanation:
          "Competition not established from research evidence — not a Google-result count proxy.",
      }),
    );
    unknowns.push("Competitive landscape detail");
  } else {
    dimensions.push(
      dim("COMPETITION", {
        status: "LIMITED",
        level: "MEDIUM",
        basis: "RESEARCH_EVIDENCE",
        explanation:
          "Existing paid/public competitors observed — competition can indicate market validation, not automatic saturation.",
        evidenceIds: featureClaims.evidenceIds,
        claimIds: featureClaims.claimIds,
        scoreValue: 3,
        warnings: [
          "Competition ≠ automatically bad; distinguish validation vs saturation",
        ],
      }),
    );
    strengths.push("Paid/public competitors found (market activity signal)");
  }

  // PRICING — primary preferred; respect conflicts
  const priceClaims = claimsFor(run, ["PRICE"]);
  const priceConflicts = unresolvedHighConflicts(run).filter((d) =>
    /price|fee|\$/i.test(d),
  );
  if (priceConflicts.length) {
    dimensions.push(
      dim("PRICING", {
        status: "UNKNOWN",
        level: "UNKNOWN",
        basis: "RESEARCH_EVIDENCE",
        explanation:
          "Pricing conflict UNRESOLVED — cannot state a definite current price.",
        warnings: priceConflicts,
        evidenceIds: priceClaims.evidenceIds,
        claimIds: priceClaims.claimIds,
      }),
    );
    risks.push("Unresolved pricing conflict — do not assert a single price");
  } else if (priceClaims.claimIds.length && primaryEvidenceCount(run) > 0) {
    dimensions.push(
      dim("PRICING", {
        status: "SUPPORTED",
        level: "MEDIUM",
        basis: "RESEARCH_EVIDENCE",
        explanation:
          "Pricing claims supported by evidence including primary/official-class sources where assessed. Trace via claim→evidence→URL.",
        evidenceIds: priceClaims.evidenceIds,
        claimIds: priceClaims.claimIds,
        scoreValue: 3,
      }),
    );
  } else if (priceClaims.claimIds.length) {
    dimensions.push(
      dim("PRICING", {
        status: "LIMITED",
        level: "LOW",
        basis: "RESEARCH_EVIDENCE",
        explanation: "Some pricing claims present but primary-source support limited.",
        evidenceIds: priceClaims.evidenceIds,
        claimIds: priceClaims.claimIds,
      }),
    );
  } else {
    dimensions.push(
      dim("PRICING", {
        status: "UNKNOWN",
        level: "UNKNOWN",
        basis: "RESEARCH_EVIDENCE",
        explanation: "No pricing evidence in run.",
      }),
    );
    unknowns.push("Competitor pricing");
  }

  // WILLINGNESS_TO_PAY — pain ≠ WTP
  if (priceClaims.claimIds.length === 0) {
    dimensions.push(
      dim("WILLINGNESS_TO_PAY", {
        status: "UNKNOWN",
        level: "UNKNOWN",
        basis: "RESEARCH_EVIDENCE",
        explanation:
          "Pain may exist without payment evidence — WTP remains UNKNOWN.",
      }),
    );
    unknowns.push("Willingness to pay");
  } else {
    dimensions.push(
      dim("WILLINGNESS_TO_PAY", {
        status: "LIMITED",
        level: "MEDIUM",
        basis: "RESEARCH_EVIDENCE",
        explanation:
          "Observed pricing/paid alternatives suggest possible WTP — not proof of conversion.",
        evidenceIds: priceClaims.evidenceIds,
        claimIds: priceClaims.claimIds,
      }),
    );
  }

  // AUTOMATION
  const auto = assessAutomationPotential(candidate.lane);
  dimensions.push(
    dim("AUTOMATION_POTENTIAL", {
      status: auto.gaps.length ? "LIMITED" : "SUPPORTED",
      level: auto.level,
      basis: "HEURISTIC",
      explanation: auto.explanation,
      warnings: [...auto.warnings, ...auto.gaps],
    }),
  );
  if (auto.gaps.length) {
    weaknesses.push(...auto.gaps);
    risks.push("Automation gaps vs opportunity requirements");
  }

  // PLATFORM_DEPENDENCY
  const platformLevel: OpportunityDimensionLevel =
    candidate.lane === "etsy" || candidate.lane === "video" ? "HIGH" : "MEDIUM";
  dimensions.push(
    dim("PLATFORM_DEPENDENCY", {
      status: "SUPPORTED",
      level: platformLevel,
      basis: "HEURISTIC",
      explanation: `Lane ${candidate.lane} implies platform dependence — treat as risk.`,
      warnings: ["High platform dependency is a structural risk"],
    }),
  );
  risks.push(`Platform dependency (${candidate.lane})`);

  // POLICY
  const policyClaims = claimsFor(run, ["POLICY"]);
  if (policyClaims.claimIds.length && primaryEvidenceCount(run) > 0) {
    dimensions.push(
      dim("POLICY_RISK", {
        status: "LIMITED",
        level: "MEDIUM",
        basis: "RESEARCH_EVIDENCE",
        explanation: "Policy-related claims present with some primary-class evidence.",
        evidenceIds: policyClaims.evidenceIds,
        claimIds: policyClaims.claimIds,
      }),
    );
  } else {
    dimensions.push(
      dim("POLICY_RISK", {
        status: "UNKNOWN",
        level: "UNKNOWN",
        basis: "RESEARCH_EVIDENCE",
        explanation: "Current official policy evidence not established for this opportunity.",
      }),
    );
    unknowns.push("Policy / compliance risk");
  }

  // STARTUP_COST — respect budget constraint as filter signal only
  if (constraints?.budgetLimitUsd != null) {
    dimensions.push(
      dim("STARTUP_COST", {
        status: "LIMITED",
        level: "UNKNOWN",
        basis: "HEURISTIC",
        explanation: `User budget constraint: $${constraints.budgetLimitUsd}. Known costs must stay within budget; unknown costs remain unknown — not a fake precise total.`,
        warnings: ["Distinguish known vs estimated vs heuristic cost"],
      }),
    );
  } else {
    dimensions.push(
      dim("STARTUP_COST", {
        status: "UNKNOWN",
        level: "UNKNOWN",
        basis: "HEURISTIC",
        explanation: "Startup cost not established from research.",
      }),
    );
    unknowns.push("Startup cost");
  }

  for (const w of gate.nonBlockingWarnings) {
    mandatoryWarnings.push(w.message);
  }
  if (constraints?.revenueGoal) {
    mandatoryWarnings.push(
      `Revenue goal "${constraints.revenueGoal}" is a target constraint — not a forecast or promised outcome.`,
    );
  }

  let researchStatus = researchStatusFromGate(verificationStatus, true);
  if (gateOk.allowed) {
    // Even best research → VALIDATION_REQUIRED before VALIDATED
    researchStatus = "VALIDATION_REQUIRED";
  } else {
    researchStatus = "RESEARCHED_WITH_GAPS";
    weaknesses.push(gateOk.reason);
  }

  if (unresolvedHighConflicts(run).length) {
    researchStatus = "RESEARCHED_WITH_GAPS";
    risks.push(...unresolvedHighConflicts(run).map((d) => `Conflict: ${d}`));
  }

  const realism = assessPassiveIncomeRealism(candidate.lane);
  const partial: Omit<CandidateOpportunityAssessment, "validation"> & {
    validation?: CandidateOpportunityAssessment["validation"];
  } = {
    candidateId: candidate.id,
    title: candidate.title,
    researchStatus,
    researchRunId: run.id,
    verificationStatus,
    dimensions,
    strengths,
    weaknesses,
    risks: [...new Set(risks)],
    unknowns: [...new Set(unknowns)],
    criticalGaps: [...new Set(criticalGaps)],
    mandatoryWarnings: [...new Set(mandatoryWarnings)],
    passiveIncomeRealism: realism.realism,
    revenueGoal: constraints?.revenueGoal,
    budgetConstraint:
      constraints?.budgetLimitUsd != null
        ? `$${constraints.budgetLimitUsd}`
        : undefined,
    assessedAt: nowIso(),
  };

  if (gateOk.allowed) {
    partial.attractiveness = {
      value: Math.min(
        5,
        2 +
          dimensions.filter((d) => d.status === "SUPPORTED").length * 0.35 +
          dimensions.filter((d) => d.level === "HIGH").length * 0.25,
      ),
      basis: "RESEARCH_EVIDENCE",
      evidenceIds: [...new Set(dimensions.flatMap((d) => d.evidenceIds))],
      explanation:
        "Coarse research attractiveness 1–5 from supported dimensions — not success probability or expected revenue.",
    };
  }

  const full: CandidateOpportunityAssessment = {
    ...partial,
    validation: buildValidationBrief({
      candidate,
      assessment: partial as CandidateOpportunityAssessment,
      constraints,
    }),
  };

  // Ensure gate enforcement: cannot claim research-backed answer when blocked
  if (!canProduceResearchAnswer(gate) && verificationStatus !== "INSUFFICIENT_EVIDENCE") {
    full.researchStatus = "RESEARCHED_WITH_GAPS";
    full.attractiveness = undefined;
  }

  return full;
}
