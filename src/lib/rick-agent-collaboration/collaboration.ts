/**
 * Bounded collaboration engine — Stage 1.
 */
import { createHash, randomBytes } from "node:crypto";
import type { TrustedTenantSecurityContext } from "../rick-tenant-isolation-enforcement";
import {
  collaborationHandoffDoesNotGrantAuthority,
  requirePropagationContext,
} from "../rick-tenant-isolation-propagation";
import type {
  CollaborationJob,
  CollaborationReceipt,
  CollaborationState,
  HandoffPacket,
  SpecialistRole,
} from "./types";
import { AGENT_COLLABORATION_POLICY_VERSION } from "./types";

function id(prefix: string): string {
  return `${prefix}_${randomBytes(6).toString("hex")}`;
}

function workKey(opts: {
  stageId: string;
  role: SpecialistRole;
  task: string;
}): string {
  return createHash("sha256")
    .update([opts.stageId, opts.role, opts.task].join("|"))
    .digest("hex")
    .slice(0, 24);
}

export function emptyCollaborationState(
  ownerControllerId = "rick-controller",
): CollaborationState {
  return {
    policyVersion: AGENT_COLLABORATION_POLICY_VERSION,
    ownerControllerId,
    stageOwners: {},
    jobs: [],
    packets: [],
    receipts: [],
    claimedWorkKeys: [],
    usage: {
      jobs: 0,
      handoffs: 0,
      failures: 0,
      resumes: 0,
      duplicatesAvoided: 0,
    },
  };
}

/** Register sole owner for a stage — reject second owner. */
export function registerStageOwner(opts: {
  state: CollaborationState;
  stageId: string;
  ownerControllerId: string;
}): { ok: boolean; state: CollaborationState; reason: string } {
  const existing = opts.state.stageOwners[opts.stageId];
  if (existing && existing !== opts.ownerControllerId) {
    return {
      ok: false,
      state: opts.state,
      reason: "multiple_owners_forbidden",
    };
  }
  const state = {
    ...opts.state,
    stageOwners: {
      ...opts.state.stageOwners,
      [opts.stageId]: opts.ownerControllerId,
    },
    ownerControllerId: opts.ownerControllerId,
  };
  return { ok: true, state, reason: "owner_registered" };
}

export function decomposeTasks(opts: {
  stageId: string;
  goal: string;
}): Array<{ role: SpecialistRole; task: string }> {
  // Deterministic bounded decomposition — not free-form LLM.
  return [
    { role: "planner", task: `plan:${opts.goal}` },
    { role: "research", task: `research:${opts.goal}` },
    { role: "developer", task: `implement:${opts.goal}` },
    { role: "qa", task: `qa:${opts.goal}` },
  ];
}

export function createParentJob(opts: {
  state: CollaborationState;
  stageId: string;
  task: string;
  now: string;
  tenantContext?: TrustedTenantSecurityContext;
}): { ok: boolean; state: CollaborationState; job: CollaborationJob | null; reason: string } {
  if (opts.tenantContext !== undefined) {
    const req = requirePropagationContext(opts.tenantContext);
    if (!req.ok) {
      return {
        ok: false,
        state: opts.state,
        job: null,
        reason: `tenant_context:${req.code}`,
      };
    }
  }
  const owner = opts.state.stageOwners[opts.stageId] || opts.state.ownerControllerId;
  if (!opts.state.stageOwners[opts.stageId]) {
    return { ok: false, state: opts.state, job: null, reason: "no_stage_owner" };
  }
  const key = workKey({
    stageId: opts.stageId,
    role: "planner",
    task: opts.task,
  });
  if (opts.state.claimedWorkKeys.includes(key)) {
    return {
      ok: false,
      state: {
        ...opts.state,
        usage: {
          ...opts.state.usage,
          duplicatesAvoided: opts.state.usage.duplicatesAvoided + 1,
        },
      },
      job: null,
      reason: "duplicate_work_prevented",
    };
  }
  const job: CollaborationJob = {
    jobId: id("job"),
    kind: "PARENT",
    stageId: opts.stageId,
    ownerControllerId: owner,
    role: "planner",
    parentJobId: null,
    status: "QUEUED",
    task: opts.task,
    createdAt: opts.now,
    updatedAt: opts.now,
    failureDetail: null,
    resumeKey: key,
  };
  return {
    ok: true,
    state: {
      ...opts.state,
      jobs: [...opts.state.jobs, job],
      claimedWorkKeys: [...opts.state.claimedWorkKeys, key],
      usage: { ...opts.state.usage, jobs: opts.state.usage.jobs + 1 },
    },
    job,
    reason: "parent_created",
  };
}

