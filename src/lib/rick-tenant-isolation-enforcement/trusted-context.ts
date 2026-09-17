/**
 * Trusted context construction — sealed brand + deep freeze.
 * Creating context grants NO action authority, does not open BOG / Decision D.
 */
import {
  DEFAULT_TENANT_NAMESPACE,
  type ContextConstructionInput,
  type ContextValidationResult,
  type TenancyMode,
  type TrustedTenantSecurityContext,
  type TenantSecurityContext,
} from "./types";
import { resolveTenancyMode } from "./tenancy-mode";
import { buildProvenance, computeContextId, freezeProvenance } from "./provenance";
import { denyDetail } from "./mismatch";
import {
  isFixtureTenantId,
  isStaleIssuedAt,
  validateAuthorityContextBind,
  validatePrincipalIdShape,
  validateTenantIdShape,
  validateTenantKnown,
  validateTenancyModeField,
} from "./validation";

const BRAND = "rick.tenantSecurityContext.v1" as const;

/** WeakSet of sealed trusted contexts — brand + registry; no process-global tenant. */
const trustedRegistry = new WeakSet<object>();

/** Seen contextIds for duplicate handling (safe reject of reuse as trust elev). */
const seenContextIds = new Set<string>();

function deepFreeze<T>(value: T): T {
  if (value === null || typeof value !== "object") return value;
  if (Object.isFrozen(value)) return value;
  for (const key of Object.keys(value as object)) {
    const v = (value as Record<string, unknown>)[key];
    if (v && typeof v === "object") deepFreeze(v);
  }
  return Object.freeze(value);
}

function sealContext(
  raw: TenantSecurityContext,
): TrustedTenantSecurityContext {
  const sealed = deepFreeze({
    ...raw,
    authorityContext: deepFreeze({ ...raw.authorityContext }),
    provenance: freezeProvenance(raw.provenance),
    __brand: BRAND,
  }) as TrustedTenantSecurityContext;
  trustedRegistry.add(sealed);
  seenContextIds.add(sealed.contextId);
  return sealed;
}

export function isTrustedTenantContext(
  value: unknown,
): value is TrustedTenantSecurityContext {
  if (!value || typeof value !== "object") return false;
  const o = value as TrustedTenantSecurityContext;
  return o.__brand === BRAND && trustedRegistry.has(o);
}

/**
 * Arbitrary object / cast cannot become trusted.
 */
export function castToTrustedContext(value: unknown): ContextValidationResult {
  if (isTrustedTenantContext(value)) {
    return { ok: true, context: value };
  }
  return denyDetail("CAST_REJECTED", "arbitrary object cannot become trusted context");
}

/**
 * Deserialized JSON is never trusted until re-validated through constructors.
 */
export function deserializeContextJson(json: string): ContextValidationResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return denyDetail("DESERIALIZED_UNTRUSTED", "invalid JSON");
  }
  if (isTrustedTenantContext(parsed)) {
    // Impossible for JSON.parse to produce WeakSet membership — belt & suspenders
    return denyDetail("DESERIALIZED_UNTRUSTED", "deserialized object not trusted");
  }
  return denyDetail(
    "DESERIALIZED_UNTRUSTED",
    "deserialized context requires trusted constructor revalidation",
  );
}

