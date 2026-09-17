/** Rick Development Orchestrator — Stage Runner V1 + notifications */

export type * from "./contracts";
export type * from "./notification-types";
export {
  ensureCanonicalRoadmap,
  buildDefaultRoadmap,
  nextApprovedStage,
  nextPlannedStage,
  getStage,
  setStageStatus,
} from "./roadmap";
export {
  runOrchestrator,
  orchestratorStatus,
  orchestratorNext,
} from "./stage-runner";
export { applyResumeAction } from "./resume";
export { formatStopPacket, persistStopPacket } from "./audit-packet";
export { getDevelopmentDashboard } from "./read-model";
export {
  __resetDevOrchestratorStore,
  loadRoadmap,
  loadCheckpoint,
  loadRuns,
  ROADMAP_PATH,
  CHECKPOINT_PATH,
  REPORTS_DIR,
} from "./persistence";
export { canStartStage, canAutoContinue } from "./stage-policy";
export { detectScopeCreep } from "./evidence";
export {
  projectCheckpointNote,
  projectRoadmapNote,
} from "./obsidian";
export {
  NOTIFY_STOP_RESULTS,
  shouldNotify,
  buildNotificationPayload,
  formatNotificationMessage,
  formatBuildAlert,
  notifyOnStageStop,
  resolveNotifyResult,
  checksFromCommandResults,
  checksFromPacketNamedResults,
  parseCheckText,
  mapChecks,
  hashStopPacket,
  buildDeliveryKey,
} from "./notifications";
export {
  listNotifications,
  appendNotification,
  findNotificationByRunResult,
  findNotificationByDeliveryKey,
  notificationsStorePath,
} from "./notification-persistence";
export {
  createDiscordNotifier,
  discordLiveStatus,
  FixtureDiscordNotifier,
  WebhookDiscordNotifier,
} from "./discord-notifier";
export {
  detectQuotaError,
  detectQuotaFromResults,
  pauseForQuota,
  loadResumeState,
  saveResumeState,
  clearResumeState,
  mayResumeFromQuotaPause,
  resumeFromQuotaPause,
  RESUME_STATE_PATH,
} from "./quota-recovery";
export type { QuotaPauseKind, ResumeState } from "./quota-recovery";
export { isQuotaStopReason, packetStatus, isBlockedReason } from "./stop-gates";
export { runAutomationLoop, __resetAutomationStage2Store } from "./automation-loop";
export { formatAutomationStatus } from "./automation-status";
export {
  loadAutomationState,
  saveAutomationState,
  emptyAutomationState,
  markCompletion,
  isCompleted,
  buildIdempotencyKey,
  AUTOMATION_STATE_PATH,
} from "./automation-state";
export {
  loadPendingReview,
  savePendingReview,
  emptyPendingReview,
  PENDING_REVIEW_PATH,
} from "./pending-review";
export {
  loadPendingApproval,
  savePendingApproval,
  requestStageApproval,
  approvePendingApproval,
  approveStageForAutomation,
  rejectPendingApproval,
  consumeApprovedApproval,
  PENDING_APPROVAL_PATH,
} from "./pending-approval";
export { ensureRepoFreshness, inspectWorktreeDirty } from "./repo-freshness";
export {
  classifyDirtyWorktree,
  isManagedStatePath,
  parsePorcelainPaths,
  validateManagedStateFile,
  MANAGED_STATE_EXACT_REL_PATHS,
  MANAGED_STATE_DIR_PREFIXES,
  STATIC_CANONICAL_REL_PATHS,
} from "./managed-state";
export type { WorktreeClassification } from "./managed-state";
export {
  loadStageRuntime,
  saveStageRuntime,
  setStageRuntimeEntry,
  applyStageRuntimeOverlay,
  loadEffectiveRoadmap,
  emptyStageRuntime,
  STAGE_RUNTIME_PATH,
} from "./stage-runtime";
export { decideResumeAction } from "./resume-engine";
export { writeAtomicFile, writeAtomicJson } from "./atomic";
export { classifyRecoverable, classifyIntegrity } from "./recovery";
export { loadLastRun, recordAutomationWake } from "./run-ledger";
export {
  evaluateAutoApprovalEligibility,
  hashRoadmap,
  hashStageSpec,
  AUTO_APPROVAL_POLICY_VERSION,
} from "./auto-approval-policy";
export {
  issueAutoApproval,
  findAutoApprovalForStage,
  __resetAutoApprovalLedger,
  AUTO_APPROVAL_LEDGER_PATH,
} from "./auto-approval";
export type { AutoApprovalRecord } from "./auto-approval";
export {
  classifySourceOutput,
} from "./source-output";
export type { SourceOutputClass } from "./source-output";
export {
  captureSourceBaseline,
  attributeSourceChangesSinceBaseline,
  baselineFromKnownCommit,
  hashSourceBaseline,
  collectorForbidsHeadTildeFallback,
  applyBaselineToAutomationState,
  applyBaselineToDevelopmentOutput,
  toPersistedSourceBaseline,
} from "./source-baseline";
export type {
  SourceRunBaseline,
  SourceAttributionResult,
  PersistedSourceBaseline,
} from "./source-baseline";
export {
  loadDevelopmentOutput,
  saveDevelopmentOutput,
  emptyDevelopmentOutput,
  computeDiffHash,
  DEVELOPMENT_OUTPUT_PATH,
  __resetDevelopmentOutput,
  deriveMergeState,
  clearDevelopmentOutputIfMerged,
} from "./development-output";
export type { DevelopmentOutputManifest } from "./development-output";
export {
  evaluateAutoMergeEligibility,
  AUTO_MERGE_POLICY_VERSION,
  classifySafeAutoMergeClass,
  VIRTUAL_CREATOR_CHARACTER_ENGINE_STAGE_ID,
  VIRTUAL_CREATOR_CONTENT_FACTORY_STAGE_ID,
  VIRTUAL_CREATOR_CONSISTENCY_SYSTEM_STAGE_ID,
  CONTENT_FACTORY_ALLOWED_PACKAGE_SCRIPTS,
  CONSISTENCY_SYSTEM_ALLOWED_PACKAGE_SCRIPTS,
  isVirtualCreatorCharacterEngineSafePath,
  isVirtualCreatorContentFactorySafePath,
  isVirtualCreatorConsistencySystemSafePath,
  isContentFactoryPackageJsonScriptOnlyChange,
  isConsistencySystemPackageJsonScriptOnlyChange,
} from "./merge-policy";
export {
  prepareDevelopmentPrHandoff,
  reconcileMergeStatus,
  attemptSafeAutoMerge,
  FixturePrHandoffDriver,
  buildPrTitle,
  buildPrBody,
} from "./pr-handoff";
export type { PrHandoffDriver } from "./pr-handoff";
export {
  buildOriginMergeChildEnv,
  selectOriginMergeAuthSource,
  probeOriginMergeSecretPresence,
  ambientTokenWouldOverrideApiKey,
  assertParentEnvUnchanged,
  mergeReceiptContainsSecrets,
  dryOriginMergeAuthCapability,
  runOriginPrMergeAuthorized,
  OriginCliPrHandoffDriver,
  createOrdinaryOriginMergeDriver,
} from "./origin-merge-auth";
export type {
  OriginMergeAuthSource,
  OriginMergeChildEnvResult,
  OriginMergeReceipt,
} from "./origin-merge-auth";
export { trySafeAutoProgression, tryWakeAutoApproval, stageBranchName } from "./safe-progression";
export {
  notifyAutoApprovalDenied,
  notifyMergeRequired,
} from "./stage22-notify";
export {
  withIsolatedRegressionState,
  runRegressionIsolated,
  runNpmScriptIsolated,
  captureProtectedStateFingerprint,
  fingerprintDiffs,
  isProtectedRelPath,
  NESTED_TEST_STATE_POLLUTION,
  ISOLATION_RESTORE_FAILED,
  ISOLATION_ENV_MARKER,
  PROTECTED_EXACT_REL_PATHS,
  PROTECTED_DIR_PREFIXES,
} from "./test-isolation";
export type {
  StateFingerprint,
  IsolationRunResult,
  IsolationStatus,
} from "./test-isolation";

