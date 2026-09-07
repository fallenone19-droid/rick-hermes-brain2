/**
 * Rick Trend Intelligence Stage 1 — public API.
 */
export * from "./types";
export {
  buildPeriod,
  windowToMs,
  chooseGranularity,
  bucketKey,
  bucketObservations,
  resolveObservationDate,
} from "./windows";
export {
  normalizeIndependenceKey,
  countIndependentKeys,
  dedupeByIndependenceKey,
} from "./independence";
export {
  observationsFromResearchRun,
  extractComparableMetrics,
  searchResultCountIsNotTrendMetric,
} from "./observations";
export {
  computeVelocity,
  areMetricsComparable,
  summarizeChannels,
  synthesizeDirection,
  synthesizeMomentum,
  synthesizeDurability,
  assessCompetitionDensity,
  assessConfidence,
  detectEventSpike,
} from "./analyze";
export {
  assessTrendReadiness,
  compareTrendRuns,
  isStaleForCurrentTrend,
} from "./gate";
export { buildTrendProfile, formatTrendProfile } from "./profile";
export {
  runTrendAnalysis,
  opportunityTrendFit,
  type RunTrendAnalysisOpts,
  type TrendAnalysisResult,
} from "./engine";
export {
  saveTrendProfile,
  loadTrendProfile,
  listTrendProfiles,
} from "./persistence";
export {
  projectTrendProfile,
  rebuildTrendProjections,
  trendNoteRelPath,
} from "./obsidian";
export {
  analyzeBookGenreTrends,
  analyzeVideoTopicTrends,
  analyzeEtsyThemeTrends,
  analyzeSoftwareMarketTrends,
  analyzeOpportunityTrends,
  formatBusinessStrategyTrendBrief,
} from "./consumers";