function buildValidated(
  mode: TenancyMode,
  input: ContextConstructionInput,
  provenanceSource:
    | "TRUSTED_INTERNAL_SINGLE_OPERATOR"
    | "TRUSTED_INTERNAL_TENANT"
    | "TEST_FIXTURE",
  constructedBy: string,
  boundary: "INTERNAL_TRUSTED" | "TEST_ONLY",
): ContextValidationResult {
  const modeCheck = validateTenancyModeField(mode);
  if (!modeCheck.ok) return modeCheck;

  const tid = validateTenantIdShape(input.tenantId);
  if (!tid.ok) return tid;

  const pid = validatePrincipalIdShape(input.principalId);
  if (!pid.ok) return pid;

  if (typeof input.userId !== "string" || !input.userId.trim()) {
    return denyDetail("MALFORMED_PRINCIPAL", "userId required");
  }

  const ac = validateAuthorityContextBind(input.authorityContext);
  if (!ac.ok) return ac;

  const knownCheck = validateTenantKnown(tid.tenantId, mode, {
    knownTenants: input.knownTenants,
    allowOnlyFixtures: input.allowOnlyFixtures,
  });
  if (!knownCheck.ok) return knownCheck;

  // Caller-supplied forged provenance fields are ignored; we always record our own.
  const provenance = buildProvenance({
    source: provenanceSource,
    constructedBy,
    boundary,
  });

  const issuedAt = input.issuedAt ?? new Date().toISOString();
  if (isStaleIssuedAt(issuedAt, input.maxAgeMs)) {
    return denyDetail("CONTEXT_STALE", "issuedAt exceeds maxAgeMs");
  }

  // Authority bind tenant must match when present
  if (
    ac.authorityContext.boundTenantId &&
    ac.authorityContext.boundTenantId !== tid.tenantId
  ) {
    return denyDetail(
      "AUTHORITY_TENANT_MISMATCH",
      "authorityContext.boundTenantId does not match tenantId",
    );
  }

  const contextId = computeContextId({
    tenancyMode: mode,
    tenantId: tid.tenantId,
    principalId: pid.principalId,
    issuedAt,
    provenanceSource,
  });

  if (seenContextIds.has(contextId)) {
    // Extremely unlikely with nonce; treat as safe reject rather than elevate.
    return denyDetail(
      "FORGED_CONTEXT_ID",
      "duplicate contextId rejected",
    );
  }

  const raw: TenantSecurityContext = {
    tenancyMode: mode,
    tenantId: tid.tenantId,
    principalId: pid.principalId,
    userId: input.userId.trim(),
    ...(input.organizationId
      ? { organizationId: input.organizationId }
      : {}),
    ...(input.sessionId ? { sessionId: input.sessionId } : {}),
    ...(input.taskId ? { taskId: input.taskId } : {}),
    ...(input.runId ? { runId: input.runId } : {}),
    ...(input.workerId ? { workerId: input.workerId } : {}),
    ...(input.resourceId ? { resourceId: input.resourceId } : {}),
    authorityContext: ac.authorityContext,
    issuedAt,
    provenance,
    contextId,
    ...(input.parentContextId
      ? { parentContextId: input.parentContextId }
      : {}),
    ...(input.requestId ? { requestId: input.requestId } : {}),
    ...(input.correlationId ? { correlationId: input.correlationId } : {}),
  };

  return { ok: true, context: sealContext(raw) };
}

/**
 * Trusted SINGLE_OPERATOR legacy context.
 * May use DEFAULT_TENANT_NAMESPACE="rick" only via this constructor.
 */
export function createSingleOperatorContext(
  input: ContextConstructionInput & { tenantId?: string },
): ContextValidationResult {
  const tenantId = input.tenantId?.trim() || DEFAULT_TENANT_NAMESPACE;
  // External callers cannot forge by passing MT mode — forced SINGLE_OPERATOR
  return buildValidated(
    "SINGLE_OPERATOR",
    { ...input, tenantId, allowOnlyFixtures: input.allowOnlyFixtures ?? false },
    input.allowOnlyFixtures === true && isFixtureTenantId(tenantId)
      ? "TEST_FIXTURE"
      : "TRUSTED_INTERNAL_SINGLE_OPERATOR",
    "createSingleOperatorContext",
    input.allowOnlyFixtures === true && isFixtureTenantId(tenantId)
      ? "TEST_ONLY"
      : "INTERNAL_TRUSTED",
  );
}

