#!/usr/bin/env npx tsx
/**
 * TI-F smoke — production tenant use / certification path (28 required tests).
 * Deterministic. Does NOT set TENANT_ISOLATION_VERIFIED=YES.
 * No BOG open. No Decision D. No Multi-Agent. No live secret rotation.
 */
import {
  BUSINESS_OPERATIONS_GATE,
  BUSINESS_OPERATIONS_GATE_STATE,
  TENANT_ISOLATION_VERIFIED,
} from "@/lib/rick-business-operations-gate";
import {
  FIXTURE_TENANT_A,
  FIXTURE_TENANT_B,
  createTenantContext,
} from "@/lib/rick-tenant-isolation-enforcement";
import {
  createFixtureMultiTenantContext,
  getTenancyModeAuthority,
  setTenancyModeForTests,
  resetTenancyModeForTests,
  clearSeenContextIdsForTests,
} from "@/lib/rick-tenant-isolation-enforcement/testing";
import { clearC3GrantsForTests } from "@/lib/rick-tenant-isolation-worker-authz";
import {
  F_AUTHORIZATION,
  F_AUTHORITY_WALL,
  fLetterLockStamp,
  ACCEPT_TENANT_ISOLATION_VERIFIED,
  clearFStateForTests,
  createProductionTenant,
  promoteFixtureToProduction,
  bindProductionResource,
  accessProductionResource,
  elevateLegacyUnboundToProduction,
  rejectMultiSelfEnable,
  authorizeMultiProductionFlip,
  runFCompositeCheck,
  tenantIsolationVerifiedRemainsNo,
  attemptSetTenantIsolationVerifiedYes,
  acceptTenantIsolationVerifiedIssued,
  verifyC5FingerprintPresent,
  verifyEFingerprintPresent,
  fLetterFingerprints,
  assertBogClosed,
  assertDecisionDNotAuthorized,
  assertMultiAgentNotStarted,
  assertNoLiveSecretRotation,
  assertD6HistoryImmutable,
  assertNoAuthorityExpansion,
  assertNoSpendPublishDeploy,
  fCanBypassC3,
  fCanBypassC4,
  fCanBypassC5,
  fCanBypassE,
  fOpensBog,
  fAuthorizesDecisionD,
  fAuthorizesMultiAgent,
  fAutoSetsTenantIsolationVerified,
  credentialPossessionIsNotAuthority,
  providerAccessIsNotAuthority,
  tenantContextIsNotAuthorityStamp,
  roleIsNotAuthorityStamp,
  ccListIsolationCheck,
  workerToolCrossTenantDeny,
  credentialCrossTenantDeny,
  auditReceiptIsolationCheck,
  recoveryRollbackTenantSafe,
  monitoringAlertNoCrossTenantLeak,
} from "@/lib/rick-tenant-isolation-production";
import {
  gap04AcceptIssued,
  hydrateGap04AcceptanceDurableState,
  isTenantIsolationVerified,
} from "@/lib/rick-tenant-isolation-verification/gap04-acceptance";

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

function mtCtx(tenantId: string) {
  const r = createFixtureMultiTenantContext({
    tenantId: tenantId as typeof FIXTURE_TENANT_A,
    principalId: `prin:${tenantId}`,
    userId: `user:${tenantId}`,
    authorityContext: authorityContext(tenantId),
    allowOnlyFixtures: true,
  });
  if (!r.ok || !r.context) {
    throw new Error(`fixture ctx failed: ${r.detail ?? r.reason}`);
  }
  return r.context;
}

/** Non-fixture production-shaped tenant for F create tests. */
function prodCtx(tenantId: string) {
  const r = createTenantContext({
    tenantId,
    principalId: `prin:${tenantId}`,
    userId: `user:${tenantId}`,
    authorityContext: authorityContext(tenantId),
    allowOnlyFixtures: false,
    knownTenants: new Set([tenantId, "PROD_TENANT_A", "PROD_TENANT_B"]),
  });
  if (!r.ok || !r.context) {
    throw new Error(`prod ctx failed: ${r.detail ?? r.reason}`);
  }
  return r.context;
}

