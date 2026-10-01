/**
 * Map external Supervisor product language ↔ internal SupervisorDecision.
 * REQUEST_CHANGES (Roadmap #10 COMPLETE reviews) ≡ REVISE.
 */
import type { SupervisorDecision } from "./types";

export type ExternalSupervisorVerdict =
  | "APPROVE"
  | "REQUEST_CHANGES"
  | "REVISE"
  | "BLOCK"
  | "ESCALATE";

/** Normalize external / product verdict strings to SupervisorDecision. */
export function normalizeSupervisorVerdict(
  raw: string | null | undefined,
): SupervisorDecision | null {
  if (raw == null) return null;
  const v = String(raw).trim().toUpperCase().replace(/-/g, "_");
  if (v === "APPROVE" || v === "APPROVED") return "APPROVE";
  if (v === "REQUEST_CHANGES" || v === "REVISE" || v === "CHANGES_REQUESTED") {
    return "REVISE";
  }
  if (v === "BLOCK" || v === "BLOCKED") return "BLOCK";
  if (v === "ESCALATE" || v === "ESCALATED") return "ESCALATE";
  return null;
}

export function isRequestChangesVerdict(raw: string | null | undefined): boolean {
  return normalizeSupervisorVerdict(raw) === "REVISE";
}

export function toExternalVerdictLabel(
  decision: SupervisorDecision,
): ExternalSupervisorVerdict {
  if (decision === "REVISE") return "REQUEST_CHANGES";
  return decision;
}
