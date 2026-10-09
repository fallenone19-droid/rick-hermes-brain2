/**
 * Controller enforcement for the human-gate policy.
 * ALONE → allow + mandatory activity log.
 * REQUIRES_GATE → block unless caller proves an approved gate bind.
 * Unknown → REQUIRES_GATE (fail-closed).
 */
import { classifyHumanGateAction } from "./classify";
import { logAloneActivity } from "./alone-activity";
import type {
  AlonePolicyKind,
  ClassifyHumanGateActionInput,
  ClassifyHumanGateActionResult,
} from "./types";

export type EnforceHumanGatePolicyInput = ClassifyHumanGateActionInput & {
  summary?: string | null;
  /** When true, skip writing alone activity (tests only). */
  skipAloneLog?: boolean;
  /**
   * Caller proves an authorized gate exists for this exact action.
   * Enforcement does not approve — it only checks the flag.
   */
  approvedGateBound?: boolean;
};

export type EnforceHumanGatePolicyResult = {
  allow: boolean;
  outcome: "ALLOW_ALONE" | "ALLOW_GATED_APPROVED" | "BLOCK_REQUIRES_GATE";
  reason: string;
  classification: ClassifyHumanGateActionResult;
  aloneActivityId: string | null;
};

/**
 * Enforce policy before a consequential controller action.
 * Does not grant Discord approval or merge authority.
 */
export async function enforceHumanGatePolicy(
  input: EnforceHumanGatePolicyInput,
): Promise<EnforceHumanGatePolicyResult> {
  const classification = classifyHumanGateAction(input);

  if (classification.verdict === "ALONE") {
    let aloneActivityId: string | null = null;
    if (!input.skipAloneLog) {
      const rec = await logAloneActivity({
        policy_kind: classification.policyKind as AlonePolicyKind,
        summary:
          input.summary ||
          `Alone action: ${classification.policyKind}`,
        detail: {
          toolName: input.toolName || null,
          actionId: input.actionId || null,
          reasons: classification.reasons,
          evidence: classification.evidence,
        },
      });
      aloneActivityId = rec.activity_id;
    }
    return {
      allow: true,
      outcome: "ALLOW_ALONE",
      reason: "policy_alone_logged",
      classification,
      aloneActivityId,
    };
  }

  // REQUIRES_GATE
  if (input.approvedGateBound === true) {
    return {
      allow: true,
      outcome: "ALLOW_GATED_APPROVED",
      reason: "approved_gate_bound_present",
      classification,
      aloneActivityId: null,
    };
  }

  return {
    allow: false,
    outcome: "BLOCK_REQUIRES_GATE",
    reason: classification.unknownFailClosed
      ? "unknown_action_fail_closed_requires_discord_approve"
      : `requires_discord_approve:${classification.policyKind}`,
    classification,
    aloneActivityId: null,
  };
}

/** Sync classify-only helper for planners (no I/O). */
export function requiresHumanGate(
  input: ClassifyHumanGateActionInput,
): boolean {
  return classifyHumanGateAction(input).verdict === "REQUIRES_GATE";
}
