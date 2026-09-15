/**
 * Execution claim ledger — concurrency + crash/retry safety.
 * In-process deterministic store for Stage 1 (adapters may wrap durable ledgers later).
 */
import type { ClaimResult, ExecutionClaimState } from "./types";

type ClaimRow = {
  approvalId: string;
  operationId: string;
  state: ExecutionClaimState;
  sideEffectPossible: boolean;
  receiptPresent: boolean;
  claimedAt: string;
};

const claims = new Map<string, ClaimRow>();
const approvalLocks = new Map<string, string>(); // approvalId -> operationId

export function __resetExecutionClaimsForTests(): void {
  claims.clear();
  approvalLocks.clear();
}

function opId(prefix = "op"): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(16).slice(2, 8)}`;
}

/**
 * Atomic claim of an approval for execution. Only one worker succeeds.
 */
export function claimExecutionApproval(opts: {
  approvalId: string;
  operationId?: string;
}): ClaimResult {
  const existing = approvalLocks.get(opts.approvalId);
  if (existing) {
    const row = claims.get(existing);
    return {
      ok: false,
      reason: "approval_already_claimed",
      operationId: existing,
      state: row?.state || "CLAIMED",
    };
  }
  const operationId = opts.operationId || opId();
  approvalLocks.set(opts.approvalId, operationId);
  const row: ClaimRow = {
    approvalId: opts.approvalId,
    operationId,
    state: "CLAIMED",
    sideEffectPossible: false,
    receiptPresent: false,
    claimedAt: new Date().toISOString(),
  };
  claims.set(operationId, row);
  return {
    ok: true,
    reason: "claimed",
    operationId,
    state: "CLAIMED",
  };
}

export function markExecutionAttempted(operationId: string): void {
  const row = claims.get(operationId);
  if (!row) return;
  row.state = "ATTEMPTED";
  row.sideEffectPossible = true;
}

export function markExecutionVerified(
  operationId: string,
  receiptPresent: boolean,
): { ok: boolean; reason: string; state: ExecutionClaimState } {
  const row = claims.get(operationId);
  if (!row) {
    return { ok: false, reason: "unknown_operation", state: "UNKNOWN" };
  }
  if (!receiptPresent) {
    return {
      ok: false,
      reason: "verified_requires_bound_receipt",
      state: row.state,
    };
  }
  row.receiptPresent = true;
  row.state = "VERIFIED";
  return { ok: true, reason: "verified", state: "VERIFIED" };
}

export function markExecutionFailed(operationId: string): void {
  const row = claims.get(operationId);
  if (!row) return;
  row.state = "FAILED";
}

/**
 * Retry after crash: if claimed/attempted without conclusive receipt → RECONCILE_REQUIRED.
 * Do not blindly re-execute consequential side effects.
 */
export function evaluateRetryAfterCrash(opts: {
  operationId: string;
  sideEffectPossible: boolean;
  receiptPresent: boolean;
  provenNotExecuted?: boolean;
  provenExecuted?: boolean;
}): {
  outcome: "RETRY_ALLOWED" | "RECONCILE_REQUIRED" | "ALREADY_VERIFIED" | "BLOCK";
  state: ExecutionClaimState;
  reason: string;
} {
  if (opts.provenExecuted && opts.receiptPresent) {
    return {
      outcome: "ALREADY_VERIFIED",
      state: "VERIFIED",
      reason: "prior_execution_verified",
    };
  }
  if (opts.provenNotExecuted === true && !opts.sideEffectPossible) {
    return {
      outcome: "RETRY_ALLOWED",
      state: "REQUESTED",
      reason: "proven_not_executed",
    };
  }
  if (opts.sideEffectPossible && !opts.receiptPresent) {
    const row = claims.get(opts.operationId);
    if (row) row.state = "RECONCILE_REQUIRED";
    return {
      outcome: "RECONCILE_REQUIRED",
      state: "RECONCILE_REQUIRED",
      reason: "uncertain_crash_after_claim_or_attempt",
    };
  }
  if (!opts.receiptPresent && opts.sideEffectPossible) {
    return {
      outcome: "RECONCILE_REQUIRED",
      state: "UNKNOWN",
      reason: "unknown_side_effect_outcome",
    };
  }
  return {
    outcome: "BLOCK",
    state: "UNKNOWN",
    reason: "fail_closed_retry",
  };
}

export function getClaim(operationId: string): ClaimRow | null {
  return claims.get(operationId) || null;
}
