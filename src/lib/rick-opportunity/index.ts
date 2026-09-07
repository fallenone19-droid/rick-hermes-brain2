export type * from "@/lib/rick-opportunity/types";
export {
  createOpportunityProject,
  saveOpportunityProject,
  getOpportunityProject,
  listOpportunityProjects,
  requireOpportunityProject,
} from "@/lib/rick-opportunity/store";
export * from "@/lib/rick-opportunity/workflow";
export {
  oppStart,
  oppScan,
  oppCollect,
  oppScore,
  oppRank,
  oppChallenge,
  oppExperiment,
  oppDashboard,
  oppTrack,
  oppStatus,
  oppLinkResearch,
} from "@/lib/rick-opportunity/pipeline";
export {
  assessCandidateFromResearch,
  mayEvidenceBackedRank,
  researchStatusFromGate,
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
} from "@/lib/rick-opportunity/capability-awareness";
