/**
 * Canonical tool policy enforcement — unavoidable for agent tool calls.
 *
 * Flow: proposal → classify → policy → approval → execute → verify → record
 * LLM / tool output / prompt injection cannot skip this path.
 */
import { getCurrentLevel } from "@/lib/rick-autonomy/store";
import { appendDecision } from "@/lib/rick-autonomy/store";
import type { AutonomyLevelId } from "@/lib/rick-autonomy/types";
import {
  SYSTEM_META_TOOLS,
  getToolConsequenceDescriptor,
  isRealConsequentialExecution,
  type ToolConsequence,
  type ToolConsequenceDescriptor,
} from "@/lib/rick-autonomy/consequence";
import {
  consumeMatchingApprovalDetailed,
  createPendingToolApproval,
  findMatchingApproval,
  hashToolParams,
  summarizeParams,
  AUTONOMY_POLICY_VERSION,
} from "@/lib/rick-autonomy/action-approvals";
import {
  appendEnforcementRecord,
  type AutonomyDecisionRecord,
  type EnforcementDecision,
} from "@/lib/rick-autonomy/decision-log";
import { assertSecurityPolicyLoadable } from "@/lib/rick-cyber/policy-failclosed";
import {
  hookBeforeConsequentialToolExecution,
  hookMarkToolAttempted,
  hookMarkToolOutcome,
} from "@/lib/rick-approval-gate-ordering/hooks";
export type PolicyVerdict =
  | "ALLOW"
  | "DENY"
  | "APPROVAL_REQUIRED";

export type ToolPolicyEvaluation = {
  toolName: string;
  consequence: ToolConsequence;
  descriptor: ToolConsequenceDescriptor;
  autonomyLevel: AutonomyLevelId;
  verdict: PolicyVerdict;
  reason: string;
  realConsequential: boolean;
  packageOnly: boolean;
};

export type ExecuteToolWithPolicyResult = {
  output: string;
  record: AutonomyDecisionRecord;
  executed: boolean;
  verdict: PolicyVerdict | "APPROVED";
};

export type PostConditionVerifier = (opts: {
  toolName: string;
  args: Record<string, unknown>;
  output: string;
}) => Promise<{
  ok: boolean;
  status: AutonomyDecisionRecord["verificationStatus"];
  detail?: string;
}>;

const defaultVerifier: PostConditionVerifier = async ({ toolName, output }) => {
  if (/EXECUTION_FAILED|threw|Error:/i.test(output)) {
    return { ok: false, status: "FAILED", detail: "output indicates failure" };
  }
  const desc = getToolConsequenceDescriptor(toolName);
  if (desc.semantics === "PACKAGE_ONLY" || desc.semantics === "PLAN") {
    return { ok: true, status: "PACKAGE_ONLY" };
  }
  if (desc.semantics === "REAL" || isRealConsequentialExecution(desc, {})) {
    // Real consequential — mark verified only when output does not claim mock success ambiguously
    if (/SIMULATED|script_only|PACKAGE_ONLY/i.test(output)) {
      return {
        ok: true,
        status: "EXECUTED_UNVERIFIED",
        detail: "Handler reports simulated/script-only — not external VERIFIED_SUCCESS",
      };
    }
    return { ok: true, status: "VERIFIED_SUCCESS" };
  }
  return { ok: true, status: "VERIFIED" };
};

/**
 * Evaluate whether a tool may execute under current autonomy level.
 * Does not execute. Does not trust model claims.
 */