/**
 * Trusted multi-tenant (or fixture) context constructor.
 * Mode is taken from resolveTenancyMode() unless explicitly constructing fixtures
 * under test with allowOnlyFixtures — still does NOT self-enable process MT mode.
 * When process mode is SINGLE_OPERATOR, MT contexts are only allowed for fixtures
 * in tests (TEST_FIXTURE provenance); production MT requires trusted mode already set.
 */
export function createTenantContext(
  input: ContextConstructionInput & {
    /** If true, construct under MULTI_TENANT_ENFORCEMENT for fixture tests without enabling process mode. */
    forceMultiTenantForFixtureTest?: boolean;
  },
): ContextValidationResult {
  const processMode = resolveTenancyMode();
  let mode: TenancyMode = processMode;

  if (input.forceMultiTenantForFixtureTest) {
    if (input.allowOnlyFixtures !== true) {
      return denyDetail(
        "TENANCY_MODE_INVALID",
        "forceMultiTenantForFixtureTest requires allowOnlyFixtures",
      );
    }
    mode = "MULTI_TENANT_ENFORCEMENT";
  } else if (processMode !== "MULTI_TENANT_ENFORCEMENT") {
    // Do not silently construct MT context under SINGLE_OPERATOR without fixture force
    return denyDetail(
      "TENANCY_MODE_INVALID",
      "MULTI_TENANT_ENFORCEMENT not enabled; use createSingleOperatorContext or fixture force",
    );
  }

  // Caller-supplied tenancyMode field (if smuggled on input) is ignored
  const smuggled = (input as { tenancyMode?: unknown }).tenancyMode;
  if (smuggled != null && smuggled !== mode) {
    return denyDetail(
      "TENANCY_MODE_INVALID",
      "caller-supplied tenancyMode cannot activate or override mode",
    );
  }

  if (!input.tenantId?.trim()) {
    return denyDetail("TENANT_CONTEXT_MISSING", "tenantId required");
  }

  return buildValidated(
    mode,
    { ...input, allowOnlyFixtures: input.allowOnlyFixtures ?? true },
    input.allowOnlyFixtures === false
      ? "TRUSTED_INTERNAL_TENANT"
      : "TEST_FIXTURE",
    "createTenantContext",
    input.allowOnlyFixtures === false ? "INTERNAL_TRUSTED" : "TEST_ONLY",
  );
}

/**
 * Replace context: requires NEW validation; may record parentContextId.
 * Cannot change tenant without explicit new validation of new tenantId.
 */
export function replaceTenantContext(
  prior: TrustedTenantSecurityContext,
  nextInput: ContextConstructionInput,
  opts?: { forceMultiTenantForFixtureTest?: boolean },
): ContextValidationResult {
  if (!isTrustedTenantContext(prior)) {
    return denyDetail("UNTRUSTED_CONTEXT", "prior context not trusted");
  }
  const withParent: ContextConstructionInput = {
    ...nextInput,
    parentContextId: prior.contextId,
  };
  if (prior.tenancyMode === "SINGLE_OPERATOR" && !opts?.forceMultiTenantForFixtureTest) {
    return createSingleOperatorContext(withParent);
  }
  return createTenantContext({
    ...withParent,
    forceMultiTenantForFixtureTest: opts?.forceMultiTenantForFixtureTest,
    allowOnlyFixtures: nextInput.allowOnlyFixtures,
  });
}

/** Context creation never grants action authority. */
export function contextCreationGrantsActionAuthority(): false {
  return false;
}

export function contextCreationOpensBog(): false {
  return false;
}

export function contextCreationAuthorizesDecisionD(): false {
  return false;
}

export function contextCreationAuthorizesC2C5(): false {
  return false;
}

export function authenticationEqualsTenantAuthorization(): false {
  return false;
}

export function tenantAuthorizationEqualsActionAuthority(): false {
  return false;
}

export function roleEqualsAuthority(): false {
  return false;
}

/** No process-global currentTenant. */
export function getCurrentTenantGlobal(): undefined {
  return undefined;
}

export function clearSeenContextIdsForTests(): void {
  seenContextIds.clear();
}
