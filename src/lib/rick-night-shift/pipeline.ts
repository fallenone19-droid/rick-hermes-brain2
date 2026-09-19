/**
 * Ordinary Night Shift auto-merge pipeline reliability (Phase 6).
 * Exercises transition failures without mutating live remotes.
 */
import {
  evaluateHashBinding,
  validateHashBindingAgainstTip,
} from "./hash-binding";
import {
  buildFailureFixture,
  type FailureModeKind,
} from "./failure-fixtures";
import {
  applyFailureFixtureToSession,
  type SessionRecoveryResult,
} from "./failure-session-recovery";
import { completeTask } from "./session-controller";
import type { NightShiftPhase, NightShiftSessionState } from "./task-types";

export type PipelineStep =
  | "IMPLEMENT"
  | "TEST"
  | "REVIEW"
  | "HASH_VALIDATE"
  | "AUTO_MERGE"
  | "POST_MERGE_VERIFY"
  | "FINGERPRINT"
  | "DONE";

export type PipelineFailureKind =
  | "test_fail"
  | "review_revise"
  | "hash_mismatch"
  | "merge_conflict"
  | "postmerge_fail"
  | "none";

export type PipelineState = {
  step: PipelineStep;
  phase: NightShiftPhase;
  failures: string[];
  sensitiveClass: boolean;
  hashes: {
    reviewed: string | null;
    final: string | null;
    current: string | null;
  };
  openaiDecision: string | null;
  mergeEligible: boolean;
  fingerprintId: string | null;
  /** Active work accrued across successful pipeline advances (excludes blocked/idle). */
  activeWorkMs: number;
};

const ORDER: PipelineStep[] = [
  "IMPLEMENT",
  "TEST",
  "REVIEW",
  "HASH_VALIDATE",
  "AUTO_MERGE",
  "POST_MERGE_VERIFY",
  "FINGERPRINT",
  "DONE",
];

export function createPipelineState(): PipelineState {
  return {
    step: "IMPLEMENT",
    phase: "IMPLEMENT",
    failures: [],
    sensitiveClass: false,
    hashes: { reviewed: null, final: null, current: null },
    openaiDecision: null,
    mergeEligible: false,
    fingerprintId: null,
    activeWorkMs: 0,
  };
}

/**
 * Accrue active work on the in-memory pipeline candidate.
 * Negative / non-finite deltas ignored (same contract as recordActiveWorkMs).
 */
export function accruePipelineActiveWork(
  state: PipelineState,
  deltaMs: number,
): PipelineState {
  if (!Number.isFinite(deltaMs) || deltaMs <= 0) return state;
  return {
    ...state,
    activeWorkMs: state.activeWorkMs + Math.floor(deltaMs),
  };
}

function stepToPhase(step: PipelineStep): NightShiftPhase {
  if (step === "IMPLEMENT") return "IMPLEMENT";
  if (step === "TEST") return "TEST";
  if (step === "REVIEW") return "REVIEW";
  if (step === "HASH_VALIDATE") return "HASH_VALIDATE";
  if (step === "AUTO_MERGE") return "AUTO_MERGE";
  if (step === "POST_MERGE_VERIFY") return "POST_MERGE_VERIFY";
  if (step === "FINGERPRINT") return "FINGERPRINT";
  return "DONE";
}

/**
 * Advance one pipeline step. Inject optional failure at current step.
 * Sensitive classes never auto-merge.
 */
