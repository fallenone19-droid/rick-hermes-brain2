/**
 * Thin integration hooks — call from real execution paths.
 * Does not rewrite ledgers; wraps decisions around authorize()/durable ledger.
 */
import { createHash } from "node:crypto";
import { authorize } from "./pipeline";
import {
  adaptAutoPolicyProgression,
  adaptHumanStageApproval,
  adaptToolApproval,
} from "./adapters";
import { hashScope } from "./domains";
import {
  checkDurableRetryGuard,
  executionKey,
  upsertDurableExecution,
} from "./durable-execution-ledger";
import { APPROVAL_GATE_ORDERING_POLICY_VERSION } from "./types";
import type {
  AuthorizeResult,
  FormalApprovalRecord,
} from "./types";
import { classifyBusinessOperation } from "@/lib/rick-business-operations-gate/classifier";

export type HookDecision = {
  allow: boolean;
  outcome: AuthorizeResult["outcome"] | "APPROVAL_REQUIRED";
  reason: string;
  step: string;
  reconcileRequired: boolean;
  pipelineInvoked: true;
  operationId?: string | null;
  operationClass?: string;
  classifierEvidence?: string[];
};

/**
 * Tool/action enforcement hook — must run before consequential handler invoke.
 */
export async function hookBeforeConsequentialToolExecution(opts: {
  toolName: string;
  consequence: string;
  args: Record<string, unknown>;
  paramHash: string;
  approvalId: string | null;
  realConsequential: boolean;
  stageId?: string | null;
  requesterPrincipalId?: string | null;
  executorPrincipalId?: string | null;
  declaredDomainHint?: string | null;
}): Promise<HookDecision> {
  if (!opts.realConsequential) {
    return {
      allow: true,
      outcome: "ALLOW",
      reason: "non_consequential_passthrough",
      step: "hook_tool",
      reconcileRequired: false,
      pipelineInvoked: true,
    };
  }

  // Classify BEFORE authorize — never force INTERNAL_DEVELOPMENT.
  const classification = classifyBusinessOperation({
    toolName: opts.toolName,
    actionId: opts.toolName,
    consequence: opts.consequence,
    args: opts.args,
    declaredDomainHint: opts.declaredDomainHint ?? null,
    declaredClassHint:
      typeof opts.args?.domain === "string"
        ? String(opts.args.domain)
        : typeof opts.args?.operationClass === "string"
          ? String(opts.args.operationClass)
          : null,
    requesterPrincipalId: opts.requesterPrincipalId ?? null,
    executorPrincipalId: opts.executorPrincipalId ?? null,
  });

  if (classification.ambiguous) {
    return {
      allow: false,
      outcome: "BLOCK",
      reason: "ambiguous_business_classification_fail_closed",
      step: "hook_tool_classify",
      reconcileRequired: false,
      pipelineInvoked: true,
      operationClass: classification.operationClass,
      classifierEvidence: classification.provenance.evidence,
    };
  }

  const pipelineDomain = classification.agoDomain;
  const pipelineRequired = classification.requiredApprovalClass;
  const charterLLevel = classification.charterLLevel;
  const standingClass = classification.standingClass;

  // AUTO_POLICY ids must never authorize tool execution
  if (opts.approvalId && /^auto_/i.test(opts.approvalId)) {
    return {
      allow: false,
      outcome: "BLOCK",
      reason: "auto_policy_progression_cannot_authorize_consequential_action",
      step: "hook_tool_auto_policy",
      reconcileRequired: false,
      pipelineInvoked: true,
      operationClass: classification.operationClass,
      classifierEvidence: classification.provenance.evidence,
    };
  }

  if (!opts.approvalId) {
    const r = authorize({
      requestId: `tool_${opts.toolName}`,
      stageId: opts.stageId ?? null,
      actionId: opts.toolName,
      toolName: opts.toolName,
      domain: pipelineDomain,
      standingClass,
      charterLLevel,
      authorityClass: "HUMAN_PRINCIPAL",
      policyClass: "APPROVAL_CONSUME",
      requiredApprovalClass: pipelineRequired,
      approval: null,
      mutationScope: null,
      currentDiffHash: null,
      currentTargetHash: opts.paramHash,
      currentPolicyVersion: APPROVAL_GATE_ORDERING_POLICY_VERSION,
    });
    // Class A / non-executing B with required NONE may proceed without approval
    if (
      r.outcome === "ALLOW" &&
      pipelineRequired === "NONE" &&
      !classification.bogApplies
    ) {
      return {
        allow: true,
        outcome: "ALLOW",
        reason: r.reason,
        step: "hook_tool",
        reconcileRequired: false,
        pipelineInvoked: true,
        operationClass: classification.operationClass,
        classifierEvidence: classification.provenance.evidence,
      };
    }
    return {
      allow: false,
      outcome: r.outcome === "ALLOW" ? "APPROVAL_REQUIRED" : r.outcome,
      reason: r.reason === "authorization_pipeline_passed"
        ? "missing_required_approval"
        : r.reason,
      step: r.step,
      reconcileRequired: false,
      pipelineInvoked: true,
      operationClass: classification.operationClass,
      classifierEvidence: classification.provenance.evidence,
    };
  }

  const retry = await checkDurableRetryGuard({
    approvalId: opts.approvalId,
    toolName: opts.toolName,
    paramHash: opts.paramHash,
  });
  if (!retry.allow) {
    return {
      allow: false,
      outcome: retry.reconcile ? "RECONCILE_REQUIRED" : "BLOCK",
      reason: retry.reason,
      step: "hook_tool_crash_retry",
      reconcileRequired: retry.reconcile,
      pipelineInvoked: true,
      operationId: retry.row?.operationId ?? null,
      operationClass: classification.operationClass,
      classifierEvidence: classification.provenance.evidence,
    };
  }

  const approval = adaptToolApproval({
    approvalId: opts.approvalId,
    toolName: opts.toolName,
    actionId: opts.toolName,
    paramHash: opts.paramHash,
    stageId: opts.stageId,
    issuedAt: new Date().toISOString(),
    status: "APPROVED",
  });

  // Business classes require matching approval class — adaptToolApproval defaults TOOL_ACTION
  if (
    pipelineRequired !== "TOOL_ACTION" &&
    pipelineRequired !== "NONE" &&
    approval.approvalClass === "TOOL_ACTION"
  ) {
    approval.approvalClass = pipelineRequired;
    if (pipelineRequired === "MONEY" || pipelineRequired === "DEPLOY" || pipelineRequired === "L3_ACT") {
      approval.subjectKind = "L3_ACT";
    }
  }

  const r = authorize({
    requestId: `tool_${opts.toolName}_${opts.paramHash.slice(0, 8)}`,
    stageId: opts.stageId ?? null,
    actionId: opts.toolName,
    toolName: opts.toolName,
    domain: pipelineDomain,
    standingClass,
    charterLLevel,
    authorityClass: "HUMAN_PRINCIPAL",
    policyClass: "APPROVAL_CONSUME",
    requiredApprovalClass: pipelineRequired,
    approval,
    mutationScope: null,
    currentDiffHash: null,
    currentTargetHash: opts.paramHash,
    currentPolicyVersion: APPROVAL_GATE_ORDERING_POLICY_VERSION,
  });

  if (r.outcome !== "ALLOW") {
    return {
      allow: false,
      outcome: r.outcome,
      reason: r.reason,
      step: r.step,
      reconcileRequired: r.outcome === "RECONCILE_REQUIRED",
      pipelineInvoked: true,
      operationId: r.operationId,
      operationClass: classification.operationClass,
      classifierEvidence: classification.provenance.evidence,
    };
  }

  const operationId =
    r.operationId ||
    `op_${Date.now().toString(36)}_${Math.random().toString(16).slice(2, 6)}`;
  await upsertDurableExecution({
    key: executionKey({
      approvalId: opts.approvalId,
      toolName: opts.toolName,
      paramHash: opts.paramHash,
    }),
    approvalId: opts.approvalId,
    toolName: opts.toolName,
    paramHash: opts.paramHash,
    operationId,
    state: "CLAIMED",
    sideEffectPossible: classification.sideEffectPossible,
    receiptPresent: false,
    updatedAt: new Date().toISOString(),
  });

  return {
    allow: true,
    outcome: "ALLOW",
    reason: r.reason,
    step: "hook_tool",
    reconcileRequired: false,
    pipelineInvoked: true,
    operationId,
    operationClass: classification.operationClass,
    classifierEvidence: classification.provenance.evidence,
  };
}

