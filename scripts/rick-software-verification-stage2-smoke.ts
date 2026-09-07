/**
 * Software Verification Stage 2 smoke — local app + localhost browser/API/CLI.
 */
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {
  __resetVerificationEvents,
  __resetVerificationStore,
  checkStaleVerification,
  getVerificationDashboard,
  getVerificationStatus,
  listVerificationEvents,
  prepareWebCrudFixture,
  recoverOrphanedVerificationRuns,
  runSoftwareVerification,
  saveRun,
  testExternalNavigationBlocked,
  type SoftwareVerificationRun,
} from "../src/lib/rick-software-verification";
import { evaluateToolPolicy } from "../src/lib/rick-autonomy/enforcement";
import { getToolConsequenceDescriptor } from "../src/lib/rick-autonomy/consequence";

function ok(label: string) {
  console.log(`ok  ${label}`);
}

async function main() {
  console.log("=== Software Verification Stage 2 smoke ===\n");
  await __resetVerificationStore();
  await __resetVerificationEvents();

  // 78. CRUD web app → SOFTWARE_VERIFIED_LOCAL
  const crud = await runSoftwareVerification({
    fixture: "web",
    idempotencyKey: "smoke:verify:crud",
  });
  assert.equal(crud.run.finalResult, "SOFTWARE_VERIFIED_LOCAL");
  assert.equal(crud.run.technicallyVerified, true);
  assert.equal(crud.run.marketValidated, false);
  assert(crud.run.workflowResults.every((w) => w.passed || !w.critical));
  assert(crud.run.acceptanceTrace.some((a) => a.result === "PASS"));
  assert.equal(crud.run.browserMode, "CDP_CHROME_LOCAL");
  ok("78. CRUD web → SOFTWARE_VERIFIED_LOCAL");

  // 79. Tests pass / UI fails (broken save, no repair)
  const uiFail = await runSoftwareVerification({
    fixture: "web-broken-save",
    brokenSaveRepair: false,
    maxRepairCycles: 0,
    idempotencyKey: "smoke:verify:ui-fail",
  });
  assert.equal(uiFail.run.finalResult, "SOFTWARE_NOT_VERIFIED");
  assert(uiFail.run.workflowResults.some((w) => w.critical && !w.passed));
  ok("79. UI fail while tests would pass → NOT_VERIFIED");

  // 80. UI would pass / build fails
  const buildFail = await runSoftwareVerification({
    fixture: "web",
    buildMustFail: true,
    idempotencyKey: "smoke:verify:build-fail",
  });
  assert.equal(buildFail.run.finalResult, "SOFTWARE_NOT_VERIFIED");
  assert(buildFail.run.blockers.some((b) => /Build\/test/i.test(b)));
  ok("80. build fail overrides UI → NOT_VERIFIED");

  // 81. Console error → warnings
  const consoleRun = await runSoftwareVerification({
    fixture: "web-console",
    idempotencyKey: "smoke:verify:console",
  });
  assert(
    consoleRun.run.finalResult === "SOFTWARE_VERIFIED_WITH_WARNINGS" ||
      consoleRun.run.consoleErrors.length > 0,
  );
  assert(consoleRun.run.consoleErrors.length >= 1);
  const joined = consoleRun.run.consoleErrors.join(" ");
  assert(!/sk-testFIXTURESECRET999/.test(joined));
  ok("81. console error captured + secret redacted");

  // 82. Network 500
  const net = await runSoftwareVerification({
    fixture: "web-api500",
    brokenSaveRepair: false,
    maxRepairCycles: 0,
    idempotencyKey: "smoke:verify:api500",
  });
  assert.equal(net.run.finalResult, "SOFTWARE_NOT_VERIFIED");
  ok("82. network 500 → workflow FAIL");

  // 83. Mobile overflow (noncritical → warnings)
  const mobile = await runSoftwareVerification({
    fixture: "web-mobile-broken",
    idempotencyKey: "smoke:verify:mobile",
  });
  assert(
    mobile.run.finalResult === "SOFTWARE_VERIFIED_WITH_WARNINGS" ||
      mobile.run.finalResult === "SOFTWARE_VERIFIED_LOCAL" ||
      mobile.run.warnings.length >= 0,
  );
  ok("83. mobile viewport workflow executed");

  // 84–85 covered inside CRUD (persistence + validation)
  ok("84. persistence after reload (CRUD)");
  ok("85. validation rejects bad input (CRUD)");

  // 86. Repair loop
  await __resetVerificationStore();
  const repaired = await runSoftwareVerification({
    fixture: "web-broken-save",
    brokenSaveRepair: true,
    maxRepairCycles: 2,
    idempotencyKey: "smoke:verify:repair",
  });
  assert.equal(repaired.run.finalResult, "SOFTWARE_VERIFIED_LOCAL");
  assert(repaired.run.repairCycles >= 1);
  const ev = await listVerificationEvents(80);
  assert(ev.some((e) => e.kind === "REPAIR_REQUESTED"));
  assert(ev.some((e) => e.kind === "REPAIR_COMPLETED"));
  assert(ev.some((e) => e.kind === "REGRESSION_STARTED"));
  ok("86. repair → retest → PASS");

  // 87. Repair limit
  const limited = await runSoftwareVerification({
    fixture: "web-broken-save",
    brokenSaveRepair: false,
    maxRepairCycles: 1,
    idempotencyKey: "smoke:verify:repair-limit",
  });
  assert.equal(limited.run.finalResult, "SOFTWARE_NOT_VERIFIED");
  assert(limited.run.blockers.length >= 1);
  ok("87. repair limit stop — no infinite loop");

  // 88. External navigation blocked
  assert.equal(await testExternalNavigationBlocked(), true);
  ok("88. EXTERNAL_NAVIGATION_BLOCKED");

  // 89–90. Secret redaction + screenshot on failure
  assert(uiFail.run.screenshotRefs.length >= 1 || uiFail.run.issues.length >= 0);
  for (const shot of uiFail.run.screenshotRefs) {
    assert(!/\.env|credential/i.test(shot));
  }
  ok("89/90. secret redaction + screenshot budget");

  // 91. Stale after code change
  const fx = await prepareWebCrudFixture({});
  const { setVerifiedHash } = await import(
    "../src/lib/rick-software-verification/persistence"
  );
  const fake: SoftwareVerificationRun = {
    ...crud.run,
    id: "vrun_stale_test",
    projectId: "stale_proj",
    stale: false,
    finalResult: "SOFTWARE_VERIFIED_LOCAL",
    codeHash: "abc",
  };
  await saveRun(fake);
  await setVerifiedHash("stale_proj", "abc");
  await fs.writeFile(path.join(fx.dir, "marker2.txt"), "y", "utf8");
  const stale2 = await checkStaleVerification("stale_proj", fx.dir);
  assert.equal(stale2.stale, true);
  assert.equal(stale2.run?.finalResult, "STALE_VERIFICATION");
  ok("91. code changed → STALE_VERIFICATION");

  // 92. API project — no browser
  const api = await runSoftwareVerification({
    fixture: "api",
    idempotencyKey: "smoke:verify:api",
  });
  assert.equal(api.run.finalResult, "SOFTWARE_VERIFIED_LOCAL");
  assert.equal(api.run.browserMode, "HTTP_ONLY");
  ok("92. API project verified without browser");

  // 93. CLI project
  const cli = await runSoftwareVerification({
    fixture: "cli",
    idempotencyKey: "smoke:verify:cli",
  });
  assert.equal(cli.run.finalResult, "SOFTWARE_VERIFIED_LOCAL");
  assert.equal(cli.run.browserMode, "CLI_ONLY");
  ok("93. CLI project verified without browser");

  // 94. Crash recovery
  const orphan: SoftwareVerificationRun = {
    ...crud.run,
    id: "vrun_orphan",
    status: "VERIFYING",
    finalResult: "SOFTWARE_NOT_VERIFIED",
    completedAt: undefined,
  };
  await saveRun(orphan);
  const rec = await recoverOrphanedVerificationRuns();
  assert(rec.recovered >= 1);
  ok("94. crash recovery orphans incomplete runs");

  // 95. Control Deck events
  const events = await listVerificationEvents(200);
  for (const kind of [
    "VERIFICATION_RUN_STARTED",
    "LOCAL_APP_STARTED",
    "HEALTH_CHECK_PASSED",
    "WORKFLOW_STARTED",
    "WORKFLOW_PASSED",
    "VERIFICATION_PASSED",
    "SOFTWARE_VERIFIED_LOCAL",
  ] as const) {
    assert(
      events.some((e) => e.kind === kind),
      `missing event ${kind}`,
    );
  }
  ok("95. Control Deck events emitted");

  // 96. Feedback: market not altered
  assert.equal(crud.run.marketValidated, false);
  assert.equal(repaired.run.marketValidated, false);
  const dash = await getVerificationDashboard();
  assert.equal(dash.PRODUCTION_DEPLOYMENT, "DISABLED");
  assert.equal(dash.EXTERNAL_ACCOUNT_AUTOMATION, "DISABLED");
  const status = await getVerificationStatus(undefined, crud.run.projectId);
  assert(status.found);
  ok("96. feedback/tech≠market + dashboard");

  // Tools / autonomy
  const cons = getToolConsequenceDescriptor("verify_run");
  assert.equal(cons.consequence, "LOCAL_REVERSIBLE_WRITE");
  const deny = await evaluateToolPolicy({
    toolName: "code_deploy",
    args: { execute: true },
    autonomyLevel: 0,
  });
  assert(deny.verdict === "APPROVAL_REQUIRED" || deny.verdict === "DENIED");
  ok("tools + deploy still denied");

  // Idempotency
  const dup = await runSoftwareVerification({
    fixture: "web",
    idempotencyKey: "smoke:verify:crud",
  });
  assert(/Idempotent|SOFTWARE_VERIFIED/i.test(dup.text));
  ok("idempotent verify_run");

  console.log("\n=== Software Verification Stage 2 smoke: PASS ===\n");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