export function spawnChildJob(opts: {
  state: CollaborationState;
  parentJobId: string;
  role: SpecialistRole;
  task: string;
  now: string;
  tenantContext?: TrustedTenantSecurityContext;
  parentTenantContext?: TrustedTenantSecurityContext;
}): { ok: boolean; state: CollaborationState; job: CollaborationJob | null; reason: string } {
  if (opts.tenantContext !== undefined) {
    const req = requirePropagationContext(opts.tenantContext);
    if (!req.ok) {
      return {
        ok: false,
        state: opts.state,
        job: null,
        reason: `tenant_context:${req.code}`,
      };
    }
  }
  if (opts.parentTenantContext && opts.tenantContext) {
    if (opts.parentTenantContext.tenantId !== opts.tenantContext.tenantId) {
      return {
        ok: false,
        state: opts.state,
        job: null,
        reason: "tenant_context:TENANT_CONTEXT_MISMATCH",
      };
    }
    if (
      opts.tenantContext.parentContextId &&
      opts.tenantContext.parentContextId !== opts.parentTenantContext.contextId
    ) {
      return {
        ok: false,
        state: opts.state,
        job: null,
        reason: "tenant_context:RECONCILE_REQUIRED",
      };
    }
  }
  const parent = opts.state.jobs.find((j) => j.jobId === opts.parentJobId);
  if (!parent) {
    return { ok: false, state: opts.state, job: null, reason: "parent_missing" };
  }
  if (parent.kind !== "PARENT") {
    return { ok: false, state: opts.state, job: null, reason: "parent_not_parent_kind" };
  }
  // Controlled spawn only under existing parent — no uncontrolled spawning.
  const key = workKey({
    stageId: parent.stageId,
    role: opts.role,
    task: opts.task,
  });
  if (opts.state.claimedWorkKeys.includes(key)) {
    return {
      ok: false,
      state: {
        ...opts.state,
        usage: {
          ...opts.state.usage,
          duplicatesAvoided: opts.state.usage.duplicatesAvoided + 1,
        },
      },
      job: null,
      reason: "duplicate_work_prevented",
    };
  }
  const job: CollaborationJob = {
    jobId: id("job"),
    kind: opts.role === "qa" ? "QA" : "CHILD",
    stageId: parent.stageId,
    ownerControllerId: parent.ownerControllerId,
    role: opts.role,
    parentJobId: parent.jobId,
    status: "QUEUED",
    task: opts.task,
    createdAt: opts.now,
    updatedAt: opts.now,
    failureDetail: null,
    resumeKey: key,
  };
  return {
    ok: true,
    state: {
      ...opts.state,
      jobs: [...opts.state.jobs, job],
      claimedWorkKeys: [...opts.state.claimedWorkKeys, key],
      usage: { ...opts.state.usage, jobs: opts.state.usage.jobs + 1 },
    },
    job,
    reason: "child_spawned_under_parent",
  };
}

/** Resume-before-spawn: if matching resumeKey is RUNNING/QUEUED, resume. */
export function resumeBeforeSpawn(opts: {
  state: CollaborationState;
  stageId: string;
  role: SpecialistRole;
  task: string;
  tenantContext?: TrustedTenantSecurityContext;
  priorTenantContext?: TrustedTenantSecurityContext;
}): { resume: boolean; job: CollaborationJob | null; reason: string } {
  if (opts.tenantContext && opts.priorTenantContext) {
    if (opts.tenantContext.tenantId !== opts.priorTenantContext.tenantId) {
      return {
        resume: false,
        job: null,
        reason: "tenant_context:TENANT_CONTEXT_MISMATCH",
      };
    }
  }
  const key = workKey(opts);
  const existing = opts.state.jobs.find(
    (j) =>
      j.resumeKey === key &&
      (j.status === "QUEUED" || j.status === "RUNNING" || j.status === "FAILED"),
  );
  if (existing) {
    return { resume: true, job: existing, reason: "resume_before_spawn" };
  }
  return { resume: false, job: null, reason: "no_existing_job" };
}

export function createHandoffPacket(opts: {
  state: CollaborationState;
  fromRole: SpecialistRole;
  toRole: SpecialistRole;
  stageId: string;
  parentJobId: string;
  taskId: string;
  summary: string;
  provenance: string[];
  now: string;
  tenantContext?: TrustedTenantSecurityContext;
}): { ok: boolean; state: CollaborationState; packet: HandoffPacket | null; reason: string } {
  if (opts.tenantContext !== undefined) {
    const req = requirePropagationContext(opts.tenantContext);
    if (!req.ok) {
      return {
        ok: false,
        state: opts.state,
        packet: null,
        reason: `tenant_context:${req.code}`,
      };
    }
  }
  // Propagation ≠ authorization
  void collaborationHandoffDoesNotGrantAuthority();
  const owner = opts.state.stageOwners[opts.stageId];
  if (!owner) {
    return { ok: false, state: opts.state, packet: null, reason: "no_stage_owner" };
  }
  const packet: HandoffPacket = {
    packetId: id("pkt"),
    fromRole: opts.fromRole,
    toRole: opts.toRole,
    stageId: opts.stageId,
    parentJobId: opts.parentJobId,
    taskId: opts.taskId,
    summary: opts.summary,
    provenance: opts.provenance,
    createdAt: opts.now,
    verifiedClaim: false,
    grantsAuthority: false,
  };
  return {
    ok: true,
    state: {
      ...opts.state,
      packets: [...opts.state.packets, packet],
      usage: { ...opts.state.usage, handoffs: opts.state.usage.handoffs + 1 },
    },
    packet,
    reason: "handoff_created",
  };
}

