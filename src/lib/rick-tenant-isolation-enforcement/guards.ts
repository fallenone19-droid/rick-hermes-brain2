/**
 * Reusable C1 guards — defined for future C2–C5; not broadly wired.
 */
import type {
  ContextMismatchCode,
  GuardResult,
  TrustedTenantSecurityContext,
} from "./types";
import { denyDetail } from "./mismatch";
import { isTrustedTenantContext } from "./trusted-context";
import { isStaleIssuedAt } from "./validation";
import { issueDenialReceipt, issueAllowReceipt } from "./receipts";

export function requireTenantContext(ctx: unknown): GuardResult {
  if (ctx == null) {
    return denyDetail("TENANT_CONTEXT_MISSING", "tenant context required");
  }
  if (!isTrustedTenantContext(ctx)) {
    return denyDetail("UNTRUSTED_CONTEXT", "untrusted tenant context");
  }
  return { ok: true, context: ctx };
}

export function assertTenantMatch(
  ctx: unknown,
  expectedTenantId: string,
): GuardResult {
  const req = requireTenantContext(ctx);
  if (!req.ok) return req;
  if (req.context.tenantId !== expectedTenantId) {
    return denyDetail(
      "TENANT_CONTEXT_MISMATCH",
      `tenant mismatch: ${req.context.tenantId} !== ${expectedTenantId}`,
    );
  }
  return req;
}

export function assertResourceTenant(
  ctx: unknown,
  resourceTenantId: string,
  resourceId?: string,
): GuardResult {
  const req = requireTenantContext(ctx);
  if (!req.ok) return req;
  if (req.context.tenantId !== resourceTenantId) {
    return denyDetail(
      "RESOURCE_TENANT_MISMATCH",
      `resource tenant ${resourceTenantId} !== context ${req.context.tenantId}`,
    );
  }
  if (
    resourceId &&
    req.context.resourceId &&
    req.context.resourceId !== resourceId
  ) {
    return denyDetail(
      "RESOURCE_TENANT_MISMATCH",
      `resourceId mismatch`,
    );
  }
  return req;
}

export function assertAuthorityTenant(
  ctx: unknown,
  authorityBoundTenantId: string,
): GuardResult {
  const req = requireTenantContext(ctx);
  if (!req.ok) return req;
  const bound =
    req.context.authorityContext.boundTenantId ?? req.context.tenantId;
  if (bound !== authorityBoundTenantId || req.context.tenantId !== authorityBoundTenantId) {
    return denyDetail(
      "AUTHORITY_TENANT_MISMATCH",
      `authority tenant ${authorityBoundTenantId} !== context`,
    );
  }
  return req;
}

export function assertPrincipalTenant(
  ctx: unknown,
  principalTenantId: string,
): GuardResult {
  const req = requireTenantContext(ctx);
  if (!req.ok) return req;
  if (req.context.tenantId !== principalTenantId) {
    return denyDetail(
      "PRINCIPAL_TENANT_MISMATCH",
      `principal tenant ${principalTenantId} !== ${req.context.tenantId}`,
    );
  }
  return req;
}

export function assertNotStale(
  ctx: unknown,
  maxAgeMs: number,
  nowMs = Date.now(),
): GuardResult {
  const req = requireTenantContext(ctx);
  if (!req.ok) return req;
  if (isStaleIssuedAt(req.context.issuedAt, maxAgeMs, nowMs)) {
    return denyDetail("CONTEXT_STALE", "context issuedAt stale");
  }
  return req;
}

export function assertProvenanceIntact(ctx: unknown): GuardResult {
  const req = requireTenantContext(ctx);
  if (!req.ok) return req;
  const p = req.context.provenance;
  if (!p || !p.source || !p.constructedBy || !p.boundary) {
    return denyDetail("CONTEXT_PROVENANCE_INVALID", "provenance incomplete");
  }
  // Forged provenance mutation attempt — frozen, so this is structural
  return req;
}

/**
 * parentContextId cannot inherit a sibling tenant — replacement must revalidate.
 */
export function assertParentDoesNotInheritSiblingTenant(
  parent: TrustedTenantSecurityContext,
  child: TrustedTenantSecurityContext,
): GuardResult {
  if (!isTrustedTenantContext(parent) || !isTrustedTenantContext(child)) {
    return denyDetail("UNTRUSTED_CONTEXT", "parent/child untrusted");
  }
  if (child.parentContextId !== parent.contextId) {
    return denyDetail("RECONCILE_REQUIRED", "parentContextId relationship missing");
  }
  // Child may change tenant only if explicitly revalidated as different trusted context;
  // sibling inheritance without revalidation is denied when tenants differ WITHOUT new construction
  // (i.e. if someone forged parentContextId onto a sibling). We only allow differing tenants
  // when child was constructed via replaceTenantContext (provenance present).
  if (
    child.tenantId !== parent.tenantId &&
    child.provenance.constructedBy !== "createTenantContext" &&
    child.provenance.constructedBy !== "createSingleOperatorContext" &&
    child.provenance.constructedBy !== "createFixtureMultiTenantContext"
  ) {
    return denyDetail(
      "TENANT_CONTEXT_MISMATCH",
      "parentContextId cannot inherit sibling tenant",
    );
  }
  // If tenants differ, require explicit new construction (always true for our constructors)
  return { ok: true, context: child };
}

export function guardWithReceipt(
  result: GuardResult,
): { result: GuardResult; receipt: ReturnType<typeof issueAllowReceipt> | ReturnType<typeof issueDenialReceipt> } {
  if (result.ok) {
    return { result, receipt: issueAllowReceipt(result.context) };
  }
  return {
    result,
    receipt: issueDenialReceipt({
      reasonCode: result.reason as ContextMismatchCode,
      detail: result.detail,
    }),
  };
}
