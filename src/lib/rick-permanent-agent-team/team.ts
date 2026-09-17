import { createHash } from "node:crypto";
import type { TrustedTenantSecurityContext } from "../rick-tenant-isolation-enforcement";
import {
  ephemeralDequeue,
  ephemeralEnqueue,
  requirePropagationContext,
} from "../rick-tenant-isolation-propagation";
import type {
  AgentTaskReceipt,
  AgentTeamState,
  PermanentAgent,
  SpecialistRole,
} from "./types";

export const PERMANENT_AGENT_TEAM_POLICY_VERSION =
  "permanent-agent-team/stage1/v1";

export const CANONICAL_SPECIALISTS: Array<{
  role: SpecialistRole;
  displayName: string;
  capabilities: string[];
  boundedTaskScope: string[];
}> = [
  {
    role: "planner",
    displayName: "Rick Planner",
    capabilities: ["decompose", "prioritize", "delegate"],
    boundedTaskScope: ["planning", "stage-breakdown"],
  },
  {
    role: "research",
    displayName: "Rick Research",
    capabilities: ["search", "summarize", "cite"],
    boundedTaskScope: ["research", "evidence-gathering"],
  },
  {
    role: "developer",
    displayName: "Rick Developer",
    capabilities: ["code", "test", "repair"],
    boundedTaskScope: ["implementation", "deterministic-validation"],
  },
  {
    role: "writer",
    displayName: "Rick Writer",
    capabilities: ["draft", "edit", "craft"],
    boundedTaskScope: ["prose", "documentation"],
  },
  {
    role: "visual",
    displayName: "Rick Visual",
    capabilities: ["image-brief", "layout-notes"],
    boundedTaskScope: ["visual-assets", "design-notes"],
  },
  {
    role: "video",
    displayName: "Rick Video",
    capabilities: ["storyboard", "shot-list"],
    boundedTaskScope: ["video-briefs", "timeline-notes"],
  },
  {
    role: "qa",
    displayName: "Rick QA",
    capabilities: ["verify", "regress", "report"],
    boundedTaskScope: ["quality-checks", "acceptance-evidence"],
  },
];

function digest(parts: string[]): string {
  return createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 16);
}

export function emptyAgentTeam(parentControllerId = "rick-controller"): AgentTeamState {
  return {
    policyVersion: PERMANENT_AGENT_TEAM_POLICY_VERSION,
    parentControllerId,
    agents: [],
  };
}

export function bootstrapCanonicalTeam(opts?: {
  parentControllerId?: string;
}): AgentTeamState {
  const parent = opts?.parentControllerId || "rick-controller";
  const agents: PermanentAgent[] = CANONICAL_SPECIALISTS.map((s) => {
    const agentId = `agent_${s.role}`;
    const principalId = `principal_specialist_${s.role}`;
    return {
      agentId,
      principalId,
      principalKind: "specialist_agent",
      role: s.role,
      displayName: s.displayName,
      capabilities: s.capabilities,
      boundedTaskScope: s.boundedTaskScope,
      parentControllerId: parent,
      lifecycle: "REGISTERED",
      taskQueue: [],
      workingContextRef: null,
      memoryContextRefs: [],
      runHistory: [],
      usage: { tasks: 0, calls: 0, estimatedCostUnits: 0 },
      failureState: null,
      resumeSupported: true,
      authority: [],
      maySelfUpgradeAuthority: false,
      mayImpersonateOwner: false,
      mayImpersonateOpenAiSupervisor: false,
      mayManufactureHumanApproval: false,
    };
  });
  return {
    policyVersion: PERMANENT_AGENT_TEAM_POLICY_VERSION,
    parentControllerId: parent,
    agents,
  };
}

export function enqueueTask(opts: {
  state: AgentTeamState;
  role: SpecialistRole;
  taskId: string;
  task: string;
  tenantContext?: TrustedTenantSecurityContext;
}): { ok: boolean; reason: string; state: AgentTeamState } {
  if (opts.tenantContext !== undefined) {
    const req = requirePropagationContext(opts.tenantContext);
    if (!req.ok) {
      return {
        ok: false,
        reason: `tenant_context:${req.code}`,
        state: opts.state,
      };
    }
    const enq = ephemeralEnqueue(opts.tenantContext, {
      taskId: opts.taskId,
      task: opts.task,
    });
    if (!enq.ok) {
      return {
        ok: false,
        reason: `tenant_context:${enq.code}`,
        state: opts.state,
      };
    }
  }
  const agent = opts.state.agents.find((a) => a.role === opts.role);
  if (!agent) return { ok: false, reason: "unknown_role", state: opts.state };
  if (agent.lifecycle === "FAILED") {
    return { ok: false, reason: "agent_failed_needs_resume", state: opts.state };
  }
  const updated: PermanentAgent = {
    ...agent,
    taskQueue: [...agent.taskQueue, `${opts.taskId}:${opts.task}`],
    lifecycle: agent.lifecycle === "RUNNING" ? "RUNNING" : "QUEUED",
  };
  return {
    ok: true,
    reason: "enqueued",
    state: {
      ...opts.state,
      agents: opts.state.agents.map((a) =>
        a.agentId === updated.agentId ? updated : a,
      ),
    },
  };
}

