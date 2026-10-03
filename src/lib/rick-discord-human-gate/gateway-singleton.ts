/**
 * Gateway singleton decision matrix — deterministic, no OS calls.
 * Status and census counts stay independent; never overwrite status with 1.
 */
export const EXPECTED_GATEWAY_INSTANCE_COUNT_DEFAULT = 1 as const;

export type GatewaySingletonInput = {
  /** Hermes status-reported instance count; null = absent from status text. */
  statusReportedInstanceCount: number | null;
  /** OS process census of gateway run entrypoints; null = census unavailable. */
  osProcessCensusCount: number | null;
  expectedGatewayInstanceCount?: number;
  /**
   * Documented fallback: when status lacks an instance count AND census === expected,
   * allow PASS. Never invent/overwrite STATUS_REPORTED_INSTANCE_COUNT.
   */
  allowCensusOnlyFallbackWhenStatusAbsent?: boolean;
};

export type GatewaySingletonResult = {
  ok: boolean;
  reason:
    | "PASS"
    | "DUPLICATE_GATEWAY_DETECTED"
    | "AMBIGUOUS_GATEWAY_STATE"
    | "GATEWAY_PROCESS_CENSUS_UNAVAILABLE"
    | "GATEWAY_STATUS_INSTANCE_MALFORMED";
  STATUS_REPORTED_INSTANCE_COUNT: number | null;
  OS_PROCESS_CENSUS_COUNT: number | null;
  EXPECTED_GATEWAY_INSTANCE_COUNT: number;
  FALLBACK_CENSUS_ONLY: boolean;
};

function isNonNegInt(n: unknown): n is number {
  return typeof n === "number" && Number.isInteger(n) && n >= 0 && Number.isFinite(n);
}

/**
 * Evaluate singleton ownership from independently observed counts.
 *
 * Matrix (expected=1):
 * - status absent + census=1 + allowFallback => PASS (FALLBACK_CENSUS_ONLY)
 * - status absent + census=1 + !allowFallback => AMBIGUOUS
 * - status=1 + census=1 => PASS
 * - status=0 + census=1 => AMBIGUOUS
 * - status=2 + census=1 => AMBIGUOUS
 * - status=1 + census=2 => DUPLICATE
 * - status=2 + census=2 => DUPLICATE
 * - census=0 => AMBIGUOUS
 * - census unavailable/null => CENSUS_UNAVAILABLE
 * - status malformed => GATEWAY_STATUS_INSTANCE_MALFORMED (caller sets status null + malformed)
 */
export function evaluateGatewaySingleton(
  input: GatewaySingletonInput,
): GatewaySingletonResult {
  const expected =
    input.expectedGatewayInstanceCount ?? EXPECTED_GATEWAY_INSTANCE_COUNT_DEFAULT;
  const status = input.statusReportedInstanceCount;
  const census = input.osProcessCensusCount;
  const allowFallback = input.allowCensusOnlyFallbackWhenStatusAbsent === true;

  const base = {
    STATUS_REPORTED_INSTANCE_COUNT: status,
    OS_PROCESS_CENSUS_COUNT: census,
    EXPECTED_GATEWAY_INSTANCE_COUNT: expected,
    FALLBACK_CENSUS_ONLY: false,
  };

  if (status !== null && !isNonNegInt(status)) {
    return {
      ok: false,
      reason: "GATEWAY_STATUS_INSTANCE_MALFORMED",
      ...base,
      STATUS_REPORTED_INSTANCE_COUNT: null,
    };
  }
  if (census === null || !isNonNegInt(census)) {
    return {
      ok: false,
      reason: "GATEWAY_PROCESS_CENSUS_UNAVAILABLE",
      ...base,
      OS_PROCESS_CENSUS_COUNT: null,
    };
  }

  if (census === 0) {
    return { ok: false, reason: "AMBIGUOUS_GATEWAY_STATE", ...base };
  }
  if (census > expected) {
    return { ok: false, reason: "DUPLICATE_GATEWAY_DETECTED", ...base };
  }
  if (census !== expected) {
    return { ok: false, reason: "AMBIGUOUS_GATEWAY_STATE", ...base };
  }

  // census === expected
  if (status === null) {
    if (allowFallback) {
      return {
        ok: true,
        reason: "PASS",
        ...base,
        FALLBACK_CENSUS_ONLY: true,
      };
    }
    return { ok: false, reason: "AMBIGUOUS_GATEWAY_STATE", ...base };
  }

  if (status > expected) {
    // status=2, census=1 → AMBIGUOUS (counts disagree / excess status)
    return { ok: false, reason: "AMBIGUOUS_GATEWAY_STATE", ...base };
  }
  if (status !== census) {
    // status=0, census=1 → AMBIGUOUS
    return { ok: false, reason: "AMBIGUOUS_GATEWAY_STATE", ...base };
  }
  // status === census === expected
  return { ok: true, reason: "PASS", ...base };
}

/** Parse instance count from hermes gateway status text. Never invents 1. */
export function parseStatusReportedInstanceCount(
  statusText: string,
): { count: number | null; malformed: boolean } {
  const t = String(statusText || "");
  // "instances: abc" / "instance = xyz" → malformed
  if (/instances?\s*[:=]\s*(?![\d])\S/i.test(t)) {
    return { count: null, malformed: true };
  }
  const m1 = t.match(/instances?\s*[:=]\s*(\d+)/i);
  if (m1) {
    const n = Number(m1[1]);
    if (!Number.isInteger(n) || n < 0) return { count: null, malformed: true };
    return { count: n, malformed: false };
  }
  const m2 = t.match(/(\d+)\s+instance/i);
  if (m2) {
    const n = Number(m2[1]);
    if (!Number.isInteger(n) || n < 0) return { count: null, malformed: true };
    return { count: n, malformed: false };
  }
  return { count: null, malformed: false };
}
