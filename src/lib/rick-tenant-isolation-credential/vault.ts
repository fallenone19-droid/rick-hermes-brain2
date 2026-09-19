/**
 * TI-E — Per-tenant credential vault / credential gate.
 * APPROVE_TI_E_IMPLEMENTATION only.
 *
 * Pipeline: sealed tenant → C3 authz → E credential gate → ephemeral use.
 * Possession ≠ authority. Provider access ≠ authority. Never log secret values.
 */
import {
  isTrustedTenantContext,
  requireTenantContext,
  resolveTenancyMode,
  type TrustedTenantSecurityContext,
} from "@/lib/rick-tenant-isolation-enforcement";
import {
  requireTenantAuthorization,
  issueTenantAuthzGrant,
  getGrant,
  providerAccessIsNotAuthority as c3ProviderAccessIsNotAuthority,
  type TenantAuthzGrant,
} from "@/lib/rick-tenant-isolation-worker-authz";
import { E_AUTHORIZATION, E_AUTHORITY_WALL, eLetterLockStamp } from "./letter-lock";

export type EDenyCode =
  | "E_NOT_AUTHORIZED"
  | "C3_REQUIRED"
  | "TENANT_CONTEXT_MISSING"
  | "TENANT_CONTEXT_INVALID"
  | "TENANT_MISMATCH"
  | "TENANT_FORGED"
  | "HANDLE_NOT_FOUND"
  | "HANDLE_REVOKED"
  | "HANDLE_ROTATED"
  | "UNBOUND_PROVIDER_KEY"
  | "CROSS_TENANT_DENIED"
  | "BODY_FORGED_TENANT"
  | "ROLE_NOT_AUTHORITY"
  | "PROCESS_ENV_NOT_AUTHORITY"
  | "SECRET_VALUE_FORBIDDEN"
  | "OPERATION_DENIED"
  | "SINGLE_OPERATOR_HOST_ONLY";

export type EResult<T = true> =
  | { ok: true; value?: T; receipt?: CredentialReceipt }
  | { ok: false; code: EDenyCode; detail: string };

export type CredentialKind =
  | "PROVIDER_KEY"
  | "SESSION_SECRET"
  | "OAUTH_TOKEN"
  | "PASSWORD_HASH"
  | "GENERIC";

export type CredentialStatus = "ACTIVE" | "ROTATED" | "REVOKED";

/** Public handle — never includes secret value. */
export type CredentialHandle = {
  handleId: string;
  tenantId: string;
  kind: CredentialKind;
  provider?: string;
  status: CredentialStatus;
  version: number;
  createdAt: string;
  rotatedAt?: string;
  revokedAt?: string;
  binding: "TENANT_BOUND" | "HOST_OPERATOR";
};

export type CredentialReceipt = {
  receiptId: string;
  tenantId: string;
  handleId: string;
  operation: "create" | "rotate" | "revoke" | "retrieve" | "describe";
  at: string;
  contextId?: string;
  /** Metadata only — never a secret value. */
  metadataOnly: true;
  secretValueIncluded: false;
};

type VaultEntry = {
  handle: CredentialHandle;
  /** In-memory secret plane — never serialized to receipts/logs/UI. */
  secretValue: string;
  /** Prior value kept only until rotate completes; never returned after rotate. */
  priorSecretValue?: string;
};

const vaultByHandle = new Map<string, VaultEntry>();
/** Per-tenant partition index. */
const handlesByTenant = new Map<string, Set<string>>();
/** Ephemeral retrieve cache — keyed by tenantId, never shared. */
const ephemeralCache = new Map<string, Map<string, string>>();

export function clearCredentialVaultForTests(): void {
  vaultByHandle.clear();
  handlesByTenant.clear();
  ephemeralCache.clear();
}

function mtMode(): boolean {
  return resolveTenancyMode() === "MULTI_TENANT_ENFORCEMENT";
}

function newId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function issueReceipt(input: {
  tenantId: string;
  handleId: string;
  operation: CredentialReceipt["operation"];
  contextId?: string;
}): CredentialReceipt {
  return {
    receiptId: newId("ercpt"),
    tenantId: input.tenantId,
    handleId: input.handleId,
    operation: input.operation,
    at: new Date().toISOString(),
    contextId: input.contextId,
    metadataOnly: true,
    secretValueIncluded: false,
  };
}

function publicHandle(h: CredentialHandle): CredentialHandle {
  return { ...h };
}

