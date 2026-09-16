/**
 * Control Center Stage 3 — task command live execution types.
 * Development-only. No commercial / shell / key-material surfaces.
 */

export const CONTROL_CENTER_TASK_COMMAND_POLICY_VERSION =
  "control-center-task-command/v1" as const;

export const TASK_COMMAND_STAGE_ID =
  "rick-control-center-stage3-task-command-live-execution" as const;

export type TaskLifecycle =
  | "queued"
  | "running"
  | "verifying"
  | "review_required"
  | "repair"
  | "human_attention_required"
  | "complete"
  | "blocked";

export type TaskSensitivity = "ordinary" | "sensitive";

export type AssignedAgentRole =
  | "planner"
  | "research"
  | "developer"
  | "qa"
  | "writer";

export type TaskCommandStep = {
  id: string;
  label: string;
  status: "pending" | "active" | "done" | "failed" | "waiting_human";
  detail: string;
};

export type TaskCommandRecord = {
  commandId: string;
  projectId: string | null;
  rawText: string;
  interpretedGoal: string;
  sensitivity: TaskSensitivity;
  lifecycle: TaskLifecycle;
  plan: string[];
  assignedAgents: AssignedAgentRole[];
  currentStep: string;
  elapsedMs: number;
  childWorkers: string[];
  modelProvider: string | null;
  modelId: string | null;
  testsStatus: "not_run" | "pass" | "fail";
  openAiReviewState: "not_required" | "pending" | "approve" | "revise" | "block";
  repairCycle: number;
  maxRepairCycles: number;
  artifacts: string[];
  receipts: string[];
  warnings: string[];
  humanAttentionRequired: boolean;
  humanAttentionReason: string | null;
  completionResult: string | null;
  createdAt: string;
  updatedAt: string;
  collaborationJobId: string | null;
  routingReceiptId: string | null;
};

export type TaskCommandState = {
  policyVersion: typeof CONTROL_CENTER_TASK_COMMAND_POLICY_VERSION;
  ownerControllerId: string;
  commands: TaskCommandRecord[];
  usage: {
    submitted: number;
    completed: number;
    sensitiveBlocked: number;
    repairs: number;
  };
};

export type ForbiddenAttempt =
  | "unrestricted_shell"
  | "key_material_view"
  | "commercial_transaction"
  | "storefront_upload"
  | "hosting_provision"
  | "open_business_operations_gate"
  | "authority_expansion";