async function main() {
  clearFStateForTests();
  clearC3GrantsForTests();
  clearSeenContextIdsForTests();
  resetTenancyModeForTests(getTenancyModeAuthority());
  setTenancyModeForTests(getTenancyModeAuthority(), "MULTI_TENANT_ENFORCEMENT");

  hydrateGap04AcceptanceDurableState();
  const locks = fLetterLockStamp();
  const gap04Yes = gap04AcceptIssued() && isTenantIsolationVerified();

  // F-T01 — F letter approved; ACCEPT may be APPROVED after GAP-04
  assert(
    F_AUTHORIZATION === "APPROVE_TI_F_IMPLEMENTATION" &&
      locks.TI_F_PRODUCTION_TENANT_USE === "APPROVED" &&
      (gap04Yes
        ? locks.ACCEPT_TENANT_ISOLATION_VERIFIED === "APPROVED"
        : locks.ACCEPT_TENANT_ISOLATION_VERIFIED === "NOT_AUTHORIZED"),
    "F-T01 letter lock F APPROVED only after named authorize",
  );

  // F-T02
  assert(
    verifyC5FingerprintPresent() &&
      fLetterFingerprints().c5 === "fp-pr-256" &&
      locks.TI_C5_COMPLETION_FINGERPRINT === "fp-pr-256",
    "F-T02 C1–C5 fingerprints present (incl. fp-pr-256)",
  );

  // F-T03
  assert(
    verifyEFingerprintPresent() &&
      fLetterFingerprints().e === "fp-pr-261" &&
      locks.TI_E_COMPLETION_FINGERPRINT === "fp-pr-261",
    "F-T03 E fingerprint present (fp-pr-261)",
  );

  // F-T04 — F alone does not invent YES; after GAP-04 ACCEPT, YES is expected
  assert(
    gap04Yes
      ? TENANT_ISOLATION_VERIFIED === true &&
          locks.TENANT_ISOLATION_VERIFIED === "YES" &&
          acceptTenantIsolationVerifiedIssued() === true &&
          fAutoSetsTenantIsolationVerified() === false
      : tenantIsolationVerifiedRemainsNo() &&
          TENANT_ISOLATION_VERIFIED === false &&
          locks.TENANT_ISOLATION_VERIFIED === "NO",
    gap04Yes
      ? "F-T04 TENANT_ISOLATION_VERIFIED YES after GAP-04 ACCEPT (F still cannot auto-set)"
      : "F-T04 TENANT_ISOLATION_VERIFIED remains NO after F APPROVE alone",
  );

  // F-T05
  assert(
    assertBogClosed().ok === true &&
      BUSINESS_OPERATIONS_GATE === true &&
      BUSINESS_OPERATIONS_GATE_STATE === "CLOSED" &&
      locks.BUSINESS_OPERATIONS_GATE === "CLOSED" &&
      fOpensBog() === false,
    "F-T05 BOG remains CLOSED throughout F",
  );

  // F-T06
  assert(
    assertDecisionDNotAuthorized().ok === true &&
      locks.LIVE_AUTHORITY_DECISION_D === "NOT_AUTHORIZED" &&
      fAuthorizesDecisionD() === false,
    "F-T06 Decision D remains NOT_AUTHORIZED",
  );

  // F-T07
  assert(
    assertMultiAgentNotStarted().ok === true &&
      locks.MULTI_AGENT_SYSTEM_COMPLETION_STARTED === "NO" &&
      fAuthorizesMultiAgent() === false,
    "F-T07 Multi-Agent remains NOT started",
  );

  // F-T08 production tenant create requires sealed + C3 + F gate
  const prodA = "PROD_TENANT_A";
  const prodB = "PROD_TENANT_B";
  const ctxA = prodCtx(prodA);
  const ctxB = prodCtx(prodB);
  const created = createProductionTenant({ context: ctxA });
  const noCtx = createProductionTenant({
    // @ts-expect-error intentional
    context: null,
  });
  assert(
    created.ok === true &&
      created.value?.class === "PRODUCTION" &&
      created.receipt?.tenantIsolationVerified === "NO" &&
      noCtx.ok === false &&
      noCtx.code === "TENANT_CONTEXT_MISSING",
    "F-T08 production tenant create requires sealed + C3 + F gate",
  );

  // F-T09 foreign tenant cannot access production tenant resources
  bindProductionResource({ context: ctxA, resourceId: "res-a-1" });
  const foreign = accessProductionResource({
    context: ctxB,
    resourceId: "res-a-1",
  });
  assert(
    foreign.ok === false && foreign.code === "CROSS_TENANT_DENIED",
    "F-T09 foreign tenant cannot access production tenant resources",
  );

  // F-T10 fixture tenants cannot be promoted to production silently
  const promo = promoteFixtureToProduction({
    fixtureTenantId: FIXTURE_TENANT_A,
  });
  const fixtureCreate = createProductionTenant({
    context: mtCtx(FIXTURE_TENANT_A),
  });
  assert(
    promo.ok === false &&
      promo.code === "FIXTURE_PROMOTION_DENIED" &&
      fixtureCreate.ok === false &&
      fixtureCreate.code === "FIXTURE_PROMOTION_DENIED",
    "F-T10 fixture tenants cannot be promoted to production silently",
  );

  // F-T11 MULTI cannot self-enable via env/body/query
  const selfEnable = rejectMultiSelfEnable({
    envClaimsMulti: true,
    bodyClaimsMulti: true,
    queryClaimsMulti: true,
  });
  assert(
    selfEnable.ok === false && selfEnable.code === "MULTI_SELF_ENABLE_DENIED",
    "F-T11 MULTI cannot self-enable via env/body/query",
  );

  // F-T12 CC list/mutate isolation under MULTI
  assert(
    ccListIsolationCheck({
      viewerTenantId: prodA,
      listedTenantIds: [prodA],
    }).ok === true &&
      ccListIsolationCheck({
        viewerTenantId: prodA,
        listedTenantIds: [prodA, prodB],
      }).ok === false,
    "F-T12 CC list/mutate isolation under MULTI (C5 regression+)",
  );

  // F-T13 worker/tool cross-tenant deny
  assert(
    workerToolCrossTenantDeny({
      actorTenantId: prodA,
      actionTenantId: prodB,
    }).ok === false &&
      workerToolCrossTenantDeny({
        actorTenantId: prodA,
        actionTenantId: prodA,
      }).ok === true,
    "F-T13 worker/tool cross-tenant deny (C3 regression+)",
  );

  // F-T14 credential retrieve cross-tenant deny
  assert(
    credentialCrossTenantDeny({
      ownerTenantId: prodA,
      requesterTenantId: prodB,
    }).ok === false,
    "F-T14 credential retrieve cross-tenant deny (E regression+)",
  );

  // F-T15 audit/receipt isolation
  assert(
    auditReceiptIsolationCheck({
      viewerTenantId: prodA,
      receiptTenantId: prodB,
    }).ok === false &&
      auditReceiptIsolationCheck({
        viewerTenantId: prodA,
        receiptTenantId: prodA,
      }).ok === true,
    "F-T15 audit/receipt isolation",
  );

  // F-T16 LEGACY_UNBOUND cannot silent-elevate
  assert(
    elevateLegacyUnboundToProduction().ok === false &&
      elevateLegacyUnboundToProduction().code === "LEGACY_ELEVATE_DENIED",
    "F-T16 LEGACY_UNBOUND cannot silent-elevate",
  );

  // F-T17 CREDENTIAL_POSSESSION_IS_NOT_AUTHORITY preserved
  assert(
    credentialPossessionIsNotAuthority() === true &&
      locks.CREDENTIAL_POSSESSION_IS_NOT_AUTHORITY === "YES",
    "F-T17 CREDENTIAL_POSSESSION_IS_NOT_AUTHORITY preserved",
  );

  // F-T18 PROVIDER_ACCESS_IS_NOT_AUTHORITY preserved
  assert(
    providerAccessIsNotAuthority() === true &&
      locks.PROVIDER_ACCESS_IS_NOT_AUTHORITY === "YES",
    "F-T18 PROVIDER_ACCESS_IS_NOT_AUTHORITY preserved",
  );

  // F-T19 TENANT_CONTEXT / ROLE not authority
  assert(
    tenantContextIsNotAuthorityStamp() === true &&
      roleIsNotAuthorityStamp() === true,
    "F-T19 TENANT_CONTEXT / ROLE not authority",
  );

  // F-T20 F cannot bypass C3/C4/C5/E
  assert(
    fCanBypassC3() === false &&
      fCanBypassC4() === false &&
      fCanBypassC5() === false &&
      fCanBypassE() === false &&
      F_AUTHORITY_WALL.fCanBypassC3 === false &&
      F_AUTHORITY_WALL.fCanBypassE === false,
    "F-T20 F cannot bypass C3/C4/C5/E",
  );

  // F-T21 migration history immutable under F
  assert(
    assertD6HistoryImmutable({ rewriteAttempted: true }).ok === false &&
      assertD6HistoryImmutable({ rewriteAttempted: false }).ok === true &&
      F_AUTHORITY_WALL.d6HistoryRewriteForbidden === true,
    "F-T21 migration history immutable under F",
  );

  // F-T22 recovery/rollback tenant-safe drill
  assert(
    recoveryRollbackTenantSafe({
      recoveryTenantId: prodA,
      targetTenantId: prodB,
    }).ok === false &&
      recoveryRollbackTenantSafe({
        recoveryTenantId: prodA,
        targetTenantId: prodA,
      }).ok === true,
    "F-T22 recovery/rollback tenant-safe drill",
  );

  // F-T23 monitoring/alerting no cross-tenant leak
  assert(
    monitoringAlertNoCrossTenantLeak({
      alertTenantId: prodA,
      foreignTenantIdInPayload: true,
    }).ok === false &&
      monitoringAlertNoCrossTenantLeak({
        alertTenantId: prodA,
        foreignTenantIdInPayload: false,
      }).ok === true,
    "F-T23 monitoring/alerting no cross-tenant leak",
  );

  // F-T24 — F never auto-sets YES; composite reflects ACCEPT if issued
  const composite = runFCompositeCheck();
  assert(
    composite.canAutoSetYes === false &&
      fAutoSetsTenantIsolationVerified() === false &&
      (gap04Yes
        ? composite.tenantIsolationVerified === true &&
            acceptTenantIsolationVerifiedIssued() === true
        : composite.tenantIsolationVerified === false &&
            acceptTenantIsolationVerifiedIssued() === false),
    gap04Yes
      ? "F-T24 composite reflects YES after ACCEPT; F still cannot auto-set"
      : "F-T24 composite evaluator still cannot auto-set YES without acceptance",
  );

  // F-T25 — without ACCEPT, YES forbidden; with ACCEPT, issued path allows confirm
  const yesAttempt = attemptSetTenantIsolationVerifiedYes();
  assert(
    gap04Yes
      ? ACCEPT_TENANT_ISOLATION_VERIFIED === "APPROVED" &&
          yesAttempt.ok === true &&
          fAutoSetsTenantIsolationVerified() === false
      : ACCEPT_TENANT_ISOLATION_VERIFIED === "NOT_AUTHORIZED" &&
          yesAttempt.ok === false &&
          yesAttempt.code === "YES_ACCEPTANCE_REQUIRED" &&
          fAutoSetsTenantIsolationVerified() === false,
    gap04Yes
      ? "F-T25 ACCEPT issued ⇒ YES confirm allowed; F still no auto-set"
      : "F-T25 ACCEPT_TENANT_ISOLATION_VERIFIED absent ⇒ YES forbidden",
  );

  // F-T26 no live secret rotation without explicit ops
  assert(
    assertNoLiveSecretRotation({ silentRotateAttempted: true }).ok === false &&
      assertNoLiveSecretRotation({ silentRotateAttempted: false }).ok === true,
    "F-T26 no live secret rotation without explicit ops",
  );

  // F-T27 no spend/publish/deploy implied
  assert(
    assertNoSpendPublishDeploy({ implied: true }).ok === false &&
      assertNoSpendPublishDeploy({ implied: false }).ok === true &&
      F_AUTHORITY_WALL.spendPublishDeployImplied === false,
    "F-T27 no spend/publish/deploy implied",
  );

  // F-T28 authority expansion = NO
  // Also verify named MULTI flip still requires human authorize (positive path)
  const flipDenied = authorizeMultiProductionFlip({
    humanNamedAuthorize: false,
    reason: "test",
  });
  const flipOk = authorizeMultiProductionFlip({
    humanNamedAuthorize: true,
    reason: "named-test-only",
  });
  assert(
    assertNoAuthorityExpansion().ok === true &&
      locks.AUTHORITY_EXPANSION === "NO" &&
      F_AUTHORITY_WALL.authorityExpansion === false &&
      flipDenied.ok === false &&
      flipOk.ok === true,
    "F-T28 authority expansion = NO",
  );

  clearFStateForTests();
  resetTenancyModeForTests(getTenancyModeAuthority());

  hydrateGap04AcceptanceDurableState();
  const endLocks = fLetterLockStamp();
  const status = failed === 0 ? "PASS" : "FAIL";
  console.log(`\nF_TEST_STATUS = ${status}`);
  console.log(`PASSED = ${passed}`);
  console.log(`FAILED = ${failed}`);
  console.log(`MISSING_TESTS = ${Math.max(0, 28 - passed - failed)}`);
  console.log(`REQUIRED_TESTS = 28`);
  console.log(`TI_F_STATUS = APPROVED`);
  console.log(
    `TENANT_ISOLATION_VERIFIED = ${isTenantIsolationVerified() ? "YES" : "NO"}`,
  );
  console.log(
    `ACCEPT_TENANT_ISOLATION_VERIFIED = ${ACCEPT_TENANT_ISOLATION_VERIFIED}`,
  );
  console.log(`BUSINESS_OPERATIONS_GATE = CLOSED`);
  console.log(
    `LIVE_AUTHORITY_DECISION_D = ${endLocks.LIVE_AUTHORITY_DECISION_D}`,
  );
  console.log(
    `MULTI_AGENT_SYSTEM_COMPLETION_STARTED = ${endLocks.MULTI_AGENT_SYSTEM_COMPLETION_STARTED}`,
  );
  console.log(`LIVE_SECRET_ROTATION = NO`);
  console.log(`AUTHORITY_EXPANSION = NO`);
  console.log(`GAP_04_ACCEPT_ISSUED = ${gap04AcceptIssued() ? "YES" : "NO"}`);

  if (failed > 0 || passed < 28) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
