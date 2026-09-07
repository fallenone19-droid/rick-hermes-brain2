/**
 * Research Cost Optimization Stage 1 — public API.
 */
export * from "./types";
export {
  KNOWN_SOURCE_SEEDS,
  listKnownSources,
  upsertKnownSource,
  markKnownSourceFetched,
  matchKnownSources,
  inferAccessMode,
} from "./known-sources";
export {
  planResearchAccess,
  browserEscalationStatus,
  type PlanResearchAccessOpts,
} from "./router";
export {
  chunkCleanText,
  selectRelevantChunks,
  scoreChunkRelevance,
  tokensSavedEstimate,
  detectJsRequired,
} from "./chunk";
export {
  classifyContentChange,
  normalizeMainContent,
  normalizedContentHash,
  rawContentHash,
  evidenceCompatibleHash,
} from "./change-detect";
export {
  getSourceCacheEntry,
  saveSourceCacheEntry,
  listSourceCacheHistory,
  getNegativeCache,
  recordNegativeCache,
  canonicalResearchUrl,
} from "./source-cache";
export {
  emptyAccounting,
  appendCostLedger,
  readCostLedger,
  getCostDashboardSnapshot,
  finalizeTokenSavings,
} from "./accounting";
