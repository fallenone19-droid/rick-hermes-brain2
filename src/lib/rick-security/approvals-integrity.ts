/**
 * Combined approval integrity checks for gates and CC actions.
 */
import { approvalReplayRejected } from "./approval-replay";
import { isVerifiedMichaelApprover } from "./approver-identity";
import { gateMergeBindComplete, type MergeGuardGate } from "./gate-bind";

export type EvaluateGateDecisionInput = {
  gate: MergeGuardGate & { gate_id?: string | null; status?: string | null };
  actor: string | null | undefined;
  decision: "APPROVE" | "DENY";
};

export type EvaluateGateDecisionResult =
  | { allow: true; reason: string }
  | { allow: false; reason: string };

export function evaluateHumanGateDecision(
  input: EvaluateGateDecisionInput,
): EvaluateGateDecisionResult {
  if (!isVerifiedMichaelApprover(input.actor)) {
    return { allow: false, reason: "APPROVER_NOT_VERIFIED" };
  }
  const replay = approvalReplayRejected(input.gate);
  if (replay.rejected) {
    return { allow: false, reason: replay.reason };
  }
  const status = String(input.gate.status || "").toUpperCase();
  if (status === "STALE" || status === "CANCELLED") {
    return { allow: false, reason: `GATE_${status}` };
  }
  if (input.decision === "APPROVE" && status === "PENDING") {
    const bind = gateMergeBindComplete(input.gate);
    if (!bind.ok) return { allow: false, reason: bind.reason };
  }
  return { allow: true, reason: "integrity_ok" };
}
