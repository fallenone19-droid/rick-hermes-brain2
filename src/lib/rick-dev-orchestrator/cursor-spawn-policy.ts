/**
 * Resume-first Cursor usage policy.
 * Prefer resuming existing stage/agent state over spawning a new Cursor agent.
 */
import type { ResumeDecision } from "./resume-engine";

export type CursorSpawnDecision =
  | {
      spawnNewCursorAgent: false;
      reason:
        | "RESUME_EXISTING_STATE"
        | "WAIT_EXTERNAL"
        | "NO_WORK"
        | "DUPLICATE_WAKE_SUPPRESSED"
        | "HUMAN_GATE";
      detail: string;
    }
  | {
      spawnNewCursorAgent: true;
      reason: "NO_SAFE_RESUMABLE_STATE";
      detail: string;
    };

export function decideCursorSpawn(opts: {
  resume: ResumeDecision;
  wakeSuppressed?: boolean;
}): CursorSpawnDecision {
  const a = opts.resume.action;

  // Resume / wait / reconcile always continue — even on duplicate wake.
  // Duplicate suppression only blocks spawning a *new* Cursor implementation run.
  if (
    a === "RESUME_RUNNING_STAGE" ||
    a === "RESUME_VERIFICATION" ||
    a === "RESUME_OPENAI_REVIEW" ||
    a === "RECONCILE_MERGE" ||
    a === "RETRY_RECOVERABLE"
  ) {
    return {
      spawnNewCursorAgent: false,
      reason: "RESUME_EXISTING_STATE",
      detail: `Resume action=${a} — continue existing stage state (no new Cursor agent)`,
    };
  }

  if (
    a === "WAIT_FOR_APPROVAL" ||
    a === "WAIT_FOR_MERGE" ||
    a === "STOP_HUMAN_REVIEW_REQUIRED"
  ) {
    return {
      spawnNewCursorAgent: false,
      reason:
        a === "STOP_HUMAN_REVIEW_REQUIRED" ? "HUMAN_GATE" : "WAIT_EXTERNAL",
      detail: opts.resume.detail,
    };
  }

  if (a === "NO_WORK" || a === "STOP_BLOCKED" || a === "REQUEST_APPROVAL") {
    return {
      spawnNewCursorAgent: false,
      reason: a === "STOP_BLOCKED" ? "HUMAN_GATE" : "NO_WORK",
      detail: opts.resume.detail,
    };
  }

  if (a === "START_APPROVED_STAGE") {
    if (opts.wakeSuppressed) {
      return {
        spawnNewCursorAgent: false,
        reason: "DUPLICATE_WAKE_SUPPRESSED",
        detail:
          "Identical wake already recorded — do not start a duplicate Cursor implementation run",
      };
    }
    const stageId =
      "stageId" in opts.resume ? String(opts.resume.stageId) : "";
    return {
      spawnNewCursorAgent: true,
      reason: "NO_SAFE_RESUMABLE_STATE",
      detail: `No resumable in-flight work — start approved stage ${stageId}`,
    };
  }

  if (opts.wakeSuppressed) {
    return {
      spawnNewCursorAgent: false,
      reason: "DUPLICATE_WAKE_SUPPRESSED",
      detail: "Identical wake already recorded — do not duplicate Cursor work",
    };
  }

  // All ResumeDecision variants handled above; keep fail-closed NO_WORK.
  return {
    spawnNewCursorAgent: false,
    reason: "NO_WORK",
    detail: "No Cursor spawn path for resume action",
  };
}
