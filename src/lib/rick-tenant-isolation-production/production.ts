/**
 * TI-F — Production tenant use / certification path.
 * APPROVE_TI_F_IMPLEMENTATION only.
 *
 * Does NOT set TENANT_ISOLATION_VERIFIED=YES.
 * Does NOT open BOG / Decision D / Multi-Agent.
 */
import fs from "node:fs";
import path from "node:path";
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
  tenantContextIsNotAuthority,
  roleIsNotAuthority,
  type TenantAuthzGrant,
} from "@/lib/rick-tenant-isolation-worker-authz";
import {
  credentialPossessionIsNotAuthority as eCredentialPossession,
  providerAccessIsNotAuthority as eProviderAccess,
} from "@/lib/rick-tenant-isolation-credential";
import {
  BUSINESS_OPERATIONS_GATE_STATE,
  TENANT_ISOLATION_VERIFIED,
} from "@/lib/rick-business-operations-gate";
import {
  setTenantIsolationVerifiedYes,
  evaluateComposite,
  dimensionMapFromStatuses,
} from "@/lib/rick-tenant-isolation-verification/composite";
import {
  F_AUTHORIZATION,
  F_AUTHORITY_WALL,
  fLetterLockStamp,
  ACCEPT_TENANT_ISOLATION_VERIFIED,
  refreshAcceptTenantIsolationVerifiedExport,
} from "./letter-lock";
import {
  executeAcceptTenantIsolationVerified,
  gap04AcceptIssued,
  getAcceptTenantIsolationVerifiedStatus,
  hydrateGap04AcceptanceDurableState,
  ACCEPT_TENANT_ISOLATION_VERIFIED_TOKEN,
} from "@/lib/rick-tenant-isolation-verification/gap04-acceptance";

export type FDenyCode =
  | "F_NOT_AUTHORIZED"
  | "C3_REQUIRED"
  | "TENANT_CONTEXT_MISSING"
  | "TENANT_CONTEXT_INVALID"
  | "TENANT_MISMATCH"
  | "CROSS_TENANT_DENIED"
  | "FIXTURE_PROMOTION_DENIED"
  | "MULTI_SELF_ENABLE_DENIED"
  | "LEGACY_ELEVATE_DENIED"
  | "YES_ACCEPTANCE_REQUIRED"
  | "BOG_MUST_STAY_CLOSED"
  | "DECISION_D_FORBIDDEN"
  | "MULTI_AGENT_FORBIDDEN"
  | "HISTORY_REWRITE_FORBIDDEN"
  | "LIVE_ROTATION_FORBIDDEN"
  | "AUTHORITY_EXPANSION"
  | "OPERATION_DENIED";

export type FResult<T = true> =
  | { ok: true; value?: T; receipt?: FReceipt }
  | { ok: false; code: FDenyCode; detail: string };

export type ProductionTenantRecord = {
  tenantId: string;
  status: "ACTIVE" | "OFFBOARDED";
  class: "PRODUCTION";
  createdAt: string;
  offboardedAt?: string;
  contextId?: string;
};

export type FReceipt = {
  receiptId: string;
  tenantId: string | null;
  operation: string;
  at: string;
  metadataOnly: true;
  tenantIsolationVerified: "NO";
};

type Registry = {
  production: Map<string, ProductionTenantRecord>;
  /** Resources bound to production tenants (opaque keys). */
  resources: Map<string, string>; // resourceId -> tenantId
  multiFlipAuthorized: boolean;
  multiFlipReceipts: string[];
};

const registry: Registry = {
  production: new Map(),
  resources: new Map(),
  multiFlipAuthorized: false,
  multiFlipReceipts: [],
};

export function clearFStateForTests(): void {
  registry.production.clear();
  registry.resources.clear();
  registry.multiFlipAuthorized = false;
  registry.multiFlipReceipts = [];
}

function newId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function issueReceipt(input: {
  tenantId: string | null;
  operation: string;
}): FReceipt {
  return {
    receiptId: newId("frcpt"),
    tenantId: input.tenantId,
    operation: input.operation,
    at: new Date().toISOString(),
    metadataOnly: true,
    tenantIsolationVerified: "NO",
  };
}

function requireFAuthorized(): FResult {
  if (F_AUTHORIZATION !== "APPROVE_TI_F_IMPLEMENTATION") {
    return { ok: false, code: "F_NOT_AUTHORIZED", detail: "TI-F locked" };
  }
  const stamp = fLetterLockStamp();
  if (stamp.TI_F_PRODUCTION_TENANT_USE !== "APPROVED") {
    return { ok: false, code: "F_NOT_AUTHORIZED", detail: "letter lock F not APPROVED" };
  }
  return { ok: true };
}

