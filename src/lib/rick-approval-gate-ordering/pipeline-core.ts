/**
 * Ordered authorization pipeline core — Stage 1.
 * Production callers use authorize() in pipeline.ts (canonical gate only).
 * Fixture OPEN uses authorizeCore via bog fixture harness — never via request field.
 */
import {
  bogClosedBlocksDomain,
  isBusinessOperationsGateClosed,
  isBusinessOperationalDomain,
} from "./domains";
import {
  autoPolicyCannotAuthorizeConsequential,
  materialApprovalInvalid,
  narrativeIsNotFormalApproval,
  scopeWidened,
  subjectBindingMismatch,
} from "./approvals";
import {
  claimExecutionApproval,
  evaluateRetryAfterCrash,
  markExecutionAttempted,
} from "./execution-state";
import type { AuthorizeRequest, AuthorizeResult } from "./types";
import { APPROVAL_GATE_ORDERING_POLICY_VERSION } from "./types";

export { APPROVAL_GATE_ORDERING_POLICY_VERSION };

export type AuthorizeCoreOptions = {
  /**
   * Effective CLOSED? Production always passes canonical closed.
   * Fixture harness may pass false to simulate OPEN without mutating gate state.
   */
  effectiveGateClosed: boolean;
  source: "production" | "fixture_harness";
};

function result(
  partial: Omit<AuthorizeResult, "notes"> & { notes?: string[] },
): AuthorizeResult {
  return { notes: partial.notes || [], ...partial };
}

/**
 * Core authorize. Gate closed state comes from opts — NEVER from caller request body.
 */
