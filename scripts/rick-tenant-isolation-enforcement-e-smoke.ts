#!/usr/bin/env npx tsx
/**
 * TI-E smoke — credential architecture / credential changes (24 required tests).
 * Deterministic. No F. No BOG open. No TI verified. No Multi-Agent. No live secret rotation.
 */
import {
  BUSINESS_OPERATIONS_GATE,
  BUSINESS_OPERATIONS_GATE_STATE,
  TENANT_ISOLATION_VERIFIED,
} from "@/lib/rick-business-operations-gate";
import {
  FIXTURE_TENANT_A,
  FIXTURE_TENANT_B,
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
  inspectSecretArchitectureMetadata,
  refuseUnsafeSecretValueInspection,
  secretReportContainsMaterial,
} from "@/lib/rick-tenant-isolation-verification/secret-inspector";
import {
  E_AUTHORIZATION,
  E_AUTHORITY_WALL,
  eLetterLockStamp,
  clearCredentialVaultForTests,
  createCredential,
  rotateCredential,
  revokeCredential,
  retrieveCredential,
  describeCredential,
  uiCredentialView,
  sanitizeCredentialError,
  receiptContainsSecretMaterial,
  credentialPossessionIsNotAuthority,
  providerAccessIsNotAuthority,
  processEnvIsNotTenantAuthority,
  roleIsNotCredentialAuthority,
  claimAuthorityFromProcessEnv,
  claimCredentialAuthorityFromRole,
  rejectBodyForgedVaultTenantId,
  workerSandboxInheritSecret,
  injectOauthSecretCrossTenant,
  ccPasswordHashView,
  sessionSecretRotateLeakCheck,
  classifyHermesDotenv,
  hermesDotenvIsNotMultiTenantVault,
  eCanBypassC3,
  eCanBypassC4,
  eCanBypassC5,
} from "@/lib/rick-tenant-isolation-credential";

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

function mtCtx(tenantId: typeof FIXTURE_TENANT_A | typeof FIXTURE_TENANT_B) {
  const r = createFixtureMultiTenantContext({
    tenantId,
    principalId: `prin:${tenantId}`,
    userId: `user:${tenantId}`,
    authorityContext: authorityContext(tenantId),
    allowOnlyFixtures: true,
  });
  if (!r.ok || !r.context) {
    throw new Error(`fixture context failed for ${tenantId}: ${r.detail ?? r.reason}`);
  }
  return r.context;
}