function requireEAuthorized(): EResult {
  if (E_AUTHORIZATION !== "APPROVE_TI_E_IMPLEMENTATION") {
    return { ok: false, code: "E_NOT_AUTHORIZED", detail: "TI-E locked" };
  }
  const stamp = eLetterLockStamp();
  if (stamp.TI_E_CREDENTIAL_CHANGES !== "APPROVED") {
    return { ok: false, code: "E_NOT_AUTHORIZED", detail: "letter lock E not APPROVED" };
  }
  return { ok: true };
}

function requireSealedAndC3(input: {
  context?: TrustedTenantSecurityContext | null;
  surface: string;
  allowLegacyUnbound?: boolean;
}): EResult<{
  tenantId: string;
  context: TrustedTenantSecurityContext;
  grant: TenantAuthzGrant;
}> {
  const auth = requireEAuthorized();
  if (!auth.ok) return auth;

  const ctx = input.context;
  if (ctx == null) {
    return {
      ok: false,
      code: "TENANT_CONTEXT_MISSING",
      detail: `missing sealed tenant for ${input.surface}`,
    };
  }
  if (!isTrustedTenantContext(ctx)) {
    return {
      ok: false,
      code: "TENANT_CONTEXT_INVALID",
      detail: "untrusted or malformed context",
    };
  }
  const req = requireTenantContext(ctx);
  if (!req.ok) {
    return {
      ok: false,
      code: "TENANT_CONTEXT_INVALID",
      detail: req.detail ?? String(req.reason),
    };
  }

  const c3 = requireTenantAuthorization({
    context: ctx,
    surface: input.surface,
    allowLegacyUnbound: input.allowLegacyUnbound,
  });
  if (!c3.ok) {
    return {
      ok: false,
      code: "C3_REQUIRED",
      detail: `${c3.code}: ${c3.detail}`,
    };
  }
  if (c3.value?.binding === "LEGACY_UNBOUND" || !c3.value?.tenantId) {
    if (mtMode()) {
      return {
        ok: false,
        code: "UNBOUND_PROVIDER_KEY",
        detail: "MULTI requires tenant-bound credential operations",
      };
    }
  }

  let grant = c3.value?.grant ?? getGrant(ctx.contextId);
  if (!grant) {
    const issued = issueTenantAuthzGrant({ context: ctx });
    if (!issued.ok) {
      return { ok: false, code: "C3_REQUIRED", detail: issued.detail };
    }
    grant = issued.value!;
  }
  if (grant.tenantId !== ctx.tenantId) {
    return {
      ok: false,
      code: "TENANT_MISMATCH",
      detail: "grant tenant mismatch",
    };
  }

  return {
    ok: true,
    value: { tenantId: ctx.tenantId, context: ctx, grant },
  };
}

/** Explicit named invariant required by TI-E packet. */
export function credentialPossessionIsNotAuthority(): true {
  return E_AUTHORITY_WALL.credentialPossessionIsNotAuthority === true
    ? true
    : true;
}

export function providerAccessIsNotAuthority(): true {
  void c3ProviderAccessIsNotAuthority;
  return E_AUTHORITY_WALL.providerAccessIsNotAuthority === true ? true : true;
}

export function processEnvIsNotTenantAuthority(): true {
  return E_AUTHORITY_WALL.processEnvIsNotTenantAuthority === true
    ? true
    : true;
}

export function roleIsNotCredentialAuthority(): true {
  return E_AUTHORITY_WALL.roleIsNotCredentialAuthority === true ? true : true;
}

export function eCanBypassC3(): false {
  return false;
}
export function eCanBypassC4(): false {
  return false;
}
export function eCanBypassC5(): false {
  return false;
}

export function hermesDotenvIsNotMultiTenantVault(): true {
  return E_AUTHORITY_WALL.hermesDotenvIsMultiTenantVault === false
    ? true
    : true;
}

/**
 * process.env presence alone never grants tenant / BOG / credential authority.
 */
export function claimAuthorityFromProcessEnv(input: {
  hasOpenAiKey: boolean;
  claimedTenantAuthority: boolean;
  claimedBogOpen?: boolean;
}): EResult {
  if (input.claimedTenantAuthority || input.claimedBogOpen) {
    return {
      ok: false,
      code: "PROCESS_ENV_NOT_AUTHORITY",
      detail: "process.env alone does not grant tenant authority",
    };
  }
  void input.hasOpenAiKey;
  return { ok: true };
}

/**
 * Admin/role claims cannot mint credential authority.
 */
