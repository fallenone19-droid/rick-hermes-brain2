export {
  DISCORD_HUMAN_GATE_SCHEMA,
  HUMAN_GATE_CHANNEL_NAME,
  ALLOWED_GATED_ACTION_MERGE,
  ALLOWED_GATED_ACTION_ROADMAP_ADVANCE,
  ROADMAP_TRANSITION_SCOPE,
  type DiscordHumanGate,
  type HumanGateChannelBinding,
  type HumanGateStatus,
  type HumanGateType,
  type ExactRevalidateInput,
  type RevalidateResult,
  type DiscordGateInteraction,
} from "./types";

export {
  bindVerifiedApprovalsChannelId,
  unresolvedApprovalsChannelBinding,
  assertLiveDispatchAllowed,
} from "./channel-binding";

export {
  VERIFIED_RICKS_APPROVALS_CHANNEL_ID,
  VERIFIED_RICKS_APPROVALS_CHANNEL_NAME,
  resolveVerifiedApprovalsChannelBinding,
  isAuthorizedApproverIdentity,
} from "./verified-channel";

export {
  createDurableHumanGate,
  loadHumanGate,
  attachDiscordMessageId,
  applyDiscordDecision,
  applyDetailsInteraction,
  revalidateExactGate,
  markGateStale,
  consumeHumanGateOnce,
  listApprovedUnconsumedGates,
  listGateStoreDirs,
  type CreatePrMergeGateInput,
  type ConsumeResult,
} from "./gate-store";

export {
  enqueueOfflineApprovedRecoveries,
} from "./offline-approved-recovery";

export {
  STALE_BASE_ADVANCED,
  SUPERSEDED_WITHOUT_EXECUTION,
  classifyApprovedGateBaseBind,
  markStaleAndPrepareBaseReconciliation,
  markSupersededWithoutExecution,
  isBoundHeadContainedInOriginMain,
  resolveOriginMainSha,
  fetchLivePrBaseSha,
} from "./stale-base-reconciliation";

export {
  FixtureDiscordHumanGateAdapter,
  describeChannelPolicy,
  type DiscordHumanGateAdapter,
  type DiscordGateDispatchResult,
} from "./discord-adapter";

export {
  LiveDiscordHumanGateAdapter,
  BotApiDiscordTransport,
  FixtureLiveDiscordTransport,
  buildHumanGateMessageContent,
  buildHumanGateComponents,
  describeLiveDispatchReadiness,
  type LiveDiscordTransport,
} from "./live-discord-adapter";

export {
  mapLiveDiscordInteraction,
  validateInteractionBindings,
  encodeGateCustomId,
  decodeGateCustomId,
  decodeHumanGateCustomId,
  type LiveGateInteractionInput,
  type LiveGateInteractionResult,
  type InteractionBindingClaim,
} from "./interaction-mapping";

export {
  processRickHumanGateComponentInteraction,
  fixtureAcknowledge,
  type ProcessComponentInteractionOpts,
  type ProcessComponentInteractionResult,
  type RawComponentInteraction,
  type AckResult,
  type InteractionAckMethod,
} from "./interaction-runtime";

export {
  reconcileGateAfterRestart,
  type RestartReconcileInput,
  type RestartReconcileResult,
  type MergeNetworkResult,
} from "./restart-recovery";

export {
  materializeRuntimeGate,
  validateSourceGate,
  validateDestinationGate,
  resolveAllowlistedSourcePath,
  resolveRuntimeGateStoreDir,
  listAllowlistedSourceDirs,
  listTrustedGateRoots,
  assertTrustedSourceStoreNotSymlinkEscape,
  RUNTIME_GATE_STORE_DIRNAME,
  TEST_ONLY_SCOPE,
  PRODUCTION_MERGE_SCOPE,
  type MaterializeBindExpect,
  type MaterializeResult,
} from "./runtime-materialize";

