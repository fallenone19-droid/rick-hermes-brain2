/**
 * Control Deck Analytics Bridge Stage 1 — public API.
 * READ-ONLY ingestion bridge. No publish/spend/account mutation.
 */
export * from "./types";
export {
  createHttpAdapter,
  createUnavailableAdapter,
  createFixtureAdapter,
  resolveAdapter,
} from "./adapter";
export { mapControlDeckMetricName, toRickEntityId } from "./mapping";
export { syncControlDeckAnalytics } from "./sync";
export {
  getLastSyncedAt,
  listSyncRuns,
  getLatestSyncRun,
  loadSyncBounds,
  saveSyncBounds,
  __resetControlDeckAnalyticsStore,
} from "./persistence";
export {
  controlDeckSchedulerTick,
  startControlDeckScheduler,
  stopControlDeckScheduler,
  getControlDeckSchedulerState,
} from "./scheduler";
export {
  getControlDeckStatus,
  getControlDeckBusinessSnapshot,
  getControlDeckCommandCenterRead,
} from "./read-model";
export { WIFE_CREATOR_BRAND_GROUP, mapBusinessToBrandChannel } from "./brand-prep";
export { projectControlDeckAnalyticsNote } from "./obsidian";
export { appendControlDeckEvent } from "./events";
export { newCdId } from "./ids";
