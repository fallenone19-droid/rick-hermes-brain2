/**
 * Rick Autonomous Opportunity Scout Stage 1 — public API.
 */
export * from "./types";
export {
  DEFAULT_SCOUT_CONFIG,
  loadScoutConfig,
  saveScoutConfig,
  budgetFromConfig,
  cadenceToMs,
} from "./config";
export {
  listWorkTasks,
  getWorkTask,
  createWorkTask,
  updateWorkTask,
  createChildTask,
  markTaskRunning,
  markTaskCompleted,
  markTaskFailed,
  recoverOrphanedTasks,
  __replaceWorkTaskStore,
} from "./work-tasks";
export {
  startSafeScheduler,
  stopSafeScheduler,
  schedulerTick,
  getSafeSchedulerState,
  ensureScoutSchedule,
  pauseOpportunityScout,
  enableOpportunityScout,
} from "./scheduler";
export { assertBudget, consume, freshUsage } from "./budget";
export {
  normalizeOpportunityKey,
  classifyNovelty,
  dedupeCandidateBatch,
  jaccard,
  tokenSet,
} from "./dedupe";
export {
  listOpportunityMemory,
  upsertOpportunityMemory,
  markKilled,
  touchFromCandidate,
  __replaceMemoryStore,
} from "./memory";
export {
  DISCOVERY_SEED_BANK,
  discoverFromSeeds,
  discoverFromResearchText,
} from "./discovery";
export { screenCandidate, heuristicRankScore } from "./screen";
export { buildScoutValidationPlan } from "./validation-plan";
export {
  saveScoutRun,
  loadScoutRun,
  listScoutRuns,
  acquireScoutLock,
  releaseScoutLock,
  readScoutLock,
  countScoutRunsToday,
} from "./persistence";
export { emitScoutEvent, listScoutEvents, isSignificantFinding } from "./events";
export {
  raiseAttention,
  listAttention,
  acknowledgeAttention,
} from "./attention";
export {
  runOpportunityScout,
  getScoutStatus,
  type RunOpportunityScoutOpts,
  type ScoutEngineResult,
} from "./engine";
export {
  projectScoutRun,
  rebuildScoutProjections,
  formatScoutRunNote,
  scoutRunNoteRelPath,
} from "./obsidian";
