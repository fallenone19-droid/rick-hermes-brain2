/**
 * Authenticated ingress binder — C2A.
 * Bind sealed SINGLE_OPERATOR context only after authentication succeeds.
 * Caller cannot supply sealed context / contextId / tenancyMode / tenantId.
 */
import {
  createSingleOperatorContext,
  isTrustedTenantContext,
  type TrustedTenantSecurityContext,
} from "@/lib/rick-tenant-isolation-enforcement";
import type { AuthenticatedIngressInput, C2AResult } from "./types";
import { createRequestScopedCarrier, type RequestScopedTenantCarrier } from "./carrier";

const FORGE_KEYS = [
  "tenantId",
  "tenant_id",
  "contextId",
  "context_id",
  "tenancyMode",
  "tenancy_mode",
  "parentContextId",
  "authorityContext",
  "__brand",
] as const;

export function rejectClientTenantForge(
  callerFields: Record<string, unknown> | null | undefined,
): C2AResult<true> {
  if (!callerFields || typeof callerFields !== "object") {
    return { ok: true, code: "OK", value: true };
  }
  for (const key of FORGE_KEYS) {
    if (
      Object.prototype.hasOwnProperty.call(callerFields, key) &&
      callerFields[key] != null &&
      String(callerFields[key]).length > 0
    ) {
      const code =
        key === "tenancyMode" || key === "tenancy_mode"
          ? "FORGED_TENANCY_MODE"
          : key === "contextId" || key === "context_id" || key === "parentContextId"
            ? "FORGED_CONTEXT_ID"
            : key === "tenantId" || key === "tenant_id"
              ? "FORGED_TENANT_ID"
              : key === "__brand" || key === "authorityContext"
                ? "UNTRUSTED_CONTEXT"
                : "FORGED_CONTEXT_ID";
      return {
        ok: false,
        code,
        detail: `caller must not supply ${key}`,
      };
    }
  }
  // Nested sealed-looking object
  if (isTrustedTenantContext(callerFields)) {
    return {
      ok: false,
      code: "UNTRUSTED_CONTEXT",
      detail: "caller cannot supply sealed context",
    };
  }
  return { ok: true, code: "OK", value: true };
}

function isHealthPath(path?: string): boolean {
  if (!path) return false;
  const p = path.split("?")[0] || "";
  return p === "/api/health" || p.endsWith("/api/health");
}

/**
 * Construct/bind sealed SO context from trusted authenticated identity.
 * Does not enable MULTI_TENANT_ENFORCEMENT.
 */
export function bindAuthenticatedIngress(
  input: AuthenticatedIngressInput,
): C2AResult<{
  context: TrustedTenantSecurityContext;
  carrier: RequestScopedTenantCarrier;
}> {
  if (isHealthPath(input.path)) {
    return {
      ok: false,
      code: "HEALTH_PATH_UNBOUND",
      detail: "health path must not gain tenant authority",
    };
  }
  if (!input.authenticated) {
    return {
      ok: false,
      code: "AUTH_REQUIRED",
      detail: "unauthenticated request cannot construct trusted context",
    };
  }
  const forge = rejectClientTenantForge(input.callerFields);
  if (!forge.ok) return forge;

  const built = createSingleOperatorContext({
    tenantId: "rick",
    principalId: input.principalId,
    userId: input.userId,
    sessionId: input.sessionId,
    requestId: input.requestId,
    authorityContext: {
      sourceId: "c2a-authenticated-ingress",
      layer: "AUTHENTICATED_IDENTITY",
      boundTenantId: "rick",
    },
  });
  if (!built.ok) {
    return {
      ok: false,
      code: "PARTIAL_CONTEXT_REJECTED",
      detail: built.detail,
    };
  }
  // Context creation does not grant action authority (C1 wall).
  const carrier = createRequestScopedCarrier(built.context);
  return {
    ok: true,
    code: "OK",
    value: { context: built.context, carrier },
  };
}

/** Cookie/session claims are untrusted until constructor revalidation. */
export function bindFromSignedSessionClaims(claims: Record<string, unknown>): C2AResult<{
  context: TrustedTenantSecurityContext;
  carrier: RequestScopedTenantCarrier;
}> {
  // Claims alone never become sealed — require authenticated bind path.
  const forge = rejectClientTenantForge(claims);
  if (!forge.ok) return forge;
  return {
    ok: false,
    code: "UNTRUSTED_CONTEXT",
    detail:
      "signed cookie/session claims remain UNTRUSTED until authenticated constructor revalidation",
  };
}