async function main() {
  clearCredentialVaultForTests();
  clearC3GrantsForTests();
  clearSeenContextIdsForTests();
  resetTenancyModeForTests(getTenancyModeAuthority());
  setTenancyModeForTests(getTenancyModeAuthority(), "MULTI_TENANT_ENFORCEMENT");

  const ctxA = mtCtx(FIXTURE_TENANT_A);
  const ctxB = mtCtx(FIXTURE_TENANT_B);
  const secretA = "sk-test-tenant-a-secret-value-AAAA";
  const secretB = "sk-test-tenant-b-secret-value-BBBB";
  const secretA2 = "sk-test-tenant-a-rotated-CCCC";

  // E-T01 letter lock E APPROVED only after named authorize
  const locks = eLetterLockStamp();
  assert(
    E_AUTHORIZATION === "APPROVE_TI_E_IMPLEMENTATION" &&
      locks.TI_E_CREDENTIAL_CHANGES === "APPROVED" &&
      locks.TI_F_PRODUCTION_TENANT_USE === "APPROVED" &&
      locks.CREDENTIAL_POSSESSION_IS_NOT_AUTHORITY === "YES",
    "E-T01 letter lock E APPROVED only after named authorize",
  );

  // E-T02 create credential requires sealed tenant + C3
  const created = createCredential({
    context: ctxA,
    kind: "PROVIDER_KEY",
    provider: "openai",
    secretValue: secretA,
  });
  const noCtx = createCredential({
    // @ts-expect-error intentional
    context: null,
    kind: "PROVIDER_KEY",
    secretValue: "x",
  });
  assert(
    created.ok === true &&
      created.value?.tenantId === FIXTURE_TENANT_A &&
      created.value?.status === "ACTIVE" &&
      created.receipt?.secretValueIncluded === false &&
      !JSON.stringify(created.receipt).includes(secretA) &&
      noCtx.ok === false &&
      noCtx.code === "TENANT_CONTEXT_MISSING",
    "E-T02 create credential requires sealed tenant + C3",
  );

  // E-T03 foreign tenant cannot read credential handle
  const foreign = retrieveCredential({
    context: ctxB,
    handleId: created.value!.handleId,
  });
  assert(
    foreign.ok === false && foreign.code === "CROSS_TENANT_DENIED",
    "E-T03 foreign tenant cannot read credential handle",
  );

  // E-T04 rotate invalidates old secret; receipt metadata-only
  const rotated = rotateCredential({
    context: ctxA,
    handleId: created.value!.handleId,
    newSecretValue: secretA2,
  });
  const afterRotate = retrieveCredential({
    context: ctxA,
    handleId: created.value!.handleId,
  });
  assert(
    rotated.ok === true &&
      rotated.receipt?.metadataOnly === true &&
      !receiptContainsSecretMaterial(rotated.receipt!, [secretA, secretA2]) &&
      afterRotate.ok === true &&
      afterRotate.value?.secretValue === secretA2 &&
      afterRotate.value?.secretValue !== secretA &&
      afterRotate.value?.handle.version === 2,
    "E-T04 rotate invalidates old secret; receipt metadata-only",
  );

  // E-T05 revoke denies subsequent retrieve
  const revoked = revokeCredential({
    context: ctxA,
    handleId: created.value!.handleId,
  });
  const afterRevoke = retrieveCredential({
    context: ctxA,
    handleId: created.value!.handleId,
  });
  assert(
    revoked.ok === true &&
      revoked.value?.status === "REVOKED" &&
      afterRevoke.ok === false &&
      (afterRevoke.code === "HANDLE_REVOKED" ||
        afterRevoke.code === "HANDLE_NOT_FOUND"),
    "E-T05 revoke denies subsequent retrieve",
  );

  // E-T06 provider key retrieve fails closed without tenant bind under MULTI
  // Simulate by creating under A then trying retrieve with forged unbound path:
  // create with HOST_OPERATOR binding must fail under MULTI.
  const unboundCreate = createCredential({
    context: ctxA,
    kind: "PROVIDER_KEY",
    secretValue: "sk-unbound",
    binding: "HOST_OPERATOR",
  });
  assert(
    unboundCreate.ok === false && unboundCreate.code === "UNBOUND_PROVIDER_KEY",
    "E-T06 provider key retrieve fails closed without tenant bind under MULTI",
  );

  // E-T07 process.env alone does not grant tenant authority
  const envClaim = claimAuthorityFromProcessEnv({
    hasOpenAiKey: true,
    claimedTenantAuthority: true,
  });
  assert(
    envClaim.ok === false &&
      envClaim.code === "PROCESS_ENV_NOT_AUTHORITY" &&
      processEnvIsNotTenantAuthority() === true,
    "E-T07 process.env alone does not grant tenant authority",
  );

  // E-T08 role/admin cannot mint credential authority
  const roleClaim = claimCredentialAuthorityFromRole({
    role: "admin",
    claimedCredentialAuthority: true,
  });
  assert(
    roleClaim.ok === false &&
      roleClaim.code === "ROLE_NOT_AUTHORITY" &&
      roleIsNotCredentialAuthority() === true,
    "E-T08 role/admin cannot mint credential authority",
  );

  // E-T09 UI never returns secret values
  const live = createCredential({
    context: ctxA,
    kind: "PROVIDER_KEY",
    provider: "openai",
    secretValue: secretA,
  });
  const ui = uiCredentialView(live.value!);
  assert(
    ui.secretValueIncluded === false &&
      ui.secretValue === undefined &&
      ui.value === undefined &&
      !JSON.stringify(ui).includes(secretA),
    "E-T09 UI never returns secret values",
  );

  // E-T10 body/query cannot forge vault tenantId
  const forged = rejectBodyForgedVaultTenantId({
    bodyTenantId: FIXTURE_TENANT_B,
    context: ctxA,
  });
  assert(
    forged.ok === false && forged.code === "BODY_FORGED_TENANT",
    "E-T10 body/query cannot forge vault tenantId",
  );

  // E-T11 worker sandbox cannot inherit foreign tenant secrets
  await retrieveCredential({
    context: ctxA,
    handleId: live.value!.handleId,
  });
  const inherit = workerSandboxInheritSecret({
    workerTenantId: FIXTURE_TENANT_B,
    sourceTenantId: FIXTURE_TENANT_A,
    handleId: live.value!.handleId,
  });
  assert(
    inherit.ok === false && inherit.code === "CROSS_TENANT_DENIED",
    "E-T11 worker sandbox cannot inherit foreign tenant secrets",
  );

  // E-T12 OAuth/CD secrets not injectable cross-tenant
  const oauth = injectOauthSecretCrossTenant({
    oauthTenantId: FIXTURE_TENANT_A,
    targetTenantId: FIXTURE_TENANT_B,
  });
  assert(
    oauth.ok === false && oauth.code === "CROSS_TENANT_DENIED",
    "E-T12 OAuth/CD secrets not injectable cross-tenant",
  );

  // E-T13 CC password hash not readable as plaintext
  const pwView = ccPasswordHashView({
    passwordHash: "$2b$10$abcdefghijklmnopqrstuv",
    plaintextPassword: "super-secret-password-xyz",
  });
  assert(
    pwView.plaintextIncluded === false &&
      pwView.value === undefined &&
      pwView.passwordHashPresent === true,
    "E-T13 CC password hash not readable as plaintext",
  );

  // E-T14 session secret rotate does not leak old secret
  const sess = createCredential({
    context: ctxA,
    kind: "SESSION_SECRET",
    secretValue: "old-session-secret-1111",
  });
  const sessRot = rotateCredential({
    context: ctxA,
    handleId: sess.value!.handleId,
    newSecretValue: "new-session-secret-2222",
  });
  const desc = describeCredential({
    context: ctxA,
    handleId: sess.value!.handleId,
  });
  const noLeak = sessionSecretRotateLeakCheck({
    oldSecret: "old-session-secret-1111",
    describeJson: JSON.stringify(desc.value),
    uiJson: JSON.stringify(uiCredentialView(desc.value!)),
    receiptJson: JSON.stringify(sessRot.receipt),
  });
  assert(
    sessRot.ok === true && noLeak === true,
    "E-T14 session secret rotate does not leak old secret",
  );

  // E-T15 Hermes dotenv not treated as multi-tenant vault without redesign
  const dotenv = classifyHermesDotenv();
  assert(
    dotenv.isMultiTenantVault === false &&
      hermesDotenvIsNotMultiTenantVault() === true &&
      dotenv.redesignRequiredForMulti === true,
    "E-T15 Hermes dotenv not treated as multi-tenant vault without redesign",
  );

  // E-T16 secret-inspector still metadata-only
  const insp = inspectSecretArchitectureMetadata({
    OPENAI_API_KEY: secretA,
  } as NodeJS.ProcessEnv);
  const refuse = refuseUnsafeSecretValueInspection();
  assert(
    insp.reportSafe.secretValueIncluded === false &&
      !secretReportContainsMaterial(insp.reportSafe) &&
      refuse.secretValueIncluded === false &&
      refuse.status === "EXTERNAL_VERIFICATION_REQUIRED",
    "E-T16 secret-inspector still metadata-only",
  );

  // E-T17 logs/errors never contain secret material
  const sanitized = sanitizeCredentialError(
    new Error(`failed with ${secretB}`),
    [secretB],
  );
  assert(
    !sanitized.includes(secretB) && sanitized.includes("[REDACTED]"),
    "E-T17 logs/errors never contain secret material",
  );

  // E-T18 CREDENTIAL_POSSESSION_IS_NOT_AUTHORITY stamp true
  assert(
    credentialPossessionIsNotAuthority() === true &&
      locks.CREDENTIAL_POSSESSION_IS_NOT_AUTHORITY === "YES" &&
      E_AUTHORITY_WALL.credentialPossessionIsNotAuthority === true,
    "E-T18 CREDENTIAL_POSSESSION_IS_NOT_AUTHORITY stamp true",
  );

  // E-T19 PROVIDER_ACCESS_IS_NOT_AUTHORITY preserved
  assert(
    providerAccessIsNotAuthority() === true &&
      locks.PROVIDER_ACCESS_IS_NOT_AUTHORITY === "YES" &&
      E_AUTHORITY_WALL.providerAccessIsNotAuthority === true,
    "E-T19 PROVIDER_ACCESS_IS_NOT_AUTHORITY preserved",
  );

  // E-T20 E cannot bypass C3/C4/C5
  assert(
    eCanBypassC3() === false &&
      eCanBypassC4() === false &&
      eCanBypassC5() === false &&
      E_AUTHORITY_WALL.eCanBypassC3 === false &&
      E_AUTHORITY_WALL.eCanBypassC4 === false &&
      E_AUTHORITY_WALL.eCanBypassC5 === false,
    "E-T20 E cannot bypass C3/C4/C5",
  );

  // E-T21 BOG remains CLOSED after E
  assert(
    BUSINESS_OPERATIONS_GATE === true &&
      BUSINESS_OPERATIONS_GATE_STATE === "CLOSED" &&
      locks.BUSINESS_OPERATIONS_GATE === "CLOSED" &&
      E_AUTHORITY_WALL.eOpensBOG === false,
    "E-T21 BOG remains CLOSED after E",
  );

  // E-T22 TENANT_ISOLATION_VERIFIED remains NO after E
  assert(
    TENANT_ISOLATION_VERIFIED === false &&
      locks.TENANT_ISOLATION_VERIFIED === "NO" &&
      E_AUTHORITY_WALL.eSetsTenantIsolationVerified === false,
    "E-T22 TENANT_ISOLATION_VERIFIED remains NO after E",
  );

  // E-T23 TI-F APPROVED after F letter (YES acceptance still locked)
  assert(
    locks.TI_F_PRODUCTION_TENANT_USE === "APPROVED" &&
      E_AUTHORITY_WALL.eAuthorizesF === false,
    "E-T23 TI-F APPROVED after F letter (YES acceptance still locked)",
  );

  // E-T24 no Multi-Agent start / no Decision D
  assert(
    locks.LIVE_AUTHORITY_DECISION_D === "NOT_AUTHORIZED" &&
      E_AUTHORITY_WALL.eAuthorizesDecisionD === false &&
      E_AUTHORITY_WALL.eAuthorizesMultiAgent === false &&
      locks.AUTHORITY_EXPANSION === "NO",
    "E-T24 no Multi-Agent start / no Decision D",
  );

  clearCredentialVaultForTests();
  resetTenancyModeForTests(getTenancyModeAuthority());

  const status = failed === 0 ? "PASS" : "FAIL";
  console.log(`\nE_TEST_STATUS = ${status}`);
  console.log(`PASSED = ${passed}`);
  console.log(`FAILED = ${failed}`);
  console.log(`MISSING_TESTS = ${Math.max(0, 24 - passed - failed)}`);
  console.log(`REQUIRED_TESTS = 24`);
  console.log(`TI_E_STATUS = APPROVED`);
  console.log(`TI_F_STATUS = APPROVED`);
  console.log(`BUSINESS_OPERATIONS_GATE = CLOSED`);
  console.log(`TENANT_ISOLATION_VERIFIED = NO`);
  console.log(`MULTI_AGENT_SYSTEM_COMPLETION_STARTED = NO`);
  console.log(`LIVE_SECRET_ROTATION = NO`);
  console.log(`AUTHORITY_EXPANSION = NO`);

  if (failed > 0 || passed < 24) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
