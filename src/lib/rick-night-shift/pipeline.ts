/**
 * Ordinary Night Shift auto-merge pipeline reliability (Phase 6).
 * Exercises transition failures without mutating live remotes.
 */
import { evaluateHashBinding } from "./hash-binding";
import type { NightShiftPhase } from "./task-types";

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
  },
): { state: PipelineState; ok: boolean; reason: string } {
  const failure = opts?.failure || "none";
  let next = { ...state, hashes: { ...state.hashes }, failures: [...state.failures] };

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
    next.hashes.final = opts?.tipHash || next.hashes.reviewed;
    next.hashes.current = opts?.tipHash || next.hashes.reviewed;
    if (failure === "hash_mismatch") {
      next.hashes.current = "hash_other";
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
    return { state: next, ok: true, reason: "already_done" };
  }
  next.step = ORDER[idx + 1];
  next.phase = stepToPhase(next.step);
  return { state: next, ok: true, reason: `advanced_to_${next.step}` };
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