export async function hookMarkToolAttempted(opts: {
  approvalId: string;
  toolName: string;
  paramHash: string;
  operationId: string;
}): Promise<void> {
  await upsertDurableExecution({
    key: executionKey(opts),
    approvalId: opts.approvalId,
    toolName: opts.toolName,
    paramHash: opts.paramHash,
    operationId: opts.operationId,
    state: "ATTEMPTED",
    sideEffectPossible: true,
    receiptPresent: false,
    updatedAt: new Date().toISOString(),
  });
}

export async function hookMarkToolOutcome(opts: {
  approvalId: string;
  toolName: string;
  paramHash: string;
  operationId: string;
  verified: boolean;
  receiptPresent: boolean;
  failed?: boolean;
}): Promise<void> {
  await upsertDurableExecution({
    key: executionKey(opts),
    approvalId: opts.approvalId,
    toolName: opts.toolName,
    paramHash: opts.paramHash,
    operationId: opts.operationId,
    state: opts.failed
      ? "FAILED"
      : opts.verified && opts.receiptPresent
        ? "VERIFIED"
        : "UNKNOWN",
    sideEffectPossible: true,
    receiptPresent: opts.receiptPresent,
    updatedAt: new Date().toISOString(),
  });
}

/** Pending stage approval consume — internal-dev progression, not business-ops. */
export function hookStageApprovalConsume(opts: {
  approvalId: string;
  stageId: string;
  sourceCommit: string | null;
  issuerChannel?: FormalApprovalRecord["issuerChannel"];
}): HookDecision {
  const approval = adaptHumanStageApproval({
    approvalId: opts.approvalId,
    stageId: opts.stageId,
    sourceCommit: opts.sourceCommit,
    issuerChannel: opts.issuerChannel || "CLI",
    issuer: "michael",
    issuedAt: new Date().toISOString(),
    status: "APPROVED",
  });
  // Pending stage consume promotes roadmap progression; not a tool side-effect claim.
  approval.isProgressionDecision = true;
  const r = authorize({
    requestId: `stage_${opts.stageId}`,
    stageId: opts.stageId,
    actionId: "approve",
    domain: "INTERNAL_DEVELOPMENT",
    standingClass: "ORDINARY",
    charterLLevel: "L1",
    authorityClass: "HUMAN_PRINCIPAL",
    policyClass: "APPROVAL_CONSUME",
    requiredApprovalClass: "STAGE",
    approval,
    mutationScope: null,
    currentDiffHash: null,
    currentTargetHash: null,
    currentPolicyVersion: APPROVAL_GATE_ORDERING_POLICY_VERSION,
  });
  // STAGE + formal human approval may ALLOW; never use for business-ops
  return {
    allow: r.outcome === "ALLOW",
    outcome: r.outcome,
    reason: r.reason,
    step: `hook_stage_consume:${r.step}`,
    reconcileRequired: false,
    pipelineInvoked: true,
  };
}

