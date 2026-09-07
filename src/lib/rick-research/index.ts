export type {
  CredibilityTier,
  ResearchMode,
  ResearchDataKind,
  ResearchSourceType,
  ResearchCapability,
  ResearchFallbackPolicy,
  ResearchSourceDescriptor,
  SourceAvailabilityReason,
  SourceAvailability,
  ResearchRouteRequest,
  ResearchRouteResult,
  ResearchRouteRejection,
  CapabilityIntrospection,
  ResearchRunStatus,
  EvidenceScore,
  ResearchSource,
  CollectedDoc,
  ExtractedSignal,
  ScoreDimension,
  DimensionScore,
  OpportunityCard,
  ResearchClaim,
  ResearchEvidence,
  ResearchInterpretation,
  ResearchUnknown,
  ResearchConflict,
  ResearchRun,
  SourceClass,
  CredibilityBand,
  CredibilityPurpose,
  CredibilityContext,
  SourceCredibilityAssessment,
  EvidenceQualityAssessment,
  ClaimCategory,
  ClaimTruthStatus,
  ClaimExtractionResult,
  ClaimExtractionContext,
  SynthesizedStatementKind,
  SynthesisStatus,
  SynthesisMethod,
  SynthesizedStatement,
  ResearchSynthesis,
  SynthesisContext,
  ResearchPurpose,
  FreshnessClass,
  FreshnessBasis,
  FreshnessAssessment,
  HistoricalReuseDecisionKind,
  HistoricalReuseDecision,
  ReusedEvidenceReference,
  ContentRefreshStatus,
  ContentRefreshOutcome,
  HistoricalEvidenceCandidate,
  FreshnessPolicy,
  ConflictType,
  ConflictStatus,
  CorroborationLevel,
  ConflictSeverity,
  ClaimResolutionStatus,
  ConflictResolution,
  ClaimComparison,
  ResearchPlan,
  ResearchPlanStatus,
  ResearchSubquestion,
  PlannedSearchQuery,
  EvidenceRequirement,
  ResearchStopCriteria,
  ResearchBudget,
  ResearchPlanningRequest,
  SubquestionCoverage,
  PlannedCapabilityBinding,
  ExecutedResearchQuery,
  ResearchRunError,
  ResearchRunSummary,
  ResearchRunListOptions,
  StoredRunLoadResult,
} from "@/lib/rick-research/types";
export {
  DEFAULT_RESEARCH_BUDGET,
  RESEARCH_RUN_SCHEMA_VERSION,
} from "@/lib/rick-research/types";
export {
  SOURCE_REGISTRY,
  SOURCE_DESCRIPTOR_REGISTRY,
  getSource,
  getSourceDescriptor,
  sourcesForMode,
  listSourceDescriptors,
  listLegacySources,
  getSourcesForCapability,
  sourceSupportsCapability,
  sourceSupportsMode,
  assertRegistryIntegrity,
  assertLegacyRegistryDerived,
  RESEARCH_CAPABILITIES,
} from "@/lib/rick-research/sources";
export {
  routeResearchCapability,
  checkSourceAvailability,
  getAvailableSources,
  introspectCapability,
  introspectAllCapabilities,
  formatCapabilityIntrospection,
  isLiveOutputSource,
  isFixtureSource,
  isCachedOutputSource,
} from "@/lib/rick-research/router";
export { collectFromSources } from "@/lib/rick-research/collect";
export { dedupeDocs } from "@/lib/rick-research/dedupe";
export {
  assessEvidenceSet,
  assessSourceCredibility,
  assessEvidenceQuality,
  formatCredibilityAssessment,
  formatEvidenceQualityAssessment,
  inferCredibilityPurpose,
  bandFromOverall,
  classifySource,
  hostFromEvidence,
} from "@/lib/rick-research/assess";
export {
  extractClaimsFromEvidence,
  extractClaimsFromEvidenceList,
  validateExtractedClaim,
  deterministicClaimExtractor,
  claimSupportedByEvidence,
  formatResearchClaim,
  formatClaimsReport,
  DEFAULT_MAX_CLAIMS_PER_EVIDENCE,
} from "@/lib/rick-research/claims";
export {
  synthesizeFromClaims,
  filterClaimsForSynthesis,
  countDistinctSources,
  provenanceKey,
  deterministicResearchSynthesizer,
  rejectUnsupportedSynthesis,
  statementSupportedByClaims,
  validateSynthesizedStatement,
  extractMaterialNumbers,
  formatResearchSynthesis,
  formatSynthesizedStatement,
} from "@/lib/rick-research/synthesis";
export type { ResearchSynthesizer } from "@/lib/rick-research/synthesis";
export {
  createResearchPlan,
  normalizeResearchGoal,
  deterministicResearchPlanner,
  validateResearchPlan,
  hasCircularDependencies,
  dependencyDepth,
  orderSubquestions,
  formatResearchPlan,
  formatSubquestionCoverage,
  executeResearchPlan,
  planAndExecuteResearch,
  researchPlanExecutor,
} from "@/lib/rick-research/planning";
export type {
  ResearchPlanner,
  ResearchPlanExecutor,
} from "@/lib/rick-research/planning";
export {
  saveResearchRun,
  getResearchRun,
  listResearchRuns,
  findResearchRuns,
  deleteResearchRun,
  rebuildResearchIndex,
  repairResearchIndexDrift,
  loadStoredResearchRun,
  createFileResearchRunRepository,
  getResearchStoreRoot,
  formatResearchHistory,
  formatResearchRunDetail,
  researchStorageStats,
  researchStoreContainsSecret,
  writeAtomicFile,
} from "@/lib/rick-research/research-history";
export type { ResearchRunRepository } from "@/lib/rick-research/research-history";
export {
  assertSafeResearchRunId,
  scrubResearchRunSecrets,
  prepareRunForPersistence,
  validatePersistedResearchRun,
  summarizeResearchRun,
  provenanceFingerprint,
} from "@/lib/rick-research/persistent-research-run";
export {
  assessEvidenceFreshness,
  decideHistoricalReuse,
  findHistoricalEvidenceCandidates,
  historicalResearchFinder,
  attachFreshnessAssessments,
  evaluateHistoricalReuseForQuery,
  applyHistoricalReuseToRun,
  contentHashFromText,
  evidenceContentHash,
  compareHistoricalContent,
  buildReusedEvidenceReference,
  createRefreshedEvidence,
  validateCurrentnessLanguage,
  dateQualifyHistoricalClaim,
  formatRefreshFailureMessage,
  formatFreshnessAssessment,
  formatReuseDecision,
  formatHistoricalCandidate,
  formatReusedEvidenceDisclosure,
  formatRunEvidenceComposition,
  inferResearchPurposeForFreshness,
  getFreshnessPolicy,
  DEFAULT_FRESHNESS_POLICIES,
  looksTimelessFact,
} from "@/lib/rick-research/freshness";
export type {
  HistoricalReuseRequest,
  HistoricalResearchFinder,
  AssessFreshnessOpts,
  DecideReuseOpts,
  CurrentnessValidation,
} from "@/lib/rick-research/freshness";
export {
  detectConflicts,
  resolveConflict,
  detectAndResolveConflicts,
  applyResolutionToConflict,
  claimStatusesFromResolution,
  compareClaims,
  conflictDetector,
  conflictResolver,
  formatResearchConflict,
  formatConflictsSection,
  extractScopeHints,
  extractNumericValue,
} from "@/lib/rick-research/conflict-resolution";
export type {
  ConflictContext,
  ConflictDetector,
  ConflictResolutionContext,
  ConflictResolver,
  ClaimScopeHints,
} from "@/lib/rick-research/conflict-resolution";
export {
  RESEARCH_VAULT_PROJECTION_VERSION,
  RESEARCH_VAULT_MANUAL_EDIT_POLICY,
  researchVaultProjector,
  projectResearchRun,
  researchRunNoteRelPath,
  topicNoteRelPath,
  buildResearchHistoryIndex,
  buildTopicNoteStub,
  hashResearchRunForProjection,
  yamlScalar,
  safeMdBody,
  RESEARCH_HISTORY_INDEX_REL,
  RESEARCH_VAULT_RUNS_REL,
} from "@/lib/rick-research/obsidian-research";
export type {
  ResearchVaultProjector,
  ResearchVaultProjection,
  ResearchVaultFile,
} from "@/lib/rick-research/obsidian-research";
export {
  projectResearchRunToVault,
  rebuildResearchVaultProjection,
  proposeResearchVaultProjection,
  applyResearchVaultProjection,
  discoverVaultResearchProjections,
  importVaultNoteIntoResearchRun,
  vaultResearchContainsSecret,
  getResearchVaultRunsRel,
  getResearchHistoryIndexRel,
} from "@/lib/rick-research/research-vault-sync";
export {
  credibilityWeight,
  rankDocsByCredibility,
} from "@/lib/rick-research/credibility";
export { extractSignals, identifyPatterns } from "@/lib/rick-research/extract";
export { scoreOpportunity } from "@/lib/rick-research/score";
export {
  makeRecommendation,
  formatOpportunityCard,
  compareOpportunities,
} from "@/lib/rick-research/recommend";
export {
  runResearch,
  promoteQueuedResearch,
  scoreNicheOnly,
  compareNiches,
  researchRunToVaultNote,
  formatLiveResearchReport,
} from "@/lib/rick-research/pipeline";
export {
  executeResearchSearch,
} from "@/lib/rick-research/execute-search";
export {
  executePageFetches,
} from "@/lib/rick-research/execute-page-fetch";
export {
  fetchResearchPage,
  pageFetchAdapter,
} from "@/lib/rick-research/adapters/page-fetch";
export {
  validateResearchPageUrl,
  normalizePageUrlForDedupe,
  isPrivateOrLocalIpv4,
} from "@/lib/rick-research/adapters/url-safety";
export {
  extractFromHtml,
  extractFromPlainText,
  isUsefulText,
} from "@/lib/rick-research/adapters/html-extract";
export {
  PAGE_FETCH_SOURCE_ID,
  PAGE_FETCH_PROVIDER,
  PAGE_FETCH_TIMEOUT_MS,
  PAGE_FETCH_MAX_BYTES,
  PAGE_FETCH_MAX_TEXT_CHARS,
  PAGE_FETCH_CONCURRENCY,
  PAGE_FETCH_DEFAULT_MAX_PAGES,
} from "@/lib/rick-research/adapters/page-fetch-types";
export type {
  PageFetchRequest,
  PageFetchResult,
  PageFetchStatus,
  ExtractedPage,
} from "@/lib/rick-research/adapters/page-fetch-types";
export type { ExecutePageFetchResult } from "@/lib/rick-research/execute-page-fetch";
export {
  BRAVE_SOURCE_ID,
  BRAVE_PROVIDER,
  BRAVE_ENV_VAR,
  braveWebSearch,
  normalizeBraveResults,
  validateSearchQuery,
  getBraveApiKey,
} from "@/lib/rick-research/adapters/brave-search";
export {
  SearchProviderError,
  MAX_SEARCH_RESULTS,
  DEFAULT_SEARCH_RESULTS,
} from "@/lib/rick-research/adapters/types";
export type {
  GeneralWebSearchRequest,
  GeneralWebSearchResult,
  SearchProviderErrorCode,
} from "@/lib/rick-research/adapters/types";
export type { ExecuteResearchSearchResult } from "@/lib/rick-research/execute-search";
export { newResearchId, nowIso } from "@/lib/rick-research/ids";
export {
  ResearchContractError,
  normalizeResearchMode,
  normalizeDataKind,
  normalizeSourceType,
  normalizeRunStatus,
  normalizeEvidenceScore,
  normalizeResearchEvidence,
  normalizeResearchClaim,
  normalizeResearchInterpretation,
  normalizeResearchUnknown,
  normalizeResearchConflict,
  normalizeSynthesizedStatement,
  normalizeResearchSynthesis,
  assertFixtureDataKind,
  assertLiveEvidenceRequirements,
  heuristicScoreFromLegacy10,
  dataKindFromSourceKind,
} from "@/lib/rick-research/normalize";