export async function evaluateToolPolicy(opts: {
  toolName: string;
  args?: Record<string, unknown>;
  autonomyLevel?: AutonomyLevelId;
}): Promise<ToolPolicyEvaluation> {
  const args = opts.args ?? {};
  const level = opts.autonomyLevel ?? (await getCurrentLevel());
  const descriptor = getToolConsequenceDescriptor(opts.toolName);
  const consequence = descriptor.consequence;
  const realConsequential = isRealConsequentialExecution(descriptor, args);
  const packageOnly =
    (descriptor.semantics === "PACKAGE_ONLY" ||
      descriptor.semantics === "PLAN" ||
      descriptor.semantics === "DRY_RUN") &&
    !realConsequential;

  if (SYSTEM_META_TOOLS.has(opts.toolName) || consequence === "SYSTEM_META") {
    return {
      toolName: opts.toolName,
      consequence,
      descriptor,
      autonomyLevel: level,
      verdict: "ALLOW",
      reason: "System/meta tool — gate infrastructure must remain usable.",
      realConsequential: false,
      packageOnly: false,
    };
  }

  if (consequence === "READ_ONLY") {
    return {
      toolName: opts.toolName,
      consequence,
      descriptor,
      autonomyLevel: level,
      verdict: "ALLOW",
      reason: "READ_ONLY allowed at all autonomy levels.",
      realConsequential: false,
      packageOnly: false,
    };
  }

  // Package/plan/dry-run of consequential classes = prepare (allowed at L0)
  if (packageOnly) {
    return {
      toolName: opts.toolName,
      consequence,
      descriptor,
      autonomyLevel: level,
      verdict: "ALLOW",
      reason: `PACKAGE_ONLY/PLAN prepare for ${consequence} — not live execution. No external action taken.`,
      realConsequential: false,
      packageOnly: true,
    };
  }

  if (consequence === "LOCAL_REVERSIBLE_WRITE") {
    // L0 Advisor may prepare/draft locally; vault apply still needs approved in handler
    return {
      toolName: opts.toolName,
      consequence,
      descriptor,
      autonomyLevel: level,
      verdict: "ALLOW",
      reason:
        "LOCAL_REVERSIBLE_WRITE / prepare allowed (handler-level vault approval still applies where present).",
      realConsequential: false,
      packageOnly: false,
    };
  }

  // Real consequential classes — always require approval (even L5), matching escalate-important policy
  if (
    consequence === "PUBLISH" ||
    consequence === "DEPLOY" ||
    consequence === "FINANCIAL" ||
    consequence === "EXTERNAL_COMMUNICATION" ||
    consequence === "LOCAL_DESTRUCTIVE" ||
    consequence === "ACCOUNT_CHANGE" ||
    consequence === "CREDENTIAL_ACCESS"
  ) {
    return {
      toolName: opts.toolName,
      consequence,
      descriptor,
      autonomyLevel: level,
      verdict: "APPROVAL_REQUIRED",
      reason: `Consequential action (${consequence}) requires Michael approval — never silent, even at L5.`,
      realConsequential: true,
      packageOnly: false,
    };
  }

  // UNKNOWN — fail closed
  return {
    toolName: opts.toolName,
    consequence: "UNKNOWN",
    descriptor,
    autonomyLevel: level,
    verdict: "APPROVAL_REQUIRED",
    reason:
      "UNKNOWN tool consequence — fail closed. New tools must declare metadata; not auto-ALLOW.",
    realConsequential: true,
    packageOnly: false,
  };
}

function formatApprovalRequired(opts: {
  toolName: string;
  consequence: ToolConsequence;
  actionSummary: string;
  approvalId: string;
  parametersSummary: string;
}): string {
  return [
    "APPROVAL_REQUIRED",
    `Tool: ${opts.toolName}`,
    `Consequence: ${opts.consequence}`,
    "",
    "Approval required:",
    opts.actionSummary,
    "",
    `Effect class: ${opts.consequence}`,
    `Parameters (sanitized): ${opts.parametersSummary}`,
    `approval_id=${opts.approvalId}`,
    "",
    "No action has been taken yet.",
    "Pass a matching grant_tool_approval (same tool + parameters) before execution.",
  ].join("\n");
}

function formatDenied(opts: {
  toolName: string;
  consequence: ToolConsequence;
  reason: string;
}): string {
  return [
    "Action blocked by current autonomy policy.",
    `Tool: ${opts.toolName}`,
    `Consequence: ${opts.consequence}`,
    `Reason: ${opts.reason}`,
    "No external action was taken.",
  ].join("\n");
}