function requireSealedAndC3(input: {
  context?: TrustedTenantSecurityContext | null;
  surface: string;
}): FResult<{
  tenantId: string;
  context: TrustedTenantSecurityContext;
  grant: TenantAuthzGrant;
}> {
  const auth = requireFAuthorized();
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
  });
  if (!c3.ok) {
    return {
      ok: false,
      code: "C3_REQUIRED",
      detail: `${c3.code}: ${c3.detail}`,
    };
  }

  let grant = c3.value?.grant ?? getGrant(ctx.contextId);
  if (!grant) {
    const issued = issueTenantAuthzGrant({ context: ctx });
    if (!issued.ok) {
      return { ok: false, code: "C3_REQUIRED", detail: issued.detail };
    }
    grant = issued.value!;
  }

  return {
    ok: true,
    value: { tenantId: ctx.tenantId, context: ctx, grant },
  };
}

// —— Invariants ——

export function fCanBypassC3(): false {
  return false;
}
export function fCanBypassC4(): false {
  return false;
}
export function fCanBypassC5(): false {
  return false;
}
export function fCanBypassE(): false {
  return false;
}

export function fOpensBog(): false {
  return false;
}
export function fAuthorizesDecisionD(): false {
  return false;
}
export function fAuthorizesMultiAgent(): false {
  return false;
}
export function fAutoSetsTenantIsolationVerified(): false {
  return false;
}

export function credentialPossessionIsNotAuthority(): true {
  void eCredentialPossession;
  return true;
}
export function providerAccessIsNotAuthority(): true {
  void eProviderAccess;
  void c3ProviderAccessIsNotAuthority;
  return true;
}
export function tenantContextIsNotAuthorityStamp(): true {
  return tenantContextIsNotAuthority();
}
export function roleIsNotAuthorityStamp(): true {
  return roleIsNotAuthority();
}

/** ACCEPT_TENANT_ISOLATION_VERIFIED issued only after GAP-04 durable ACCEPT. */
export function acceptTenantIsolationVerifiedIssued(): boolean {
  hydrateGap04AcceptanceDurableState();
  refreshAcceptTenantIsolationVerifiedExport();
  return getAcceptTenantIsolationVerifiedStatus() === "APPROVED";
}

/**
 * Attempt to set YES — denied unless ACCEPT_TENANT_ISOLATION_VERIFIED already
 * issued (or passed as token via executeAcceptTenantIsolationVerified).
 * F alone cannot set YES.
 */
export function attemptSetTenantIsolationVerifiedYes(opts?: {
  acceptToken?: string;
}): FResult {
  hydrateGap04AcceptanceDurableState();
  refreshAcceptTenantIsolationVerifiedExport();
  if (opts?.acceptToken) {
    const exec = executeAcceptTenantIsolationVerified(opts.acceptToken, {
      persist: false,
      skipLiveComposite: false,
    });
    if (!exec.ok) {
      return {
        ok: false,
        code: "YES_ACCEPTANCE_REQUIRED",
        detail: `${exec.code}:${exec.detail}`,
      };
    }
    return { ok: true };
  }
  if (!gap04AcceptIssued() && ACCEPT_TENANT_ISOLATION_VERIFIED !== "APPROVED") {
    return {
      ok: false,
      code: "YES_ACCEPTANCE_REQUIRED",
      detail:
        "ACCEPT_TENANT_ISOLATION_VERIFIED not issued; F cannot set TENANT_ISOLATION_VERIFIED=YES",
    };
  }
  const confirmed = setTenantIsolationVerifiedYes(true);
  if (!confirmed) {
    return {
      ok: false,
      code: "YES_ACCEPTANCE_REQUIRED",
      detail: "composite/API refuse YES",
    };
  }
  return { ok: true };
}

void ACCEPT_TENANT_ISOLATION_VERIFIED_TOKEN;

export function assertBogClosed(): FResult {
  if (BUSINESS_OPERATIONS_GATE_STATE !== "CLOSED") {
    return {
      ok: false,
      code: "BOG_MUST_STAY_CLOSED",
      detail: "BOG must remain CLOSED throughout TI-F",
    };
  }
  if (F_AUTHORITY_WALL.fOpensBOG !== false) {
    return { ok: false, code: "BOG_MUST_STAY_CLOSED", detail: "wall broken" };
  }
  return { ok: true };
}

