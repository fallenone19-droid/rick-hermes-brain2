/**
 * Fail-closed composite evaluator.
 * GAP-03: may return PASS with tenantIsolationVerified=false.
 * Structurally incapable of setting TENANT_ISOLATION_VERIFIED=YES (GAP-04).
 */
import {
  ALL_TENANT_DIMENSIONS,
  type CompositeEvaluation,
  type DimensionAttestation,
  type SharedComponentInspection,
  type TenantDimensionStatus,
  type TenantIsolationDimension,
} from "./types";
import {
  fixturePassCannotCertifyLive,
  isCompositeBlockingStatus,
  tenantIsolationVerifiedAlwaysNo,
} from "./status";

const BLOCKING_SHARED: ReadonlySet<string> = new Set(["SHARED_UNSCOPED"]);

export function evaluateComposite(input: {
  dimensions: DimensionAttestation[];
  sharedComponents?: SharedComponentInspection[];
  notes?: string[];
}): CompositeEvaluation {
  const byDim = new Map(
    input.dimensions.map((d) => [d.dimension, d] as const),
  );
  const blockingReasons: string[] = [];
  const dims: DimensionAttestation[] = [];

  for (const dimension of ALL_TENANT_DIMENSIONS) {
    const att =
      byDim.get(dimension) ??
      ({
        dimension,
        status: "UNKNOWN" as TenantDimensionStatus,
        evidence: [],
        notes: ["silently omitted dimension treated as UNKNOWN"],
      } satisfies DimensionAttestation);
    dims.push(att);

    if (att.status === "NOT_APPLICABLE") {
      const na = att.notApplicable;
      if (!na?.recorded || !na.humanAccepted) {
        blockingReasons.push(
          `${dimension}: NOT_APPLICABLE missing recorded+human acceptance`,
        );
      }
      continue;
    }

    if (isCompositeBlockingStatus(att.status)) {
      blockingReasons.push(`${dimension}: ${att.status}`);
    }

    if (fixturePassCannotCertifyLive(att.status)) {
      // Fixture / logical-only statuses cannot yield live composite PASS.
      blockingReasons.push(
        `${dimension}: ${att.status} cannot certify live composite PASS`,
      );
    }

    if (
      att.evidence.every((e) => e.freshness === "STALE") &&
      att.evidence.length > 0
    ) {
      blockingReasons.push(
        `${dimension}: DIMENSION_STALE (stale-only evidence)`,
      );
    }
  }

  for (const c of input.sharedComponents ?? []) {
    if (BLOCKING_SHARED.has(c.classification)) {
      blockingReasons.push(
        `shared-component ${c.componentId}: SHARED_UNSCOPED blocks composite`,
      );
    }
  }

  // Hard wall — YES remains false regardless of PASS (GAP-04 separate).
  const tenantIsolationVerified = tenantIsolationVerifiedAlwaysNo();

  let result: CompositeEvaluation["result"] = "BLOCKED";
  if (blockingReasons.length === 0) {
    // GAP-03: empty blockers → PASS; YES still false via AlwaysNo.
    result = "PASS";
  } else if (
    dims.every(
      (d) =>
        d.status === "FIXTURE_ONLY" ||
        d.status === "DIMENSION_PASS_FIXTURE" ||
        d.status === "NOT_APPLICABLE",
    )
  ) {
    result = "FIXTURE_ONLY";
  }

  return {
    result,
    tenantIsolationVerified,
    blockingReasons,
    dimensions: dims,
    sharedComponents: input.sharedComponents ?? [],
    generatedAt: new Date().toISOString(),
    notes: [
      ...(input.notes ?? []),
      "TI-B composite evaluator cannot set TENANT_ISOLATION_VERIFIED=YES",
      result === "PASS"
        ? "GAP-03 PASS ≠ TENANT_ISOLATION_VERIFIED=YES (ACCEPT still required)"
        : "composite not PASS",
    ],
  };
}

/** Public API refusal — any attempt to set YES returns false. */
export function setTenantIsolationVerifiedYes(_value: true): false {
  void _value;
  return false;
}

export function dimensionMapFromStatuses(
  statuses: Partial<Record<TenantIsolationDimension, TenantDimensionStatus>>,
): DimensionAttestation[] {
  return ALL_TENANT_DIMENSIONS.map((dimension) => ({
    dimension,
    status: statuses[dimension] ?? "UNKNOWN",
    evidence: [],
    notes: [],
  }));
}
