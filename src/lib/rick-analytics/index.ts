/**
 * Rick Analytics Engine Stage 1 — public API.
 * Provenance-first. No native marketplace APIs.
 */
export * from "./types";
export {
  METRIC_CATALOG,
  KPI_BUNDLES,
  PLATFORM_METRIC_PREP,
  getMetricDefinition,
  listMetricCatalog,
} from "./catalog";
export { ingestMetric, importCsvRows } from "./ingest";
export {
  aggregateMetric,
  deriveMetrics,
  comparePeriods,
} from "./derive";
export {
  recordMetric,
  createBusinessSnapshot,
  getPortfolioSnapshot,
  createGoal,
  evaluateGoal,
  detectAnomalies,
  compareMetricPeriods,
  emitAnalyticsOutcome,
  getInternalMetricSeries,
  analystCompareFromAnalytics,
  getMetricHistory,
  formatSnapshotReport,
} from "./engine";
export {
  listObservations,
  getObservation,
  listSnapshots,
  listGoals,
  listAnomalies,
  __resetAnalyticsStore,
} from "./persistence";
export {
  emitAnalyticsEvent,
  listAnalyticsEvents,
  __resetAnalyticsEvents,
} from "./events";
export {
  getBusinessSnapshotRead,
  getPortfolioSnapshotRead,
  getMetricHistoryRead,
  getGoalStatusRead,
  getAnomaliesRead,
  getAnalyticsQualityRead,
  getAnalyticsDashboard,
} from "./read-model";
export { projectAnalyticsNote } from "./obsidian";
export { resolveWindow, previousComparablePeriod } from "./windows";
export { newAnalyticsId } from "./ids";
