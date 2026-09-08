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
} from "./notifications";
export {
  listNotifications,
  appendNotification,
  findNotificationByRunResult,
  notificationsStorePath,
} from "./notification-persistence";
export {
  createDiscordNotifier,
  discordLiveStatus,
  FixtureDiscordNotifier,
  WebhookDiscordNotifier,
} from "./discord-notifier";