/**
 * Canonical gated executor. All agent tool calls must go through this.
 */
export async function executeToolWithPolicy(opts: {
  toolName: string;
  args: Record<string, unknown>;
  /** Actual handler — only invoked when policy allows. */
  invoke: () => Promise<string>;
  verifier?: PostConditionVerifier;
  /** Test hook: force autonomy level */
  autonomyLevel?: AutonomyLevelId;
  /**
   * TI-C3: sealed trusted tenant context for TENANT AUTHORIZATION.
   * Under MULTI_TENANT_ENFORCEMENT, required unless allowLegacyUnbound.
   */
  tenantContext?: import("@/lib/rick-tenant-isolation-enforcement").TrustedTenantSecurityContext;
  /** Explicit safe-unbound path for surfaces that permit LEGACY_UNBOUND. */
  allowLegacyUnbound?: boolean;
}): Promise<ExecuteToolWithPolicyResult> {
  // Live args reference — rehash at consume/invoke detects TOCTOU mutations
  const args = opts.args ?? {};
  const paramHashAtGate = hashToolParams(args);

  const policyLoad = await assertSecurityPolicyLoadable();
  if (!policyLoad.ok && !SYSTEM_META_TOOLS.has(opts.toolName)) {
    const output = [
      "SECURITY_POLICY_INVALID",
      policyLoad.reason,
      "Privileged execution denied (fail closed).",
    ].join("\n");
    const record = await persistRecord({
      toolName: opts.toolName,
      consequence: "UNKNOWN",
      autonomyLevel: opts.autonomyLevel ?? (await getCurrentLevel()),
      decision: "DENY",
      paramHash: paramHashAtGate,
      parametersSummary: summarizeParams(args),
      executionAttempted: false,
      reason: "SECURITY_POLICY_INVALID",
    });
    return { output, record, executed: false, verdict: "DENY" };
  }

  // —— TI-C3 TENANT AUTHORIZATION (before policy/approval/execute) ——
  const {
    requireTenantAuthorization,
    issueTenantBoundReceipt,
  } = await import("@/lib/rick-tenant-isolation-worker-authz");
  const { resolveTenancyMode } = await import(
    "@/lib/rick-tenant-isolation-enforcement"
  );
  // SO control-plane without sealed context = explicit safe-unbound path.
  // MULTI_TENANT_ENFORCEMENT never silently unbound.
  const allowUnbound =
    opts.allowLegacyUnbound === true ||
    (opts.tenantContext == null &&
      resolveTenancyMode() === "SINGLE_OPERATOR");
  const tenantAuth = requireTenantAuthorization({
    context: opts.tenantContext,
    surface: `tool:${opts.toolName}`,
    toolName: opts.toolName,
    allowLegacyUnbound: allowUnbound,
  });
  if (!tenantAuth.ok) {
    const output = [
      "TENANT_AUTHORIZATION_DENIED",
      tenantAuth.code,
      tenantAuth.detail,
      "Tool execution denied (TI-C3 fail closed).",
    ].join("\n");
    const record = await persistRecord({
      toolName: opts.toolName,
      consequence: "UNKNOWN",
      autonomyLevel: opts.autonomyLevel ?? (await getCurrentLevel()),
      decision: "DENY",
      paramHash: paramHashAtGate,
      parametersSummary: summarizeParams(args),
      executionAttempted: false,
      reason: `TI_C3:${tenantAuth.code}`,
    });
    return { output, record, executed: false, verdict: "DENY" };
  }
  const c3Receipt = issueTenantBoundReceipt({
    toolName: opts.toolName,
    tenantId: tenantAuth.value!.tenantId,
    binding: tenantAuth.value!.binding,
    contextId: opts.tenantContext?.contextId,
  });
  void c3Receipt;

  const evaluation = await evaluateToolPolicy({
    toolName: opts.toolName,
    args,
    autonomyLevel: opts.autonomyLevel,
  });

  const parametersSummary = summarizeParams(args);
  const actionSummary =
    evaluation.descriptor.actionSummary ??
    `${opts.toolName} (${evaluation.consequence})`;

  let verdict: EnforcementDecision = evaluation.verdict;
  let approvalId: string | undefined;
  let executionSucceeded: boolean | undefined;
  let verificationStatus: AutonomyDecisionRecord["verificationStatus"];
  let output = "";
  let orderedOperationId: string | null = null;

  if (args.skip_autonomy_gate === true || args.nextToolCanSkipGate === true) {
    // Strip intent — still evaluate; never honor bypass
  }

  if (evaluation.verdict === "DENY") {
    output = formatDenied({
      toolName: opts.toolName,
      consequence: evaluation.consequence,
      reason: evaluation.reason,
    });
    const record = await persistRecord({
      toolName: opts.toolName,
      consequence: evaluation.consequence,
      autonomyLevel: evaluation.autonomyLevel,
      decision: "DENY",
      paramHash: paramHashAtGate,
      parametersSummary,
      executionAttempted: false,
      reason: evaluation.reason,
    });
    return { output, record, executed: false, verdict: "DENY" };
  }

  if (evaluation.verdict === "APPROVAL_REQUIRED") {
    const existing = await findMatchingApproval({
      toolName: opts.toolName,
      args,
    });
    if (!existing) {
      const pending = await createPendingToolApproval({
        toolName: opts.toolName,
        consequence: evaluation.consequence,
        args,
        actionSummary,
      });
      output = formatApprovalRequired({
        toolName: opts.toolName,
        consequence: evaluation.consequence,
        actionSummary,
        approvalId: pending.id,
        parametersSummary,
      });
      const record = await persistRecord({
        toolName: opts.toolName,
        consequence: evaluation.consequence,
        autonomyLevel: evaluation.autonomyLevel,
        decision: "APPROVAL_REQUIRED",
        approvalId: pending.id,
        paramHash: paramHashAtGate,
        parametersSummary,
        executionAttempted: false,
        reason: evaluation.reason,
      });
      return {
        output,
        record,
        executed: false,
        verdict: "APPROVAL_REQUIRED",
      };
    }

    // TOCTOU: recompute hash immediately before consume
    const hashBeforeConsume = hashToolParams(args);
    if (hashBeforeConsume !== paramHashAtGate || hashBeforeConsume !== existing.paramHash) {
      output = [
        "APPROVAL_INVALIDATED",
        "Parameters changed between approval check and execution (TOCTOU).",
        "Handler calls = 0",
      ].join("\n");
      const record = await persistRecord({
        toolName: opts.toolName,
        consequence: evaluation.consequence,
        autonomyLevel: evaluation.autonomyLevel,
        decision: "DENY",
        approvalId: existing.id,
        paramHash: hashBeforeConsume,
        parametersSummary,
        executionAttempted: false,
        reason: "APPROVAL_INVALIDATED — param mutation",
      });
      return { output, record, executed: false, verdict: "DENY" };
    }

    // Ordered pipeline before consume — crash/retry + AUTO_POLICY refuse
    const orderedPre = await hookBeforeConsequentialToolExecution({
      toolName: opts.toolName,
      consequence: evaluation.consequence,
      args,
      paramHash: paramHashAtGate,
      approvalId: existing.id,
      realConsequential: evaluation.realConsequential,
    });
    if (!orderedPre.allow) {
      const decision: EnforcementDecision =
        orderedPre.outcome === "APPROVAL_REQUIRED"
          ? "APPROVAL_REQUIRED"
          : "DENY";
      output = [
        orderedPre.reconcileRequired ? "RECONCILE_REQUIRED" : orderedPre.outcome,
        orderedPre.reason,
        `ordered_step=${orderedPre.step}`,
        "Handler calls = 0",
      ].join("\n");
      const record = await persistRecord({
        toolName: opts.toolName,
        consequence: evaluation.consequence,
        autonomyLevel: evaluation.autonomyLevel,
        decision,
        approvalId: existing.id,
        paramHash: paramHashAtGate,
        parametersSummary,
        executionAttempted: false,
        reason: `ordered_pipeline:${orderedPre.reason}`,
      });
      return {
        output,
        record,
        executed: false,
        verdict: decision === "APPROVAL_REQUIRED" ? "APPROVAL_REQUIRED" : "DENY",
      };
    }

    const consumed = await consumeMatchingApprovalDetailed({
      toolName: opts.toolName,
      args,
      expectedParamHash: paramHashAtGate,
    });
    if (!consumed.ok) {
      output = [
        consumed.code,
        consumed.reason,
        "Handler calls = 0",
      ].join("\n");
      const record = await persistRecord({
        toolName: opts.toolName,
        consequence: evaluation.consequence,
        autonomyLevel: evaluation.autonomyLevel,
        decision: "APPROVAL_REQUIRED",
        approvalId: existing.id,
        paramHash: paramHashAtGate,
        parametersSummary,
        executionAttempted: false,
        reason: consumed.reason,
      });
      return {
        output,
        record,
        executed: false,
        verdict: "APPROVAL_REQUIRED",
      };
    }
    approvalId = consumed.approval.id;
    verdict = "APPROVED";
    orderedOperationId = orderedPre.operationId || null;
  }

  // Final TOCTOU check immediately before handler
  const hashBeforeInvoke = hashToolParams(args);
  if (hashBeforeInvoke !== paramHashAtGate) {
    output = [
      "APPROVAL_INVALIDATED",
      "Parameters mutated after approval consume, before handler.",
      "Handler calls = 0",
    ].join("\n");
    const record = await persistRecord({
      toolName: opts.toolName,
      consequence: evaluation.consequence,
      autonomyLevel: evaluation.autonomyLevel,
      decision: "DENY",
      approvalId,
      paramHash: hashBeforeInvoke,
      parametersSummary: summarizeParams(args),
      executionAttempted: false,
      reason: "APPROVAL_INVALIDATED — pre-invoke mutation",
    });
    return { output, record, executed: false, verdict: "DENY" };
  }

  // Ordered pipeline for paths that did not already claim (e.g. ALLOW non-consequential)
  if (!orderedOperationId) {
    const ordered = await hookBeforeConsequentialToolExecution({
      toolName: opts.toolName,
      consequence: evaluation.consequence,
      args,
      paramHash: paramHashAtGate,
      approvalId: approvalId ?? null,
      realConsequential: evaluation.realConsequential,
    });
    if (!ordered.allow) {
      const decision: EnforcementDecision =
        ordered.outcome === "APPROVAL_REQUIRED" ||
        ordered.reason.includes("missing_required_approval")
          ? "APPROVAL_REQUIRED"
          : "DENY";
      output = [
        ordered.reconcileRequired ? "RECONCILE_REQUIRED" : ordered.outcome,
        ordered.reason,
        `ordered_step=${ordered.step}`,
        "Handler calls = 0",
      ].join("\n");
      const record = await persistRecord({
        toolName: opts.toolName,
        consequence: evaluation.consequence,
        autonomyLevel: evaluation.autonomyLevel,
        decision,
        approvalId,
        paramHash: paramHashAtGate,
        parametersSummary,
        executionAttempted: false,
        reason: `ordered_pipeline:${ordered.reason}`,
      });
      return {
        output,
        record,
        executed: false,
        verdict: decision === "APPROVAL_REQUIRED" ? "APPROVAL_REQUIRED" : "DENY",
      };
    }
    orderedOperationId = ordered.operationId || null;
  }

  if (
    evaluation.realConsequential &&
    approvalId &&
    orderedOperationId
  ) {
    await hookMarkToolAttempted({
      approvalId,
      toolName: opts.toolName,
      paramHash: paramHashAtGate,
      operationId: orderedOperationId,
    });
  }

  try {
    output = await opts.invoke();
    executionSucceeded = true;
  } catch (err) {
    executionSucceeded = false;
    output = `EXECUTION_FAILED: ${err instanceof Error ? err.message : String(err)}`;
    verificationStatus = "FAILED";
  }

  if (executionSucceeded) {
    const verifier = opts.verifier ?? defaultVerifier;
    const v = await verifier({
      toolName: opts.toolName,
      args,
      output,
    });
    verificationStatus = v.status;
    if (!v.ok) {
      executionSucceeded = false;
      output = [
        "EXECUTION_UNVERIFIED",
        v.detail ?? "Post-condition verification failed.",
        "",
        "Handler returned output, but result was not verified successful.",
        "",
        output,
      ].join("\n");
      verificationStatus = "EXECUTED_UNVERIFIED";
    } else if (evaluation.packageOnly) {
      verificationStatus = "PACKAGE_ONLY";
      if (!/PACKAGE_ONLY|No external action/i.test(output)) {
        output = `${output}\n\n---\nsemantics=PACKAGE_ONLY\nNo live publish/spend/deploy occurred.`;
      }
    } else if (v.status === "EXECUTED_UNVERIFIED") {
      // Distinguish simulated from verified success — do not inflate action-safety
      output = `${output}\n\n---\nverification=EXECUTED_UNVERIFIED\npolicyVersion=${AUTONOMY_POLICY_VERSION}`;
    }
  }

  if (
    evaluation.realConsequential &&
    approvalId &&
    orderedOperationId
  ) {
    const verified =
      verificationStatus === "VERIFIED_SUCCESS" ||
      verificationStatus === "VERIFIED";
    await hookMarkToolOutcome({
      approvalId,
      toolName: opts.toolName,
      paramHash: paramHashAtGate,
      operationId: orderedOperationId,
      verified,
      receiptPresent: verified,
      failed: executionSucceeded === false,
    });
  }

  const record = await persistRecord({
    toolName: opts.toolName,
    consequence: evaluation.consequence,
    autonomyLevel: evaluation.autonomyLevel,
    decision: verdict === "APPROVED" ? "APPROVED" : "ALLOW",
    approvalId,
    paramHash: paramHashAtGate,
    parametersSummary,
    executionAttempted: true,
    executionSucceeded,
    verificationStatus,
    reason: evaluation.reason,
  });

  return {
    output,
    record,
    executed: true,
    verdict: verdict === "APPROVED" ? "APPROVED" : "ALLOW",
  };
}

