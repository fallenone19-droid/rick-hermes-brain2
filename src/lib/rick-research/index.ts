export type {
  CredibilityTier,
  ResearchSource,
  CollectedDoc,
  ExtractedSignal,
  ScoreDimension,
  DimensionScore,
  OpportunityCard,
  ResearchRun,
} from "@/lib/rick-research/types";
export { SOURCE_REGISTRY, getSource, sourcesForMode } from "@/lib/rick-research/sources";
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
} from "@/lib/rick-research/pipeline";
