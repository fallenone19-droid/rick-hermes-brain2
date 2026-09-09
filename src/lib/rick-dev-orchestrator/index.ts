/** Rick Development Orchestrator — Stage Runner V1 + notifications */

export type * from "./contracts";
export type * from "./notification-types";
export {
  ensureCanonicalRoadmap,
  buildDefaultRoadmap,
  nextApprovedStage,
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
