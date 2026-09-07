/**
 * User-facing opportunity assessment formatting.
 * Summary + warnings + unknowns — not a giant evidence dump.
 */
import type {
  CandidateOpportunityAssessment,
  OppScores,
  RankedOpp,
} from "@/lib/rick-opportunity/types";

export function formatHeuristicScoreLabel(scores: OppScores): string {
  const basis = scores.basis ?? "HEURISTIC";
  return [
    `Preliminary heuristic score`,
    `Long-term (heuristic): ${scores.longTermScore}/10`,
    `Demand (heuristic): ${scores.demand} — NOT market validated`,
    `Competition (heuristic): ${scores.competition} — NOT market validated`,
    `Basis: ${basis}`,
    `Not based on live market validation`,
    ...(scores.notes ?? []),
  ].join("\n");
}

export function formatRankedResearchAware(ranked: RankedOpp[]): string {
  return ranked
    .map((r) => {
      const band = r.rankingBand ?? "IDEA_ONLY";
      const basis = r.scoreBasis ?? "HEURISTIC";
      const status = r.researchStatus ?? "IDEA_ONLY";
      return `${r.rank}. [${band}] ${r.candidateId} · ${status} · ${basis} LTS ${r.longTermScore}/10 — ${r.oneLiner}`;
    })
    .join("\n");
}

export function formatOpportunityAssessment(
  a: CandidateOpportunityAssessment,
): string {
  const dimLines = a.dimensions.map((d) => {
    const level = d.level;
    const status = d.status;
    const scoreBit =
      d.score && d.status !== "UNKNOWN"
        ? ` score=${d.score.value} [${d.score.basis}]`
        : d.status === "UNKNOWN"
          ? " UNKNOWN (no unsupported numeric score)"
          : "";
    return `- ${d.dimension}: ${level} (${status}) [${d.basis}]${scoreBit}\n  ${d.explanation}${
      d.warnings.length ? `\n  Warnings: ${d.warnings.join("; ")}` : ""
    }`;
  });

  const lines = [
    `Opportunity:`,
    a.title,
    "",
    `Research status:`,
    a.researchStatus,
    a.verificationStatus ? `Verification (Stage 13): ${a.verificationStatus}` : null,
    a.researchRunId ? `Research run: ${a.researchRunId}` : null,
    "",
    a.attractiveness
      ? `Research attractiveness: ${a.attractiveness.value.toFixed(1)} / 5 [${a.attractiveness.basis}]\n${a.attractiveness.explanation}`
      : "Research attractiveness: (not evidence-ranked — gate not READY)",
    "",
    "Dimensions:",
    ...dimLines,
    "",
    "Strengths:",
    ...(a.strengths.length ? a.strengths.map((s) => `- ${s}`) : ["- (none)"]),
    "",
    "Weaknesses:",
    ...(a.weaknesses.length ? a.weaknesses.map((s) => `- ${s}`) : ["- (none)"]),
    "",
    "Major risks:",
    ...(a.risks.length ? a.risks.map((s) => `- ${s}`) : ["- (none)"]),
    "",
    "Unknowns:",
    ...(a.unknowns.length ? a.unknowns.map((s) => `- ${s}`) : ["- (none)"]),
    "",
    "Critical gaps:",
    ...(a.criticalGaps.length
      ? a.criticalGaps.map((s) => `- ${s}`)
      : ["- (none)"]),
    "",
    "Mandatory warnings:",
    ...(a.mandatoryWarnings.length
      ? a.mandatoryWarnings.map((s) => `- ${s}`)
      : ["- (none)"]),
    "",
    a.passiveIncomeRealism
      ? `Passive-income realism: ${a.passiveIncomeRealism}`
      : null,
    a.revenueGoal
      ? `Revenue goal (constraint, not forecast): ${a.revenueGoal}`
      : null,
    a.budgetConstraint ? `Budget constraint: ${a.budgetConstraint}` : null,
    "",
  ];

  if (a.validation) {
    const v = a.validation;
    lines.push(
      "Next step: VALIDATION_REQUIRED",
      "Do NOT build full product yet.",
      "",
      "Validation brief:",
      `Hypothesis: ${v.hypothesis}`,
      `Cheapest test: ${v.cheapestTest}`,
      `Success: ${v.successMetric}`,
      `Failure: ${v.failureMetric}`,
      `Time budget: ${v.timeBudget}`,
      `Money budget: ${v.moneyBudget}`,
      "Kill criteria:",
      ...v.killCriteria.map((k) => `- ${k}`),
    );
  }

  lines.push(
    "",
    "Provenance: dimension → claims/evidence IDs on assessment → ResearchRun store.",
    "No revenue promise. No auto-spend. No auto-publish.",
  );

  return lines.filter((l) => l != null).join("\n");
}

/**
 * Reject confident market-validated language when gate forbids it.
 */
export function enforceOpportunityClaimLanguage(
  assessment: CandidateOpportunityAssessment,
  proposed: string,
): { ok: boolean; output: string } {
  const banned =
    /\b(top validated opportunity|market-validated|guaranteed|will make \$|\$\d[\d,]*\/month expected|success probability|Etsy demand score\s*=)/i;
  const gateBlocks =
    assessment.researchStatus === "RESEARCHED_WITH_GAPS" ||
    assessment.researchStatus === "IDEA_ONLY" ||
    assessment.verificationStatus === "NEEDS_MORE_RESEARCH" ||
    assessment.verificationStatus === "BLOCKED" ||
    assessment.verificationStatus === "INSUFFICIENT_EVIDENCE";

  if (gateBlocks && banned.test(proposed)) {
    return {
      ok: false,
      output: [
        "Rejected: cannot claim market-validated / top validated opportunity.",
        `Research status: ${assessment.researchStatus}`,
        `Verification: ${assessment.verificationStatus ?? "n/a"}`,
        "",
        formatOpportunityAssessment(assessment),
      ].join("\n"),
    };
  }

  // Pricing definite claim while pricing UNKNOWN
  const pricing = assessment.dimensions.find((d) => d.dimension === "PRICING");
  if (
    pricing?.status === "UNKNOWN" &&
    /pricing is definitely|price is (exactly )?\$\d/i.test(proposed)
  ) {
    return {
      ok: false,
      output: [
        "Rejected: unresolved/unknown pricing — cannot assert a definite price.",
        formatOpportunityAssessment(assessment),
      ].join("\n"),
    };
  }

  return {
    ok: true,
    output: [
      proposed,
      "",
      "### Mandatory opportunity warnings",
      ...assessment.mandatoryWarnings.map((w) => `- ${w}`),
    ].join("\n"),
  };
}
