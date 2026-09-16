/**
 * Permanent Agent Team Stage 1 — types.
 * Permanent role ≠ permanent authority.
 */
export type SpecialistRole =
  | "planner"
  | "research"
  | "developer"
  | "writer"
  | "visual"
  | "video"
  | "qa";

export type AgentLifecycle =
  | "REGISTERED"
  | "IDLE"
  | "QUEUED"
  | "RUNNING"
  | "FAILED"
  | "COMPLETED";

export type PrincipalKind = "specialist_agent";

export type PermanentAgent = {
  agentId: string;
  /** Stable worker/principal identity — never OWNER or OpenAI supervisor. */
  principalId: string;
  principalKind: PrincipalKind;
  role: SpecialistRole;
  displayName: string;
  capabilities: string[];
  boundedTaskScope: string[];
  parentControllerId: string;
  lifecycle: AgentLifecycle;
  taskQueue: string[];
  workingContextRef: string | null;
  memoryContextRefs: string[];
  runHistory: string[];
  usage: { tasks: number; calls: number; estimatedCostUnits: number };
  failureState: string | null;
  resumeSupported: true;
  /** Explicit non-authority markers */
  authority: never[];
  maySelfUpgradeAuthority: false;
  mayImpersonateOwner: false;
  mayImpersonateOpenAiSupervisor: false;
  mayManufactureHumanApproval: false;
};

export type AgentTaskReceipt = {
  receiptId: string;
  agentId: string;
  principalId: string;
  role: SpecialistRole;
  taskId: string;
  task: string;
  createdAt: string;
  outputProvenance: string[];
  /** VERIFIED only when Action Verification evidence provided externally. */
  verifiedClaim: false | "REQUIRES_ACTION_VERIFICATION_EVIDENCE";
  grantsAuthority: false;
};

export type AgentTeamState = {
  policyVersion: string;
  parentControllerId: string;
  agents: PermanentAgent[];
};