export function advancePipeline(
  state: PipelineState,
  opts?: {
    failure?: PipelineFailureKind;
    reviewedHash?: string;
    tipHash?: string;
    decision?: string;
    fingerprintId?: string;
    /** Accrue on successful advance only (not on failure/repair). */
    activeWorkMsDelta?: number;
    /**
     * When set (NS-P69), HASH_VALIDATE computes CURRENT_PR_DIFF_HASH via
     * validateHashBindingAgainstTip (exact bytes; no trim). tipHash ignored
     * unless compute fails and tipHash is provided as fallback — prefer exactDiff.
     */
    exactDiff?: string;
    baseRef?: string;
    cwd?: string;
  },
): { state: PipelineState; ok: boolean; reason: string } {
  const failure = opts?.failure || "none";
  let next = {
    ...state,
    hashes: { ...state.hashes },
    failures: [...state.failures],
    activeWorkMs: state.activeWorkMs,
  };

  if (next.step === "TEST" && failure === "test_fail") {
    next.failures.push("test_fail");
    next.phase = "REPAIR";
    return { state: next, ok: false, reason: "test_fail" };
  }

  if (next.step === "REVIEW") {
    next.openaiDecision = opts?.decision || "APPROVE";
    next.hashes.reviewed = opts?.reviewedHash || "hash_ok";
    if (failure === "review_revise" || next.openaiDecision === "REVISE") {
      next.failures.push("review_revise");
      next.phase = "REPAIR";
      next.openaiDecision = "REVISE";
      return { state: next, ok: false, reason: "review_revise" };
    }
  }

  if (next.step === "HASH_VALIDATE") {
    if (opts?.exactDiff !== undefined) {
      const tip = validateHashBindingAgainstTip({
        reviewedDiffHash: next.hashes.reviewed,
        finalDiffHash: next.hashes.reviewed,
        openaiDecision: next.openaiDecision,
        exactDiff: opts.exactDiff,
        baseRef: opts.baseRef,
        cwd: opts.cwd,
      }).tip;
      if (!tip.ok || !tip.CURRENT_PR_DIFF_HASH) {
        next.failures.push(`tip_compute_failed:${tip.reason}`);
        next.mergeEligible = false;
        return {
          state: next,
          ok: false,
          reason: `tip_compute_failed:${tip.reason}`,
        };
      }
      const tipHash = tip.CURRENT_PR_DIFF_HASH;
      next.hashes.final = opts?.tipHash || tipHash;
      next.hashes.current =
        failure === "hash_mismatch" ? "hash_other" : tipHash;
    } else {
      next.hashes.final = opts?.tipHash || next.hashes.reviewed;
      next.hashes.current = opts?.tipHash || next.hashes.reviewed;
      if (failure === "hash_mismatch") {
        next.hashes.current = "hash_other";
      }
    }
    const bind = evaluateHashBinding({
      reviewedDiffHash: next.hashes.reviewed,
      finalDiffHash: next.hashes.final,
      currentPrDiffHash: next.hashes.current,
      openaiDecision: next.openaiDecision,
    });
    if (!bind.ok) {
      next.failures.push(bind.reason);
      next.mergeEligible = false;
      return { state: next, ok: false, reason: bind.reason };
    }
    next.mergeEligible = !next.sensitiveClass;
  }

  if (next.step === "AUTO_MERGE") {
    if (next.sensitiveClass) {
      return {
        state: next,
        ok: false,
        reason: "sensitive_human_only",
      };
    }
    if (!next.mergeEligible) {
      return { state: next, ok: false, reason: "not_merge_eligible" };
    }
    if (failure === "merge_conflict") {
      next.failures.push("merge_conflict");
      next.phase = "REPAIR";
      return { state: next, ok: false, reason: "merge_conflict" };
    }
  }

  if (next.step === "POST_MERGE_VERIFY" && failure === "postmerge_fail") {
    next.failures.push("postmerge_fail");
    return { state: next, ok: false, reason: "postmerge_fail" };
  }

  if (next.step === "FINGERPRINT") {
    next.fingerprintId = opts?.fingerprintId || "fp-pr-pending";
  }

  const idx = ORDER.indexOf(next.step);
  if (idx < 0 || idx >= ORDER.length - 1) {
    next.step = "DONE";
    next.phase = "DONE";
    if (opts?.activeWorkMsDelta !== undefined) {
      next = accruePipelineActiveWork(next, opts.activeWorkMsDelta);
    }
    return { state: next, ok: true, reason: "already_done" };
  }
  next.step = ORDER[idx + 1];
  next.phase = stepToPhase(next.step);
  if (opts?.activeWorkMsDelta !== undefined) {
    next = accruePipelineActiveWork(next, opts.activeWorkMsDelta);
  }
  return { state: next, ok: true, reason: `advanced_to_${next.step}` };
}

/**
 * Resume ordinary pipeline after REPAIR: retest → re-review → hash → …
 * Same candidate — no duplicate spawn. Sensitive classes remain human-only.
 */
export function resumePipelineAfterRepair(
  state: PipelineState,
  opts?: {
    reviewedHash?: string;
    tipHash?: string;
    decision?: string;
    fingerprintId?: string;
    failure?: PipelineFailureKind;
    activeWorkMsDelta?: number;
  },
): { state: PipelineState; ok: boolean; reason: string } {
  if (state.phase !== "REPAIR") {
    return {
      state,
      ok: false,
      reason: "not_in_repair",
    };
  }
  if (state.sensitiveClass) {
    return {
      state,
      ok: false,
      reason: "sensitive_human_only",
    };
  }
  // Return to TEST step for same-candidate retest/re-review.
  let next: PipelineState = {
    ...state,
    step: "TEST",
    phase: "TEST",
    hashes: { ...state.hashes },
    failures: [...state.failures],
    openaiDecision: null,
    mergeEligible: false,
    activeWorkMs: state.activeWorkMs,
  };
  // Drive from TEST through remaining steps unless a new failure is injected.
  for (let i = 0; i < ORDER.length; i++) {
    if (next.step === "DONE" || next.phase === "DONE") break;
    if (next.phase === "REPAIR") {
      return { state: next, ok: false, reason: next.failures.slice(-1)[0] || "repair_again" };
    }
    const r = advancePipeline(next, {
      reviewedHash: opts?.reviewedHash || "repaired_hash",
      tipHash: opts?.tipHash || opts?.reviewedHash || "repaired_hash",
      decision: opts?.decision || "APPROVE",
      fingerprintId: opts?.fingerprintId || "fp-pr-repaired",
      failure: opts?.failure,
      activeWorkMsDelta: opts?.activeWorkMsDelta,
    });
    next = r.state;
    if (!r.ok) {
      return { state: next, ok: false, reason: r.reason };
    }
  }
  return {
    state: next,
    ok: next.step === "DONE" && next.phase === "DONE",
    reason: next.step === "DONE" ? "repair_resume_done" : `stopped_at_${next.step}`,
  };
}

