export type * from "@/lib/rick-autonomy/types";
export {
  getAutonomyStore,
  getCurrentLevel,
  setCurrentLevel,
  listDecisions,
  appendDecision,
  listEscalations,
  appendEscalation,
  resolveEscalation,
} from "@/lib/rick-autonomy/store";
export {
  AUTONOMY_LEVELS,
  AUTONOMY_POLICIES,
  classifyActionKind,
  gateAction,
  recommendLevel,
  levelName,
  levelDef,
  levelsVaultNote,
  policiesToVaultNote,
  decisionToVaultNote,
  escalationToVaultNote,
  decisionsIndexVaultNote,
} from "@/lib/rick-autonomy/workflow";
export {
  autonomyLevels,
  autonomyRecommend,
  autonomySet,
  autonomyGate,
  autonomyEscalate,
  autonomyPolicy,
  autonomySyncVault,
  autonomyStatus,
} from "@/lib/rick-autonomy/pipeline";
export {
  TOOL_CONSEQUENCE_REGISTRY,
  SYSTEM_META_TOOLS,
  getToolConsequenceDescriptor,
  isRealConsequentialExecution,
} from "@/lib/rick-autonomy/consequence";
export type {
  ToolConsequence,
  ToolConsequenceDescriptor,
  ToolExecutionSemantics,
} from "@/lib/rick-autonomy/consequence";
export {
  executeToolWithPolicy,
  evaluateToolPolicy,
  invokeConsequentialPrimitive,
} from "@/lib/rick-autonomy/enforcement";
export type {
  ToolPolicyEvaluation,
  ExecuteToolWithPolicyResult,
  PolicyVerdict,
  PostConditionVerifier,
} from "@/lib/rick-autonomy/enforcement";
export {
  grantToolApproval,
  createPendingToolApproval,
  findMatchingApproval,
  consumeMatchingApproval,
  consumeMatchingApprovalDetailed,
  hashToolParams,
  sanitizeArgsForPolicy,
  summarizeParams,
  listToolApprovals,
  resolveToolApproval,
  clearToolApprovalsForTests,
  AUTONOMY_POLICY_VERSION,
} from "@/lib/rick-autonomy/action-approvals";
export type {
  ToolActionApproval,
  ConsumeResult,
} from "@/lib/rick-autonomy/action-approvals";
export {
  appendEnforcementRecord,
  listEnforcementRecords,
  clearEnforcementRecordsForTests,
} from "@/lib/rick-autonomy/decision-log";
export type {
  AutonomyDecisionRecord,
  EnforcementDecision,
} from "@/lib/rick-autonomy/decision-log";
// clearToolApprovalsForTests available via action-approvals export above when needed
