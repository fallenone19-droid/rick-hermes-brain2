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
export {
  buildResearchSourceRegistry,
  liveResearchStatus,
  findDuplicateOpportunity,
  evidenceFromProject,
  explainRanking,
  compareOpportunities,
  recordScanReceipt,
  listScanReceipts,
  nextAllowedActionForProject,
  rejectUnsupportedRevenueClaim,
  OPPORTUNITY_DISCOVERY_GRANTS_EXECUTION_AUTHORITY,
  OPPORTUNITY_TOOL_BYPASSES_POLICY,
  FIXTURE_RESEARCH_PRESENTED_AS_LIVE,
  HEURISTIC_RESULT_PRESENTED_AS_LIVE_EVIDENCE,
  EXACT_DUPLICATE_OPPORTUNITY_CREATED,
  OLD_REJECTED_OPPORTUNITY_REPROMOTED_WITHOUT_NEW_EVIDENCE,
  OPPORTUNITY_SCORE_EXPLAINABLE,
  OPPORTUNITY_SCORE_IS_REVENUE_FORECAST,
  UNSUPPORTED_REVENUE_CLAIM_ALLOWED,
  GUARANTEED_INCOME_CLAIM_ALLOWED,
  OPPORTUNITY_EXPERIMENT_BYPASSES_AUTHORITY,
  STALE_EVIDENCE_PRESENTED_AS_CURRENT,
  OPPORTUNITY_TASK_CREATION_USES_CANONICAL_TASK_STORE,
  OPPORTUNITY_GOAL_FIT_GRANTS_SPENDING_AUTHORITY,
  OPPORTUNITY_GOAL_FIT_GRANTS_PUBLISH_AUTHORITY,
  OPPORTUNITY_DISCOVERY_AUTO_CREATES_BUSINESS,
  CHAT_OPPORTUNITY_ACTION_BYPASSES_AUTHORITY,
  HEURISTIC_ONLY_SCAN_LABELED_HEURISTIC,
  RAW_RESEARCH_SECRETS_IN_DB,
  RAW_RESEARCH_SECRETS_IN_LOGS,
  RAW_RESEARCH_SECRETS_IN_CLIENT,
  RAW_RESEARCH_SECRETS_IN_HANDOFF,
  RAW_RESEARCH_SECRETS_IN_CHAT_CONTEXT,
  OPPORTUNITY_CANONICAL_STORE,
} from "@/lib/rick-opportunity/phase9-hardening";
