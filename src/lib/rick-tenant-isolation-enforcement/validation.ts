/**
 * Runtime field validation for tenant security contexts.
 */
import {
  DEFAULT_TENANT_NAMESPACE,
  FIXTURE_TENANT_A,
  FIXTURE_TENANT_B,
  type AuthorityContextBind,
  type ContextMismatchCode,
  type TenancyMode,
} from "./types";
import { isValidTenancyMode } from "./tenancy-mode";
import { isValidProvenance } from "./provenance";
import { denyDetail } from "./mismatch";

const FIXTURE_SET = new Set<string>([FIXTURE_TENANT_A, FIXTURE_TENANT_B]);

const TENANT_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const PRINCIPAL_RE = /^[A-Za-z0-9][A-Za-z0-9._:@-]{0,127}$/;

export function isFixtureTenantId(tenantId: string): boolean {
  return FIXTURE_SET.has(tenantId);
}

export function fixtureTenantCannotBecomeProduction(
  tenantId: string,
): boolean {
  return isFixtureTenantId(tenantId);
}

export function validateTenantIdShape(
  tenantId: unknown,
): { ok: true; tenantId: string } | { ok: false; reason: ContextMismatchCode; detail: string } {
  if (typeof tenantId !== "string" || !tenantId.trim()) {
    return denyDetail("TENANT_CONTEXT_MISSING", "tenantId required");
  }
  const t = tenantId.trim();
  if (!TENANT_ID_RE.test(t)) {
    return denyDetail("MALFORMED_TENANT_ID", "malformed tenantId");
  }
  return { ok: true, tenantId: t };
}

export function validatePrincipalIdShape(
  principalId: unknown,
): { ok: true; principalId: string } | { ok: false; reason: ContextMismatchCode; detail: string } {
  if (typeof principalId !== "string" || !principalId.trim()) {
    return denyDetail("MALFORMED_PRINCIPAL", "principalId required");
  }
  const p = principalId.trim();
  if (!PRINCIPAL_RE.test(p)) {
    return denyDetail("MALFORMED_PRINCIPAL", "malformed principalId");
  }
  return { ok: true, principalId: p };
}

export function validateAuthorityContextBind(
  ac: unknown,
): { ok: true; authorityContext: AuthorityContextBind } | { ok: false; reason: ContextMismatchCode; detail: string } {
  if (!ac || typeof ac !== "object") {
    return denyDetail("MALFORMED_AUTHORITY_CONTEXT", "authorityContext required");
  }
  const o = ac as Record<string, unknown>;
  if (typeof o.sourceId !== "string" || !o.sourceId.trim()) {
    return denyDetail("MALFORMED_AUTHORITY_CONTEXT", "authorityContext.sourceId required");
  }
  const layers = new Set([
    "AUTHENTICATED_IDENTITY",
    "TENANT_AUTHORIZATION",
    "ACTION_AUTHORITY",
  ]);
  if (typeof o.layer !== "string" || !layers.has(o.layer)) {
    return denyDetail("MALFORMED_AUTHORITY_CONTEXT", "authorityContext.layer invalid");
  }
  const bind: AuthorityContextBind = Object.freeze({
    sourceId: o.sourceId.trim(),
    layer: o.layer as AuthorityContextBind["layer"],
    ...(typeof o.boundTenantId === "string"
      ? { boundTenantId: o.boundTenantId.trim() }
      : {}),
  });
  return { ok: true, authorityContext: bind };
}

export function validateTenancyModeField(
  mode: unknown,
): { ok: true; tenancyMode: TenancyMode } | { ok: false; reason: ContextMismatchCode; detail: string } {
  if (!isValidTenancyMode(mode)) {
    return denyDetail("TENANCY_MODE_INVALID", "unknown or invalid tenancyMode");
  }
  return { ok: true, tenancyMode: mode };
}

export function validateTenantKnown(
  tenantId: string,
  mode: TenancyMode,
  opts?: {
    knownTenants?: ReadonlySet<string>;
    allowOnlyFixtures?: boolean;
    alternateTenantId?: string | null;
  },
): { ok: true } | { ok: false; reason: ContextMismatchCode; detail: string } {
  const alt = opts?.alternateTenantId?.trim() ?? "";
  if (alt && alt !== tenantId) {
    return denyDetail(
      "TENANT_CONTEXT_AMBIGUOUS",
      `ambiguous tenantId (${tenantId} vs ${alt})`,
    );
  }

  if (mode === "MULTI_TENANT_ENFORCEMENT") {
    if (!tenantId) {
      return denyDetail("TENANT_CONTEXT_MISSING", "tenantId required in MT mode");
    }
    // "rick" never authorizes MT
    if (tenantId === DEFAULT_TENANT_NAMESPACE) {
      return denyDetail(
        "TENANT_CONTEXT_UNKNOWN",
        `DEFAULT_TENANT_NAMESPACE="${DEFAULT_TENANT_NAMESPACE}" cannot authorize multi-tenant access`,
      );
    }
  }

  const allowOnlyFixtures = opts?.allowOnlyFixtures !== false;
  const known =
    opts?.knownTenants ??
    (allowOnlyFixtures ? FIXTURE_SET : new Set<string>());

  if (mode === "MULTI_TENANT_ENFORCEMENT") {
    if (known.size === 0 && allowOnlyFixtures === false) {
      // No known set and not fixtures — still fail unknown empty registry
      return denyDetail(
        "TENANT_CONTEXT_UNKNOWN",
        "no known tenants registered for MT mode",
      );
    }
    if (known.size > 0 && !known.has(tenantId)) {
      return denyDetail(
        "TENANT_CONTEXT_UNKNOWN",
        `unknown tenantId: ${tenantId}`,
      );
    }
  }

  // SINGLE_OPERATOR legacy "rick" allowed only when constructing via trusted SO path
  // (checked at constructor). Fixture tenants OK in either mode for tests.
  if (
    mode === "SINGLE_OPERATOR" &&
    allowOnlyFixtures &&
    tenantId !== DEFAULT_TENANT_NAMESPACE &&
    !FIXTURE_SET.has(tenantId) &&
    known.size > 0 &&
    !known.has(tenantId)
  ) {
    return denyDetail(
      "TENANT_CONTEXT_UNKNOWN",
      `unknown tenantId: ${tenantId}`,
    );
  }

  return { ok: true };
}

export function validateProvenanceField(p: unknown) {
  if (!isValidProvenance(p)) {
    return denyDetail("CONTEXT_PROVENANCE_INVALID", "invalid provenance");
  }
  return { ok: true as const, provenance: p };
}

export function isStaleIssuedAt(
  issuedAt: string,
  maxAgeMs: number | undefined,
  nowMs = Date.now(),
): boolean {
  if (maxAgeMs == null) return false;
  const t = Date.parse(issuedAt);
  if (Number.isNaN(t)) return true;
  return nowMs - t > maxAgeMs;
}
