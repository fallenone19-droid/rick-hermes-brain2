/**
 * Tenant context validation surface (C1).
 */
import type {
  ContextValidationResult,
  GuardResult,
  TrustedTenantSecurityContext,
} from "./types";
import { DEFAULT_TENANT_NAMESPACE } from "./types";
import { denyDetail } from "./mismatch";
import { isTrustedTenantContext } from "./trusted-context";
import { validateTenantKnown } from "./validation";

export {
  DEFAULT_TENANT_NAMESPACE,
  FIXTURE_TENANT_A,
  FIXTURE_TENANT_B,
} from "./types";

export function validateTenantContext(
  ctx: unknown,
): ContextValidationResult {
  if (ctx == null) {
    return denyDetail("TENANT_CONTEXT_MISSING", "tenant context missing");
  }
  if (!isTrustedTenantContext(ctx)) {
    return denyDetail("UNTRUSTED_CONTEXT", "context is not trusted");
  }
  return { ok: true, context: ctx };
}

export function cannotAuthorizeMissingTenantWithDefault(
  tenantId: string | null | undefined,
): boolean {
  // Missing tenant must never be authorized via "rick" fallback in MT sense.
  if (!tenantId) return true; // blocked (cannot authorize)
  if (tenantId === DEFAULT_TENANT_NAMESPACE) return true; // rick alone blocked as MT auth
  return false;
}

export function requireTrusted(
  ctx: unknown,
): GuardResult {
  const v = validateTenantContext(ctx);
  if (!v.ok) return v;
  return { ok: true, context: v.context };
}

export type { TrustedTenantSecurityContext };
