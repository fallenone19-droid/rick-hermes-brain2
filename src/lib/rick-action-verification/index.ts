/**
 * Action-claim truthfulness. A requested or attempted action is not proof that
 * the action completed; completion words require a bound, evidence-bearing receipt.
 */

import { hookActionVerifiedClaim } from "@/lib/rick-approval-gate-ordering/hooks";

export const ACTION_CLAIM_STATES = [
  "REQUESTED",
  "ATTEMPTED",
  "VERIFIED",
  "FAILED",
  "UNKNOWN",
] as const;

export type ActionClaimState = (typeof ACTION_CLAIM_STATES)[number];

export const RECEIPT_REQUIRED_ACTIONS = [
  "merged",
  "saved",
  "updated",
  "sent",
  "published",
  "deployed",
  "deleted",
  "installed",
  "created",
  "connected",
  "verified",
  "executed",
] as const;

export type ReceiptRequiredAction = (typeof RECEIPT_REQUIRED_ACTIONS)[number];

export type ActionReceipt = {
  receiptId: string;
  action: ReceiptRequiredAction | string;
  evidence: string[];
  recordedAt: string;
  source?: string;
};

export type ActionClaim = {
  action: ReceiptRequiredAction | string;
  state: ActionClaimState;
  text?: string;
  receipt?: ActionReceipt | null;
};

export type ActionClaimDecision = {
  allowed: boolean;
  state: ActionClaimState;
  action: string;
  reason: string;
  receiptId: string | null;
};

const completedActionPattern = new RegExp(
  `\\b(${RECEIPT_REQUIRED_ACTIONS.join("|")})\\b`,
  "i",
);

function normalized(value: string): string {
  return value.trim().toLowerCase();
}

export function isActionClaimState(value: string): value is ActionClaimState {
  return (ACTION_CLAIM_STATES as readonly string[]).includes(value);
}

export function requiresActionReceipt(claim: Pick<ActionClaim, "action" | "text">): boolean {
  return (
    completedActionPattern.test(claim.action) ||
    Boolean(claim.text && completedActionPattern.test(claim.text))
  );
}

/** A receipt must identify the action and contain non-empty evidence. */
export function hasBoundActionReceipt(
  action: string,
  receipt: ActionReceipt | null | undefined,
): receipt is ActionReceipt {
  return Boolean(
    receipt &&
      receipt.receiptId.trim() &&
      normalized(receipt.action) === normalized(action) &&
      receipt.evidence.some((item) => item.trim().length > 0),
  );
}

/**
 * Refuses completion claims without a receipt. UNKNOWN remains available when
 * no factual action outcome is known.
 */
export function evaluateActionClaim(claim: ActionClaim): ActionClaimDecision {
  const action = normalized(claim.action);
  const receiptBound = hasBoundActionReceipt(action, claim.receipt);
  const needsReceipt = requiresActionReceipt(claim);

  if (needsReceipt && !receiptBound) {
    return {
      allowed: false,
      state: "UNKNOWN",
      action,
      reason: `Action claim blocked — "${action}" requires a bound evidence receipt`,
      receiptId: null,
    };
  }

  if (claim.state === "VERIFIED" && !receiptBound) {
    const ordered = hookActionVerifiedClaim({
      state: claim.state,
      hasReceipt: false,
      action,
    });
    return {
      allowed: false,
      state: "UNKNOWN",
      action,
      reason: ordered.allow
        ? "Verified claim blocked — verification requires a bound evidence receipt"
        : `ordered_pipeline:${ordered.reason}`,
      receiptId: null,
    };
  }

  return {
    allowed: true,
    state: claim.state,
    action,
    reason:
      claim.state === "REQUESTED"
        ? "Requested only — completion is not claimed"
        : receiptBound
          ? "Claim is bound to evidence receipt"
          : "No factual completion claim",
    receiptId: receiptBound && claim.receipt ? claim.receipt.receiptId : null,
  };
}

export function actionStatusLabel(decision: ActionClaimDecision): string {
  const detail =
    decision.state === "REQUESTED"
      ? "requested; not performed"
      : decision.state === "ATTEMPTED"
        ? "attempted; outcome not verified"
        : decision.state === "UNKNOWN"
          ? "outcome unknown"
          : decision.state.toLowerCase();
  return `ACTION ${decision.action.toUpperCase()}: ${detail}${decision.receiptId ? ` (receipt ${decision.receiptId})` : ""}`;
}

/** Controller/log integration with no completion claim when the guard rejects it. */
export function toActionClaimLog(decision: ActionClaimDecision): {
  action: string;
  state: ActionClaimState;
  allowed: boolean;
  receiptId: string | null;
  message: string;
} {
  return {
    action: decision.action,
    state: decision.state,
    allowed: decision.allowed,
    receiptId: decision.receiptId,
    message: decision.allowed ? actionStatusLabel(decision) : decision.reason,
  };
}

/** Receipt/audit integration shape; evidence is never inferred from a claim. */
export function toActionVerificationAudit(decision: ActionClaimDecision): {
  action: string;
  claimState: ActionClaimState;
  claimAllowed: boolean;
  receiptId: string | null;
  verificationReason: string;
} {
  return {
    action: decision.action,
    claimState: decision.state,
    claimAllowed: decision.allowed,
    receiptId: decision.receiptId,
    verificationReason: decision.reason,
  };
}
