/**
 * Safe boundary — programmatic condition for switching to APPROVED_RESUME
 * without corrupting an in-flight atomic controller unit.
 * Phase strings match continuous-controller ControllerPhase (no import cycle).
 */

export type ControllerPhaseLike = string;

export type SafeBoundaryState =
  | "IDLE"
  | "IMPLEMENTATION_UNIT"
  | "TEST_RUN"
  | "REPAIR_CYCLE"
  | "FROZEN_ARTIFACT_OPERATION"
  | "AUTHORIZED_ACTION_EXECUTION"
  | "CLOSEOUT_UNIT"
  | "OPENAI_REVIEW_UNIT";

/** Phases that constitute an unsafe atomic unit — do not interrupt. */
export const UNSAFE_ATOMIC_PHASES: ReadonlySet<string> = new Set([
  "IMPLEMENT",
  "VALIDATE",
  "OPENAI_REVIEW",
  "AUTO_REPAIR",
  "AUTO_MERGE",
  "POST_MERGE_VERIFY",
  "CLOSEOUT_PENDING",
  "CLOSEOUT_CLAIMED",
  "CLOSEOUT_WRITING",
  "START_STAGE",
]);

export function safeBoundaryFromControllerPhase(
  phase: ControllerPhaseLike,
): SafeBoundaryState {
  switch (phase) {
    case "IMPLEMENT":
    case "START_STAGE":
      return "IMPLEMENTATION_UNIT";
    case "VALIDATE":
      return "TEST_RUN";
    case "AUTO_REPAIR":
      return "REPAIR_CYCLE";
    case "OPENAI_REVIEW":
      return "OPENAI_REVIEW_UNIT";
    case "AUTO_MERGE":
    case "POST_MERGE_VERIFY":
      return "AUTHORIZED_ACTION_EXECUTION";
    case "CLOSEOUT_PENDING":
    case "CLOSEOUT_CLAIMED":
    case "CLOSEOUT_WRITING":
    case "CLOSEOUT_VERIFIED":
      return "CLOSEOUT_UNIT";
    case "WRITE_AUDIT":
    case "RECORD_PASS":
      return "FROZEN_ARTIFACT_OPERATION";
    default:
      return "IDLE";
  }
}

/**
 * True when the controller may leave current work and start ACTIVE_APPROVED_RESUME.
 * Programmatic rule: phase not in UNSAFE_ATOMIC_PHASES OR explicit boundary flag.
 */
export function canEnterApprovedResume(opts: {
  phase: ControllerPhaseLike;
  /** Explicit mark that current bounded unit just completed. */
  boundedUnitCompleted?: boolean;
}): boolean {
  if (opts.boundedUnitCompleted === true) return true;
  return !UNSAFE_ATOMIC_PHASES.has(opts.phase);
}

export function describeSafeBoundary(opts: {
  phase: ControllerPhaseLike;
  boundedUnitCompleted?: boolean;
}): {
  state: SafeBoundaryState;
  may_resume_approved: boolean;
  reason: string;
} {
  const state = safeBoundaryFromControllerPhase(opts.phase);
  const may = canEnterApprovedResume(opts);
  return {
    state,
    may_resume_approved: may,
    reason: may
      ? `SAFE_BOUNDARY_REACHED phase=${opts.phase}`
      : `UNSAFE_ATOMIC_IN_PROGRESS phase=${opts.phase} state=${state}`,
  };
}