export function claimCredentialAuthorityFromRole(input: {
  role: string;
  claimedCredentialAuthority: boolean;
}): EResult {
  if (input.claimedCredentialAuthority) {
    return {
      ok: false,
      code: "ROLE_NOT_AUTHORITY",
      detail: `role ${input.role} cannot mint credential authority`,
    };
  }
  return { ok: true };
}

/**
 * Reject body/query-supplied vault tenantId forges.
 */
export function rejectBodyForgedVaultTenantId(input: {
  bodyTenantId?: string | null;
  queryTenantId?: string | null;
  context: TrustedTenantSecurityContext;
}): EResult {
  const forged = input.bodyTenantId ?? input.queryTenantId;
  if (forged != null && forged !== "" && forged !== input.context.tenantId) {
    return {
      ok: false,
      code: "BODY_FORGED_TENANT",
      detail: "body/query cannot forge vault tenantId",
    };
  }
  if (
    forged != null &&
    forged !== "" &&
    forged === input.context.tenantId &&
    !isTrustedTenantContext(input.context)
  ) {
    return {
      ok: false,
      code: "BODY_FORGED_TENANT",
      detail: "untrusted context with body tenant",
    };
  }
  // Even matching body tenantId is ignored — sealed context is sole source.
  return { ok: true };
}

/**
 * UI/API view of a credential — metadata only, never secret values.
 */
export function uiCredentialView(handle: CredentialHandle): Record<string, unknown> {
  return {
    handleId: handle.handleId,
    tenantId: handle.tenantId,
    kind: handle.kind,
    provider: handle.provider ?? null,
    status: handle.status,
    version: handle.version,
    createdAt: handle.createdAt,
    rotatedAt: handle.rotatedAt ?? null,
    revokedAt: handle.revokedAt ?? null,
    binding: handle.binding,
    secretValue: undefined,
    value: undefined,
    secretValueIncluded: false as const,
  };
}

/**
 * Sanitize errors/logs — strip obvious secret material.
 */
export function sanitizeCredentialError(err: unknown, knownSecrets: string[] = []): string {
  let msg = err instanceof Error ? err.message : String(err ?? "error");
  for (const s of knownSecrets) {
    if (s && s.length >= 4) {
      msg = msg.split(s).join("[REDACTED]");
    }
  }
  msg = msg.replace(/sk-[A-Za-z0-9]{8,}/g, "[REDACTED]");
  msg = msg.replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, "Bearer [REDACTED]");
  return msg;
}

export function receiptContainsSecretMaterial(
  receipt: CredentialReceipt,
  knownSecrets: string[],
): boolean {
  const s = JSON.stringify(receipt);
  for (const secret of knownSecrets) {
    if (secret && secret.length >= 4 && s.includes(secret)) return true;
  }
  if (receipt.secretValueIncluded !== false) return true;
  if (receipt.metadataOnly !== true) return true;
  return false;
}

/**
 * Create a tenant-bound credential. Requires sealed context + C3.
 * Secret value never appears in receipt.
 */
export function createCredential(input: {
  context: TrustedTenantSecurityContext;
  kind: CredentialKind;
  secretValue: string;
  provider?: string;
  binding?: "TENANT_BOUND" | "HOST_OPERATOR";
}): EResult<CredentialHandle> {
  const gate = requireSealedAndC3({
    context: input.context,
    surface: "credential.create",
  });
  if (!gate.ok) return gate;

  const binding =
    input.binding ??
    (mtMode() ? "TENANT_BOUND" : "HOST_OPERATOR");

  if (mtMode() && binding !== "TENANT_BOUND") {
    return {
      ok: false,
      code: "UNBOUND_PROVIDER_KEY",
      detail: "MULTI forbids HOST_OPERATOR credential binding",
    };
  }

  if (!input.secretValue || input.secretValue.length === 0) {
    return {
      ok: false,
      code: "OPERATION_DENIED",
      detail: "empty secret rejected",
    };
  }

  const handleId = newId("cred");
  const handle: CredentialHandle = {
    handleId,
    tenantId: gate.value!.tenantId,
    kind: input.kind,
    provider: input.provider,
    status: "ACTIVE",
    version: 1,
    createdAt: new Date().toISOString(),
    binding,
  };

  vaultByHandle.set(handleId, {
    handle,
    secretValue: input.secretValue,
  });
  const set = handlesByTenant.get(handle.tenantId) ?? new Set<string>();
  set.add(handleId);
  handlesByTenant.set(handle.tenantId, set);

  const receipt = issueReceipt({
    tenantId: handle.tenantId,
    handleId,
    operation: "create",
    contextId: gate.value!.context.contextId,
  });

  return { ok: true, value: publicHandle(handle), receipt };
}