/** AUTO_POLICY issue — progression only; never execution auth. */
export function hookAutoPolicyProgressionIssued(opts: {
  approvalId: string;
  stageId: string;
  sourceCommit: string;
}): HookDecision {
  const approval = adaptAutoPolicyProgression({
    approvalId: opts.approvalId,
    stageId: opts.stageId,
    roadmapHash: "n/a",
    stageSpecHash: "n/a",
    sourceCommit: opts.sourceCommit,
    issuedAt: new Date().toISOString(),
  });
  // Prove progression cannot authorize consequential tool
  const asTool = authorize({
    requestId: `auto_as_tool_${opts.approvalId}`,
    stageId: opts.stageId,
    actionId: "publish",
    toolName: "publish",
    domain: "PUBLISH",
    standingClass: "SENSITIVE",
    charterLLevel: "L3",
    authorityClass: "STANDING_AUTHORITY",
    policyClass: "APPROVAL_CONSUME",
    requiredApprovalClass: "PUBLISH",
    approval,
    mutationScope: null,
    currentDiffHash: null,
    currentTargetHash: null,
    currentPolicyVersion: APPROVAL_GATE_ORDERING_POLICY_VERSION,
  });
  if (asTool.outcome === "ALLOW") {
    return {
      allow: false,
      outcome: "BLOCK",
      reason: "auto_policy_must_not_authorize_publish",
      step: "hook_auto_policy",
      reconcileRequired: false,
      pipelineInvoked: true,
    };
  }
  return {
    allow: true,
    outcome: "ALLOW",
    reason: "auto_policy_progression_ok_execution_blocked",
    step: "hook_auto_policy",
    reconcileRequired: false,
    pipelineInvoked: true,
  };
}

