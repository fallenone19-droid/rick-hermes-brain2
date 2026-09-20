/**
 * Night Shift discovery guard — consult completed fingerprints before new tasks.
 * Also exports session controller / spawn gate / worker lease (Phases 1–3).
 */
export {
  COMPLETED_FINGERPRINT_REGISTRY,
  matchDiscoveryAgainstCompleted,
  listActiveOrdinaryBacklogIds,
  buildTaskIdFingerprintIndex,
  __resetTaskIdFingerprintIndexForTests,
} from "./completed-fingerprints";
export type {
  CompletedFingerprint,
  CompletedFingerprintRegistry,
  DiscoveryCandidateInput,
  DiscoveryDisposition,
  DiscoveryDispositionKind,
  SupersededPrRecord,
} from "./types";

export type {
  NightShiftTaskState,
  NightShiftPhase,
  NightShiftSessionEventKind,
  LeaseState,
  NightShiftTask,
  NightShiftWorkerLease,
  NightShiftSessionEvent,
  NightShiftSessionState,
  ActiveExecutionInterval,
  SpawnGateInput,
  SpawnGateResult,
} from "./task-types";

export {
  evaluateSpawnGate,
  evaluateSpawnGateWithLeases,
} from "./spawn-gate";

export {
  DEFAULT_LEASE_MS,
  makeWorkerId,
  acquireTaskLease,
  heartbeatLease,
  releaseLease,
  reclaimStaleLease,
  markLeaseExpired,
  findActiveLeaseForTask,
  transitionLeaseState,
} from "./worker-lease";

export {
  unionIntervalDurationMs,
  sessionWallClockMs,
  recomputeActiveWorkMsFromIntervals,
  syncActiveWorkMsFromIntervals,
  openActiveExecutionInterval,
  closeActiveExecutionInterval,
  closeAllOpenActiveExecutionIntervals,
  assertActiveWorkWithinWallClock,
  isFabricatedActiveWorkDeltaRejected,
} from "./active-work-accounting";

export {
  createNightShiftSession,
  admitCandidate,
  selectNextTask,
  startTask,
  parkHumanAndContinue,
  parkHumanAndContinueWithFallback,
  selectNonStackFallbackTask,
  beginRepair,
  recordTaskProgress,
  completeTask,
  computeActiveWorkMsDeltaFromStartedAt,
  resolveCompleteTaskActiveWorkMsDelta,
  advanceOnEvent,
  reclaimAbandonedWorkers,
  resumeSession,
  endSession,
  evaluateNextMutationAutoStartGate,
  recordActiveWorkMs,
  checkpointActiveWorkOnProcessExit,
  hashesMatch,
  hashesMatchAgainstTip,
  isForbiddenNightShiftMutation,
  resolveBlockAndContinue,
  reconcileActiveSession,
  normalizeSessionHygiene,
  evaluateSessionCompletionGate,
  assertActiveSessionHasTaskOrEligibleWork,
  MINIMUM_ACTIVE_WORK_MS,
} from "./session-controller";
export type {
  EarlyStopReason,
  SessionCompletionGate,
  FallbackCandidate,
  ResolveBlockKind,
} from "./session-controller";

export {
  buildFailureFixture,
  allFailureModeKinds,
  applyFailureRecovery,
  fixtureDigest,
} from "./failure-fixtures";
export type { FailureModeKind, FailureModeFixture } from "./failure-fixtures";

export {
  seedRunningTaskForRecovery,
  applyFailureFixtureToSession,
  runFailureRecoveryMatrix,
} from "./failure-session-recovery";
export type { SessionRecoveryResult } from "./failure-session-recovery";

export {
  evaluateHashBinding,
  hashExactDiffBytes,
  computeCurrentPrDiffHash,
  validateHashBindingAgainstTip,
  detectSourceChangedAfterReview,
  advanceReviseLoop,
  hashBindingDigest,
  bindingVerdictReceiptDigest,
} from "./hash-binding";
export type {
  HashBindingInput,
  HashBindingVerdict,
  ReviseLoopState,
  ComputeCurrentPrDiffHashOpts,
  ComputeCurrentPrDiffHashResult,
} from "./hash-binding";

