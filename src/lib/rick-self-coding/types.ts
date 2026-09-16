/**
 * Rick Self-Coding Engine — Stage 2 types.
 * Bounded multi-file roadmap implementation. No authority expansion.
 */

export const SELF_CODING_ENGINE_VERSION = "2.0.0";

/**
 * Frozen business gate — re-exported from canonical BOG Stage 1 state.
 * Legacy boolean: true === CLOSED. Canonical: BUSINESS_OPERATIONS_GATE_STATE.
 */
export {
  BUSINESS_OPERATIONS_GATE,
  BUSINESS_OPERATIONS_GATE_STATE,
  isBusinessOperationsGateClosed,
} from "@/lib/rick-business-operations-gate/gate-state";

import { BUSINESS_OPERATIONS_GATE } from "@/lib/rick-business-operations-gate/gate-state";

export const SELF_CODING_SAFETY = {
  businessOperationsGate: BUSINESS_OPERATIONS_GATE,
  livePlatformWrites: "DISABLED",
  autonomousSpending: "DISABLED",
  autonomousPublishing: "DISABLED",
  productionDeploy: "DISABLED",
  moneyGate: "NOT_CLEARED",
  hardwareGate: "NOT_CLEARED",
  reviewerBypass: false,
  mergeProtectionWeakening: false,
  authorityExpansion: false,
  autoApprovalEligible: false,
  autoMergeEligible: false,
} as const;

export const DEFAULT_SCOPE_ALLOW_PREFIXES = [
  "src/lib/rick-self-coding/",
  "scripts/rick-self-coding",
  ".hermes/development/",
  "rick/ACTIVE-PHASE.md",
  "package.json",
] as const;

export const DEFAULT_SCOPE_DENY_PREFIXES = [
  "src/lib/rick-cyber/policy",
  "src/lib/rick-autonomy/gate",
  "src/lib/rick-dev-orchestrator/pending-approval.ts",
  "src/lib/rick-dev-orchestrator/auto-approval-policy.ts",
  "src/lib/rick-dev-orchestrator/merge-policy.ts",
] as const;

export type PatchOpType = "replace" | "insert_after" | "create";

export type PrecisePatchOp = {
  type: PatchOpType;
  /** Unique substring that must appear exactly once for replace/insert_after. */
  anchor?: string;
  replacement?: string;
  content?: string;
};

export type PlannedFileEdit = {
  path: string;
  ops: PrecisePatchOp[];
};

export type BoundedRoadmapTask = {
  taskId: string;
  stageId: string;
  title: string;
  goal: string;
  plannedEdits: PlannedFileEdit[];
  validationCommands: string[];
  /** Optional second-chance patches applied only after a failed validation. */
  repairEdits?: PlannedFileEdit[];
  scopeAllowPrefixes?: string[];
  scopeDenyPrefixes?: string[];
  maxRepairAttempts?: number;
};

export type SelectedContextFile = {
  path: string;
  reason: "planned" | "import" | "importer" | "reference";
  imports: string[];
  importedBy: string[];
};

export type ImpactFinding = {
  path: string;
  reason: string;
  required: boolean;
};

export type ImpactAnalysis = {
  planned: string[];
  impacted: string[];
  missingFromPlan: string[];
  extraInPlan: string[];
  findings: ImpactFinding[];
  complete: boolean;
};

export type PatchResult = {
  path: string;
  ok: boolean;
  detail: string;
  bytesBefore: number;
  bytesAfter: number;
};

export type CommandExecResult = {
  command: string;
  ok: boolean;
  exitCode: number;
  durationMs: number;
  summary: string;
};

export type ScopeVerdict = {
  ok: boolean;
  allowed: string[];
  denied: string[];
  reasons: string[];
};

export type DiffHashRecord = {
  baselineTreeHash: string;
  finalTreeHash: string;
  sourceDiffHash: string;
  changedFiles: string[];
  addedFiles: string[];
  deletedFiles: string[];
};

export type RepairRecord = {
  attempt: number;
  recovered: boolean;
  detail: string;
};

export type IndependentReviewGate = {
  required: boolean;
  bypassAttempted: false;
  provider: "existing-openai-review";
  status: "REQUIRED" | "DEFERRED_TO_ORCHESTRATOR" | "BLOCKED";
  detail: string;
};

export type MergeProtectionGate = {
  autoMergeEligible: false;
  decision: "BLOCKED" | "NOT_EVALUATED";
  policyModule: "src/lib/rick-dev-orchestrator/merge-policy.ts";
  weakened: false;
  detail: string;
};

export type EngineStep =
  | "INIT"
  | "CONTEXT"
  | "IMPACT"
  | "SCOPE"
  | "PATCH"
  | "VALIDATE"
  | "REPAIR"
  | "HASH"
  | "REVIEW_GATE"
  | "MERGE_GATE"
  | "DONE"
  | "STOPPED";

export type EngineStopReason =
  | "PASS"
  | "SCOPE_DENIED"
  | "IMPACT_INCOMPLETE"
  | "PATCH_FAILED"
  | "VALIDATION_FAILED"
  | "REPAIR_LIMIT_REACHED"
  | "HUMAN_GATE"
  | "POLICY_BLOCKED"
  | "RESUME_REQUIRED";

export type SelfCodingRunResult = {
  ok: boolean;
  taskId: string;
  stageId: string;
  stopReason: EngineStopReason;
  resumePoint: EngineStep;
  contextFiles: SelectedContextFile[];
  impact: ImpactAnalysis;
  scope: ScopeVerdict;
  patches: PatchResult[];
  validation: CommandExecResult[];
  repairs: RepairRecord[];
  hashes: DiffHashRecord;
  review: IndependentReviewGate;
  merge: MergeProtectionGate;
  filesChanged: string[];
  multiFile: boolean;
  safety: typeof SELF_CODING_SAFETY;
  detail: string;
};

export type DevelopmentMemoryEntry = {
  at: string;
  taskId: string;
  stageId: string;
  step: EngineStep;
  detail: string;
  hashes?: Pick<DiffHashRecord, "baselineTreeHash" | "sourceDiffHash">;
};

export type DevelopmentMemory = {
  schemaVersion: 1;
  engineVersion: string;
  updatedAt: string;
  lastTaskId: string | null;
  lastStageId: string | null;
  resumePoint: EngineStep;
  lastStopReason: EngineStopReason | null;
  entries: DevelopmentMemoryEntry[];
};