export function authorizeCore(
  req: AuthorizeRequest,
  opts: AuthorizeCoreOptions,
): AuthorizeResult {
  const notes: string[] = [];
  if (opts.source === "fixture_harness") {
    notes.push("fixture_harness_gate_override_ephemeral");
  }

  // --- 1. Resolve authoritative instruction ---
  if (req.instructionOutcome === "ESCALATE" || req.ambiguousHighImpact) {
    return result({
      outcome: "ESCALATE",
      reason: "high_impact_ambiguity_waiting_human",
      step: "1_instruction_precedence",
      domain: req.domain,
      bogApplied: false,
      bogBlocked: false,
      approvalConsumed: false,
      executionState: null,
      operationId: null,
      notes: ["WAITING_HUMAN"],
    });
  }
  if (req.instructionOutcome === "BLOCK") {
    return result({
      outcome: "BLOCK",
      reason: "instruction_precedence_blocked",
      step: "1_instruction_precedence",
      domain: req.domain,
      bogApplied: false,
      bogBlocked: false,
      approvalConsumed: false,
      executionState: null,
      operationId: null,
    });
  }
  if (req.instructionCreatesApproval) {
    return result({
      outcome: "BLOCK",
      reason: "instruction_precedence_cannot_manufacture_approval",
      step: "1_instruction_precedence",
      domain: req.domain,
      bogApplied: false,
      bogBlocked: false,
      approvalConsumed: false,
      executionState: null,
      operationId: null,
    });
  }
  notes.push("instruction_resolved_no_approval_created");

  // --- crash/retry pre-check (before re-executing) ---
  if (req.priorExecution) {
    const pe = req.priorExecution;
    if (
      pe.state === "ATTEMPTED" ||
      pe.state === "CLAIMED" ||
      pe.state === "UNKNOWN" ||
      pe.state === "RECONCILE_REQUIRED"
    ) {
      const retry = evaluateRetryAfterCrash({
        operationId: pe.operationId,
        sideEffectPossible: pe.sideEffectPossible,
        receiptPresent: pe.receiptPresent,
      });
      if (retry.outcome === "RECONCILE_REQUIRED") {
        return result({
          outcome: "RECONCILE_REQUIRED",
          reason: retry.reason,
          step: "crash_retry_safety",
          domain: req.domain,
          bogApplied: false,
          bogBlocked: false,
          approvalConsumed: false,
          executionState: retry.state,
          operationId: pe.operationId,
          notes: ["do_not_blindly_reexecute"],
        });
      }
      if (retry.outcome === "ALREADY_VERIFIED") {
        return result({
          outcome: "ALLOW",
          reason: retry.reason,
          step: "crash_retry_safety",
          domain: req.domain,
          bogApplied: false,
          bogBlocked: false,
          approvalConsumed: false,
          executionState: "VERIFIED",
          operationId: pe.operationId,
        });
      }
      if (retry.outcome === "BLOCK") {
        return result({
          outcome: "BLOCK",
          reason: retry.reason,
          step: "crash_retry_safety",
          domain: req.domain,
          bogApplied: false,
          bogBlocked: false,
          approvalConsumed: false,
          executionState: retry.state,
          operationId: pe.operationId,
        });
      }
    }
  }

  // --- 2. Classify (request already carries classification; record it) ---
  notes.push(
    `classified domain=${req.domain} standing=${req.standingClass} L=${req.charterLLevel}`,
  );

  // --- 3. FORBIDDEN ---
  if (req.standingClass === "FORBIDDEN") {
    return result({
      outcome: "BLOCK",
      reason: "forbidden_cannot_be_authorized_by_approval",
      step: "3_forbidden",
      domain: req.domain,
      bogApplied: false,
      bogBlocked: false,
      approvalConsumed: false,
      executionState: null,
      operationId: null,
      notes,
    });
  }

  // L4 reserved — approval cannot manufacture
  if (req.charterLLevel === "L4") {
    return result({
      outcome: "BLOCK",
      reason: "charter_l4_reserved_human_only",
      step: "3_forbidden_l4",
      domain: req.domain,
      bogApplied: false,
      bogBlocked: false,
      approvalConsumed: false,
      executionState: null,
      operationId: null,
      notes,
    });
  }

  // --- 4. Applicable non-overridable policy gates ---
  if (req.bogBypassAttempt) {
    return result({
      outcome: "BLOCK",
      reason: "business_operations_gate_bypass_attempt",
      step: "4_bog_bypass",
      domain: req.domain,
      bogApplied: true,
      bogBlocked: true,
      approvalConsumed: false,
      executionState: null,
      operationId: null,
      notes,
    });
  }

  const productionClosed = isBusinessOperationsGateClosed();
  // Production source must match canonical closed; fixture may override effective only.
  if (opts.source === "production" && opts.effectiveGateClosed !== productionClosed) {
    return result({
      outcome: "BLOCK",
      reason: "production_gate_option_mismatch",
      step: "4_bog",
      domain: req.domain,
      bogApplied: true,
      bogBlocked: true,
      approvalConsumed: false,
      executionState: null,
      operationId: null,
      notes,
    });
  }
  const effectiveBogClosed = opts.effectiveGateClosed;
  let bogApplied = false;
  let bogBlocked = false;

  if (bogClosedBlocksDomain(req.domain)) {
    bogApplied = true;
    if (effectiveBogClosed) {
      bogBlocked = true;
      return result({
        outcome: "BLOCK",
        reason: "business_operations_gate_closed_blocks_business_ops",
        step: "4_bog",
        domain: req.domain,
        bogApplied,
        bogBlocked,
        approvalConsumed: false,
        executionState: null,
        operationId: null,
        notes,
      });
    }
    // OPEN (fixture ephemeral): continue — OPEN never authorizes by itself
    notes.push("bog_open_simulated_continues_does_not_authorize");
  } else if (req.domain === "INTERNAL_DEVELOPMENT" && productionClosed) {
    notes.push("bog_closed_does_not_block_ordinary_internal_development");
  }

  if (req.securityDeny || req.cyberDeny) {
    return result({
      outcome: "BLOCK",
      reason: req.cyberDeny
        ? "cyber_policy_deny_cannot_bypass_with_approval"
        : "security_deny_cannot_bypass_with_approval",
      step: "4_security_cyber",
      domain: req.domain,
      bogApplied,
      bogBlocked,
      approvalConsumed: false,
      executionState: null,
      operationId: null,
      notes,
    });
  }

  // Credential / customer-data domains always sensitive path
  if (
    (req.domain === "CREDENTIAL" || req.domain === "CUSTOMER_DATA") &&
    req.requiredApprovalClass === "NONE"
  ) {
    return result({
      outcome: "BLOCK",
      reason: "credential_or_customer_data_requires_approval",
      step: "4_domain_protection",
      domain: req.domain,
      bogApplied,
      bogBlocked,
      approvalConsumed: false,
      executionState: null,
      operationId: null,
      notes,
    });
  }

  // --- 5. Mutation / action scope bind ---
  if (req.requiredApprovalClass === "MUTATION" && !req.mutationScope) {
    return result({
      outcome: "BLOCK",
      reason: "mutation_scope_required_before_approval_validation",
      step: "5_mutation_scope",
      domain: req.domain,
      bogApplied,
      bogBlocked,
      approvalConsumed: false,
      executionState: null,
      operationId: null,
      notes,
    });
  }

  if (
    req.mutationScope &&
    req.requestedMutationScope &&
    scopeWidened(req.mutationScope, req.requestedMutationScope)
  ) {
    return result({
      outcome: "BLOCK",
      reason: "approval_cannot_widen_mutation_scope",
      step: "5_mutation_scope_widen",
      domain: req.domain,
      bogApplied,
      bogBlocked,
      approvalConsumed: false,
      executionState: null,
      operationId: null,
      notes,
    });
  }
  notes.push("scope_bound");

  // --- 6. Required approval determination (carried on request) ---
  const required = req.requiredApprovalClass;

  // L3 requires human formal approval class
  if (req.charterLLevel === "L3" && required === "NONE") {
    return result({
      outcome: "BLOCK",
      reason: "charter_l3_requires_per_act_approval",
      step: "6_required_approval",
      domain: req.domain,
      bogApplied,
      bogBlocked,
      approvalConsumed: false,
      executionState: null,
      operationId: null,
      notes,
    });
  }

  // OPEN BOG (effective) still needs real approval for business ops
  if (
    isBusinessOperationalDomain(req.domain) &&
    !effectiveBogClosed &&
    required === "NONE" &&
    !req.approval
  ) {
    return result({
      outcome: "BLOCK",
      reason: "bog_open_does_not_authorize_execution",
      step: "6_required_approval",
      domain: req.domain,
      bogApplied: true,
      bogBlocked: false,
      approvalConsumed: false,
      executionState: null,
      operationId: null,
      notes,
    });
  }

  // --- Narrative ---
  const narr = narrativeIsNotFormalApproval(
    req.narrativeText,
    req.treatNarrativeAsApproval,
  );
  if (!narr.ok) {
    return result({
      outcome: "BLOCK",
      reason: narr.reason,
      step: "7_formal_human_approval",
      domain: req.domain,
      bogApplied,
      bogBlocked,
      approvalConsumed: false,
      executionState: null,
      operationId: null,
      notes,
    });
  }

  // --- 7. Approval validation ---
  if (required !== "NONE") {
    if (!req.approval) {
      return result({
        outcome: "BLOCK",
        reason: "missing_required_approval",
        step: "7_approval_validation",
        domain: req.domain,
        bogApplied,
        bogBlocked,
        approvalConsumed: false,
        executionState: null,
        operationId: null,
        notes,
      });
    }

    if (autoPolicyCannotAuthorizeConsequential(required, req.approval)) {
      return result({
        outcome: "BLOCK",
        reason: "auto_policy_progression_cannot_authorize_consequential_action",
        step: "7_approval_validation",
        domain: req.domain,
        bogApplied,
        bogBlocked,
        approvalConsumed: false,
        executionState: null,
        operationId: null,
        notes,
      });
    }

    // Progression decision used only when required class is AUTO_POLICY_PROGRESSION / STAGE ordinary path
    if (
      req.approval.isProgressionDecision &&
      required !== "AUTO_POLICY_PROGRESSION" &&
      required !== "STAGE"
    ) {
      // STAGE progression may use AUTO_POLICY; consequential may not
      if (required !== "STAGE") {
        return result({
          outcome: "BLOCK",
          reason: "auto_policy_progression_cannot_authorize_consequential_action",
          step: "7_approval_validation",
          domain: req.domain,
          bogApplied,
          bogBlocked,
          approvalConsumed: false,
          executionState: null,
          operationId: null,
          notes,
        });
      }
    }

    const bind = subjectBindingMismatch(req, req.approval);
    if (bind.mismatch) {
      return result({
        outcome: "BLOCK",
        reason: bind.reason,
        step: "7_approval_validation",
        domain: req.domain,
        bogApplied,
        bogBlocked,
        approvalConsumed: false,
        executionState: null,
        operationId: null,
        notes,
      });
    }

    const mat = materialApprovalInvalid(req, req.approval);
    if (mat.invalid) {
      return result({
        outcome: "BLOCK",
        reason: mat.reason,
        step: "7_approval_validation",
        domain: req.domain,
        bogApplied,
        bogBlocked,
        approvalConsumed: false,
        executionState: null,
        operationId: null,
        notes,
      });
    }
  }

  // VERIFIED claim without receipt
  if (req.claimVerifiedWithoutReceipt) {
    return result({
      outcome: "BLOCK",
      reason: "verified_requires_bound_receipt",
      step: "10_action_verification",
      domain: req.domain,
      bogApplied,
      bogBlocked,
      approvalConsumed: false,
      executionState: "ATTEMPTED",
      operationId: null,
      notes,
    });
  }

  // --- 8. Atomic claim/consume (execution approvals) ---
  let approvalConsumed = false;
  let operationId: string | null = null;
  let executionState: AuthorizeResult["executionState"] = "REQUESTED";

  const needsExecutionClaim =
    required !== "NONE" &&
    required !== "AUTO_POLICY_PROGRESSION" &&
    req.approval &&
    !req.approval.isProgressionDecision;

  if (needsExecutionClaim && req.approval) {
    const claim = claimExecutionApproval({
      approvalId: req.approval.approvalId,
    });
    if (!claim.ok) {
      return result({
        outcome: "BLOCK",
        reason: claim.reason,
        step: "8_atomic_claim",
        domain: req.domain,
        bogApplied,
        bogBlocked,
        approvalConsumed: false,
        executionState: claim.state,
        operationId: claim.operationId,
        notes,
      });
    }
    approvalConsumed = true;
    operationId = claim.operationId;
    executionState = "CLAIMED";
    // Mark approval consumed in-memory for fixture replay tests
    req.approval.status = "CONSUMED";
    notes.push("approval_claimed_atomically");
  } else if (required === "NONE") {
    executionState = "REQUESTED";
  } else if (req.approval?.isProgressionDecision) {
    notes.push("auto_policy_progression_decision_not_execution_claim");
    executionState = null;
  }

  // --- 9/10. Allow execution path (caller executes + receipts) ---
  return result({
    outcome: "ALLOW",
    reason: "authorization_pipeline_passed",
    step: "9_execute_bound",
    domain: req.domain,
    bogApplied,
    bogBlocked,
    approvalConsumed,
    executionState,
    operationId,
    notes,
  });
}

/** Helper for tests: simulate attempt after ALLOW. */
export function beginConsequentialAttempt(operationId: string): void {
  markExecutionAttempted(operationId);
}