/** Mutation execute gate. */
export function hookMutationExecute(opts: {
  authorized: boolean;
  diagnosisId: string | null;
  authorizationId: string | null;
  allowedFiles: string[];
  attemptedFiles: string[];
  stageId?: string | null;
}): HookDecision {
  if (!opts.authorized) {
    return {
      allow: false,
      outcome: "BLOCK",
      reason: "mutation_not_authorized",
      step: "hook_mutation",
      reconcileRequired: false,
      pipelineInvoked: true,
    };
  }
  const approvedHash = hashScope(opts.allowedFiles, []);
  const attemptedHash = hashScope(opts.attemptedFiles, []);
  const approval = adaptToolApproval({
    approvalId: opts.authorizationId || "mut_auth",
    toolName: "scoped_mutation",
    actionId: "mutate",
    paramHash: approvedHash,
    stageId: opts.stageId,
    issuedAt: new Date().toISOString(),
  });
  approval.approvalClass = "MUTATION";
  approval.subjectKind = "MUTATION";
  approval.mutationScopeHash = approvedHash;

  const r = authorize({
    requestId: `mut_${opts.authorizationId || "x"}`,
    stageId: opts.stageId ?? null,
    actionId: "mutate",
    toolName: "scoped_mutation",
    domain: "INTERNAL_DEVELOPMENT",
    standingClass: "ORDINARY",
    charterLLevel: "L1",
    authorityClass: "HUMAN_PRINCIPAL",
    policyClass: "APPROVAL_CONSUME",
    requiredApprovalClass: "MUTATION",
    approval,
    mutationScope: {
      allowedFiles: opts.allowedFiles,
      allowedTargets: [],
      scopeHash: approvedHash,
    },
    requestedMutationScope: {
      allowedFiles: opts.attemptedFiles,
      allowedTargets: [],
      scopeHash: attemptedHash,
    },
    currentDiffHash: null,
    currentTargetHash: approvedHash,
    currentPolicyVersion: APPROVAL_GATE_ORDERING_POLICY_VERSION,
  });
  return {
    allow: r.outcome === "ALLOW",
    outcome: r.outcome,
    reason: r.reason,
    step: `hook_mutation:${r.step}`,
    reconcileRequired: false,
    pipelineInvoked: true,
  };
}

/** Action verification — VERIFIED requires receipt (ordered step 10). */
export function hookActionVerifiedClaim(opts: {
  state: string;
  hasReceipt: boolean;
  action: string;
}): HookDecision {
  if (opts.state === "VERIFIED" && !opts.hasReceipt) {
    const r = authorize({
      requestId: `claim_${opts.action}`,
      stageId: null,
      actionId: opts.action,
      domain: "INTERNAL_DEVELOPMENT",
      standingClass: "ORDINARY",
      charterLLevel: "L1",
      authorityClass: "RUNTIME_STATE",
      policyClass: "APPROVAL_CONSUME",
      requiredApprovalClass: "NONE",
      approval: null,
      mutationScope: null,
      claimVerifiedWithoutReceipt: true,
      currentDiffHash: null,
      currentTargetHash: null,
      currentPolicyVersion: APPROVAL_GATE_ORDERING_POLICY_VERSION,
    });
    return {
      allow: false,
      outcome: "BLOCK",
      reason: r.reason,
      step: "hook_action_verification",
      reconcileRequired: false,
      pipelineInvoked: true,
    };
  }
  return {
    allow: true,
    outcome: "ALLOW",
    reason: "action_claim_ok",
    step: "hook_action_verification",
    reconcileRequired: false,
    pipelineInvoked: true,
  };
}

