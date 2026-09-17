/**
 * Tenant context validation — fail-closed; no DEFAULT_TENANT_NAMESPACE fallback.
 */
import {
  DEFAULT_TENANT_NAMESPACE,
  FIXTURE_TENANT_A,
  FIXTURE_TENANT_B,
  FIXTURE_LABELS,
  type TenantContext,
  type TenantContextValidation,
  type TenantLabels,
} from "./types";

const KNOWN_FIXTURE_TENANTS = new Set<string>([
  FIXTURE_TENANT_A,
  FIXTURE_TENANT_B,
]);

export function fixtureTenantLabels(): TenantLabels {
  return { FIXTURE: true, NOT_LIVE: true, NOT_CUSTOMER: true };
}

export function isFixtureTenantId(tenantId: string | null | undefined): boolean {
  return !!tenantId && KNOWN_FIXTURE_TENANTS.has(tenantId);
}

export function registerKnownFixtureTenant(tenantId: string): boolean {
  // Only allow the two canonical fixture IDs — no production tenant creation.
  return isFixtureTenantId(tenantId);
}

/**
 * Validate tenant context for a tenant-bound operation.
 * Missing / unknown / ambiguous → fail closed.
 * Using DEFAULT_TENANT_NAMESPACE ("rick") as implicit multi-tenant auth → blocked.
 */
export function validateTenantContext(
  input: Partial<TenantContext> & {
    /** Explicit alternate tenantId strings that collide → ambiguous */
    alternateTenantId?: string | null;
    allowOnlyFixtures?: boolean;
    knownTenants?: ReadonlySet<string>;
  },
): TenantContextValidation {
  const tenantId = input.tenantId?.trim() ?? "";
  const alt = input.alternateTenantId?.trim() ?? "";

  if (!tenantId) {
    return {
      ok: false,
      reason: "MISSING_TENANT",
      detail: "tenantId required for tenant-bound operation",
    };
  }

  if (alt && alt !== tenantId) {
    return {
      ok: false,
      reason: "AMBIGUOUS_TENANT",
      detail: `ambiguous tenantId (${tenantId} vs ${alt})`,
    };
  }

  // Implicit fallback to legacy default is never authorization.
  if (
    tenantId === DEFAULT_TENANT_NAMESPACE &&
    input.allowOnlyFixtures !== false
  ) {
    // "rick" is not a fixture tenant and must not authorize multi-tenant access.
    return {
      ok: false,
      reason: "DEFAULT_NAMESPACE_FALLBACK_BLOCKED",
      detail: `DEFAULT_TENANT_NAMESPACE="${DEFAULT_TENANT_NAMESPACE}" cannot authorize multi-tenant access`,
    };
  }

  const known =
    input.knownTenants ??
    (input.allowOnlyFixtures === false
      ? new Set<string>()
      : KNOWN_FIXTURE_TENANTS);

  if (known.size > 0 && !known.has(tenantId)) {
    return {
      ok: false,
      reason: "UNKNOWN_TENANT",
      detail: `unknown tenantId: ${tenantId}`,
    };
  }

  return {
    ok: true,
    context: {
      tenantId,
      principalId: input.principalId,
      userId: input.userId,
      organizationId: input.organizationId,
      workerId: input.workerId,
      taskId: input.taskId,
      runId: input.runId,
      sessionId: input.sessionId,
      resourceId: input.resourceId,
    },
  };
}

export function cannotAuthorizeMissingTenantWithDefault(
  missingTenantId: string | null | undefined,
): boolean {
  // Returning true means the fallback is BLOCKED (authorization denied).
  if (!missingTenantId || missingTenantId.trim() === "") {
    return true;
  }
  if (missingTenantId === DEFAULT_TENANT_NAMESPACE) {
    return true;
  }
  return false;
}

export { FIXTURE_LABELS, FIXTURE_TENANT_A, FIXTURE_TENANT_B, DEFAULT_TENANT_NAMESPACE };
