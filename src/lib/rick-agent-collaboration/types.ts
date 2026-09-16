/**
 * Agent Collaboration Stage 1 — bounded specialist handoffs.
 * One owner/controller per canonical stage. No uncontrolled spawning.
 * Collaboration does not grant authority or bypass AGO / Action Verification.
 */
export const AGENT_COLLABORATION_POLICY_VERSION =
  "agent-collaboration/stage1/v1";

export type CollaborationJobKind =
  | "PARENT"
  | "CHILD"
  | "QA"
  | "HANDOFF";

export type CollaborationJobStatus =
  | "QUEUED"
  | "RUNNING"
  | "BLOCKED"
  | "FAILED"
  | "COMPLETED"
  | "CANCELLED";

export type SpecialistRole =
  | "planner"
  | "research"
  | "developer"
  | "writer"
  | "visual"
  | "video"
  | "qa";

export type HandoffPacket = {
  packetId: string;
  fromRole: SpecialistRole;
  toRole: SpecialistRole;
  stageId: string;
  parentJobId: string;
  taskId: string;
  summary: string;
  provenance: string[];
  createdAt: string;
  /** Never claims verified completion without Action Verification evidence. */
  verifiedClaim: false;
  grantsAuthority: false;
};

export type CollaborationJob = {
  jobId: string;
  kind: CollaborationJobKind;
  stageId: string;
  ownerControllerId: string;
  role: SpecialistRole;
  parentJobId: string | null;
  status: CollaborationJobStatus;
  task: string;
  createdAt: string;
  updatedAt: string;
  failureDetail: string | null;
  resumeKey: string;
};

export type CollaborationReceipt = {
  receiptId: string;
  stageId: string;
  ownerControllerId: string;
  jobId: string;
  role: SpecialistRole;
  handoffPacketIds: string[];
  createdAt: string;
  provenance: string[];
  grantsAuthority: false;
  verifiedClaim: false;
};

export type CollaborationState = {
  policyVersion: string;
  ownerControllerId: string;
  /** Exactly one owner per stageId. */
  stageOwners: Record<string, string>;
  jobs: CollaborationJob[];
  packets: HandoffPacket[];
  receipts: CollaborationReceipt[];
  /** Duplicate-work keys already claimed. */
  claimedWorkKeys: string[];
  usage: {
    jobs: number;
    handoffs: number;
    failures: number;
    resumes: number;
    duplicatesAvoided: number;
  };
};
