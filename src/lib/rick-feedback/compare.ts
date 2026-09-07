/**
 * Expected vs actual comparison — no fake conversions across incompatible metrics.
 */
import type {
  ComparisonResult,
  FailureClass,
  RickExpectation,
  RickOutcome,
  ValidationQuality,
} from "./types";

export type CompareResult = {
  result: ComparisonResult;
  validationQuality: ValidationQuality;
  flags: string[];
  reason: string;
  failureClass?: FailureClass;
};

function normalizeMetric(name?: string): string {
  return (name ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function metricsCompatible(a?: string, b?: string): boolean {
  if (!a || !b) return true; // allow if one missing — qualitative path
  const na = normalizeMetric(a);
  const nb = normalizeMetric(b);
  if (na === nb) return true;
  // synonyms
  const groups = [
    ["signup", "signups", "sign up", "sign ups"],
    ["sale", "sales"],
    ["conversion", "conversions", "cvr", "conversion rate"],
    ["revenue", "rev", "sales revenue"],
    ["visitor", "visitors", "traffic"],
  ];
  for (const g of groups) {
    if (g.some((x) => na.includes(x)) && g.some((x) => nb.includes(x)))
      return true;
  }
  return false;
}

export function compareExpectationToOutcome(
  expectation: RickExpectation,
  outcome: RickOutcome,
): CompareResult {
  const flags: string[] = [];

  if (outcome.failureClass === "DATA_FAILURE") {
    return {
      result: "INCONCLUSIVE",
      validationQuality: "INCONCLUSIVE",
      flags: ["DATA_FAILURE"],
      reason: "Analytics/data failure — not a business market conclusion",
      failureClass: "DATA_FAILURE",
    };
  }
  if (
    outcome.failureClass === "EXECUTION_FAILURE" ||
    outcome.failureClass === "TECHNICAL_FAILURE"
  ) {
    return {
      result: "INCONCLUSIVE",
      validationQuality: "INCONCLUSIVE",
      flags: [outcome.failureClass],
      reason:
        "Execution/technical failure — does not prove market demand is weak",
      failureClass: outcome.failureClass,
    };
  }

  if (
    expectation.metricName &&
    outcome.metricName &&
    !metricsCompatible(expectation.metricName, outcome.metricName)
  ) {
    return {
      result: "INCOMPARABLE",
      validationQuality: "UNKNOWN",
      flags: ["INCOMPATIBLE_METRICS"],
      reason: `Expected metric "${expectation.metricName}" vs actual "${outcome.metricName}" — no fake conversion`,
    };
  }

  if (
    expectation.unit &&
    outcome.actualUnit &&
    expectation.unit.toLowerCase() !== outcome.actualUnit.toLowerCase()
  ) {
    return {
      result: "INCOMPARABLE",
      validationQuality: "UNKNOWN",
      flags: ["INCOMPATIBLE_UNITS"],
      reason: `Unit mismatch: ${expectation.unit} vs ${outcome.actualUnit}`,
    };
  }

  // Sample size honesty
  const sample =
    outcome.sampleSize ??
    outcome.visitors ??
    (typeof outcome.actualValue === "number" ? undefined : undefined);
  if (
    (sample != null && sample < 20) ||
    (outcome.visitors != null && outcome.visitors < 20)
  ) {
    flags.push("LOW_SAMPLE_SIZE");
  }
  if (
    outcome.visitors != null &&
    outcome.visitors <= 5 &&
    outcome.conversions != null
  ) {
    flags.push("LOW_SAMPLE_SIZE");
    return {
      result: "INCONCLUSIVE",
      validationQuality: "INCONCLUSIVE",
      flags,
      reason: `Sample too small (visitors=${outcome.visitors}) — not strong validation`,
    };
  }

  // Qualitative path
  if (
    expectation.qualitativeExpectation &&
    outcome.qualitativeResult &&
    expectation.expectedValue == null &&
    !expectation.expectedRange
  ) {
    const exp = expectation.qualitativeExpectation.toLowerCase();
    const act = outcome.qualitativeResult.toLowerCase();
    const neg =
      /no |not |absent|unchanged|failed|none/.test(act) &&
      !/no |not |absent/.test(exp);
    if (neg) {
      return {
        result: "MISSED",
        validationQuality: flags.includes("LOW_SAMPLE_SIZE")
          ? "WEAK"
          : "MODERATE",
        flags,
        reason: `Qualitative miss: expected "${expectation.qualitativeExpectation}", observed "${outcome.qualitativeResult}"`,
      };
    }
    const pos =
      act.includes(exp.slice(0, Math.min(12, exp.length))) ||
      /yes|occurred|changed|delivered|met/.test(act);
    return {
      result: pos ? "MET" : "INCONCLUSIVE",
      validationQuality: "MODERATE",
      flags,
      reason: `Qualitative comparison: expected "${expectation.qualitativeExpectation}" vs "${outcome.qualitativeResult}"`,
    };
  }

  const actual = outcome.actualValue;
  if (actual == null) {
    return {
      result: "PENDING",
      validationQuality: "UNKNOWN",
      flags: ["AWAITING_DATA", ...flags],
      reason: "No numeric actual value — AWAITING_DATA",
    };
  }

  // Range
  if (expectation.expectedRange) {
    const { min, max } = expectation.expectedRange;
    if (min != null && max != null) {
      if (actual > max * 1.25) {
        return {
          result: "EXCEEDED",
          validationQuality: flags.includes("LOW_SAMPLE_SIZE")
            ? "WEAK"
            : "STRONG",
          flags,
          reason: `Actual ${actual} exceeded range ${min}–${max}`,
        };
      }
      if (actual >= min && actual <= max) {
        return {
          result: "MET",
          validationQuality: flags.includes("LOW_SAMPLE_SIZE")
            ? "WEAK"
            : "MODERATE",
          flags,
          reason: `Actual ${actual} within expected range ${min}–${max}`,
        };
      }
      return {
        result: "MISSED",
        validationQuality: flags.includes("LOW_SAMPLE_SIZE")
          ? "INCONCLUSIVE"
          : "MODERATE",
        flags,
        reason: `Actual ${actual} outside expected range ${min}–${max}`,
      };
    }
    if (min != null && actual >= min) {
      return {
        result: actual >= min * 1.5 ? "EXCEEDED" : "MET",
        validationQuality: flags.includes("LOW_SAMPLE_SIZE") ? "WEAK" : "STRONG",
        flags,
        reason: `Actual ${actual} vs min ${min}`,
      };
    }
  }

  // Threshold / expected value (successThreshold as >=)
  const threshold =
    typeof expectation.successThreshold === "number"
      ? expectation.successThreshold
      : expectation.expectedValue;

  if (threshold != null) {
    if (actual >= threshold * 1.5) {
      return {
        result: "EXCEEDED",
        validationQuality: flags.includes("LOW_SAMPLE_SIZE") ? "WEAK" : "STRONG",
        flags,
        reason: `Actual ${actual} exceeded threshold ${threshold}`,
      };
    }
    if (actual >= threshold) {
      return {
        result: "MET",
        validationQuality: flags.includes("LOW_SAMPLE_SIZE")
          ? "WEAK"
          : "MODERATE",
        flags,
        reason: `Actual ${actual} met threshold ${threshold}`,
      };
    }
    if (flags.includes("LOW_SAMPLE_SIZE")) {
      return {
        result: "INCONCLUSIVE",
        validationQuality: "INCONCLUSIVE",
        flags,
        reason: `Actual ${actual} below ${threshold} but sample too small for strong miss`,
      };
    }
    return {
      result: "MISSED",
      validationQuality: "MODERATE",
      flags,
      reason: `Actual ${actual} missed threshold ${threshold}`,
    };
  }

  return {
    result: "INCONCLUSIVE",
    validationQuality: "UNKNOWN",
    flags,
    reason: "Insufficient comparable numeric/qualitative criteria",
  };
}