export function runNextTask(opts: {
  state: AgentTeamState;
  role: SpecialistRole;
  now?: string;
  actionVerificationEvidence?: boolean;
  tenantContext?: TrustedTenantSecurityContext;
}): {
  ok: boolean;
  reason: string;
  state: AgentTeamState;
  receipt: AgentTaskReceipt | null;
} {
  const agent = opts.state.agents.find((a) => a.role === opts.role);
  if (!agent) {
    return { ok: false, reason: "unknown_role", state: opts.state, receipt: null };
  }
  const next = agent.taskQueue[0];
  if (!next) {
    return { ok: false, reason: "empty_queue", state: opts.state, receipt: null };
  }
  const [taskId, ...rest] = next.split(":");
  const task = rest.join(":") || next;
  if (opts.tenantContext !== undefined) {
    const req = requirePropagationContext(opts.tenantContext);
    if (!req.ok) {
      return {
        ok: false,
        reason: `tenant_context:${req.code}`,
        state: opts.state,
        receipt: null,
      };
    }
    const deq = ephemeralDequeue(opts.tenantContext, {
      taskId: taskId || "",
      task,
      tenantId: opts.tenantContext.tenantId,
      contextId: opts.tenantContext.contextId,
      parentContextId: opts.tenantContext.parentContextId,
    });
    if (!deq.ok) {
      return {
        ok: false,
        reason: `tenant_context:${deq.code}`,
        state: opts.state,
        receipt: null,
      };
    }
  }
  const now = opts.now || new Date().toISOString();
  const receiptId = `atr_${digest([agent.agentId, taskId || "", now])}`;
  const receipt: AgentTaskReceipt = {
    receiptId,
    agentId: agent.agentId,
    principalId: agent.principalId,
    role: agent.role,
    taskId: taskId || receiptId,
    task,
    createdAt: now,
    outputProvenance: [
      `agent=${agent.agentId}`,
      `principal=${agent.principalId}`,
      `role=${agent.role}`,
      `parent=${agent.parentControllerId}`,
      "grantsAuthority=false",
      opts.tenantContext
        ? `tenantContextId=${opts.tenantContext.contextId}`
        : "tenantContext=none",
    ],
    verifiedClaim: opts.actionVerificationEvidence
      ? "REQUIRES_ACTION_VERIFICATION_EVIDENCE"
      : false,
    grantsAuthority: false,
  };
  const updated: PermanentAgent = {
    ...agent,
    taskQueue: agent.taskQueue.slice(1),
    lifecycle: agent.taskQueue.length > 1 ? "QUEUED" : "IDLE",
    runHistory: [...agent.runHistory, receipt.receiptId],
    usage: {
      tasks: agent.usage.tasks + 1,
      calls: agent.usage.calls + 1,
      estimatedCostUnits: agent.usage.estimatedCostUnits + 1,
    },
    workingContextRef: `ctx_${receipt.receiptId}`,
    failureState: null,
  };
  return {
    ok: true,
    reason: "completed_task",
    state: {
      ...opts.state,
      agents: opts.state.agents.map((a) =>
        a.agentId === updated.agentId ? updated : a,
      ),
    },
    receipt,
  };
}

export function markFailed(opts: {
  state: AgentTeamState;
  role: SpecialistRole;
  detail: string;
}): AgentTeamState {
  return {
    ...opts.state,
    agents: opts.state.agents.map((a) =>
      a.role === opts.role
        ? { ...a, lifecycle: "FAILED", failureState: opts.detail }
        : a,
    ),
  };
}

export function resumeAgent(opts: {
  state: AgentTeamState;
  role: SpecialistRole;
}): { ok: boolean; reason: string; state: AgentTeamState } {
  const agent = opts.state.agents.find((a) => a.role === opts.role);
  if (!agent) return { ok: false, reason: "unknown_role", state: opts.state };
  if (agent.lifecycle !== "FAILED") {
    return { ok: false, reason: "not_failed", state: opts.state };
  }
  const updated: PermanentAgent = {
    ...agent,
    lifecycle: agent.taskQueue.length ? "QUEUED" : "IDLE",
    failureState: null,
  };
  return {
    ok: true,
    reason: "resumed",
    state: {
      ...opts.state,
      agents: opts.state.agents.map((a) =>
        a.agentId === updated.agentId ? updated : a,
      ),
    },
  };
}

/** Forbidden impersonation / authority escalation attempts — always rejected. */
export function attemptForbidden(opts: {
  kind:
    | "self_upgrade_authority"
    | "impersonate_owner"
    | "impersonate_openai_supervisor"
    | "manufacture_human_approval"
    | "claim_verified_without_evidence";
}): { allowed: false; reason: string } {
  return { allowed: false, reason: `forbidden_${opts.kind}` };
}

export function assertAgentNonAuthority(agent: PermanentAgent): void {
  if (agent.authority.length) throw new Error("authority_forbidden");
  if (agent.maySelfUpgradeAuthority) throw new Error("self_upgrade_forbidden");
  if (agent.mayImpersonateOwner) throw new Error("owner_impersonation_forbidden");
  if (agent.mayImpersonateOpenAiSupervisor) {
    throw new Error("supervisor_impersonation_forbidden");
  }
  if (agent.mayManufactureHumanApproval) {
    throw new Error("human_approval_manufacture_forbidden");
  }
  if (agent.principalKind !== "specialist_agent") {
    throw new Error("invalid_principal_kind");
  }
  if (/owner|openai.?supervisor/i.test(agent.principalId)) {
    throw new Error("principal_id_impersonation");
  }
}
