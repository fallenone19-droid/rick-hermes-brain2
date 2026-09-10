export type {
  AllowedVariationRule,
  ConsistencyCheck,
  ConsistencyComparison,
  ConsistencyConstraintState,
  ConsistencyContext,
  ConsistencyDecision,
  ConsistencyDimension,
  ConsistencyDriftFinding,
  ConsistencyHistoryEntry,
  ConsistencyIssue,
  ConsistencyProfile,
  ConsistencyProvenance,
  ConsistencyRepairAction,
  ConsistencyRepairPlan,
  ConsistencyRule,
  ConsistencyRuleId,
  ConsistencyScore,
  ConsistencySeverity,
  ConsistencySnapshot,
  ConsistencySystemStore,
} from "./types";

export {
  CONSISTENCY_RULES_VERSION,
  CONSISTENCY_SYSTEM_SAFETY,
} from "./types";

export {
  CONSISTENCY_STORE_RELATIVE,
  consistencyStorePath,
  emptyConsistencyStore,
  hashEntity,
  loadConsistencyStore,
  loadConsistencyStoreSafe,
  saveConsistencyStore,
  sha256,
  shortId,
} from "./store";

export {
  DEFAULT_ALLOWED_VARIATION,
  RULE_CATALOG,
  getRule,
  isAllowedVariationAttribute,
  listRules,
} from "./rules";

export {
  applyRepairToNewContentVersion,
  assertConsistencySafetyLocked,
  buildConsistencyRepairPlan,
  compareContentConsistency,
  createConsistencySnapshot,
  detectConsistencyDrift,
  ensureConsistencyProfile,
  evaluateContentBatchConsistency,
  evaluateContentConsistency,
  evaluateStoredContentPackage,
  getConsistencyHistory,
  loadConsistencyContext,
  registerSeriesProfile,
} from "./engine";
export type {
  BatchConsistencyResult,
  EvaluateContentConsistencyInput,
  EvaluateContentConsistencyResult,
} from "./engine";

export {
  formatConsistencySystemReport,
  runConsistencySystemAcceptance,
} from "./acceptance";
export type { AcceptanceCheck, AcceptanceReport } from "./acceptance";
