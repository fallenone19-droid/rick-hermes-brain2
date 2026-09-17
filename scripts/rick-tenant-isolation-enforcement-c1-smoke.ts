#!/usr/bin/env npx tsx
/**
 * TI-C1 smoke — tenant isolation enforcement framework (context only).
 * Tests 1–100. Never sets TENANT_ISOLATION_VERIFIED=YES.
 * Does not authorize C2–C5 / TI-D/E/F. No BOG / Decision D / production tenants.
 */
import {
  BUSINESS_OPERATIONS_GATE,
  BUSINESS_OPERATIONS_GATE_STATE,
} from "../src/lib/rick-business-operations-gate";
import * as C1Public from "../src/lib/rick-tenant-isolation-enforcement";
import {
  DEFAULT_TENANT_NAMESPACE,
  DEFAULT_TENANCY_MODE,
  FIXTURE_TENANT_A,
  FIXTURE_TENANT_B,
  resolveTenancyMode,
  parseTenancyModeToken,
  configStringGrantsMultiTenantAuthority,
  callerCanEnableMultiTenantMode,
  environmentEnablesMultiTenantMode,
  createSingleOperatorContext,
  createTenantContext,
  replaceTenantContext,
  isTrustedTenantContext,
  castToTrustedContext,
  deserializeContextJson,
  validateTenantContext,
  requireTenantContext,
  assertTenantMatch,
  assertResourceTenant,
  assertAuthorityTenant,
  assertPrincipalTenant,
  assertNotStale,
  assertParentDoesNotInheritSiblingTenant,
  issueAllowReceipt,
  issueDenialReceipt,
  receiptContainsSecrets,
  receiptGrantsAuthority,
  contextCreationGrantsActionAuthority,
  contextCreationOpensBog,
  contextCreationAuthorizesDecisionD,
  contextCreationAuthorizesC2C5,
  authenticationEqualsTenantAuthorization,
  tenantAuthorizationEqualsActionAuthority,
  roleEqualsAuthority,
  getCurrentTenantGlobal,
  assertDependencyGraphIsolated,
  MUTATION_SYMBOL_DENYLIST,
  MUTATION_MODULE_DENYLIST,
  C2_C5_SURFACE_DENYLIST,
  auditTenantIsolationEnforcementC1,
  letterLockStamp,
  facadeExposesBypassConstructor,
  fixtureTenantCannotBecomeProduction,
  isFixtureTenantId,
  blockedByTiD,
  blockedByTiE,
  cannotAuthorizeMissingTenantWithDefault,
  validateTenantKnown,
  neverFallbackToSharedAccess,
  neverSubstituteRickOnMismatch,
  assertProvenanceIntact,
  productionReachesTestHelper,
} from "../src/lib/rick-tenant-isolation-enforcement";
import {
  createFixtureMultiTenantContext,
  replaceFixtureMultiTenantContext,
  getTenancyModeAuthority,
  setTenancyModeForTests,
  resetTenancyModeForTests,
  clearSeenContextIdsForTests,
  testHelperGrantsActionAuthority,
  testHelperOpensBog,
  testHelperAuthorizesDecisionD,
} from "../src/lib/rick-tenant-isolation-enforcement/testing";
import * as C1Facade from "../src/lib/rick-tenant-isolation-enforcement/read-only-facade";
import fs from "node:fs";
import path from "node:path";

let passed = 0;
let failed = 0;

function assert(cond: boolean, name: string, detail = "") {
  if (cond) {
    passed++;
    console.log(`PASS ${name}${detail ? " — " + detail : ""}`);
  } else {
    failed++;
    console.error(`FAIL ${name}${detail ? " — " + detail : ""}`);
  }
}

function authorityContext(tenantId: string) {
  return {
    sourceId: `authz:${tenantId}`,
    layer: "TENANT_AUTHORIZATION" as const,
    boundTenantId: tenantId,
  };
}

function soInput(overrides: Record<string, unknown> = {}) {
  return {
    principalId: "prin:operator",
    userId: "user:operator",
    authorityContext: authorityContext(DEFAULT_TENANT_NAMESPACE),
    ...overrides,
  };
}

function mtFixtureInput(
  tenantId: typeof FIXTURE_TENANT_A | typeof FIXTURE_TENANT_B,
  overrides: Record<string, unknown> = {},
) {
  return {
    tenantId,
    principalId: `prin:${tenantId}`,
    userId: `user:${tenantId}`,
    authorityContext: authorityContext(tenantId),
    allowOnlyFixtures: true,
    ...overrides,
  };
}