export {
  buildStatusFromSession,
  loadSessionFile,
  saveSessionFile,
  reloadSessionAndReclaim,
  bootResumeNightShiftFromDurableState,
  reclaimAbandonedWorkersAndPersist,
  completeTaskAndPersist,
  recordTaskProgressAndPersist,
  hermesSessionMirrorPath,
  syncHermesSessionMirror,
  isCanonicalNightShiftSessionPath,
  findCanonicalHandoff,
  loadNightShiftStatus,
} from "./status";
export type { NightShiftStatusSnapshot } from "./status";

export {
  RESTART_TRIGGER_CAPABILITY_INVENTORY,
  makeContinuationEvent,
  createContinuationStore,
  loadContinuationStore,
  saveContinuationStore,
  commitContinuationEvent,
  claimContinuationTrigger,
  buildProcessExitHandoff,
  needsProcessRestart,
  bestExistingTrigger,
  newInfraRequiredForProductionRestart,
  defaultContinuationStorePaths,
  persistTaskCompletedContinuation,
} from "./continuation-trigger";
export type {
  ContinuationEventKind,
  ContinuationEvent,
  TriggerReceipt,
  TriggerReceiptStatus,
  ProcessExitHandoff,
  RestartTriggerMechanismId,
  RestartTriggerCapability,
  ContinuationStore,
} from "./continuation-trigger";

export {
  createPipelineState,
  advancePipeline,
  resumePipelineAfterRepair,
  runOrdinaryPipelineHappyPath,
  accruePipelineActiveWork,
  applyPipelineDoneToSession,
  mapPipelineFailureToFixtureKind,
  bridgePipelineFailureToSession,
  mapFixtureKindToPipelineFailure,
} from "./pipeline";
export type {
  PipelineStep,
  PipelineFailureKind,
  PipelineState,
} from "./pipeline";

export {
  benchDiscoveryGuard,
  benchTaskIdIndex,
  quickTaskLookup,
  registrySize,
  capturePerfBaseline,
  comparePerfBaseline,
} from "./perf";
export type { PerfSample, NightShiftPerfBaseline } from "./perf";

export {
  listLeftoverFixtureDirs,
  cleanupLeftoverFixtureDirs,
  LEFTOVER_FIXTURE_DIR_NAMES,
} from "./fixture-hygiene";

export {
  ONE_OPEN_ORDINARY_MUTATION_UNIT_MAX,
  isActiveOrdinaryMutationTask,
  listOpenOrdinaryMutationTasks,
  countOpenOrdinaryMutationUnits,
  evaluateMutationSerializationGate,
  makeMutationUnitId,
  openMutationUnit,
  closeMutationUnit,
  isMergedButNotPostmergeVerified,
  assertTaskCloseoutRequiresFingerprint,
} from "./mutation-unit";
export type {
  MutationUnitLifecycle,
  MutationUnitRecord,
} from "./mutation-unit";

export {
  DEFAULT_OWNERSHIP_REGISTRY_PATH,
  createEmptyOwnershipRegistry,
  loadOwnershipRegistry,
  saveOwnershipRegistry,
  evaluateOpenPrDispositionGate,
  evaluateBranchWorktreeOwnershipGate,
  evaluatePreMutationOwnershipGates,
  upsertOpenPrDisposition,
  upsertBranchWorktreeOwnership,
} from "./ownership-registry";
export type {
  OpenPrDispositionKind,
  OpenPrDisposition,
  BranchWorktreeOwnership,
  OwnershipRegistry,
} from "./ownership-registry";

export { buildMorningLedger } from "./morning-ledger";
export type { NightShiftMorningLedger } from "./morning-ledger";
