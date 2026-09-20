/**
 * Night Shift session / task / worker ownership types.
 * Ordinary internal engineering — no authority expansion.
 */

import type { DiscoveryDispositionKind } from "./types";

export type NightShiftTaskState =
  | "READY"
  | "RUNNING"
  | "REPAIRING"
  | "PARKED_HUMAN"
  | "BLOCKED_DEPENDENCY"
  | "BLOCKED_EXTERNAL"
  | "COMPLETED"
  | "FAILED_REQUIRES_HUMAN"
  | "DEFERRED"
  | "DONE";

export type NightShiftPhase =
  | "SELECT"
  | "IMPLEMENT"
  | "TEST"
  | "REVIEW"
  | "REPAIR"
  | "RETEST"
  | "RE_REVIEW"
  | "HASH_VALIDATE"
  | "AUTO_MERGE"
  | "POST_MERGE_VERIFY"
  | "FINGERPRINT"
  | "PARKED"
  | "DONE";

export type NightShiftSessionEventKind =
  | "TASK_COMPLETED"
  | "TEST_COMPLETED"
  | "WORKER_COMPLETED"
  | "PR_COMPLETED"
  | "OPENAI_REVIEW_COMPLETED"
  | "MERGE_COMPLETED"
  | "REPAIR_COMPLETED"
  | "DEPENDENCY_RESOLVED"
  | "BLOCK_RESOLVED"
  | "IDLE_RECONCILED"
  | "NO_SAFE_WORK_REMAINS"
  | "MINIMUM_ACTIVE_WORK_CHECK"
  | "QUEUE_MUTATED"
  | "LEASE_EXPIRED"
  | "CRASH_RECLAIM"
  | "SESSION_RESUME"
  | "SESSION_END";

export type LeaseState = "ACTIVE" | "EXPIRED" | "RELEASED" | "RECLAIMED";

export type NightShiftTask = {
  taskId: string;
  description: string;
  state: NightShiftTaskState;
  phase: NightShiftPhase;
  problemSignature?: string;
  rootCauseSignature?: string;
  affectedFiles?: string[];
  diagnostics?: string[];
  ownerWorkerId: string | null;
  currentBranch: string | null;
  currentPr: number | null;
  headCommit: string | null;
  openaiReviewId: string | null;
  openaiDecision: string | null;
  reviewedDiffHash: string | null;
  finalDiffHash: string | null;
  mergeCommit: string | null;
  completionFingerprint: string | null;
  parkReason: string | null;
  blockReason: string | null;
  discoveryDisposition: DiscoveryDispositionKind | null;
  createdAt: string;
  updatedAt: string;
  startedAt: string | null;
  completedAt: string | null;
  repairCount: number;
  humanDecisionRequested: string | null;
};

export type NightShiftWorkerLease = {
  taskId: string;
  ownerWorkerId: string;
  leaseState: LeaseState;
  startedAt: string;
  lastProgressEvent: string;
  currentBranch: string | null;
  currentPr: number | null;
  currentPhase: NightShiftPhase;
  expiresAt: string;
  heartbeatAt: string;
};

export type NightShiftSessionEvent = {
  eventId: string;
  kind: NightShiftSessionEventKind;
  at: string;
  taskId?: string;
  workerId?: string;
  detail: string;
};

/**
 * Durable active-execution interval (RUNNING/REPAIRING).
 * Session activeWorkMs is the union of these intervals, capped by wall clock.
 */
export type ActiveExecutionInterval = {
  intervalId: string;
  taskId: string;
  workerId: string | null;
  startAt: string;
  endAt: string | null;
  closedReason: string | null;
};

export type NightShiftSessionState = {
  schema: "rick.night-shift.session.v1";
  sessionId: string;
  sessionStart: string;
  sessionEnd: string | null;
  status: "ACTIVE" | "PARKED_HUMAN_CONTINUE" | "SESSION_COMPLETE" | "UNSAFE_STOP";
  startingMainCommit: string;
  endingMainCommit: string | null;
  /**
   * Real non-idle elapsed session work (interval-union), never fabricated
   * round-number deltas or overlapping worker-hour sums.
   * Invariant: activeWorkMs <= session wall clock.
   */
  activeWorkMs: number;
  /**
   * Durable execution intervals used to recompute activeWorkMs.
   * Prevents restart double-count and parallel over-count.
   */
  activeExecutionIntervals: ActiveExecutionInterval[];
  /**
   * Optional: preserved inflated/original counter from pre-repair sessions
   * (audit only — never used for the 10h gate after intervals exist).
   */
  activeWorkMsOriginal?: number;
  hourlyPolling: "OFF";
  autonomousDiscovery: "OFF" | "EVENT_DRIVEN";
  /**
   * Durable pointer to the RUNNING/REPAIRING task (NS-P75).
   * Kept in sync by startTask / completeTask so STATUS/STATE writers do not
   * drift from the task list after process boundaries.
   */
  currentTaskId: string | null;
  tasks: NightShiftTask[];
  leases: NightShiftWorkerLease[];
  events: NightShiftSessionEvent[];
  parkedHumanTaskIds: string[];
  completedTaskIds: string[];
  skippedAlreadyDone: Array<{ taskId: string; fingerprintId: string; reason: string }>;
  duplicatePreventionEvents: Array<{ at: string; detail: string }>;
  walls: {
    /** Current canon after Stage 605 closeout: COMPLETE. Legacy PARKED_HUMAN retained for old sessions. */
    STAGE_605_STATUS: "COMPLETE" | "PARKED_HUMAN";
    TI_D6C_STATUS: "NOT_AUTHORIZED";
    TI_D6D_STATUS: "NOT_AUTHORIZED";
    TI_D6E_STATUS: "NOT_AUTHORIZED";
    TI_C2B_STATUS: "DEFERRED_BLOCKED_BY_TI_D" | "PASS" | "CLOSED";
    BUSINESS_OPERATIONS_GATE: "CLOSED";
    TENANT_ISOLATION_VERIFIED: "YES" | "NO";
    AUTHORITY_EXPANSION: "NO";
    CANONICAL_REPO_RUNTIME_INTEGRATION_STAGE_COMPLETE?: "YES" | "NO";
    STAGE_1_STATUS?: "PASS" | "IN_PROGRESS" | "NO";
    DISCORD_RUNTIME_STATUS?: "CURRENT" | "PENDING" | "UNKNOWN";
    LIVE_AUTHORITY_DECISION_D?: "NOT_AUTHORIZED";
    MULTI_AGENT_SYSTEM_COMPLETION_STARTED?: "NO";
  };
  /** Optional durable open ordinary mutation unit (no-stale-work). */
  openMutationUnitId?: string | null;
};

export type SpawnGateInput = {
  taskId: string;
  problemSignature?: string;
  rootCauseSignature?: string;
  affectedFiles?: string[];
  diagnostics?: string[];
  relatedPr?: number;
  provesRegression?: boolean;
  existingWorkerId?: string | null;
  existingBranch?: string | null;
  existingPr?: number | null;
  existingReviewId?: string | null;
  existingFingerprintId?: string | null;
  activeLease?: NightShiftWorkerLease | null;
  nowMs?: number;
};

export type SpawnGateResult = {
  action: "SPAWN" | "RESUME" | "SKIP_ALREADY_DONE" | "PARK_HUMAN" | "BLOCK";
  reason: string;
  matchedFingerprintId: string | null;
  resumeWorkerId: string | null;
  disposition: DiscoveryDispositionKind | null;
};
