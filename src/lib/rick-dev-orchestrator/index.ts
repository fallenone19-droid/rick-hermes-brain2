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
