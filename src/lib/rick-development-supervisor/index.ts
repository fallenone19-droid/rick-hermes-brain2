/**
 * Public exports — Rick Development Supervisor Stage 1.
 */
export * from "./types";
export {
  SUPERVISOR_ROOT,
  SUPERVISOR_STATE_PATH,
  SUPERVISOR_RECEIPTS_DIR,
  SUPERVISOR_LINEAR_DIR,
  SUPERVISOR_REVIEWS_DIR,
  emptySupervisorState,
  loadSupervisorState,
  saveSupervisorState,
  saveSupervisorReceipt,
  saveSupervisorReviewRecord,
  __resetSupervisorStore,
  __setSupervisorRootForTests,
} from "./persistence";
export {
  hashExactDiff,
  buildSupervisorReviewPacket,
  serializePacketForProvider,
} from "./review-packet";
export {
  validateSupervisorDecision,
  type DecisionValidation,
} from "./decision-validator";
export {
  normalizeSupervisorVerdict,
  isRequestChangesVerdict,
  toExternalVerdictLabel,
  type ExternalSupervisorVerdict,
} from "./verdict-alias";
export { evaluateExternalPass } from "./external-pass";
export {
  buildSupervisorReceipt,
  persistSupervisorReceipt,
  assertNoSelfCertifiedPass,
} from "./receipts";
export {
  reviewWithSupervisor,
  type ReviewWithSupervisorOpts,
} from "./supervisor";
export {
  runSupervisorRevisionLoop,
  type RevisionLoopResult,
} from "./revision-loop";
export { selectNextCanonicalStage } from "./next-stage";
export {
  loadLinearStageIssue,
  saveLinearStageIssue,
  upsertLinearStageIssue,
  markLinearIssueApproved,
  markLinearIssueDone,
  listLinearStageIssues,
} from "./linear-handoff";
export {
  formatNextStageReady,
  nextStageReadyDeliveryKey,
  notifyNextStageReady,
  type NotifyNextStageReadyResult,
} from "./notifications";
export {
  wakeDevOrchestrator,
  ingestLinearApproval,
  type ApprovalIngestResult,
  type WakeResult,
} from "./approval-ingest";
export {
  CANONICAL_NEXT_STAGE_ID,
  runDevelopmentSupervisorEngine,
  prepareSelfCodingStage2Handoff,
  type SupervisorEngineResult,
} from "./engine";
export { runProductionSupervisorCloseout } from "./production-closeout";
export {
  classifyStandingAuthority,
  ownerApprovedMergeOverrideAllowed,
  STANDING_AUTHORITY_POLICY_VERSION,
} from "./standing-authority";
export {
  writeMajorStageAudit,
  loadMajorStageAudit,
  listMajorStageAudits,
  formatAuditMarkdown,
  type MajorStageAudit,
} from "./stage-audit";
export {
  loadControllerState,
  saveControllerState,
  applySupervisorDecision,
  advanceAfterPass,
  recordStagePassAndAudit,
  shouldResumeInsteadOfSpawn,
  notifyRoadmapExhausted,
  interruptForHuman,
  beginTaskLocalHumanGateWait,
  tickHumanGateParkContinue,
  emitObservationalRunAudit,
  runMechanicalCloseoutPhase,
  consultNightShiftDiscoveryForStage,
  nightShiftDiscoveryDisposition,
  CONTROLLER_POLICY_VERSION,
  MAX_AUTO_REVISION_CYCLES,
  type ControllerPhase,
  type ContinuousTickResult,
} from "./continuous-controller";
export {
  writeRickRunAudit,
  formatRickRunAuditMarkdown,
  formatRunCompleteBanner,
  DEFAULT_RUN_AUDIT_ARTIFACT_PATH,
  type RunAuditInput,
} from "./run-audit";
export {
  writeRickRunHandoff,
  formatRickRunHandoffMarkdown,
  formatHandoffEndBanner,
  buildHandoffArtifactPath,
  ARTIFACTS_DIR,
  LATEST_HANDOFF_POINTER_PATH,
  type RickRunHandoffInput,
  type HandoffCurrentResult,
  type WriteHandoffResult,
} from "./run-handoff";
