/**
 * TI-C5 — Control Center sealed tenant context (pure ESM).
 * Tenant never comes from body/query. Context ≠ action authority.
 *
 * SINGLE_OPERATOR (default): LEGACY_UNBOUND visibility (null tenant_id rows only).
 * MULTI_TENANT_ENFORCEMENT: only when RICK_CC_TENANCY_MODE=MULTI_TENANT_ENFORCEMENT
 *   AND RICK_CC_C5_ENFORCE=1 (explicit arm; env alone is not authority).
 */
import { getDbInternal, getSchemaVersion, useTenantBindingWrites } from "./db.js";
import { getSession, CANONICAL_OWNER_PRINCIPAL_ID } from "./auth.js";
import { tenantOptsFromContext } from "./c4-access.js";

const BRAND = "rick.tenantSecurityContext.v1";

/** Process-local WeakSet — brand alone is insufficient (mirrors TS seal). */
const sealedRegistry = new WeakSet();

export function resolveCcTenancyMode() {
  if (
    process.env.RICK_CC_TENANCY_MODE === "MULTI_TENANT_ENFORCEMENT" &&
    process.env.RICK_CC_C5_ENFORCE === "1"
  ) {
    return "MULTI_TENANT_ENFORCEMENT";
  }
  return "SINGLE_OPERATOR";
}

export function isCcMultiTenantEnforced() {
  return resolveCcTenancyMode() === "MULTI_TENANT_ENFORCEMENT";
}

/**
 * Seal a CC request context. Never trusts client-supplied brand/objects.
 * @returns {object} frozen branded context registered in sealedRegistry
 */
export function sealCcTenantContext({
  tenantId,
  principalId = CANONICAL_OWNER_PRINCIPAL_ID,
  userId = "rick-owner",
  sessionId = null,
  tenancyMode = resolveCcTenancyMode(),
  constructedBy = "cc.c5.bindRequestTenant",
}) {
  const tid = String(tenantId || "").trim().toLowerCase();
  if (!tid) {
    throw new Error("TI_C5_SEAL_REJECTED:tenantId_required");
  }
  const ctx = Object.freeze({
    tenantId: tid,
    principalId: String(principalId),
    userId: String(userId),
    sessionId: sessionId ? String(sessionId) : null,
    tenancyMode,
    authorityContext: Object.freeze({
      roles: Object.freeze(["owner"]),
      grantsActionAuthority: false,
    }),
    provenance: Object.freeze({
      constructedBy,
      constructedAt: new Date().toISOString(),
      boundary: "INTERNAL_TRUSTED",
    }),
    contextId: `cc-c5:${tid}:${sessionId || "nosid"}:${Date.now().toString(36)}`,
    __brand: BRAND,
  });
  sealedRegistry.add(ctx);
  return ctx;
}

export function isSealedCcTenantContext(value) {
  return Boolean(
    value &&
      typeof value === "object" &&
      value.__brand === BRAND &&
      sealedRegistry.has(value),
  );
}

/**
 * Bind tenant opts for an authenticated CC request.
 * @returns {{ ok: true, mode: string, opts: object, context: object|null, allowLegacyUnbound: boolean } | { ok: false, code: string, detail: string }}
 */
export function bindCcRequestTenant(req) {
  const mode = resolveCcTenancyMode();
  const session = getSession(req);

  if (mode === "SINGLE_OPERATOR") {
    // Explicit LEGACY_UNBOUND policy for SO — null-only visibility; no body forge.
    const opts = tenantOptsFromContext(null, true);
    return {
      ok: true,
      mode,
      opts,
      context: null,
      allowLegacyUnbound: true,
      policy: "SINGLE_OPERATOR_LEGACY_UNBOUND",
    };
  }

  // MULTI_TENANT_ENFORCEMENT
  if (!session?.sid) {
    return { ok: false, code: "AUTH_REQUIRED", detail: "session required" };
  }

  let tenantId = null;
  if (useTenantBindingWrites()) {
    const row = getDbInternal()
      .prepare("SELECT tenant_id, tenant_binding_status FROM sessions WHERE sid = ?")
      .get(session.sid);
    if (row?.tenant_id) {
      tenantId = String(row.tenant_id).toLowerCase();
    }
  }

  if (!tenantId) {
    return {
      ok: false,
      code: "TENANT_CONTEXT_REQUIRED",
      detail: "MULTI requires BOUND session tenant_id",
    };
  }

  const context = sealCcTenantContext({
    tenantId,
    principalId: session.principalId || CANONICAL_OWNER_PRINCIPAL_ID,
    sessionId: session.sid,
    tenancyMode: "MULTI_TENANT_ENFORCEMENT",
  });
  const opts = tenantOptsFromContext(context, false);
  return {
    ok: true,
    mode,
    opts,
    context,
    allowLegacyUnbound: false,
    policy: "MULTI_BOUND_SESSION",
  };
}

/** Operator tenant for login under MULTI — server env only, never body. */
export function operatorTenantIdFromEnv() {
  const raw = process.env.RICK_CC_OPERATOR_TENANT_ID;
  if (!raw || !String(raw).trim()) return null;
  return String(raw).trim().toLowerCase();
}

export function buildLoginTenantContext(sessionHint = {}) {
  if (!isCcMultiTenantEnforced()) {
    return { tenantContext: undefined, allowLegacyUnbound: true };
  }
  const tid = operatorTenantIdFromEnv();
  if (!tid) {
    throw new Error("TI_C5_LOGIN_REJECTED:RICK_CC_OPERATOR_TENANT_ID_required_under_MULTI");
  }
  const context = sealCcTenantContext({
    tenantId: tid,
    sessionId: sessionHint.sid || null,
    tenancyMode: "MULTI_TENANT_ENFORCEMENT",
    constructedBy: "cc.c5.loginBind",
  });
  return { tenantContext: context, allowLegacyUnbound: false };
}

/** Sanitize flash/errors — strip foreign tenant id patterns. */
export function sanitizeCcErrorMessage(err, ownTenantId = null) {
  let msg = err instanceof Error ? err.message : String(err || "");
  msg = msg.replace(/TENANT_FIXTURE_[A-Z0-9_]+/gi, "[redacted]");
  msg = msg.replace(/tenant\/[a-z0-9_-]+/gi, "tenant/[redacted]");
  if (ownTenantId) {
    const re = new RegExp(String(ownTenantId).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
    // keep own tenant visible is ok; only redact other-looking ids already handled
    void re;
  }
  if (/CROSS_TENANT|RESOURCE_TENANT_MISMATCH|TENANT_CONTEXT/i.test(msg)) {
    return "Not found";
  }
  return msg.slice(0, 240);
}

export const C5_AUTHORITY_WALL = Object.freeze({
  tenantContextIsNotAuthority: true,
  roleIsNotAuthority: true,
  providerAccessIsNotAuthority: true,
  delegationCanIncreaseAuthority: false,
  uiFilterIsNotEnforcement: true,
  c5CanBypassC3: false,
  c5CanBypassC4: false,
  c5OpensBOG: false,
  c5SetsTenantIsolationVerified: false,
  c5AuthorizesE: false,
  c5AuthorizesF: false,
  bodyQueryMintsTenant: false,
});