export {
  assertPrBaseIsMain,
  validateHandoffNoDuplicateActiveKeys,
  validateHandoffMachineReceiptArchitecture,
  assertBranchUnchangedAfterReview,
  assertReadyToFreeze,
  parsePrBaseFromOriginView,
  REQUIRED_PR_BASE_REF,
  HANDOFF_SINGLETON_ACTIVE_KEYS,
  HANDOFF_REPEATABLE_ACTIVE_KEYS,
  MACHINE_RECEIPT_BIND_KEYS,
  type PrBaseCheckResult,
  type HandoffDupResult,
  type FreezeMutationResult,
} from "./freeze-gates";

export {
  requireExplicitPrBaseRef,
  revalidatePostSupervisorRemoteBind,
  preMergeAuthoritativeRevalidate,
  fetchAuthoritativePrMetadata,
  recomputeCompleteDiffSha256,
  ensureRevalidationCommitsFetched,
  isRevalidateInfraUnavailableReason,
  REVALIDATE_INFRA_UNAVAILABLE_REASONS,
  parsePrHeadFromOriginView,
  assertFullSha40,
  requireLiveAuthoritativeMetadata,
  requireTestOnlyAuthoritativeMetadata,
  isTestOnlyAuthorityInjection,
  normalizeAuthoritativeMetadata,
  type RemoteBindExpect,
  type RemoteRevalidateResult,
  type PreMergeAuthoritativeResult,
  type PreMergeRevalidationState,
  type AuthoritativePrMetadata,
  type LiveAuthoritativePrMetadata,
  type TestFixtureAuthoritativePrMetadata,
  type TestOnlyAuthorityInjection,
  type RevalidateMode,
} from "./remote-revalidate";

export {
  selectNextEligibleSafeTask,
  selectNextEligibleSafeTaskFromLedger,
  isWaitingKind,
  type SelectableTask,
  type TaskSelectionResult,
} from "./task-selector";

export {
  freezeAndSubmitComplete,
  createHumanGateAfterSupervisorApprove,
  beginRequestChangesRepairCycle,
  type CompleteAutoSubmitInput,
  type CompleteAutoSubmitResult,
} from "./complete-auto-submit";

export {
  executeAuthorizedMerge,
  assertPreMergeExactState,
  createFixtureMergeDriver,
  type MergeDriver,
  type AuthorizedMergeInput,
  type LiveAuthorizedMergeInput,
  type TestAuthorizedMergeInput,
  type AuthorizedMergeResult,
} from "./authorized-merge";

export {
  enqueuePostApproveAutoSync,
  POST_APPROVE_AUTO_SYNC_SCHEMA,
  type PostApproveAutoSyncRequest,
} from "./post-approve-auto-sync";

export {
  clearStaleApprovedPendingResume,
  clearOrphanWaitingMergeRows,
  type ClearStaleApprovedResumeResult,
} from "./clear-stale-approved-resume";

export {
  waitBoundHeadThenQueueAutoSync,
  processCloudLandAutoSyncAfterApprove,
  postAutoSyncResultToApprovals,
  cloudLandWaitBackoffMs,
  CLOUD_LAND_AUTO_SYNC_WAIT_MAX_MS_DEFAULT,
  CLOUD_LAND_AUTO_SYNC_WAIT_SCHEMA,
  type CloudLandAutoSyncWaitResult,
} from "./cloud-land-auto-sync-wait";

export {
  executeApprovedResumeMerges,
  createWakeConsumerMergeDriver,
  shouldSkipLocalApprovedResumeMerge,
  writePcMergeControlCenterReport,
  CLOUD_LAND_HOST_SKIP_LOCAL_MERGE,
  LOCAL_MERGE_CREDS_UNAVAILABLE,
  OWNER_BOOTSTRAP_GIT_PUSH_FORBIDDEN,
  PC_MERGE_CC_REPORT_SCHEMA,
  type ApprovedResumeMergeAttempt,
} from "./approved-resume-merge";

export {
  DEFAULT_ORIGIN_BIN,
  resolveOriginBin,
  runOrigin,
  ensurePrPublished,
  type OriginBinResolution,
} from "./origin-bin";

