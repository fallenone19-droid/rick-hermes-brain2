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
  assertFixtureDataKind,
  assertLiveEvidenceRequirements,
  heuristicScoreFromLegacy10,
  dataKindFromSourceKind,
} from "@/lib/rick-research/normalize";
