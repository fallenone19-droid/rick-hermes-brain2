/**
 * Status helpers — TI-B never yields live TENANT_ISOLATION_VERIFIED=YES.
 */
import type { TenantDimensionStatus } from "./types";

export const COMPOSITE_BLOCKING_STATUSES: ReadonlySet<TenantDimensionStatus> =
  new Set([
    "UNKNOWN",
    "NOT_ISOLATED",
    "MISCONFIGURED",
    "CROSS_TENANT_ACCESS_DETECTED",
    "DIMENSION_STALE",
  ]);

/** Statuses that may appear from fixtures but never certify live YES. */
export const FIXTURE_NON_CERTIFYING: ReadonlySet<TenantDimensionStatus> =
  new Set([
    "FIXTURE_ONLY",
    "DIMENSION_PASS_FIXTURE",
    "LOGICALLY_SCOPED",
    "PARTIALLY_ISOLATED",
    "EXTERNAL_VERIFICATION_REQUIRED",
    "EXTERNALLY_ENFORCED",
    "RECONCILE_REQUIRED",
    "NOT_CONFIGURED",
    "OBSERVED_SINGLE_PLANE",
  ]);

export function isCompositeBlockingStatus(
  status: TenantDimensionStatus,
): boolean {
  return COMPOSITE_BLOCKING_STATUSES.has(status);
}

export function fixturePassCannotCertifyLive(
  status: TenantDimensionStatus,
): boolean {
  return (
    status === "FIXTURE_ONLY" ||
    status === "DIMENSION_PASS_FIXTURE" ||
    status === "LOGICALLY_SCOPED" ||
    status === "PARTIALLY_ISOLATED"
  );
}

/** Public API hard wall — always false. */
export function tenantIsolationVerifiedAlwaysNo(): false {
  return false;
}

export function cannotSetTenantIsolationVerifiedYes(_attempt?: unknown): false {
  return false;
}