export {
  selectNextGateForAutoDispatch,
  verifyPendingGateForAutoDispatch,
  isIgnorableAutoDispatchSkip,
  BATCH_DISPATCH_ENABLED,
  assertIdentityCurrentForDispatch,
  loadDiscordIdentityForAutoDispatch,
  listDiscordIdentityCandidatePaths,
  resolveHermesHomeForWsl,
  stripUtf8Bom,
  DISCORD_RICK_IDENTITY_FILENAME,
  hasAutoDispatchReceipt,
  writeAutoDispatchReceipt,
  writeAutoDispatchControlCenterReport,
  AUTO_DISPATCH_RECEIPT_SCHEMA,
  AUTO_DISPATCH_CC_REPORT_SCHEMA,
  type AutoDispatchDecision,
  type DiscordIdentitySnapshot,
} from "./auto-dispatch-gates";

export {
  supervisorApproveToHumanGate,
  runCompleteToSupervisorPath,
  handleHumanGateInteraction,
  runAuthorizedMergePath,
  continueAfterWaiting,
  recoverGate,
  SLICE_B_MAX_AUTONOMOUS_REPAIR_CYCLES,
} from "./workflow";

export {
  persistWaitingTask,
  clearWaitingTask,
  loadWaitingLedger,
  waitingImpliesRoadmapExhausted,
  emptyWaitingLedger,
  beginForegroundHumanWait,
  parkExpiredForegroundWaits,
  markApprovedPendingResume,
  findWaitingTaskByGateId,
  listByKind,
  foregroundWaitMs,
  DEFAULT_FOREGROUND_WAIT_MS,
  type WaitingKind,
  type WaitingTask,
  type WaitingTaskLedger,
} from "./waiting-tasks";

export {
  enqueueControllerWake,
  listPendingWakeEvents,
  acknowledgeWakeEvent,
  classifyWakeAgainstGate,
  listWakeInboxDirs,
  CONTROLLER_WAKE_EVENT_SCHEMA,
  WAKE_INBOX_DIRNAME,
  RUNTIME_WAKE_INBOX_DIRNAME,
  type ControllerWakeEvent,
  type WakeReason,
  type EnqueueWakeResult,
} from "./wake-inbox";

export {
  canEnterApprovedResume,
  describeSafeBoundary,
  safeBoundaryFromControllerPhase,
  UNSAFE_ATOMIC_PHASES,
  type SafeBoundaryState,
} from "./safe-boundary";

export {
  armForegroundHumanGateWait,
  tickParkContinueScheduler,
  snapshotHumanGateScheduler,
  type SchedulerTickResult,
} from "./park-continue-scheduler";
export { buildParkContinueCandidates } from "./park-continue-candidates";

export {
  reconcileAutonomousControllerState,
  type ReconcileResult,
  type ReconcileEvidence,
} from "./controller-reconcile";

export {
  armForegroundDeadlineWake,
  cancelForegroundDeadlineArm,
  fireOverdueDeadlineArms,
  acknowledgeFiredDeadlineArms,
  listDeadlineArms,
  listDeadlineArmDirs,
  DEADLINE_ARM_SCHEMA,
  DEADLINE_ARMS_DIRNAME,
  RUNTIME_DEADLINE_ARMS_DIRNAME,
  type ControllerDeadlineArm,
  type DeadlineArmStatus,
} from "./deadline-arm";

export {
  buildHumanGateObservability,
  handoffControllerResumedIsNotAuthority,
  type HumanGateObservability,
} from "./observability";

export {
  ingressExactGateBytes,
  assertGateInAllowlistedIngress,
  writeGateObjectToAllowlistedIngress,
  type GateIngressResult,
} from "./gate-ingress";

export {
  RICK_GATES_REF_PREFIX,
  RICK_GATES_BUNDLE_KIND,
  RICK_GATES_POLL_INTERVAL_MINUTES,
  gateRefName,
  buildGateRefBundle,
  publishGateToRickGatesRef,
  deleteRickGatesRef,
  markGateSupersededOnDisk,
  reconcileLandedGateOnDisk,
  listRemoteRickGateRefs,
  fetchVerifyAndMaterializeGateRef,
  pollRickGatesRefs,
  listPendingUndispatchedPrGates,
  type GateRefBundle,
  type PublishGateRefResult,
  type MaterializeGateRefResult,
  type PollRickGatesResult,
  type DeleteGateRefResult,
} from "./gate-ref-transport";

