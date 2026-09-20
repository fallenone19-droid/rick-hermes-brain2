/**
 * Fail-closed composite evaluator.
 * GAP-03: may return PASS with tenantIsolationVerified=false.
 * GAP-04: tenantIsolationVerified becomes true only after ACCEPT durable issue.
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
  isTenantIsolationVerified,
  tenantIsolationVerifiedAlwaysNo,
} from "./status";
import { gap04AcceptIssued } from "./gap04-acceptance";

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

  const tenantIsolationVerified = isTenantIsolationVerified();

  let result: CompositeEvaluation["result"] = "BLOCKED";
  if (blockingReasons.length === 0) {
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
      tenantIsolationVerified
        ? "GAP-04 ACCEPT issued — TENANT_ISOLATION_VERIFIED=YES"
        : "TI-B composite evaluator cannot set TENANT_ISOLATION_VERIFIED=YES without GAP-04 ACCEPT",
      result === "PASS"
        ? tenantIsolationVerified
          ? "composite PASS + YES (ACCEPT issued)"
          : "GAP-03 PASS ≠ TENANT_ISOLATION_VERIFIED=YES (ACCEPT still required)"
        : "composite not PASS",
      `alwaysNoCompat=${tenantIsolationVerifiedAlwaysNo()}`,
    ],
  };
}

/**
 * Public API — cannot invent YES.
 * Returns true only when GAP-04 ACCEPT already issued (confirm path).
 */
export function setTenantIsolationVerifiedYes(_value: true): boolean {
  void _value;
  return gap04AcceptIssued();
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