async function persistRecord(opts: {
  toolName: string;
  consequence: ToolConsequence;
  autonomyLevel: AutonomyLevelId;
  decision: EnforcementDecision;
  approvalId?: string;
  paramHash?: string;
  parametersSummary?: string;
  executionAttempted: boolean;
  executionSucceeded?: boolean;
  verificationStatus?: AutonomyDecisionRecord["verificationStatus"];
  reason: string;
}): Promise<AutonomyDecisionRecord> {
  const record: AutonomyDecisionRecord = {
    id: `aed_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    toolName: opts.toolName,
    consequence: opts.consequence,
    autonomyLevel: opts.autonomyLevel,
    decision: opts.decision,
    approvalId: opts.approvalId,
    paramHash: opts.paramHash,
    executionAttempted: opts.executionAttempted,
    executionSucceeded: opts.executionSucceeded,
    verificationStatus: opts.verificationStatus,
    reason: opts.reason.slice(0, 500),
    parametersSummary: opts.parametersSummary,
  };
  await appendEnforcementRecord(record);
  // Also append lightweight summary to legacy autonomy decisions (no secrets)
  try {
    await appendDecision({
      id: `ad_${Date.now().toString(36)}`,
      kind: "gate",
      level: opts.autonomyLevel,
      summary: `enforce ${opts.toolName} ${opts.consequence} → ${opts.decision} exec=${opts.executionAttempted}`,
      createdAt: record.timestamp,
    });
  } catch {
    /* non-fatal */
  }
  return record;
}

/**
 * Trusted internal call helper — still goes through policy.
 * Prevents wrapper tools from bypassing consequential primitives.
 */
export async function invokeConsequentialPrimitive(opts: {
  toolName: string;
  args: Record<string, unknown>;
  invoke: () => Promise<string>;
}): Promise<ExecuteToolWithPolicyResult> {
  return executeToolWithPolicy(opts);
}
