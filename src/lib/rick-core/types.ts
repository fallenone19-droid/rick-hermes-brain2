/** Phase 0 — Rick Core shared types */

export type IntentKind =
  | "brainstorm"
  | "command"
  | "question"
  | "status"
  | "plan"
  | "unknown";

export type IntentResult = {
  kind: IntentKind;
  confidence: number;
  rationale: string;
  requiresApproval: boolean;
  isExploratory: boolean;
};

export type MemoryScope = "user" | "project" | "session" | "fact";

export type MemoryEntry = {
  key: string;
  value: string;
  scope: MemoryScope;
  updatedAt: string;
  projectId?: string;
};

export type TaskStatus = "todo" | "doing" | "blocked" | "done" | "cancelled";

export type Task = {
  id: string;
  title: string;
  status: TaskStatus;
  phase?: string;
  projectId?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
  needsApproval?: boolean;
};

export type PlanStep = {
  id: string;
  title: string;
  status: TaskStatus;
};

export type Plan = {
  id: string;
  goal: string;
  steps: PlanStep[];
  createdAt: string;
  updatedAt: string;
};

export type ApprovalLevel = 0 | 1 | 2 | 3 | 4;

export type ApprovalRequest = {
  id: string;
  action: string;
  level: ApprovalLevel;
  reason: string;
  status: "pending" | "approved" | "rejected";
  createdAt: string;
  resolvedAt?: string;
};

export type ModelLane =
  | "cloud_reason"
  | "cloud_code"
  | "cloud_craft"
  | "local_reason"
  | "local_code"
  | "local_fast";

export type ModelRoute = {
  lane: ModelLane;
  model: string;
  reason: string;
};

export type ProgressEvent = {
  at: string;
  phase: string;
  message: string;
  percent?: number;
};

export type VerifyResult = {
  ok: boolean;
  checks: Array<{ name: string; ok: boolean; detail: string }>;
};