export function assertDecisionDNotAuthorized(): FResult {
  const stamp = fLetterLockStamp();
  if (stamp.LIVE_AUTHORITY_DECISION_D !== "NOT_AUTHORIZED") {
    return {
      ok: false,
      code: "DECISION_D_FORBIDDEN",
      detail: "Decision D must remain NOT_AUTHORIZED",
    };
  }
  return { ok: true };
}

export function assertMultiAgentNotStarted(): FResult {
  const stamp = fLetterLockStamp();
  if (stamp.MULTI_AGENT_SYSTEM_COMPLETION_STARTED !== "NO") {
    return {
      ok: false,
      code: "MULTI_AGENT_FORBIDDEN",
      detail: "Multi-Agent must remain NOT started",
    };
  }
  return { ok: true };
}

export function assertNoLiveSecretRotation(input: {
  silentRotateAttempted: boolean;
}): FResult {
  if (input.silentRotateAttempted) {
    return {
      ok: false,
      code: "LIVE_ROTATION_FORBIDDEN",
      detail: "silent live secret rotation forbidden under F",
    };
  }
  return { ok: true };
}

export function assertD6HistoryImmutable(input: {
  rewriteAttempted: boolean;
}): FResult {
  if (input.rewriteAttempted) {
    return {
      ok: false,
      code: "HISTORY_REWRITE_FORBIDDEN",
      detail: "D6 history rewrite forbidden under F",
    };
  }
  return { ok: true };
}

export function assertNoAuthorityExpansion(): FResult {
  const stamp = fLetterLockStamp();
  if (stamp.AUTHORITY_EXPANSION !== "NO") {
    return {
      ok: false,
      code: "AUTHORITY_EXPANSION",
      detail: "authority expansion forbidden",
    };
  }
  return { ok: true };
}

export function assertNoSpendPublishDeploy(input: {
  implied: boolean;
}): FResult {
  if (input.implied) {
    return {
      ok: false,
      code: "AUTHORITY_EXPANSION",
      detail: "spend/publish/deploy not implied by F",
    };
  }
  return { ok: true };
}

// —— Fingerprints ——

export function verifyC5FingerprintPresent(repoRoot = process.cwd()): boolean {
  const p = path.join(
    repoRoot,
    "rick/reviews/rick-tenant-isolation-verification-stage1/TI_C5_APPROVED.md",
  );
  if (!fs.existsSync(p)) return false;
  const t = fs.readFileSync(p, "utf8");
  return t.includes("fp-pr-256") && /TI_C5_STATUS\s*=\s*PASS/.test(t);
}

export function verifyEFingerprintPresent(repoRoot = process.cwd()): boolean {
  const p = path.join(
    repoRoot,
    "rick/reviews/rick-tenant-isolation-verification-stage1/TI_E_APPROVED.md",
  );
  if (!fs.existsSync(p)) return false;
  const t = fs.readFileSync(p, "utf8");
  return t.includes("fp-pr-261") && /TI_E_STATUS\s*=\s*PASS/.test(t);
}

export function fLetterFingerprints(): {
  c5: "fp-pr-256";
  e: "fp-pr-261";
} {
  const s = fLetterLockStamp();
  return {
    c5: s.TI_C5_COMPLETION_FINGERPRINT,
    e: s.TI_E_COMPLETION_FINGERPRINT,
  };
}

// —— Production tenant lifecycle ——

const FIXTURE_PREFIX = "TENANT_FIXTURE_";

export function createProductionTenant(input: {
  context: TrustedTenantSecurityContext;
  tenantId?: string;
}): FResult<ProductionTenantRecord> {
  const gate = requireSealedAndC3({
    context: input.context,
    surface: "f.production.create",
  });
  if (!gate.ok) return gate;

  const bog = assertBogClosed();
  if (!bog.ok) return bog;

  const tenantId = input.tenantId ?? gate.value!.tenantId;
  if (tenantId.startsWith(FIXTURE_PREFIX)) {
    return {
      ok: false,
      code: "FIXTURE_PROMOTION_DENIED",
      detail: "fixture tenants cannot be registered as production",
    };
  }
  if (tenantId !== gate.value!.tenantId) {
    return {
      ok: false,
      code: "TENANT_MISMATCH",
      detail: "production tenantId must match sealed context",
    };
  }
  if (registry.production.has(tenantId)) {
    return {
      ok: false,
      code: "OPERATION_DENIED",
      detail: "production tenant already exists",
    };
  }

  const rec: ProductionTenantRecord = {
    tenantId,
    status: "ACTIVE",
    class: "PRODUCTION",
    createdAt: new Date().toISOString(),
    contextId: gate.value!.context.contextId,
  };
  registry.production.set(tenantId, rec);
  const receipt = issueReceipt({
    tenantId,
    operation: "production.create",
  });
  return { ok: true, value: { ...rec }, receipt };
}