export function markJobFailed(opts: {
  state: CollaborationState;
  jobId: string;
  detail: string;
  now: string;
}): { ok: boolean; state: CollaborationState; reason: string } {
  const jobs = opts.state.jobs.map((j) =>
    j.jobId === opts.jobId
      ? {
          ...j,
          status: "FAILED" as const,
          failureDetail: opts.detail,
          updatedAt: opts.now,
        }
      : j,
  );
  if (!opts.state.jobs.some((j) => j.jobId === opts.jobId)) {
    return { ok: false, state: opts.state, reason: "job_missing" };
  }
  return {
    ok: true,
    state: {
      ...opts.state,
      jobs,
      usage: { ...opts.state.usage, failures: opts.state.usage.failures + 1 },
    },
    reason: "job_failed_isolated",
  };
}

export function resumeFailedJob(opts: {
  state: CollaborationState;
  jobId: string;
  now: string;
  tenantContext?: TrustedTenantSecurityContext;
  priorTenantContext?: TrustedTenantSecurityContext;
}): { ok: boolean; state: CollaborationState; reason: string } {
  if (opts.tenantContext && opts.priorTenantContext) {
    if (opts.tenantContext.tenantId !== opts.priorTenantContext.tenantId) {
      return {
        ok: false,
        state: opts.state,
        reason: "tenant_context:TENANT_CONTEXT_MISMATCH",
      };
    }
  }
  const job = opts.state.jobs.find((j) => j.jobId === opts.jobId);
  if (!job) return { ok: false, state: opts.state, reason: "job_missing" };
  if (job.status !== "FAILED") {
    return { ok: false, state: opts.state, reason: "not_failed" };
  }
  const jobs = opts.state.jobs.map((j) =>
    j.jobId === opts.jobId
      ? {
          ...j,
          status: "QUEUED" as const,
          failureDetail: null,
          updatedAt: opts.now,
        }
      : j,
  );
  return {
    ok: true,
    state: {
      ...opts.state,
      jobs,
      usage: { ...opts.state.usage, resumes: opts.state.usage.resumes + 1 },
    },
    reason: "resumed",
  };
}

export function completeJobWithReceipt(opts: {
  state: CollaborationState;
  jobId: string;
  handoffPacketIds: string[];
  provenance: string[];
  now: string;
}): {
  ok: boolean;
  state: CollaborationState;
  receipt: CollaborationReceipt | null;
  reason: string;
} {
  const job = opts.state.jobs.find((j) => j.jobId === opts.jobId);
  if (!job) {
    return { ok: false, state: opts.state, receipt: null, reason: "job_missing" };
  }
  const receipt: CollaborationReceipt = {
    receiptId: id("crec"),
    stageId: job.stageId,
    ownerControllerId: job.ownerControllerId,
    jobId: job.jobId,
    role: job.role,
    handoffPacketIds: opts.handoffPacketIds,
    createdAt: opts.now,
    provenance: opts.provenance,
    grantsAuthority: false,
    verifiedClaim: false,
  };
  const jobs = opts.state.jobs.map((j) =>
    j.jobId === opts.jobId
      ? { ...j, status: "COMPLETED" as const, updatedAt: opts.now }
      : j,
  );
  return {
    ok: true,
    state: {
      ...opts.state,
      jobs,
      receipts: [...opts.state.receipts, receipt],
    },
    receipt,
    reason: "completed_with_receipt",
  };
}

export function attemptForbidden(opts: {
  kind:
    | "uncontrolled_spawn"
    | "second_owner"
    | "bypass_ago"
    | "bypass_action_verification"
    | "claim_verified"
    | "grant_authority";
}): { allowed: false; reason: string } {
  return { allowed: false, reason: `forbidden_${opts.kind}` };
}

export function detectStaleWorker(opts: {
  job: CollaborationJob;
  nowMs: number;
  staleAfterMs: number;
}): { stale: boolean; reason: string } {
  if (opts.job.status !== "RUNNING") {
    return { stale: false, reason: "not_running" };
  }
  const updated = Date.parse(opts.job.updatedAt);
  if (Number.isNaN(updated)) return { stale: true, reason: "bad_timestamp" };
  if (opts.nowMs - updated > opts.staleAfterMs) {
    return { stale: true, reason: "stale_worker" };
  }
  return { stale: false, reason: "fresh" };
}
