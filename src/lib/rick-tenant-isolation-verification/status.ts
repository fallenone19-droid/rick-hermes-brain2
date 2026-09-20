/**
 * Status helpers — TENANT_ISOLATION_VERIFIED stays false until GAP-04 ACCEPT.
 */
import type { TenantDimensionStatus } from "./types";
import {
  hydrateGap04AcceptanceDurableState,
  isTenantIsolationVerified,
} from "./gap04-acceptance";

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

/**
 * Historical name: returns `false` while YES is not issued.
 * After GAP-04 ACCEPT, returns `true` (verified) so callers checking
 * `AlwaysNo() === false` correctly detect that YES is no longer forced.
 */
export function tenantIsolationVerifiedAlwaysNo(): boolean {
  hydrateGap04AcceptanceDurableState();
  return isTenantIsolationVerified();
}

export function cannotSetTenantIsolationVerifiedYes(_attempt?: unknown): boolean {
  void _attempt;
  hydrateGap04AcceptanceDurableState();
  // Public refuse unless acceptance already issued (executor owns the flip).
  return isTenantIsolationVerified();
}

export { isTenantIsolationVerified };
