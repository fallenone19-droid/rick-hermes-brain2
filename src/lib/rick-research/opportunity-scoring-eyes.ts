/**
 * Eyes Opportunity Integration entry (stable path for audits).
 * Bridges ResearchRuns + Stage 13 verification into opportunity ranking.
 */
export {
  linkResearchRun,
  attachAndAssessResearch,
  rebuildResearchAwareRanking,
  compareForResearchAwareRank,
  rankingBandForStatus,
  mayEvidenceBackedRank,
  researchStatusFromGate,
} from "@/lib/rick-research/research-opportunity-bridge";

export {
  assessCandidateFromResearch,
} from "@/lib/rick-opportunity/assessment";

export {
  buildValidationBrief,
  assertValidationHasKillCriteria,
} from "@/lib/rick-opportunity/validation";

export {
  formatOpportunityAssessment,
  formatHeuristicScoreLabel,
  formatRankedResearchAware,
  enforceOpportunityClaimLanguage,
} from "@/lib/rick-opportunity/format-assessment";

export {
  assessAutomationPotential,
  assessPassiveIncomeRealism,
  etsyNativeAvailable,
  youtubeNativeAvailable,
  assessResearchCapability,
} from "@/lib/rick-opportunity/capability-awareness";