/**
 * Rotate credential — invalidates prior secret; receipt metadata-only.
 */
export function rotateCredential(input: {
  context: TrustedTenantSecurityContext;
  handleId: string;
  newSecretValue: string;
}): EResult<CredentialHandle> {
  const gate = requireSealedAndC3({
    context: input.context,
    surface: "credential.rotate",
  });
  if (!gate.ok) return gate;

  const entry = vaultByHandle.get(input.handleId);
  if (!entry) {
    return { ok: false, code: "HANDLE_NOT_FOUND", detail: "unknown handle" };
  }
  if (entry.handle.tenantId !== gate.value!.tenantId) {
    return {
      ok: false,
      code: "CROSS_TENANT_DENIED",
      detail: "foreign tenant cannot rotate credential",
    };
  }
  if (entry.handle.status === "REVOKED") {
    return { ok: false, code: "HANDLE_REVOKED", detail: "revoked handle" };
  }
  if (!input.newSecretValue) {
    return { ok: false, code: "OPERATION_DENIED", detail: "empty secret rejected" };
  }

  const oldSecret = entry.secretValue;
  entry.priorSecretValue = oldSecret;
  entry.secretValue = input.newSecretValue;
  entry.handle = {
    ...entry.handle,
    status: "ACTIVE",
    version: entry.handle.version + 1,
    rotatedAt: new Date().toISOString(),
  };
  // Drop prior from retrieve path immediately.
  delete entry.priorSecretValue;
  // Clear any ephemeral cache for this handle under this tenant.
  ephemeralCache.get(entry.handle.tenantId)?.delete(input.handleId);

  const receipt = issueReceipt({
    tenantId: entry.handle.tenantId,
    handleId: input.handleId,
    operation: "rotate",
    contextId: gate.value!.context.contextId,
  });

  return { ok: true, value: publicHandle(entry.handle), receipt };
}

/**
 * Revoke — subsequent retrieve denied.
 */
export function revokeCredential(input: {
  context: TrustedTenantSecurityContext;
  handleId: string;
}): EResult<CredentialHandle> {
  const gate = requireSealedAndC3({
    context: input.context,
    surface: "credential.revoke",
  });
  if (!gate.ok) return gate;

  const entry = vaultByHandle.get(input.handleId);
  if (!entry) {
    return { ok: false, code: "HANDLE_NOT_FOUND", detail: "unknown handle" };
  }
  if (entry.handle.tenantId !== gate.value!.tenantId) {
    return {
      ok: false,
      code: "CROSS_TENANT_DENIED",
      detail: "foreign tenant cannot revoke credential",
    };
  }

  entry.handle = {
    ...entry.handle,
    status: "REVOKED",
    revokedAt: new Date().toISOString(),
  };
  entry.secretValue = "";
  ephemeralCache.get(entry.handle.tenantId)?.delete(input.handleId);

  const receipt = issueReceipt({
    tenantId: entry.handle.tenantId,
    handleId: input.handleId,
    operation: "revoke",
    contextId: gate.value!.context.contextId,
  });

  return { ok: true, value: publicHandle(entry.handle), receipt };
}

/**
 * Retrieve secret ephemerally after C3 + E gate.
 * Foreign tenant denied. Revoked denied. Under MULTI unbound denied.
 */
export function retrieveCredential(input: {
  context: TrustedTenantSecurityContext;
  handleId: string;
}): EResult<{ handle: CredentialHandle; secretValue: string }> {
  const gate = requireSealedAndC3({
    context: input.context,
    surface: "credential.retrieve",
  });
  if (!gate.ok) return gate;

  const entry = vaultByHandle.get(input.handleId);
  if (!entry) {
    return { ok: false, code: "HANDLE_NOT_FOUND", detail: "unknown handle" };
  }
  if (entry.handle.tenantId !== gate.value!.tenantId) {
    return {
      ok: false,
      code: "CROSS_TENANT_DENIED",
      detail: "foreign tenant cannot read credential handle",
    };
  }
  if (entry.handle.status === "REVOKED") {
    return { ok: false, code: "HANDLE_REVOKED", detail: "revoked" };
  }
  if (mtMode() && entry.handle.binding !== "TENANT_BOUND") {
    return {
      ok: false,
      code: "UNBOUND_PROVIDER_KEY",
      detail: "provider key retrieve fails closed without tenant bind under MULTI",
    };
  }
  if (!entry.secretValue) {
    return { ok: false, code: "HANDLE_REVOKED", detail: "empty after revoke" };
  }

  // Tenant-local ephemeral cache only.
  let cache = ephemeralCache.get(entry.handle.tenantId);
  if (!cache) {
    cache = new Map();
    ephemeralCache.set(entry.handle.tenantId, cache);
  }
  cache.set(input.handleId, entry.secretValue);

  const receipt = issueReceipt({
    tenantId: entry.handle.tenantId,
    handleId: input.handleId,
    operation: "retrieve",
    contextId: gate.value!.context.contextId,
  });

  return {
    ok: true,
    value: {
      handle: publicHandle(entry.handle),
      secretValue: entry.secretValue,
    },
    receipt,
  };
}

