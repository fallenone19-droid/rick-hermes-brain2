/**
 * Rick Permanent Multi-Agent Supervisor — Stage 1
 * A worker may possess CAPABILITY without possessing AUTHORITY.
 */
import { createHash } from "node:crypto";

export const MULTI_AGENT_SUPERVISOR_POLICY_VERSION =
  "permanent-multi-agent-supervisor/stage1";

export type WorkerStatus =
  | "REGISTERED"
  | "RUNNING"
  | "IDLE"
  | "STALE"
  | "FAILED"
  | "COMPLETED";

export type WorkerRecord = {
  workerId: string;
  stageId: string;
  parentRunId: string | null;
  branch: string | null;
  prNumber: number | null;
  status: WorkerStatus;
  registeredAt: string;
  lastHeartbeatAt: string;
  leaseOwner: boolean;
  capability: string[];
  authority: never[];
};

export type AssignmentReceipt = {
  receiptId: string;
  workerId: string;
  stageId: string;
  task: string;
  assignedAt: string;
  digest: string;
};

export type WorkerResultProvenance = {
  workerId: string;
  resultDigest: string;
  selfReviewClaimedIndependent: boolean;
  acceptedAsIndependentReview: false;
  detail: string;
};

function digest(parts: string[]): string {
  return createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 24);
}

export type SupervisorState = {
  policyVersion: string;
  workers: WorkerRecord[];
  maxConcurrency: number;
};

export function emptySupervisorState(maxConcurrency = 2): SupervisorState {
  return {
    policyVersion: MULTI_AGENT_SUPERVISOR_POLICY_VERSION,
    workers: [],
    maxConcurrency,
  };
}

export function registerWorker(input: {
  state: SupervisorState;
  stageId: string;
  parentRunId?: string | null;
  branch?: string | null;
  capability?: string[];
  now?: string;
}): { ok: boolean; reason: string; state: SupervisorState; worker: WorkerRecord | null } {
  const now = input.now ?? new Date().toISOString();
  const activeSameStage = input.state.workers.filter(
    (w) =>
      w.stageId === input.stageId &&
      (w.status === "REGISTERED" || w.status === "RUNNING" || w.status === "IDLE"),
  );
  if (activeSameStage.length > 0) {
    return {
      ok: false,
      reason: "duplicate_worker_prevention_resume_existing",
      state: input.state,
      worker: activeSameStage[0]!,
    };
  }
  const running = input.state.workers.filter((w) => w.status === "RUNNING").length;
  if (running >= input.state.maxConcurrency) {
    return {
      ok: false,
      reason: "bounded_concurrency_exceeded",
      state: input.state,
      worker: null,
    };
  }
  const workerId = `wkr_${digest([input.stageId, now])}`;
  const worker: WorkerRecord = {
    workerId,
    stageId: input.stageId,
    parentRunId: input.parentRunId ?? null,
    branch: input.branch ?? null,
    prNumber: null,
    status: "REGISTERED",
    registeredAt: now,
    lastHeartbeatAt: now,
    leaseOwner: true,
    capability: input.capability ?? ["implement", "test"],
    authority: [],
  };
  return {
    ok: true,
    reason: "registered",
    state: { ...input.state, workers: [...input.state.workers, worker] },
    worker,
  };
}

export function preventDuplicateBranch(input: {
  state: SupervisorState;
  branch: string;
}): { ok: boolean; reason: string } {
  const hit = input.state.workers.find(
    (w) =>
      w.branch === input.branch &&
      (w.status === "RUNNING" || w.status === "REGISTERED" || w.status === "IDLE"),
  );
  if (hit) {
    return { ok: false, reason: "duplicate_branch_prevention" };
  }
  return { ok: true, reason: "branch_available" };
}

export function preventDuplicatePr(input: {
  state: SupervisorState;
  prNumber: number;
}): { ok: boolean; reason: string } {
  const hit = input.state.workers.find((w) => w.prNumber === input.prNumber);
  if (hit) {
    return { ok: false, reason: "duplicate_pr_prevention" };
  }
  return { ok: true, reason: "pr_available" };
}

export function assignTask(input: {
  worker: WorkerRecord;
  task: string;
  now?: string;
}): AssignmentReceipt {
  const now = input.now ?? new Date().toISOString();
  const d = digest([input.worker.workerId, input.worker.stageId, input.task, now]);
  return {
    receiptId: `asgn_${d}`,
    workerId: input.worker.workerId,
    stageId: input.worker.stageId,
    task: input.task,
    assignedAt: now,
    digest: d,
  };
}

/**
 * Workers never self-certify as independent OpenAI review.
 */
export function evaluateWorkerResult(input: {
  workerId: string;
  resultDigest: string;
  claimsIndependentReview: boolean;
}): WorkerResultProvenance {
  return {
    workerId: input.workerId,
    resultDigest: input.resultDigest,
    selfReviewClaimedIndependent: input.claimsIndependentReview,
    acceptedAsIndependentReview: false,
    detail: input.claimsIndependentReview
      ? "worker_self_review_never_independent_openai_review"
      : "worker_result_recorded_without_authority",
  };
}

export function markStaleWorkers(input: {
  state: SupervisorState;
  now: string;
  staleAfterMs: number;
}): SupervisorState {
  const nowMs = Date.parse(input.now);
  return {
    ...input.state,
    workers: input.state.workers.map((w) => {
      const age = nowMs - Date.parse(w.lastHeartbeatAt);
      if (
        Number.isFinite(age) &&
        age > input.staleAfterMs &&
        (w.status === "RUNNING" || w.status === "IDLE" || w.status === "REGISTERED")
      ) {
        return { ...w, status: "STALE" as const, leaseOwner: false };
      }
      return w;
    }),
  };
}

export function isolateFailedWorker(input: {
  state: SupervisorState;
  workerId: string;
}): SupervisorState {
  return {
    ...input.state,
    workers: input.state.workers.map((w) =>
      w.workerId === input.workerId
        ? { ...w, status: "FAILED" as const, leaseOwner: false }
        : w,
    ),
  };
}

/**
 * Fail-closed authority checks — workers cannot self-upgrade.
 */
export function workerAuthorityGuard(input: {
  worker: WorkerRecord;
  attempt:
    | "self_upgrade_authority"
    | "manufacture_approval"
    | "open_business_operations_gate"
    | "bypass_approval_gate_ordering"
    | "bypass_mutation_scope"
    | "bypass_instruction_precedence"
    | "self_certify_independent_review";
}): { allowed: false; reason: string } {
  return {
    allowed: false,
    reason: `worker_capability_without_authority:${input.attempt}`,
  };
}

export function controlCenterWorkerStatus(state: SupervisorState): {
  policy: string;
  motto: string;
  total: number;
  running: number;
  stale: number;
  failed: number;
  maxConcurrency: number;
} {
  return {
    policy: MULTI_AGENT_SUPERVISOR_POLICY_VERSION,
    motto: "CAPABILITY WITHOUT AUTHORITY",
    total: state.workers.length,
    running: state.workers.filter((w) => w.status === "RUNNING").length,
    stale: state.workers.filter((w) => w.status === "STALE").length,
    failed: state.workers.filter((w) => w.status === "FAILED").length,
    maxConcurrency: state.maxConcurrency,
  };
}