/** Run happy-path ordinary pipeline to DONE. */
export function runOrdinaryPipelineHappyPath(): PipelineState {
  let state = createPipelineState();
  for (let i = 0; i < ORDER.length; i++) {
    const r = advancePipeline(state, {
      reviewedHash: "abc",
      tipHash: "abc",
      decision: "APPROVE",
      fingerprintId: "fp-pr-test",
    });
    if (!r.ok) throw new Error(r.reason);
    state = r.state;
    if (state.step === "DONE") break;
  }
  return state;
}

/**
 * Bridge PipelineFailureKind → FailureModeKind so operators share one recovery story.
 */
export function mapPipelineFailureToFixtureKind(
  kind: Exclude<PipelineFailureKind, "none">,
): FailureModeKind {
  switch (kind) {
    case "test_fail":
      return "api_timeout";
    case "review_revise":
      return "openai_timeout";
    case "hash_mismatch":
      return "stale_hash";
    case "merge_conflict":
      return "merge_conflict";
    case "postmerge_fail":
      return "unknown_effect";
    default: {
      const _exhaustive: never = kind;
      throw new Error(`unmapped pipeline failure: ${_exhaustive}`);
    }
  }
}

/**
 * Apply a pipeline failure through the session recovery path (same candidate).
 */
export function bridgePipelineFailureToSession(
  state: NightShiftSessionState,
  taskId: string,
  pipelineFailure: Exclude<PipelineFailureKind, "none">,
  opts?: { nowMs?: number },
): SessionRecoveryResult & { fixtureKind: FailureModeKind } {
  const fixtureKind = mapPipelineFailureToFixtureKind(pipelineFailure);
  const fixture = buildFailureFixture(fixtureKind, taskId);
  const result = applyFailureFixtureToSession(state, fixture, opts);
  return { ...result, fixtureKind };
}

/**
 * Map a failure-mode kind back onto an in-memory pipeline transition (inverse bridge).
 */
export function mapFixtureKindToPipelineFailure(
  kind: FailureModeKind,
): PipelineFailureKind | null {
  switch (kind) {
    case "api_timeout":
      return "test_fail";
    case "openai_timeout":
      return "review_revise";
    case "stale_hash":
      return "hash_mismatch";
    case "merge_conflict":
      return "merge_conflict";
    case "unknown_effect":
    case "reconcile_required":
    case "corrupted_state":
      return "postmerge_fail";
    default:
      return null;
  }
}

/**
 * Live write path: when pipeline reaches DONE, complete the session task and
 * accrue pipeline.activeWorkMs onto session.activeWorkMs.
 *
 * Prefer this over hand-editing session JSON so completed work never leaves
 * activeWorkMs stuck at 0.
 */
export function applyPipelineDoneToSession(
  session: NightShiftSessionState,
  pipeline: PipelineState,
  opts: {
    taskId: string;
    workerId: string;
    mergeCommit?: string | null;
    openaiReviewId?: string | null;
    pr?: number | null;
    nowMs?: number;
    /**
     * When true (default), if pipeline.activeWorkMs is 0, accrue from task.startedAt.
     * When false, only the pipeline accumulator is applied (may be 0).
     */
    fallbackAccrueFromStartedAt?: boolean;
  },
): {
  session: NightShiftSessionState;
  ok: boolean;
  reason: string;
  activeWorkMsDelta: number;
} {
  if (pipeline.step !== "DONE" || pipeline.phase !== "DONE") {
    return {
      session,
      ok: false,
      reason: "pipeline_not_done",
      activeWorkMsDelta: 0,
    };
  }
  const before = session.activeWorkMs;
  const useFallback = opts.fallbackAccrueFromStartedAt !== false;
  const explicitDelta =
    pipeline.activeWorkMs > 0
      ? pipeline.activeWorkMs
      : useFallback
        ? undefined
        : 0;
  const next = completeTask(session, {
    taskId: opts.taskId,
    workerId: opts.workerId,
    mergeCommit: opts.mergeCommit ?? null,
    fingerprintId: pipeline.fingerprintId,
    reviewedDiffHash: pipeline.hashes.reviewed,
    finalDiffHash: pipeline.hashes.final,
    openaiReviewId: opts.openaiReviewId ?? null,
    openaiDecision: pipeline.openaiDecision,
    pr: opts.pr ?? null,
    activeWorkMsDelta: explicitDelta,
    accrueFromStartedAt:
      explicitDelta === undefined && useFallback ? true : undefined,
    nowMs: opts.nowMs,
  });
  return {
    session: next,
    ok: true,
    reason: "pipeline_done_applied",
    activeWorkMsDelta: next.activeWorkMs - before,
  };
}
