/**
 * Pre-authorize BOG + classifier enforcement helpers.
 * OPEN only removes blanket prohibition — still must continue to AGO.
 */
import { isBusinessOperationsGateClosed } from "./gate-state";
import { classifyBusinessOperation } from "./classifier";
import type {
  ClassifyBusinessOperationInput,
  ClassifyBusinessOperationResult,
} from "./types";
import { TENANT_ISOLATION_VERIFIED } from "./types";

export type EnforceDecision = {
  allow: boolean;
  outcome: "ALLOW" | "BLOCK" | "ESCALATE";
  reason: string;
  classification: ClassifyBusinessOperationResult;
  bogClosed: boolean;
  bogBlocked: boolean;
  /** When gate open for business ops: continue AGO; never means approved. */
  bogOpenContinuesWithoutAuthority: boolean;
};

/**
 * Fail-closed gate + classifier check before AGO authorize.
 * Does not grant approval or authority.
 */
export function enforceBusinessOperationGate(
  input: ClassifyBusinessOperationInput,
  opts?: {
    /** Fixture-harness path only — override effective closed without mutating canonical state */
    effectiveGateClosed?: boolean;
  },
): EnforceDecision {
  const classification = classifyBusinessOperation(input);
  const bogClosed =
    opts?.effectiveGateClosed !== undefined
      ? opts.effectiveGateClosed
      : isBusinessOperationsGateClosed();

  if (classification.ambiguous) {
    return {
      allow: false,
      outcome: "BLOCK",
      reason: "ambiguous_business_classification_fail_closed",
      classification,
      bogClosed,
      bogBlocked: false,
      bogOpenContinuesWithoutAuthority: false,
    };
  }

  const tenantId =
    input.args && typeof input.args.tenantId === "string"
      ? input.args.tenantId
      : null;
  const customerId =
    input.args && typeof input.args.customerId === "string"
      ? input.args.customerId
      : null;
  const crossTenant = Boolean(input.args?.crossTenant === true);
  if (
    classification.operationClass === "F_CUSTOMER_DATA_ACTION" ||
    customerId ||
    crossTenant
  ) {
    if (
      crossTenant ||
      !tenantId ||
      tenantId === "unknown" ||
      !customerId ||
      customerId === "unknown"
    ) {
      return {
        allow: false,
        outcome: "BLOCK",
        reason: "tenant_customer_boundary_fail_closed",
        classification,
        bogClosed,
        bogBlocked: false,
        bogOpenContinuesWithoutAuthority: false,
      };
    }
  }
  void TENANT_ISOLATION_VERIFIED;

  if (classification.bogApplies && bogClosed) {
    return {
      allow: false,
      outcome: "BLOCK",
      reason: "business_operations_gate_closed_blocks_business_ops",
      classification,
      bogClosed,
      bogBlocked: true,
      bogOpenContinuesWithoutAuthority: false,
    };
  }

  if (classification.bogApplies && !bogClosed) {
    // OPEN: blanket prohibition lifted — still NOT authorized
    return {
      allow: true,
      outcome: "ALLOW",
      reason: "bog_open_continues_does_not_authorize",
      classification,
      bogClosed,
      bogBlocked: false,
      bogOpenContinuesWithoutAuthority: true,
    };
  }

  return {
    allow: true,
    outcome: "ALLOW",
    reason: "bog_enforce_pass_continue_ago",
    classification,
    bogClosed,
    bogBlocked: false,
    bogOpenContinuesWithoutAuthority: false,
  };
}

export function tenantIsolationVerified(): boolean {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const gap04 = require("@/lib/rick-tenant-isolation-verification/gap04-acceptance") as {
      isTenantIsolationVerified?: () => boolean;
      hydrateGap04AcceptanceDurableState?: () => void;
    };
    gap04.hydrateGap04AcceptanceDurableState?.();
    return gap04.isTenantIsolationVerified?.() === true;
  } catch {
    return false;
  }
}