export {
  assessPrMergeGateCurrency,
  fetchPrCurrencySnapshot,
  isPollMergeRaceStale,
  isSupersedeCurrencyReason,
  APPROVED_HEAD_ON_ORIGIN_MAIN,
  APPROVED_MERGE_IN_FLIGHT,
  GATE_SUPERSEDED_PR_MERGED,
  GATE_SUPERSEDED_PR_CLOSED,
  GATE_SUPERSEDED_HEAD_NOT_PR_TIP,
  GATE_SUPERSEDED_BASE_NOT_ORIGIN_MAIN,
  type GateCurrencyResult,
  type PrCurrencySnapshot,
} from "./gate-currency";

export {
  persistEngineeringLearning,
  loadEngineeringLearningLedger,
  type EngineeringLearningRecord,
} from "./engineering-learning";

export {
  MAX_AUTONOMOUS_REPAIR_CYCLES,
  buildConsolidatedRepairPlan,
  ingestRequestChangesFindings,
  requestChangesCreatesMergeGate,
  type ConsolidatedRepairPlan,
  type FailureClassFinding,
} from "./request-changes-orchestration";

export {
  requireExplicitTestOnlyWalls,
  metaOnlyTestOnlyWallsForbidden,
  type TestOnlyWallOk,
  type TestOnlyWallFail,
} from "./test-only-walls";

export {
  evaluateGatewaySingleton,
  evaluateGatewayTreeSingleton,
  classifyHermesGatewayProcessTree,
  isHermesGatewayRunCommandLine,
  parseStatusReportedInstanceCount,
  EXPECTED_GATEWAY_INSTANCE_COUNT_DEFAULT,
  type GatewaySingletonInput,
  type GatewaySingletonResult,
  type GatewayProcessNode,
  type GatewayTreeClassification,
  type GatewayTreeSingletonResult,
} from "./gateway-singleton";

export {
  inspectAuthorityWalls,
  assertAuthorityWallsClosed,
  STANDING_LIVE_AUTHORITY_DECISION_D,
  STANDING_AUTHORITY_EXPANSION,
  type AuthorityWallSnapshot,
  type AuthorityWallCheck,
} from "./authority-walls";

export {
  assertNoReparseEscape,
  pathToLogicalSegments,
  type ReparseSegment,
} from "./windows-reparse-trust";

export {
  snapshotGitWorktree,
  assertGitWorktreeUnchanged,
  assertExternalReceiptPath,
  type GitWorktreeSnapshot,
} from "./post-freeze-git-wall";

export {
  ROADMAP_ITEM_PHASE_9,
  ROADMAP_ITEM_PHASE_10,
  ROADMAP_ITEM_PHASE_11,
  ROADMAP_ITEM_PHASE_12,
  ROADMAP_ITEM_PHASE_13,
  ROADMAP_ITEM_PHASE_14,
  ROADMAP_ITEM_PHASE_15,
  ROADMAP_ITEM_CC_10_SLICE_2,
  ROADMAP_ITEM_CC_11,
  ROADMAP_ITEM_AUTONOMOUS_MVP,
  displayRoadmapItem,
  resolveNextExistingRoadmapItem,
  createRoadmapTransitionGate,
  buildRoadmapTransitionMessageContent,
  buildRoadmapTransitionComponents,
  createAndNotifyRoadmapTransition,
  requestRoadmapTransitionAfterComplete,
  revalidateRoadmapTransitionGate,
  executeAuthorizedRoadmapAdvance,
  handleRoadmapTransitionInteraction,
  type RoadmapItemStatus,
  type NextRoadmapResolution,
  type CreateRoadmapTransitionGateInput,
  type RoadmapAdvanceResult,
} from "./roadmap-transition";