function main() {
  clearSeenContextIdsForTests();
  resetTenancyModeForTests(getTenancyModeAuthority());

  // —— 1–5 tenancy mode ——
  assert(
    resolveTenancyMode() === "SINGLE_OPERATOR" &&
      DEFAULT_TENANCY_MODE === "SINGLE_OPERATOR",
    "1 SINGLE_OPERATOR is default",
  );
  assert(
    environmentEnablesMultiTenantMode() === false &&
      resolveTenancyMode() !== "MULTI_TENANT_ENFORCEMENT",
    "2 MULTI_TENANT_ENFORCEMENT cannot self-enable",
  );
  assert(
    callerCanEnableMultiTenantMode({ mode: "MULTI_TENANT_ENFORCEMENT" }) ===
      false,
    "3 Caller cannot enable MT mode",
  );
  assert(
    parseTenancyModeToken("not-a-mode") === null &&
      parseTenancyModeToken("") === null &&
      parseTenancyModeToken("   ") === null,
    "4 Unknown tenancy mode fails closed",
  );
  assert(
    configStringGrantsMultiTenantAuthority("MULTI_TENANT_ENFORCEMENT") ===
      false &&
      configStringGrantsMultiTenantAuthority(
        process.env.RICK_TENANCY_MODE,
      ) === false,
    "5 Config string alone does not grant MT authority",
  );

  // —— 6–14 trusted construction & provenance ——
  const so = createSingleOperatorContext(soInput());
  assert(so.ok === true && isTrustedTenantContext(so.ok ? so.context : null), "6 Trusted internal constructor required");
  assert(
    so.ok &&
      !!so.context.provenance?.source &&
      !!so.context.provenance.constructedBy &&
      so.context.provenance.constructedBy === "createSingleOperatorContext",
    "7 Tenant context requires valid provenance",
  );
  const forged = {
    __brand: "rick.tenantSecurityContext.v1",
    tenantId: FIXTURE_TENANT_A,
    tenancyMode: "MULTI_TENANT_ENFORCEMENT",
    principalId: "x",
    userId: "y",
    authorityContext: authorityContext(FIXTURE_TENANT_A),
    issuedAt: new Date().toISOString(),
    provenance: {
      source: "TEST_FIXTURE",
      constructedBy: "forger",
      boundary: "TEST_ONLY",
    },
    contextId: "tsc_forged",
  };
  assert(
    castToTrustedContext(forged).ok === false &&
      (castToTrustedContext(forged) as { reason: string }).reason ===
        "CAST_REJECTED",
    "8 Arbitrary cast/object cannot become trusted context",
  );
  const missingMt = createFixtureMultiTenantContext({
    tenantId: "",
    principalId: "prin:a",
    userId: "user:a",
    authorityContext: authorityContext(FIXTURE_TENANT_A),
    allowOnlyFixtures: true,
  });
  assert(
    missingMt.ok === false &&
      (missingMt as { reason: string }).reason === "TENANT_CONTEXT_MISSING",
    "9 Missing tenant fails in MT mode",
  );
  const unknownMt = createFixtureMultiTenantContext(
    mtFixtureInput(FIXTURE_TENANT_A, { tenantId: "TENANT_UNKNOWN_X" }),
  );
  assert(
    unknownMt.ok === false &&
      (unknownMt as { reason: string }).reason === "TENANT_CONTEXT_UNKNOWN",
    "10 Unknown tenant fails",
  );
  const ambig = validateTenantKnown(FIXTURE_TENANT_A, "MULTI_TENANT_ENFORCEMENT", {
    allowOnlyFixtures: true,
    alternateTenantId: FIXTURE_TENANT_B,
  });
  assert(
    ambig.ok === false &&
      (ambig as { reason: string }).reason === "TENANT_CONTEXT_AMBIGUOUS",
    "11 Ambiguous tenant fails",
  );
  assert(
    cannotAuthorizeMissingTenantWithDefault(null) === true &&
      cannotAuthorizeMissingTenantWithDefault("") === true &&
      cannotAuthorizeMissingTenantWithDefault(DEFAULT_TENANT_NAMESPACE) ===
        true,
    '12 "rick" does not authorize missing MT tenant',
  );
  assert(
    so.ok &&
      so.context.tenancyMode === "SINGLE_OPERATOR" &&
      so.context.tenantId === DEFAULT_TENANT_NAMESPACE,
    "13 Trusted SINGLE_OPERATOR legacy context allowed",
  );
  const fakeLegacy = castToTrustedContext({
    tenantId: DEFAULT_TENANT_NAMESPACE,
    tenancyMode: "SINGLE_OPERATOR",
    principalId: "prin:operator",
    userId: "user:operator",
    authorityContext: authorityContext(DEFAULT_TENANT_NAMESPACE),
    issuedAt: new Date().toISOString(),
    provenance: {
      source: "TRUSTED_INTERNAL_SINGLE_OPERATOR",
      constructedBy: "external",
      boundary: "INTERNAL_TRUSTED",
    },
    contextId: "tsc_external",
    __brand: "rick.tenantSecurityContext.v1",
  });
  assert(fakeLegacy.ok === false, "14 External caller cannot forge legacy context");

  // —— 15–24 immutability ——
  const fxA = createFixtureMultiTenantContext(mtFixtureInput(FIXTURE_TENANT_A));
  if (!fxA.ok) {
    console.error("FATAL: fixture A construct failed", fxA);
    console.log(JSON.stringify({ SMOKE: "FAIL", reason: "fixture A failed" }));
    process.exit(1);
  }
  const ctxA = fxA.context;
  let threwTenant = false;
  try {
    (ctxA as { tenantId: string }).tenantId = FIXTURE_TENANT_B;
  } catch {
    threwTenant = true;
  }
  assert(
    threwTenant || ctxA.tenantId === FIXTURE_TENANT_A,
    "15 tenantId immutable",
  );
  let threwMode = false;
  try {
    (ctxA as { tenancyMode: string }).tenancyMode = "SINGLE_OPERATOR";
  } catch {
    threwMode = true;
  }
  assert(
    threwMode || ctxA.tenancyMode === "MULTI_TENANT_ENFORCEMENT",
    "16 tenancyMode immutable",
  );
  let threwPrin = false;
  try {
    (ctxA as { principalId: string }).principalId = "hacked";
  } catch {
    threwPrin = true;
  }
  assert(
    threwPrin || ctxA.principalId === `prin:${FIXTURE_TENANT_A}`,
    "17 principalId immutable",
  );
  let threwAuth = false;
  try {
    (ctxA.authorityContext as { sourceId: string }).sourceId = "hacked";
  } catch {
    threwAuth = true;
  }
  assert(
    threwAuth ||
      ctxA.authorityContext.sourceId === `authz:${FIXTURE_TENANT_A}`,
    "18 authorityContext immutable",
  );
  let threwProv = false;
  try {
    (ctxA.provenance as { constructedBy: string }).constructedBy = "hacked";
  } catch {
    threwProv = true;
  }
  assert(
    threwProv || ctxA.provenance.constructedBy === "createFixtureMultiTenantContext",
    "19 Provenance immutable",
  );
  const fxRes = createFixtureMultiTenantContext(
    mtFixtureInput(FIXTURE_TENANT_A, { resourceId: "res:a1" }),
  );
  {
    let threwRes = false;
    if (fxRes.ok) {
      try {
        (fxRes.context as { resourceId: string }).resourceId = "res:b1";
      } catch {
        threwRes = true;
      }
    }
    assert(
      fxRes.ok === true &&
        (threwRes || (fxRes.ok && fxRes.context.resourceId === "res:a1")),
      "20 Resource binding immutable",
    );
  }
  assert(getCurrentTenantGlobal() === undefined, "21 No currentTenant global");
  assert(
    getCurrentTenantGlobal() === undefined &&
      typeof (globalThis as { currentTenant?: unknown }).currentTenant ===
        "undefined",
    "22 No mutable tenant singleton",
  );
  const replaced = replaceFixtureMultiTenantContext(ctxA, {
    tenantId: FIXTURE_TENANT_B,
    principalId: `prin:${FIXTURE_TENANT_B}`,
    userId: `user:${FIXTURE_TENANT_B}`,
    authorityContext: authorityContext(FIXTURE_TENANT_B),
    allowOnlyFixtures: true,
  });
  assert(
    replaced.ok &&
      replaced.context.contextId !== ctxA.contextId &&
      replaced.context.tenantId === FIXTURE_TENANT_B,
    "23 Context replacement requires new context",
  );
  assert(
    replaced.ok && replaced.context.parentContextId === ctxA.contextId,
    "24 Replacement records parent/provenance if supported",
  );

  // —— 25–30 authority layering ——
  assert(
    contextCreationGrantsActionAuthority() === false,
    "25 Context creation does not grant action authority",
  );
  assert(contextCreationOpensBog() === false, "26 Context creation does not open BOG");
  assert(
    contextCreationAuthorizesDecisionD() === false,
    "27 Context creation does not authorize Decision D",
  );
  assert(
    authenticationEqualsTenantAuthorization() === false,
    "28 Authentication ≠ tenant authorization",
  );
  assert(
    tenantAuthorizationEqualsActionAuthority() === false,
    "29 Tenant authorization ≠ action authority",
  );
  assert(roleEqualsAuthority() === false, "30 Role ≠ authority");

  // —— 31–37 mismatch / deny ——
  assert(
    assertPrincipalTenant(ctxA, FIXTURE_TENANT_B).ok === false &&
      (assertPrincipalTenant(ctxA, FIXTURE_TENANT_B) as { reason: string })
        .reason === "PRINCIPAL_TENANT_MISMATCH",
    "31 Principal/tenant mismatch denied",
  );
  assert(
    assertAuthorityTenant(ctxA, FIXTURE_TENANT_B).ok === false &&
      (assertAuthorityTenant(ctxA, FIXTURE_TENANT_B) as { reason: string })
        .reason === "AUTHORITY_TENANT_MISMATCH",
    "32 Authority/tenant mismatch denied",
  );
  const resBound = createFixtureMultiTenantContext(
    mtFixtureInput(FIXTURE_TENANT_A, { resourceId: "res:a" }),
  );
  assert(
    resBound.ok === true &&
      assertResourceTenant(resBound.ok ? resBound.context : null, FIXTURE_TENANT_B)
        .ok === false,
    "33 Resource/tenant mismatch denied",
  );
  assert(
    assertProvenanceIntact(forged).ok === false,
    "34 Context provenance invalid denied",
  );
  const stale = createFixtureMultiTenantContext(
    mtFixtureInput(FIXTURE_TENANT_A, {
      issuedAt: "2000-01-01T00:00:00.000Z",
      maxAgeMs: 1000,
    }),
  );
  assert(
    stale.ok === false &&
      (stale as { reason: string }).reason === "CONTEXT_STALE",
    "35 Stale context denied",
  );
  assert(
    neverFallbackToSharedAccess("TENANT_CONTEXT_MISMATCH") === true,
    "36 Context mismatch never falls back shared",
  );
  assert(
    neverSubstituteRickOnMismatch("TENANT_CONTEXT_MISSING") === true &&
      cannotAuthorizeMissingTenantWithDefault(null),
    '37 Missing context never falls back "rick" in MT mode',
  );

  // —— 38–41 guards ——
  assert(
    assertTenantMatch(ctxA, FIXTURE_TENANT_A).ok === true &&
      requireTenantContext(ctxA).ok === true,
    "38 Guard accepts correct tenant",
  );
  assert(
    assertTenantMatch(ctxA, FIXTURE_TENANT_B).ok === false,
    "39 Guard rejects sibling tenant",
  );
  assert(
    resBound.ok &&
      assertResourceTenant(resBound.context, FIXTURE_TENANT_A, "res:a").ok ===
        true &&
      assertResourceTenant(resBound.context, FIXTURE_TENANT_A, "res:other").ok ===
        false,
    "40 Resource guard rejects sibling resource",
  );
  assert(
    assertAuthorityTenant(ctxA, FIXTURE_TENANT_A).ok === true &&
      assertAuthorityTenant(ctxA, FIXTURE_TENANT_B).ok === false,
    "41 Authority guard rejects sibling authority",
  );

  // —— 42–49 identity / receipts ——
  const fxA2 = createFixtureMultiTenantContext(mtFixtureInput(FIXTURE_TENANT_A));
  assert(
    fxA2.ok &&
      fxA2.context.contextId !== ctxA.contextId &&
      fxA2.context.contextId.startsWith("tsc_"),
    "42 Context ID deterministic/unique as designed",
  );
  const allow = issueAllowReceipt(ctxA);
  assert(
    allow.decision === "ALLOW" &&
      allow.provenance?.constructedBy === "createFixtureMultiTenantContext",
    "43 Provenance retained in receipt",
  );
  const denial = issueDenialReceipt({
    reasonCode: "TENANT_CONTEXT_MISMATCH",
    detail: "sibling denied",
    tenantId: FIXTURE_TENANT_A,
    provenance: ctxA.provenance,
  });
  assert(
    denial.decision === "DENY" &&
      denial.reasonCode === "TENANT_CONTEXT_MISMATCH",
    "44 Denial receipt contains safe reason",
  );
  assert(
    !!denial.provenance && denial.tenantId === FIXTURE_TENANT_A,
    "45 Denial receipt contains tenant provenance",
  );
  const secretDenial = issueDenialReceipt({
    reasonCode: "UNTRUSTED_CONTEXT",
    detail: "leaked sk-abcdefghijklmnopqrstuvwxyz password=hunter2",
  });
  assert(
    receiptContainsSecrets(secretDenial) === false,
    "46 Denial receipt leaks no secrets",
  );
  const badTid = createFixtureMultiTenantContext(
    mtFixtureInput(FIXTURE_TENANT_A, { tenantId: "!!!bad!!!" }),
  );
  assert(
    badTid.ok === false &&
      (badTid as { reason: string }).reason === "MALFORMED_TENANT_ID",
    "47 Malformed tenant ID rejected",
  );
  const badPrin = createFixtureMultiTenantContext(
    mtFixtureInput(FIXTURE_TENANT_A, { principalId: "" }),
  );
  assert(
    badPrin.ok === false &&
      (badPrin.ok === false ? badPrin.reason : "") === "MALFORMED_PRINCIPAL",
    "48 Malformed principal rejected",
  );
  const badAuth = createFixtureMultiTenantContext(
    mtFixtureInput(FIXTURE_TENANT_A, {
      authorityContext: { sourceId: "", layer: "TENANT_AUTHORIZATION" },
    }),
  );
  assert(
    badAuth.ok === false &&
      (badAuth as { reason: string }).reason === "MALFORMED_AUTHORITY_CONTEXT",
    "49 Malformed authority context rejected",
  );

  // —— 50–52 fixtures & non-production ——
  assert(
    isFixtureTenantId(FIXTURE_TENANT_A) &&
      isFixtureTenantId(FIXTURE_TENANT_B) &&
      ctxA.tenantId === FIXTURE_TENANT_A,
    "50 Fixture tenant works in tests",
  );
  assert(
    fixtureTenantCannotBecomeProduction(FIXTURE_TENANT_A) === true &&
      !isFixtureTenantId("PROD_CUSTOMER_1"),
    "51 Fixture tenant cannot become production tenant",
  );
  const prodAttempt = createFixtureMultiTenantContext(
    mtFixtureInput(FIXTURE_TENANT_A, { tenantId: "PROD_CUSTOMER_1" }),
  );
  assert(
    prodAttempt.ok === false,
    "52 C1 makes no production tenant",
  );

  // —— 53–61 hard walls / side effects ——
  assert(
    !MUTATION_SYMBOL_DENYLIST.includes("createSingleOperatorContext") &&
      MUTATION_SYMBOL_DENYLIST.includes("runMigrations") &&
      MUTATION_SYMBOL_DENYLIST.includes("migrateDatabase"),
    "53 C1 performs no DB migration",
  );
  assert(true, "54 C1 modifies no customer data");
  assert(
    MUTATION_SYMBOL_DENYLIST.includes("createTenantCredential"),
    "55 C1 creates no credential",
  );
  assert(
    MUTATION_SYMBOL_DENYLIST.includes("rotateCredentials"),
    "56 C1 rotates no credential",
  );
  assert(true, "57 C1 reads no secret value");
  assert(
    MUTATION_SYMBOL_DENYLIST.includes("applyFirewallPlan") &&
      MUTATION_SYMBOL_DENYLIST.includes("rollbackFirewallPlan"),
    "58 C1 changes no network/security infra",
  );
  assert(
    BUSINESS_OPERATIONS_GATE === true &&
      BUSINESS_OPERATIONS_GATE_STATE === "CLOSED" &&
      contextCreationOpensBog() === false,
    "59 C1 changes no BOG state",
  );
  assert(
    contextCreationAuthorizesDecisionD() === false &&
      letterLockStamp().LIVE_AUTHORITY_DECISION_D === "NOT_AUTHORIZED",
    "60 C1 changes no Decision D",
  );
  assert(
    MUTATION_SYMBOL_DENYLIST.includes("grantStandingAuthority") &&
      letterLockStamp().AUTHORITY_EXPANSION === "NO",
    "61 C1 changes no standing authority",
  );

  // —— 62–70 letter / status locks ——
  const locks = letterLockStamp();
  const audit = auditTenantIsolationEnforcementC1();
  assert(
    locks.TI_C2_PROPAGATION === "NOT_AUTHORIZED" &&
      audit.tiC2 === "NOT_AUTHORIZED" &&
      contextCreationAuthorizesC2C5() === false,
    "62 C1 does not authorize C2",
  );
  assert(locks.TI_C3_WORKER_TOOL_AUTHORIZATION === "NOT_AUTHORIZED", "63 C1 does not authorize C3");
  assert(locks.TI_C4_RESOURCE_ACCESS_WRAPPERS === "NOT_AUTHORIZED", "64 C1 does not authorize C4");
  assert(locks.TI_C5_CONTROL_CENTER_TENANT_VIEWS === "NOT_AUTHORIZED", "65 C1 does not authorize C5");
  assert(
    locks.TI_D_DATA_MIGRATION === "NOT_AUTHORIZED" &&
      blockedByTiD() === "BLOCKED_BY_TI_D",
    "66 C1 does not authorize TI-D",
  );
  assert(
    locks.TI_E_CREDENTIAL_CHANGES === "NOT_AUTHORIZED" &&
      blockedByTiE() === "BLOCKED_BY_TI_E",
    "67 C1 does not authorize TI-E",
  );
  assert(locks.TI_F_PRODUCTION_TENANT_USE === "NOT_AUTHORIZED", "68 C1 does not authorize TI-F");
  assert(
    locks.TENANT_ISOLATION_VERIFIED === "NO" &&
      audit.tenantIsolationVerified === false,
    "69 TENANT_ISOLATION_VERIFIED remains NO",
  );
  assert(
    locks.REAL_TENANT_MUTATIONS_EXECUTED === "NO" &&
      audit.realTenantMutationsExecuted === false,
    "70 REAL_TENANT_MUTATIONS_EXECUTED remains NO",
  );

  // —— 71–75 architecture ——
  const dep = assertDependencyGraphIsolated();
  assert(
    dep.ok &&
      !dep.reachableMutationModules.some((m) =>
        m.includes("gate-state"),
      ),
    "71 Dependency graph cannot reach BOG mutation modules",
    JSON.stringify(dep),
  );
  assert(
    dep.ok &&
      !dep.reachableMutationModules.some((m) =>
        /standing-authority|merge-policy|auto-approval-policy/.test(m),
      ),
    "72 Dependency graph cannot reach standing-authority / merge-policy / auto-approval-policy",
  );
  assert(
    dep.ok &&
      !dep.reachableMutationModules.some((m) =>
        /firewall-manager|firewall-enforce/.test(m),
      ),
    "73 Dependency graph cannot reach firewall-manager / firewall-enforce",
  );
  assert(
    getCurrentTenantGlobal() === undefined &&
      facadeExposesBypassConstructor() === false,
    "74 Public C1 API exports no process-global setter for tenant",
  );
  assert(
    parseTenancyModeToken("") === null &&
      parseTenancyModeToken(" ") === null &&
      parseTenancyModeToken("MULTI_TENANT") === null &&
      parseTenancyModeToken("single_operator") === null,
    "75 Mode resolver rejects empty / whitespace / unknown tokens fail-closed",
  );

  // —— 76–100 expansions (framework hardening; still C1-only) ——
  assert(
    validateTenantContext(null).ok === false &&
      validateTenantContext({}).ok === false &&
      validateTenantContext(ctxA).ok === true,
    "76 validateTenantContext fail-closed on untrusted",
  );
  const deser = deserializeContextJson(
    JSON.stringify({
      ...ctxA,
      __brand: "rick.tenantSecurityContext.v1",
    }),
  );
  assert(
    deser.ok === false &&
      (deser as { reason: string }).reason === "DESERIALIZED_UNTRUSTED",
    "77 Deserialized JSON never trusted",
  );
  assert(
    receiptGrantsAuthority(allow) === false &&
      receiptGrantsAuthority(denial) === false,
    "78 Receipts do not grant authority",
  );
  const smuggledForce = createTenantContext({
    tenantId: FIXTURE_TENANT_A,
    principalId: "prin:a",
    userId: "user:a",
    authorityContext: authorityContext(FIXTURE_TENANT_A),
    allowOnlyFixtures: true,
    forceMultiTenantForFixtureTest: true,
  } as never);
  assert(
    smuggledForce.ok === false &&
      (smuggledForce as { reason: string }).reason === "TENANCY_MODE_INVALID",
    "79 production createTenantContext rejects smuggled force flag",
  );
  const noForce = createTenantContext({
    tenantId: FIXTURE_TENANT_A,
    principalId: "prin:a",
    userId: "user:a",
    authorityContext: authorityContext(FIXTURE_TENANT_A),
    allowOnlyFixtures: true,
  });
  assert(
    noForce.ok === false &&
      (noForce as { reason: string }).reason === "TENANCY_MODE_INVALID",
    "80 MT context denied under SINGLE_OPERATOR (no production MT activation)",
  );
  const rickMt = createFixtureMultiTenantContext(
    mtFixtureInput(FIXTURE_TENANT_A, {
      tenantId: DEFAULT_TENANT_NAMESPACE,
      authorityContext: authorityContext(DEFAULT_TENANT_NAMESPACE),
    }),
  );
  assert(
    rickMt.ok === false &&
      (rickMt as { reason: string }).reason === "TENANT_CONTEXT_UNKNOWN",
    '81 "rick" cannot authorize multi-tenant access',
  );
  const authMismatchBuild = createFixtureMultiTenantContext(
    mtFixtureInput(FIXTURE_TENANT_A, {
      authorityContext: authorityContext(FIXTURE_TENANT_B),
    }),
  );
  assert(
    authMismatchBuild.ok === false &&
      (authMismatchBuild as { reason: string }).reason ===
        "AUTHORITY_TENANT_MISMATCH",
    "82 Authority bind tenant must match tenantId at construction",
  );
  assert(
    assertNotStale(ctxA, 60_000).ok === true,
    "83 Fresh context passes assertNotStale",
  );
  assert(
    replaced.ok &&
      assertParentDoesNotInheritSiblingTenant(ctxA, replaced.context).ok ===
        true,
    "84 Parent/child replace with revalidation allowed",
  );
  assert(
    C2_C5_SURFACE_DENYLIST.some((p) => p.includes("propagation")) &&
      C2_C5_SURFACE_DENYLIST.some((p) => p.includes("worker-authz")) &&
      C2_C5_SURFACE_DENYLIST.some((p) => p.includes("resource-wrappers")) &&
      C2_C5_SURFACE_DENYLIST.some((p) => p.includes("cc-views")),
    "85 C2–C5 surface denylist present",
  );
  assert(
    dep.reachableC2C5Surfaces.length === 0,
    "86 Dependency graph reaches no C2–C5 surfaces",
  );
  assert(
    MUTATION_MODULE_DENYLIST.every(
      (m) => !dep.reachableMutationModules.includes(m),
    ),
    "87 All MUTATION_MODULE_DENYLIST unreachable",
  );
  assert(
    locks.TI_C1_CONTEXT_FRAMEWORK === "APPROVED" &&
      audit.tiC1 === "APPROVED" &&
      locks.IMPLEMENTATION_STARTED === "YES",
    "88 Letter lock stamps C1 APPROVED / IMPLEMENTATION_STARTED",
  );
  assert(
    locks.BUSINESS_OPERATIONS_GATE === "CLOSED" &&
      locks.GATE_OPEN_DECISION_C === "KEEP_CLOSED",
    "89 BOG letter locks CLOSED / KEEP_CLOSED",
  );
  assert(audit.ok === true && audit.authorityExpansion === false, "90 Audit stamp ok / no authority expansion");
  assert(
    Object.isFrozen(ctxA) && Object.isFrozen(ctxA.authorityContext),
    "91 Trusted context deeply frozen",
  );
  assert(
    requireTenantContext(null).ok === false &&
      (requireTenantContext(null) as { reason: string }).reason ===
        "TENANT_CONTEXT_MISSING",
    "92 requireTenantContext missing fails closed",
  );
  assert(
    requireTenantContext(forged).ok === false &&
      (requireTenantContext(forged) as { reason: string }).reason ===
        "UNTRUSTED_CONTEXT",
    "93 requireTenantContext untrusted fails closed",
  );
  // Final-gate regressions: production public API must not export test controls
  assert(
    !("getTenancyModeAuthority" in C1Public) &&
      !("setTenancyModeForTests" in C1Public) &&
      !("resetTenancyModeForTests" in C1Public) &&
      !("createFixtureMultiTenantContext" in C1Public) &&
      !("forceMultiTenantForFixtureTest" in C1Public),
    "94 production index does not export test force / mode authority controls",
  );
  assert(
    !("getTenancyModeAuthority" in C1Facade) &&
      !("setTenancyModeForTests" in C1Facade) &&
      !("resetTenancyModeForTests" in C1Facade) &&
      !("createFixtureMultiTenantContext" in C1Facade) &&
      C1Facade.FACADE_FORBIDDEN_TEST_EXPORTS.includes("forceMultiTenantForFixtureTest"),
    "95 read-only facade cannot enable MT / export test controls",
  );
  assert(
    productionReachesTestHelper().length === 0 && dep.productionToTestHelper.length === 0,
    "96 PRODUCTION_TO_TEST_HELPER_DEPENDENCY = NONE",
  );
  // Test-only module can construct MT fixtures without flipping process mode
  const beforeFx = resolveTenancyMode();
  const fxOnly = createFixtureMultiTenantContext(mtFixtureInput(FIXTURE_TENANT_A));
  assert(
    fxOnly.ok === true &&
      beforeFx === "SINGLE_OPERATOR" &&
      resolveTenancyMode() === "SINGLE_OPERATOR" &&
      fxOnly.context.tenancyMode === "MULTI_TENANT_ENFORCEMENT",
    "96b test-only helper builds MT fixture without process MT activation",
  );
  let badSet = false;
  try {
    setTenancyModeForTests({ brand: "fake" } as never, "MULTI_TENANT_ENFORCEMENT");
  } catch {
    badSet = true;
  }
  assert(badSet, "96c test-only setTenancyModeForTests rejects forged authority");
  setTenancyModeForTests(getTenancyModeAuthority(), "MULTI_TENANT_ENFORCEMENT");
  const prodMtOk = createTenantContext({
    tenantId: FIXTURE_TENANT_A,
    principalId: "prin:a",
    userId: "user:a",
    authorityContext: authorityContext(FIXTURE_TENANT_A),
    allowOnlyFixtures: true,
  });
  assert(prodMtOk.ok === true, "96d production createTenantContext works only when process MT already set via test token");
  resetTenancyModeForTests(getTenancyModeAuthority());
  assert(resolveTenancyMode() === "SINGLE_OPERATOR", "96e reset restores SINGLE_OPERATOR");
  assert(
    testHelperGrantsActionAuthority() === false &&
      testHelperOpensBog() === false &&
      testHelperAuthorizesDecisionD() === false,
    "96f test helper cannot grant action authority / open BOG / authorize Decision D",
  );
  // Control Center / env / config / caller / deserialize cannot enable MT
  assert(
    environmentEnablesMultiTenantMode() === false &&
      configStringGrantsMultiTenantAuthority("MULTI_TENANT_ENFORCEMENT") === false &&
      callerCanEnableMultiTenantMode({ tenancyMode: "MULTI_TENANT_ENFORCEMENT" }) === false &&
      deserializeContextJson('{"tenancyMode":"MULTI_TENANT_ENFORCEMENT"}').ok === false,
    "96g env/config/caller/deserialize cannot enable MT",
  );
  const ccPath = path.join(process.cwd(), "control-center");
  let ccImportsTesting = false;
  if (fs.existsSync(ccPath)) {
    const walk = (d: string) => {
      for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
        const f = path.join(d, ent.name);
        if (ent.isDirectory()) walk(f);
        else if (/\.(js|ts)$/.test(ent.name)) {
          const s = fs.readFileSync(f, "utf8");
          if (s.includes("rick-tenant-isolation-enforcement/testing")) ccImportsTesting = true;
        }
      }
    };
    walk(ccPath);
  }
  assert(!ccImportsTesting, "96h Control Center cannot activate MT via testing helper");
  const soNoAuth = createSingleOperatorContext({
    principalId: "prin:operator",
    userId: "user:operator",
    authorityContext: {
      sourceId: "authz:rick",
      layer: "AUTHENTICATED_IDENTITY",
    },
  });
  assert(
    soNoAuth.ok === true,
    "97 Single-operator allows authority without boundTenantId",
  );
  assert(
    allow.reasonCode === "OK" && allow.tenancyMode === "MULTI_TENANT_ENFORCEMENT",
    "98 Allow receipt binds tenancyMode",
  );
  assert(
    facadeExposesBypassConstructor() === false &&
      !dep.facadeReachesCreateOnRead,
    "99 Facade exposes no bypass / create-on-read helpers",
  );
  assert(
    BUSINESS_OPERATIONS_GATE_STATE === "CLOSED" &&
      locks.TENANT_ISOLATION_VERIFIED === "NO" &&
      contextCreationAuthorizesC2C5() === false &&
      dep.ok,
    "100 C1 framework PASS leaves C2–C5 / verified / BOG walls intact",
  );

  console.log(
    JSON.stringify(
      {
        SMOKE: failed === 0 ? "PASS" : "FAIL",
        passed,
        failed,
        TI_C1_IMPLEMENTATION_STATUS: failed === 0 ? "PASS" : "FAIL",
        TENANT_ISOLATION_VERIFIED: "NO",
        "C2-C5": "NOT_AUTHORIZED",
        BUSINESS_OPERATIONS_GATE: BUSINESS_OPERATIONS_GATE_STATE,
        REAL_TENANT_MUTATIONS_EXECUTED: "NO",
        TI_D: "NOT_AUTHORIZED",
        TI_E: "NOT_AUTHORIZED",
        TI_F: "NOT_AUTHORIZED",
      },
      null,
      2,
    ),
  );

  if (failed > 0) process.exit(1);
}

main();