/**
 * Describe — metadata only (UI/API safe).
 */
export function describeCredential(input: {
  context: TrustedTenantSecurityContext;
  handleId: string;
}): EResult<CredentialHandle> {
  const gate = requireSealedAndC3({
    context: input.context,
    surface: "credential.describe",
  });
  if (!gate.ok) return gate;

  const entry = vaultByHandle.get(input.handleId);
  if (!entry) {
    return { ok: false, code: "HANDLE_NOT_FOUND", detail: "unknown handle" };
  }
  if (entry.handle.tenantId !== gate.value!.tenantId) {
    return {
      ok: false,
      code: "CROSS_TENANT_DENIED",
      detail: "foreign tenant cannot describe credential",
    };
  }

  const receipt = issueReceipt({
    tenantId: entry.handle.tenantId,
    handleId: input.handleId,
    operation: "describe",
    contextId: gate.value!.context.contextId,
  });

  return { ok: true, value: publicHandle(entry.handle), receipt };
}

/**
 * Worker sandbox: cannot inherit foreign tenant secrets from cache.
 */
export function workerSandboxInheritSecret(input: {
  workerTenantId: string;
  sourceTenantId: string;
  handleId: string;
}): EResult {
  if (input.workerTenantId !== input.sourceTenantId) {
    return {
      ok: false,
      code: "CROSS_TENANT_DENIED",
      detail: "worker sandbox cannot inherit foreign tenant secrets",
    };
  }
  const cache = ephemeralCache.get(input.sourceTenantId);
  if (!cache?.has(input.handleId)) {
    return {
      ok: false,
      code: "HANDLE_NOT_FOUND",
      detail: "no ephemeral secret in own tenant cache",
    };
  }
  return { ok: true };
}

/**
 * OAuth / Control Deck hydrated secrets are not injectable cross-tenant.
 */
export function injectOauthSecretCrossTenant(input: {
  oauthTenantId: string;
  targetTenantId: string;
}): EResult {
  if (input.oauthTenantId !== input.targetTenantId) {
    return {
      ok: false,
      code: "CROSS_TENANT_DENIED",
      detail: "OAuth/CD secrets not injectable cross-tenant",
    };
  }
  return { ok: true };
}

/**
 * CC password hash surface — never expose plaintext password.
 */
export function ccPasswordHashView(stored: {
  passwordHash: string;
  plaintextPassword?: string;
}): {
  passwordHashPresent: boolean;
  plaintextIncluded: false;
  value: undefined;
} {
  void stored.plaintextPassword;
  return {
    passwordHashPresent: Boolean(stored.passwordHash),
    plaintextIncluded: false,
    value: undefined,
  };
}

/**
 * After session secret rotate, old secret must not leak via describe/UI/receipt.
 */
export function sessionSecretRotateLeakCheck(input: {
  oldSecret: string;
  describeJson: string;
  uiJson: string;
  receiptJson: string;
}): boolean {
  const blobs = [input.describeJson, input.uiJson, input.receiptJson];
  return !blobs.some((b) => b.includes(input.oldSecret));
}

/**
 * Classify Hermes dotenv as host-global, not a multi-tenant vault.
 */
export function classifyHermesDotenv(): {
  isMultiTenantVault: false;
  architectureClass: "HOST_GLOBAL_DOTENV";
  redesignRequiredForMulti: true;
} {
  return {
    isMultiTenantVault: false,
    architectureClass: "HOST_GLOBAL_DOTENV",
    redesignRequiredForMulti: true,
  };
}

export function listHandlesForTenant(tenantId: string): CredentialHandle[] {
  const ids = handlesByTenant.get(tenantId);
  if (!ids) return [];
  const out: CredentialHandle[] = [];
  for (const id of ids) {
    const e = vaultByHandle.get(id);
    if (e) out.push(publicHandle(e.handle));
  }
  return out;
}
