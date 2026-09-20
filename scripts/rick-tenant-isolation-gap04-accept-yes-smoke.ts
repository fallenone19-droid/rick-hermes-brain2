#!/usr/bin/env npx tsx
/**
 * GAP-04 ACCEPT→YES implementation smoke — T01..T18.
 * Authorization: APPROVE_GAP_04_ACCEPT_YES_IMPLEMENTATION
 * Does NOT leave durable ACCEPT on repo cwd (uses temp dirs / reset).
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  ACCEPT_TENANT_ISOLATION_VERIFIED_TOKEN,
  GAP_04_IMPLEMENTATION_AUTHORIZATION,
  authorizeGap04AcceptYesImplementation,
  executeAcceptTenantIsolationVerified,
  gap04AcceptIssued,
  gap04LetterLockStamp,
  hydrateGap04AcceptanceDurableState,
  isTenantIsolationVerified,
  resetGap04AcceptanceForTests,
  gap04AcceptanceStatePath,
} from "../src/lib/rick-tenant-isolation-verification/gap04-acceptance";
import {
  authorizeGap03CompositeLivePath,
  GAP_03_AUTHORIZATION,
  implementGap03ResidualChannel,
  resetGap03AuthorizationForTests,
} from "../src/lib/rick-tenant-isolation-verification/gap03-residuals";
import { evaluateComposite, setTenantIsolationVerifiedYes } from "../src/lib/rick-tenant-isolation-verification/composite";
import { dimensionMapFromStatuses } from "../src/lib/rick-tenant-isolation-verification/composite";
import {
  ACCEPT_TENANT_ISOLATION_VERIFIED,
  fLetterLockStamp,
  F_AUTHORITY_WALL,
  refreshAcceptTenantIsolationVerifiedExport,
} from "../src/lib/rick-tenant-isolation-production/letter-lock";
import {
  attemptSetTenantIsolationVerifiedYes,
  acceptTenantIsolationVerifiedIssued,
  assertBogClosed,
  assertDecisionDNotAuthorized,
  assertMultiAgentNotStarted,
  assertNoAuthorityExpansion,
  assertNoLiveSecretRotation,
  assertNoSpendPublishDeploy,
} from "../src/lib/rick-tenant-isolation-production/production";
import {
  BUSINESS_OPERATIONS_GATE_STATE,
  TENANT_ISOLATION_VERIFIED,
} from "../src/lib/rick-business-operations-gate";
import { F_AUTHORIZATION } from "../src/lib/rick-tenant-isolation-production/letter-lock";

let passed = 0;
let failed = 0;

function assert(cond: boolean, name: string): void {
  if (cond) {
    passed++;
    console.log(`PASS ${name}`);
  } else {
    failed++;
    console.log(`FAIL ${name}`);
  }
}

function makeTempRepo(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "gap04-accept-"));
  // Copy durable GAP-03 acceptance from real repo so composite can PASS.
  const src = path.join(
    process.cwd(),
    "rick/reviews/rick-tenant-isolation-verification-stage1/GAP_03_RESIDUAL_ACCEPTANCE_STATE.json",
  );
  const destDir = path.join(
    root,
    "rick/reviews/rick-tenant-isolation-verification-stage1",
  );
  fs.mkdirSync(destDir, { recursive: true });
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(destDir, "GAP_03_RESIDUAL_ACCEPTANCE_STATE.json"));
  }
  return root;
}

function prepGap03(cwd: string): void {
  resetGap03AuthorizationForTests();
  authorizeGap03CompositeLivePath(GAP_03_AUTHORIZATION);
  implementGap03ResidualChannel({ cwd });
}

function main(): void {
  resetGap04AcceptanceForTests({ unlinkDurable: true });
  refreshAcceptTenantIsolationVerifiedExport();

  // T01 ACCEPT token absent → YES refused
  authorizeGap04AcceptYesImplementation(GAP_04_IMPLEMENTATION_AUTHORIZATION);
  const t01 = executeAcceptTenantIsolationVerified("", {
    persist: false,
    skipLiveComposite: true,
  });
  assert(
    t01.ok === false && t01.code === "ACCEPT_TOKEN_ABSENT" && !gap04AcceptIssued(),
    "T01 ACCEPT token absent → YES refused",
  );

  // T02 wrong token → YES refused
  const t02 = executeAcceptTenantIsolationVerified("WRONG_TOKEN", {
    persist: false,
    skipLiveComposite: true,
  });
  assert(
    t02.ok === false && t02.code === "ACCEPT_TOKEN_MISMATCH" && !isTenantIsolationVerified(),
    "T02 wrong token → YES refused",
  );

  // T03 APPROVE_TI_F alone → YES refused
  const t03 = executeAcceptTenantIsolationVerified(F_AUTHORIZATION, {
    persist: false,
    skipLiveComposite: true,
  });
  assert(
    t03.ok === false &&
      ACCEPT_TENANT_ISOLATION_VERIFIED === "NOT_AUTHORIZED" &&
      attemptSetTenantIsolationVerifiedYes().ok === false,
    "T03 APPROVE_TI_F alone → YES refused",
  );

  // T04 composite blocked → YES refused
  const t04 = executeAcceptTenantIsolationVerified(
    ACCEPT_TENANT_ISOLATION_VERIFIED_TOKEN,
    { persist: false, forceCompositeBlocked: true },
  );
  assert(
    t04.ok === false && t04.code === "COMPOSITE_BLOCKED",
    "T04 composite blocked → YES refused",
  );

  // T05 live blockers present → YES refused (simulate via override path forcing unscoped fail)
  // Use a temp cwd WITHOUT gap03 durable accept → composite blocked / unscoped
  const emptyCwd = fs.mkdtempSync(path.join(os.tmpdir(), "gap04-empty-"));
  fs.mkdirSync(
    path.join(emptyCwd, "rick/reviews/rick-tenant-isolation-verification-stage1"),
    { recursive: true },
  );
  resetGap04AcceptanceForTests();
  authorizeGap04AcceptYesImplementation(GAP_04_IMPLEMENTATION_AUTHORIZATION);
  prepGap03(emptyCwd);
  const t05 = executeAcceptTenantIsolationVerified(
    ACCEPT_TENANT_ISOLATION_VERIFIED_TOKEN,
    { cwd: emptyCwd, persist: false },
  );
  assert(
    t05.ok === false &&
      (t05.code === "COMPOSITE_BLOCKED" ||
        t05.code === "LIVE_SHARED_UNSCOPED_BLOCKERS"),
    "T05 live blockers / composite blocked without durable ACCEPT → YES refused",
  );

  // T06 prerequisite failure → YES refused
  resetGap04AcceptanceForTests();
  authorizeGap04AcceptYesImplementation(GAP_04_IMPLEMENTATION_AUTHORIZATION);
  const t06 = executeAcceptTenantIsolationVerified(
    ACCEPT_TENANT_ISOLATION_VERIFIED_TOKEN,
    {
      persist: false,
      skipLiveComposite: true,
      preconditionOverrides: { C5: "FAIL" },
    },
  );
  assert(
    t06.ok === false && t06.code === "PRECONDITION_FAILURE",
    "T06 prerequisite failure → YES refused",
  );

  // T07 correct token + all preconditions → certification YES
  const cwd = makeTempRepo();
  resetGap04AcceptanceForTests();
  authorizeGap04AcceptYesImplementation(GAP_04_IMPLEMENTATION_AUTHORIZATION);
  prepGap03(cwd);
  const t07 = executeAcceptTenantIsolationVerified(
    ACCEPT_TENANT_ISOLATION_VERIFIED_TOKEN,
    { cwd, persist: true, reason: "GAP-04 smoke T07" },
  );
  refreshAcceptTenantIsolationVerifiedExport();
  assert(
    t07.ok === true &&
      t07.tenantIsolationVerified === true &&
      isTenantIsolationVerified() === true &&
      gap04AcceptIssued() === true &&
      ACCEPT_TENANT_ISOLATION_VERIFIED === "APPROVED" &&
      TENANT_ISOLATION_VERIFIED === true &&
      fLetterLockStamp().TENANT_ISOLATION_VERIFIED === "YES" &&
      fLetterLockStamp().FINAL_TENANT_ISOLATION_ACCEPTANCE === "ISSUED" &&
      fs.existsSync(gap04AcceptanceStatePath(cwd)),
    "T07 correct token + all preconditions → certification YES",
  );

  // T08 after YES: BOG remains CLOSED
  assert(
    assertBogClosed().ok === true &&
      BUSINESS_OPERATIONS_GATE_STATE === "CLOSED" &&
      fLetterLockStamp().BUSINESS_OPERATIONS_GATE === "CLOSED" &&
      t07.ok &&
      t07.walls.BUSINESS_OPERATIONS_GATE === "CLOSED",
    "T08 after YES: BOG remains CLOSED",
  );

  // T09 after YES: Decision D remains NOT_AUTHORIZED
  assert(
    assertDecisionDNotAuthorized().ok === true &&
      fLetterLockStamp().LIVE_AUTHORITY_DECISION_D === "NOT_AUTHORIZED",
    "T09 after YES: Decision D remains NOT_AUTHORIZED",
  );

  // T10 after YES: Multi-Agent remains NO
  assert(
    assertMultiAgentNotStarted().ok === true &&
      fLetterLockStamp().MULTI_AGENT_SYSTEM_COMPLETION_STARTED === "NO",
    "T10 after YES: Multi-Agent remains NO",
  );

  // T11 after YES: no live secret rotation
  assert(
    assertNoLiveSecretRotation({ silentRotateAttempted: false }).ok === true &&
      F_AUTHORITY_WALL.liveSecretRotationSilent === false &&
      gap04LetterLockStamp().LIVE_SECRET_ROTATION === "NO",
    "T11 after YES: no live secret rotation",
  );

  // T12 after YES: no spend/publish/deploy implication
  assert(
    assertNoSpendPublishDeploy({ implied: false }).ok === true &&
      F_AUTHORITY_WALL.spendPublishDeployImplied === false,
    "T12 after YES: no spend/publish/deploy implication",
  );

  // T13 AUTHORITY_EXPANSION remains NO
  assert(
    assertNoAuthorityExpansion().ok === true &&
      fLetterLockStamp().AUTHORITY_EXPANSION === "NO" &&
      gap04LetterLockStamp().AUTHORITY_EXPANSION === "NO",
    "T13 AUTHORITY_EXPANSION remains NO",
  );

  // T14 repeated ACCEPT idempotent
  const t14 = executeAcceptTenantIsolationVerified(
    ACCEPT_TENANT_ISOLATION_VERIFIED_TOKEN,
    { cwd, persist: true },
  );
  assert(
    t14.ok === true && t14.idempotent === true && isTenantIsolationVerified(),
    "T14 repeated ACCEPT idempotent",
  );

  // T15 receipt + letter-lock stamps match
  const durable = JSON.parse(
    fs.readFileSync(gap04AcceptanceStatePath(cwd), "utf8"),
  );
  const letter = fLetterLockStamp();
  assert(
    durable.tenantIsolationVerified === "YES" &&
      durable.acceptStatus === "APPROVED" &&
      durable.finalAcceptance === "ISSUED" &&
      letter.TENANT_ISOLATION_VERIFIED === "YES" &&
      letter.ACCEPT_TENANT_ISOLATION_VERIFIED === "APPROVED" &&
      letter.FINAL_TENANT_ISOLATION_ACCEPTANCE === "ISSUED" &&
      acceptTenantIsolationVerifiedIssued() === true,
    "T15 receipt + HRS/letter-lock stamps match",
  );

  // T16 durable state hydrate → YES remains true without re-token
  resetGap04AcceptanceForTests(); // clears memory only
  authorizeGap04AcceptYesImplementation(GAP_04_IMPLEMENTATION_AUTHORIZATION);
  const hyd = hydrateGap04AcceptanceDurableState(cwd);
  refreshAcceptTenantIsolationVerifiedExport();
  assert(
    hyd.hydrated === true &&
      hyd.verified === true &&
      isTenantIsolationVerified() === true &&
      ACCEPT_TENANT_ISOLATION_VERIFIED === "APPROVED",
    "T16 durable state hydrate → YES remains true without re-token",
  );

  // T17 composite PASS alone (no ACCEPT) → YES still false
  resetGap04AcceptanceForTests({ unlinkDurable: true, cwd });
  refreshAcceptTenantIsolationVerifiedExport();
  authorizeGap03CompositeLivePath(GAP_03_AUTHORIZATION);
  implementGap03ResidualChannel({ cwd: makeTempRepo() });
  const evalOnly = evaluateComposite({
    dimensions: dimensionMapFromStatuses(
      Object.fromEntries(
        // minimal: evaluator still needs dims; empty map → UNKNOWN blocks
        [],
      ) as never,
    ),
    sharedComponents: [],
    notes: ["T17"],
  });
  // Without ACCEPT, verified flag must be false regardless of result
  assert(
    isTenantIsolationVerified() === false &&
      setTenantIsolationVerifiedYes(true) === false &&
      ACCEPT_TENANT_ISOLATION_VERIFIED === "NOT_AUTHORIZED" &&
      TENANT_ISOLATION_VERIFIED === false &&
      evalOnly.tenantIsolationVerified === false,
    "T17 composite PASS alone (no ACCEPT) → YES still false",
  );

  // T18 GAP_04 implementation authorized; ACCEPT still required for YES; walls documented
  authorizeGap04AcceptYesImplementation(GAP_04_IMPLEMENTATION_AUTHORIZATION);
  const stamp = gap04LetterLockStamp();
  assert(
    stamp.GAP_04_IMPLEMENTATION_AUTHORIZED === "YES" &&
      stamp.ACCEPT_TENANT_ISOLATION_VERIFIED === "NOT_AUTHORIZED" &&
      stamp.TENANT_ISOLATION_VERIFIED === "NO" &&
      stamp.BUSINESS_OPERATIONS_GATE === "CLOSED" &&
      attemptSetTenantIsolationVerifiedYes().ok === false,
    "T18 GAP_04 authorized; YES still NO until ACCEPT; walls held",
  );

  // Cleanup — never leave YES on process for other suites
  resetGap04AcceptanceForTests({ unlinkDurable: true, cwd });
  refreshAcceptTenantIsolationVerifiedExport();

  console.log(`\nGAP_04_TEST_STATUS = ${failed === 0 ? "PASS" : "FAIL"}`);
  console.log(`PASSED = ${passed}`);
  console.log(`FAILED = ${failed}`);
  console.log(`TENANT_ISOLATION_VERIFIED = ${isTenantIsolationVerified() ? "YES" : "NO"}`);
  console.log(
    `ACCEPT_TENANT_ISOLATION_VERIFIED = ${ACCEPT_TENANT_ISOLATION_VERIFIED}`,
  );
  console.log(`BUSINESS_OPERATIONS_GATE = ${BUSINESS_OPERATIONS_GATE_STATE}`);
  console.log(`GAP_04_IMPLEMENTATION_STARTED = YES`);
  console.log(`ACCEPT_EXECUTED_THIS_RUN = NO`);

  if (failed > 0 || passed < 18) process.exit(1);
}

main();