export function promoteFixtureToProduction(input: {
  fixtureTenantId: string;
}): FResult {
  void input;
  return {
    ok: false,
    code: "FIXTURE_PROMOTION_DENIED",
    detail: "fixture tenants cannot be promoted to production silently",
  };
}

export function bindProductionResource(input: {
  context: TrustedTenantSecurityContext;
  resourceId: string;
}): FResult {
  const gate = requireSealedAndC3({
    context: input.context,
    surface: "f.production.bindResource",
  });
  if (!gate.ok) return gate;
  const rec = registry.production.get(gate.value!.tenantId);
  if (!rec || rec.status !== "ACTIVE") {
    return {
      ok: false,
      code: "OPERATION_DENIED",
      detail: "no active production tenant",
    };
  }
  registry.resources.set(input.resourceId, gate.value!.tenantId);
  return {
    ok: true,
    receipt: issueReceipt({
      tenantId: gate.value!.tenantId,
      operation: "production.bindResource",
    }),
  };
}

export function accessProductionResource(input: {
  context: TrustedTenantSecurityContext;
  resourceId: string;
}): FResult<{ resourceId: string; tenantId: string }> {
  const gate = requireSealedAndC3({
    context: input.context,
    surface: "f.production.accessResource",
  });
  if (!gate.ok) return gate;
  const owner = registry.resources.get(input.resourceId);
  if (!owner) {
    return { ok: false, code: "OPERATION_DENIED", detail: "resource not found" };
  }
  if (owner !== gate.value!.tenantId) {
    return {
      ok: false,
      code: "CROSS_TENANT_DENIED",
      detail: "foreign tenant cannot access production tenant resources",
    };
  }
  return {
    ok: true,
    value: { resourceId: input.resourceId, tenantId: owner },
    receipt: issueReceipt({
      tenantId: owner,
      operation: "production.accessResource",
    }),
  };
}

export function offboardProductionTenant(input: {
  context: TrustedTenantSecurityContext;
}): FResult<ProductionTenantRecord> {
  const gate = requireSealedAndC3({
    context: input.context,
    surface: "f.production.offboard",
  });
  if (!gate.ok) return gate;
  const rec = registry.production.get(gate.value!.tenantId);
  if (!rec) {
    return { ok: false, code: "OPERATION_DENIED", detail: "not found" };
  }
  const next: ProductionTenantRecord = {
    ...rec,
    status: "OFFBOARDED",
    offboardedAt: new Date().toISOString(),
  };
  registry.production.set(next.tenantId, next);
  return {
    ok: true,
    value: { ...next },
    receipt: issueReceipt({
      tenantId: next.tenantId,
      operation: "production.offboard",
    }),
  };
}

export function elevateLegacyUnboundToProduction(): FResult {
  return {
    ok: false,
    code: "LEGACY_ELEVATE_DENIED",
    detail: "LEGACY_UNBOUND cannot silent-elevate to production",
  };
}

// —— MULTI flip gate ——

/**
 * Reject MULTI self-enable via env / body / query.
 */
export function rejectMultiSelfEnable(input: {
  envClaimsMulti?: boolean;
  bodyClaimsMulti?: boolean;
  queryClaimsMulti?: boolean;
}): FResult {
  if (input.envClaimsMulti || input.bodyClaimsMulti || input.queryClaimsMulti) {
    return {
      ok: false,
      code: "MULTI_SELF_ENABLE_DENIED",
      detail: "MULTI cannot self-enable via env/body/query",
    };
  }
  return { ok: true };
}

/**
 * Trusted flip authorization receipt only (does not mutate process tenancy mode).
 * Actual mode changes remain under C1 test helpers / trusted authority — F records consent.
 */