export {
  recordWake,
  loadLastWake,
  parseWakeReason,
  WAKE_LEDGER_PATH,
  LAST_WAKE_PATH,
} from "./wake-ledger";
export type { WakeReason, WakeRecord } from "./wake-ledger";
export { decideCursorSpawn } from "./cursor-spawn-policy";
export type { CursorSpawnDecision } from "./cursor-spawn-policy";
export {
  emptyUsageSnapshot,
  loadUsageSnapshot,
  saveUsageSnapshot,
  hashEvidenceInput,
  planValidationTiers,
  selectValidationPolicy,
  commandsForTier,
  sizeCompactReviewPacket,
  canReuseOpenAiReview,
  recordDuplicateWorkAvoided,
  assertNoIdlePollingWorker,
  summarizeUsageForAudit,
  USAGE_TELEMETRY_PATH,
} from "./usage-efficiency";
export type {
  ValidationTier,
  ValidationPolicyTier,
  UsageEfficiencySnapshot,
  ReviewPacketBudget,
  UsageAuditSummary,
} from "./usage-efficiency";
export {
  classifyFailure,
  isHumanGatedFailure,
  openRepairLedger,
  recordRepairAttempt,
  resolveMaxRepairAttempts,
  REPAIR_LEDGER_PATH,
  DEFAULT_MAX_REPAIR_ATTEMPTS,
  HARD_MAX_REPAIR_ATTEMPTS,
} from "./bounded-repair";
export type {
  FailureClass,
  RepairAttempt,
  RepairLedger,
} from "./bounded-repair";
export {
  buildSlimReviewPacket,
  estimateReviewPacketBytes,
} from "./slim-review-packet";
export type { SlimReviewPacket } from "./slim-review-packet";
export {
  escalationKindFromFailure,
  formatEscalationMessage,
  loadEscalationState,
  raiseHumanEscalation,
  ESCALATION_STATE_PATH,
} from "./human-escalation";
export type { EscalationKind, HumanEscalation } from "./human-escalation";
export {
  loadSoakSummary,
  recordSoakEvent,
  SOAK_EVENTS_PATH,
  SOAK_SUMMARY_PATH,
} from "./soak-telemetry";
export type { SoakEventType, SoakEvent, SoakSummary } from "./soak-telemetry";
export { runUnattendedAcceptance } from "./unattended-acceptance";
export type {
  UnattendedAcceptanceCheck,
  UnattendedAcceptanceResult,
} from "./unattended-acceptance";