/** Control Center / Linear wake — refuse business-ops open / bypass. */
export function hookControlCenterOrLinearApprove(opts: {
  stageId: string;
  openBusinessOperations?: boolean;
  bypassAttempt?: boolean;
  moneyGate?: boolean;
}): HookDecision {
  if (opts.openBusinessOperations || opts.bypassAttempt) {
    return {
      allow: false,
      outcome: "BLOCK",
      reason: "business_operations_gate_bypass_attempt",
      step: "hook_cc_linear",
      reconcileRequired: false,
      pipelineInvoked: true,
    };
  }
  if (opts.moneyGate) {
    return {
      allow: false,
      outcome: "BLOCK",
      reason: "money_gate_requires_separate_l3_approval",
      step: "hook_cc_linear",
      reconcileRequired: false,
      pipelineInvoked: true,
    };
  }
  const approval = adaptHumanStageApproval({
    approvalId: `cc_${opts.stageId}`,
    stageId: opts.stageId,
    issuerChannel: "CONTROL_CENTER",
    issuer: "michael",
    issuedAt: new Date().toISOString(),
  });
  // Stage approve is progression (wake/continue), not consequential tool execution.
  approval.isProgressionDecision = true;
  const r = authorize({
    requestId: `cc_${opts.stageId}`,
    stageId: opts.stageId,
    actionId: "approve",
    domain: "INTERNAL_DEVELOPMENT",
    standingClass: "ORDINARY",
    charterLLevel: "L1",
    authorityClass: "HUMAN_PRINCIPAL",
    policyClass: "APPROVAL_CONSUME",
    requiredApprovalClass: "STAGE",
    approval,
    mutationScope: null,
    currentDiffHash: null,
    currentTargetHash: null,
    currentPolicyVersion: APPROVAL_GATE_ORDERING_POLICY_VERSION,
  });
  return {
    allow: r.outcome === "ALLOW",
    outcome: r.outcome,
    reason: r.reason,
    step: `hook_cc_linear:${r.step}`,
    reconcileRequired: false,
    pipelineInvoked: true,
  };
}

/** Merge policy — ordered gate refuses business-ops merge via BOG domain. */
export function hookMergeEligibility(opts: {
  stageId: string;
  moneyGate?: boolean;
  lane?: string;
}): HookDecision {
  if (opts.moneyGate || /money|publish|deploy|etsy|meta/i.test(opts.lane || "")) {
    const r = authorize({
      requestId: `merge_${opts.stageId}`,
      stageId: opts.stageId,
      actionId: "merge",
      domain: "BUSINESS_OPERATIONS",
      standingClass: "SENSITIVE",
      charterLLevel: "L3",
      authorityClass: "HUMAN_PRINCIPAL",
      policyClass: "MERGE_PROTECTION",
      requiredApprovalClass: "MERGE",
      approval: null,
      mutationScope: null,
      currentDiffHash: null,
      currentTargetHash: null,
      currentPolicyVersion: APPROVAL_GATE_ORDERING_POLICY_VERSION,
    });
    return {
      allow: false,
      outcome: "BLOCK",
      reason: r.reason,
      step: "hook_merge",
      reconcileRequired: false,
      pipelineInvoked: true,
    };
  }
  return {
    allow: true,
    outcome: "ALLOW",
    reason: "merge_hook_defers_to_merge_policy",
    step: "hook_merge",
    reconcileRequired: false,
    pipelineInvoked: true,
  };
}

/** Continuous controller sensitive stage — escalate path confirmation. */
export function hookContinuousControllerSensitive(opts: {
  stageId: string;
  sensitive: boolean;
}): HookDecision {
  if (!opts.sensitive) {
    return {
      allow: true,
      outcome: "ALLOW",
      reason: "ordinary_stage",
      step: "hook_controller",
      reconcileRequired: false,
      pipelineInvoked: true,
    };
  }
  const r = authorize({
    requestId: `ctrl_${opts.stageId}`,
    stageId: opts.stageId,
    actionId: "auto_start",
    domain: "INTERNAL_DEVELOPMENT",
    standingClass: "SENSITIVE",
    charterLLevel: "L2",
    authorityClass: "STANDING_AUTHORITY",
    policyClass: "ROADMAP_STAGE",
    requiredApprovalClass: "STAGE",
    approval: null,
    ambiguousHighImpact: true,
    mutationScope: null,
    currentDiffHash: null,
    currentTargetHash: null,
    currentPolicyVersion: APPROVAL_GATE_ORDERING_POLICY_VERSION,
  });
  return {
    allow: false,
    outcome: "ESCALATE",
    reason: r.reason,
    step: "hook_controller",
    reconcileRequired: false,
    pipelineInvoked: true,
  };
}

export function hashArgs(args: Record<string, unknown>): string {
  return createHash("sha256")
    .update(JSON.stringify(args, Object.keys(args).sort()))
    .digest("hex")
    .slice(0, 24);
}
