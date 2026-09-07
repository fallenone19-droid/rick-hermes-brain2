/**
 * Confidence update + action recommendations (promote/demote/kill/revisit).
 */
import type {
  ComparisonResult,
  ConfidenceBand,
  ConfidenceChangeKind,
  FeedbackAction,
  RickExpectation,
  ValidationQuality,
} from "./types";

const ORDER: ConfidenceBand[] = ["UNKNOWN", "LOW", "MEDIUM", "HIGH"];

export function bumpConfidence(
  current: ConfidenceBand,
  dir: "up" | "down" | "none",
): ConfidenceBand {
  if (dir === "none") return current === "UNKNOWN" ? "LOW" : current;
  const i = ORDER.indexOf(current);
  if (dir === "up") return ORDER[Math.min(ORDER.length - 1, Math.max(1, i) + 1)]!;
  return ORDER[Math.max(1, i - 1)]!;
}

export function decideConfidenceChange(opts: {
  current: ConfidenceBand;
  result: ComparisonResult;
  quality: ValidationQuality;
  priorMisses?: number;
}): {
  change: ConfidenceChangeKind;
  next: ConfidenceBand;
  reason: string;
} {
  if (
    opts.result === "INCONCLUSIVE" ||
    opts.result === "PENDING" ||
    opts.result === "INCOMPARABLE"
  ) {
    return {
      change: opts.result === "INCONCLUSIVE" ? "NO_CHANGE" : "RESEARCH_REQUIRED",
      next: opts.current,
      reason: `Result ${opts.result} — confidence unchanged`,
    };
  }
  if (opts.result === "EXCEEDED" && opts.quality !== "WEAK") {
    return {
      change: "CONFIDENCE_UP",
      next: bumpConfidence(opts.current, "up"),
      reason: "Exceeded expectations with usable validation quality",
    };
  }
  if (opts.result === "MET" && opts.quality === "STRONG") {
    return {
      change: "CONFIDENCE_UP",
      next: bumpConfidence(opts.current, "up"),
      reason: "Met expectations with strong validation",
    };
  }
  if (opts.result === "MET") {
    return {
      change: "NO_CHANGE",
      next: opts.current === "UNKNOWN" ? "MEDIUM" : opts.current,
      reason: "Met expectations — hold confidence",
    };
  }
  if (opts.result === "MISSED") {
    let next = bumpConfidence(opts.current, "down");
    // Repeated misses step down further (still qualitative bands, not fake %)
    if ((opts.priorMisses ?? 0) >= 1) {
      next = bumpConfidence(next, "down");
    }
    return {
      change: "CONFIDENCE_DOWN",
      next,
      reason:
        (opts.priorMisses ?? 0) >= 1
          ? "Repeated miss — confidence down"
          : "Missed expectation — confidence down",
    };
  }
  return {
    change: "NO_CHANGE",
    next: opts.current,
    reason: "No confidence rule matched",
  };
}

export function decideFeedbackAction(opts: {
  result: ComparisonResult;
  expectation: RickExpectation;
  quality: ValidationQuality;
  killTriggered?: boolean;
  revisitSignal?: boolean;
  priorMisses?: number;
}): FeedbackAction {
  if (opts.revisitSignal) return "REVISIT_RECOMMENDED";
  if (opts.killTriggered) return "KILL_RECOMMENDED";

  // Explicit kill criterion text match against failure threshold string
  if (
    opts.result === "MISSED" &&
    opts.expectation.killCriteria?.length &&
    opts.quality !== "INCONCLUSIVE"
  ) {
    // Caller may set killTriggered; also auto if failureThreshold phrasing
    if (
      typeof opts.expectation.failureThreshold === "string" &&
      /kill/i.test(opts.expectation.failureThreshold)
    ) {
      return "KILL_RECOMMENDED";
    }
  }

  if (opts.result === "EXCEEDED" && opts.quality !== "WEAK") {
    return "PROMOTION_RECOMMENDED";
  }
  if (opts.result === "MISSED" && (opts.priorMisses ?? 0) >= 1) {
    return "DEMOTION_RECOMMENDED";
  }
  if (opts.result === "MISSED" && opts.quality === "MODERATE") {
    return "DEMOTION_RECOMMENDED";
  }
  if (opts.result === "INCONCLUSIVE" || opts.result === "PENDING") {
    return opts.result === "PENDING" ? "AWAITING_DATA" : "NONE";
  }
  if (opts.result === "MISSED") {
    return "RESEARCH_REFRESH_RECOMMENDED";
  }
  return "NONE";
}

export function killCriterionMet(
  expectation: RickExpectation,
  result: ComparisonResult,
  opts?: { force?: boolean },
): boolean {
  if (opts?.force) return true;
  if (result !== "MISSED") return false;
  if (!expectation.killCriteria?.length) return false;
  // If expectation recorded kill criteria and we missed hard threshold
  if (
    typeof expectation.successThreshold === "number" &&
    expectation.failureThreshold != null
  ) {
    return true;
  }
  return expectation.killCriteria.length > 0 && result === "MISSED";
}
