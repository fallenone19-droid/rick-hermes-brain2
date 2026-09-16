/**
 * Production authorize entry — canonical gate only.
 * No caller-controlled simulateBogOpen.
 */
import {
  authorizeCore,
  beginConsequentialAttempt,
  APPROVAL_GATE_ORDERING_POLICY_VERSION,
} from "./pipeline-core";
import { isBusinessOperationsGateClosed } from "./domains";
import type { AuthorizeRequest, AuthorizeResult } from "./types";

export { APPROVAL_GATE_ORDERING_POLICY_VERSION, beginConsequentialAttempt };
export {
  authorizeCore,
  type AuthorizeCoreOptions,
} from "./pipeline-core";

/**
 * Run the approved authorization pipeline against the canonical gate state.
 * Approval is never sufficient to authorize otherwise forbidden work.
 */
export function authorize(req: AuthorizeRequest): AuthorizeResult {
  // Ignore any smuggled simulate fields if present on loose objects
  const smuggled = (req as { simulateBogOpen?: unknown }).simulateBogOpen;
  if (smuggled !== undefined) {
    return {
      outcome: "BLOCK",
      reason: "simulateBogOpen_not_accepted_on_production_authorize",
      step: "4_bog",
      domain: req.domain,
      bogApplied: true,
      bogBlocked: true,
      approvalConsumed: false,
      executionState: null,
      operationId: null,
      notes: ["production_authorize_rejects_simulateBogOpen"],
    };
  }
  return authorizeCore(req, {
    effectiveGateClosed: isBusinessOperationsGateClosed(),
    source: "production",
  });
}