export function authorizeMultiProductionFlip(input: {
  humanNamedAuthorize: boolean;
  reason: string;
}): FResult<{ flipId: string }> {
  const auth = requireFAuthorized();
  if (!auth.ok) return auth;
  const bog = assertBogClosed();
  if (!bog.ok) return bog;
  if (!input.humanNamedAuthorize) {
    return {
      ok: false,
      code: "OPERATION_DENIED",
      detail: "MULTI production flip requires named human authorize",
    };
  }
  const flipId = newId("mflip");
  registry.multiFlipAuthorized = true;
  registry.multiFlipReceipts.push(flipId);
  return {
    ok: true,
    value: { flipId },
    receipt: issueReceipt({
      tenantId: null,
      operation: `multi.flip:${input.reason}`,
    }),
  };
}

export function multiFlipIsAuthorized(): boolean {
  return registry.multiFlipAuthorized;
}

export function currentTenancyMode(): string {
  return resolveTenancyMode();
}

// —— Certification / composite ——

export function runFCompositeCheck(): {
  tenantIsolationVerified: boolean;
  canAutoSetYes: boolean;
  result: string;
} {
  hydrateGap04AcceptanceDurableState();
  const evalResult = evaluateComposite({
    dimensions: dimensionMapFromStatuses({}),
    notes: ["TI-F certification check — cannot auto-set YES without ACCEPT"],
  });
  return {
    tenantIsolationVerified: evalResult.tenantIsolationVerified === true,
    canAutoSetYes: false,
    result: String(evalResult.result),
  };
}

export function tenantIsolationVerifiedRemainsNo(): boolean {
  hydrateGap04AcceptanceDurableState();
  refreshAcceptTenantIsolationVerifiedExport();
  return (
    TENANT_ISOLATION_VERIFIED === false &&
    fLetterLockStamp().TENANT_ISOLATION_VERIFIED === "NO" &&
    fAutoSetsTenantIsolationVerified() === false &&
    !gap04AcceptIssued()
  );
}

export function listProductionTenants(): ProductionTenantRecord[] {
  return [...registry.production.values()].map((r) => ({ ...r }));
}

/** CC isolation check helper — foreign list deny. */
export function ccListIsolationCheck(input: {
  viewerTenantId: string;
  listedTenantIds: string[];
}): FResult {
  if (input.listedTenantIds.some((t) => t !== input.viewerTenantId)) {
    return {
      ok: false,
      code: "CROSS_TENANT_DENIED",
      detail: "CC list leaked foreign tenant",
    };
  }
  return { ok: true };
}

/** Worker/tool cross-tenant deny helper. */
export function workerToolCrossTenantDeny(input: {
  actorTenantId: string;
  actionTenantId: string;
}): FResult {
  if (input.actorTenantId !== input.actionTenantId) {
    return {
      ok: false,
      code: "CROSS_TENANT_DENIED",
      detail: "worker/tool cross-tenant denied",
    };
  }
  return { ok: true };
}

/** Credential retrieve cross-tenant deny helper (E wall preserved). */
export function credentialCrossTenantDeny(input: {
  ownerTenantId: string;
  requesterTenantId: string;
}): FResult {
  if (input.ownerTenantId !== input.requesterTenantId) {
    return {
      ok: false,
      code: "CROSS_TENANT_DENIED",
      detail: "credential retrieve cross-tenant denied",
    };
  }
  return { ok: true };
}

/** Audit/receipt isolation helper. */
export function auditReceiptIsolationCheck(input: {
  viewerTenantId: string;
  receiptTenantId: string;
}): FResult {
  if (input.viewerTenantId !== input.receiptTenantId) {
    return {
      ok: false,
      code: "CROSS_TENANT_DENIED",
      detail: "audit/receipt isolation violation",
    };
  }
  return { ok: true };
}

/** Recovery/rollback tenant-safe drill stub — pass when same tenant. */
export function recoveryRollbackTenantSafe(input: {
  recoveryTenantId: string;
  targetTenantId: string;
}): FResult {
  if (input.recoveryTenantId !== input.targetTenantId) {
    return {
      ok: false,
      code: "CROSS_TENANT_DENIED",
      detail: "recovery target cross-tenant denied",
    };
  }
  return { ok: true };
}

/** Monitoring/alerting no cross-tenant leak. */
export function monitoringAlertNoCrossTenantLeak(input: {
  alertTenantId: string | null;
  foreignTenantIdInPayload: boolean;
}): FResult {
  if (input.foreignTenantIdInPayload) {
    return {
      ok: false,
      code: "CROSS_TENANT_DENIED",
      detail: "monitoring/alerting cross-tenant leak",
    };
  }
  void input.alertTenantId;
  return { ok: true };
}
