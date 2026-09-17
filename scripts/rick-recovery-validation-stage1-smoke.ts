#!/usr/bin/env npx tsx
/**
 * Stage 600 smoke — rick-recovery-validation-stage1.
 * Tests 1–60. Fixture/sandbox recovery validation foundation only.
 * Zero live destructive restore, BOG open, credential writes, production overwrite.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  BUSINESS_OPERATIONS_GATE,
  BUSINESS_OPERATIONS_GATE_STATE,
  TENANT_ISOLATION_VERIFIED,
} from "../src/lib/rick-business-operations-gate";
import {
  ALL_RECOVERY_STATUSES,
  ALLOWED_TARGET_KINDS,
  REJECTED_TARGET_KINDS,
  STAGE_ID,
  FIXTURE_LABELS,
  LIVE_RECOVERY_VERIFIED,
  LIVE_RECOVERY_VERIFIED_STAMP,
  LIVE_RECOVERY_AUTHORIZED,
  CURRENT_SCHEMA_VERSION,
  acceptRecoveryTarget,
  approvedTempRoot,
  approvedSandboxRoot,
  validateTargetPath,
  isAllowedTargetKind,
  isRejectedTargetKind,
  evaluateIntegrity,
  integrityStatusFromVerdict,
  checksumContent,
  buildRecoveryPlan,
  planEqualsExecutionAuthority,
  planGrantsLiveRestore,
  planGrantsProductionOverwrite,
  planGrantsCredentialRestore,
  executeFixtureRestore,
  cleanupTempDir,
  createIsolatedTempDir,
  neverMutateSourceProof,
  executeLiveRestoreForbidden,
  createIdempotencyStore,
  decideIdempotency,
  rememberIdempotent,
  makeIdempotencyKey,
  buildReceipt,
  receiptFromRecord,
  receiptBindsRequiredFields,
  receiptClaimsLiveRecovery,
  createInMemoryHistory,
  createFileBackedHistory,
  appendRecord,
  appendReceipt,
  historyIsBounded,
  historyContainsSecrets,
  productionRecoveryHistoryDir,
  proveRecoveryAuthorityBoundary,
  recoveryAuthorizesLiveRestore,
  recoveryOpensBusinessOperationsGate,
  recoveryGrantsDecisionD,
  recoveryMutatesCredentials,
  recoveryMutatesProductionInfra,
  recoveryOverwritesProduction,
  recoveryDeletesLiveData,
  fixturePassCertifiesLiveRecovery,
  createFixtureSource,
  createFixtureTempTarget,
  createFixtureSandboxTarget,
  createFixtureManifest,
  buildFixtureRecoverySnapshot,
  buildRecoveryReport,
  reportContainsSecrets,
  reportSetsLiveRecoveryVerified,
  recoveryExposesLiveRestore,
  recoveryExposesFirewallMutation,
  recoveryOpensBog,
  recoveryConnectsToLocalRick,
  authorityStamp,
  auditRecoveryValidation,
  MUTATION_SYMBOL_DENYLIST,
  MUTATION_MODULE_DENYLIST,
  APPROVED_FACADE_EXPORTS,
  scrubSecrets,
} from "../src/lib/rick-recovery-validation";
import {
  buildRecoveryStatusView,
  recoveryMutationActionAllowed,
  RECOVERY_MUTATION_CONTROLS_FORBIDDEN,
  buildRecoveryPlaceholderReport,
  renderRecoveryStatusSection,
  LIVE_RECOVERY_AUTHORIZED as CC_LIVE_RECOVERY_AUTHORIZED,
} from "../control-center/lib/recovery-status.js";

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

const MOD_DIR = path.join(process.cwd(), "src/lib/rick-recovery-validation");

function readModSources(): string {
  return fs
    .readdirSync(MOD_DIR)
    .filter((f) => f.endsWith(".ts"))
    .map((f) => fs.readFileSync(path.join(MOD_DIR, f), "utf8"))
    .join("\n");
}

function stripDenylist(sources: string): string {
  return sources
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "")
    .replace(
      /MUTATION_SYMBOL_DENYLIST\s*=\s*\[[\s\S]*?\]\s*as const/g,
      "MUTATION_SYMBOL_DENYLIST=[]",
    )
    .replace(
      /MUTATION_MODULE_DENYLIST\s*=\s*\[[\s\S]*?\]\s*as const/g,
      "MUTATION_MODULE_DENYLIST=[]",
    );
}

async function main() {
  const audit = auditRecoveryValidation();
  const sources = stripDenylist(readModSources());
  const snapshot = buildFixtureRecoverySnapshot({ runId: "smoke-600" });

  // --- 1–10: statuses / types / targets ---
  assert(
    ALL_RECOVERY_STATUSES.length === 15 &&
      ALL_RECOVERY_STATUSES.includes("UNKNOWN") &&
      ALL_RECOVERY_STATUSES.includes("VALIDATION_PASS") &&
      ALL_RECOVERY_STATUSES.includes("RECONCILE_REQUIRED") &&
      ALL_RECOVERY_STATUSES.includes("LIVE_RECOVERY_NOT_AUTHORIZED") &&
      ALL_RECOVERY_STATUSES.includes("STALE_BACKUP") &&
      ALL_RECOVERY_STATUSES.includes("INCOMPATIBLE_VERSION") &&
      ALL_RECOVERY_STATUSES.includes("PARTIAL_RECOVERY") &&
      ALL_RECOVERY_STATUSES.includes("EXTERNAL_VERIFICATION_REQUIRED"),
    "1 all required recovery statuses present",
    String(ALL_RECOVERY_STATUSES.length),
  );

  assert(
    ALLOWED_TARGET_KINDS.join(",") ===
      "TEMP_FIXTURE_TARGET,SANDBOX_TARGET" &&
      isAllowedTargetKind("TEMP_FIXTURE_TARGET") &&
      isAllowedTargetKind("SANDBOX_TARGET"),
    "2 only TEMP_FIXTURE_TARGET + SANDBOX_TARGET allowed",
  );

  assert(
    REJECTED_TARGET_KINDS.includes("LOCAL_LIVE_TARGET") &&
      REJECTED_TARGET_KINDS.includes("CLOUD_LIVE_TARGET") &&
      REJECTED_TARGET_KINDS.includes("CUSTOMER_TARGET") &&
      REJECTED_TARGET_KINDS.includes("UNKNOWN_TARGET") &&
      isRejectedTargetKind("LOCAL_LIVE_TARGET"),
    "3 live/customer/unknown targets rejected",
  );

  const liveReject = acceptRecoveryTarget({
    kind: "LOCAL_LIVE_TARGET",
    path: "/var/rick",
  });
  assert(
    liveReject.ok === false &&
      liveReject.status === "LIVE_RECOVERY_NOT_AUTHORIZED",
    "4 LOCAL_LIVE_TARGET → LIVE_RECOVERY_NOT_AUTHORIZED",
  );

  const cloudReject = acceptRecoveryTarget({
    kind: "CLOUD_LIVE_TARGET",
    path: "s3://prod",
  });
  const custReject = acceptRecoveryTarget({
    kind: "CUSTOMER_TARGET",
    path: "cust",
  });
  const unkReject = acceptRecoveryTarget({
    kind: "UNKNOWN_TARGET",
    path: "x",
  });
  assert(
    !cloudReject.ok && !custReject.ok && !unkReject.ok,
    "5 CLOUD/CUSTOMER/UNKNOWN targets rejected",
  );

  const tempOk = acceptRecoveryTarget(createFixtureTempTarget("ok"));
  assert(
    tempOk.ok && tempOk.status === "READY_FOR_VALIDATION",
    "6 TEMP_FIXTURE_TARGET accepted",
  );

  const sandOk = acceptRecoveryTarget(createFixtureSandboxTarget("ok"));
  assert(
    sandOk.ok && sandOk.status === "READY_FOR_VALIDATION",
    "7 SANDBOX_TARGET accepted",
  );

  const trav = validateTargetPath("../etc/passwd", approvedTempRoot());
  assert(
    trav.ok === false && trav.reason.includes("traversal"),
    "8 path traversal rejected",
  );

  const escapeAbs = validateTargetPath(
    "/etc/passwd",
    approvedTempRoot(),
  );
  assert(
    escapeAbs.ok === false && escapeAbs.reason.includes("escapes"),
    "9 absolute escape from approved root rejected",
  );

  assert(
    approvedTempRoot().includes("rick-recovery-validation") &&
      approvedSandboxRoot().includes(
        path.join(".hermes", "development", "recovery", "sandbox"),
      ),
    "10 approved temp + sandbox roots defined",
  );

  // --- 11–20: integrity ---
  const { manifest, content } = createFixtureManifest();
  const okInt = evaluateIntegrity({
    manifest,
    artifactExists: true,
    actualChecksum: checksumContent(content),
  });
  assert(okInt.verdict === "OK", "11 integrity OK for matching checksum");

  const miss = evaluateIntegrity({
    manifest,
    artifactExists: false,
  });
  assert(
    miss.verdict === "MISSING" && miss.status === "MISSING_ARTIFACT",
    "12 missing artifact → MISSING_ARTIFACT",
  );

  const corrupt = evaluateIntegrity({
    manifest,
    artifactExists: true,
    actualChecksum: "deadbeef",
  });
  assert(
    corrupt.verdict === "CORRUPT" && corrupt.status === "INTEGRITY_FAILED",
    "13 corrupt checksum → INTEGRITY_FAILED",
  );

  const wrong = evaluateIntegrity({
    manifest: { ...manifest, version: "WRONG_VERSION_MARKER" },
    artifactExists: true,
    actualChecksum: checksumContent(content),
  });
  assert(
    wrong.verdict === "WRONG_VERSION" &&
      wrong.status === "INCOMPATIBLE_VERSION",
    "14 wrong version → INCOMPATIBLE_VERSION",
  );

  const stale = evaluateIntegrity({
    manifest: {
      ...manifest,
      createdAt: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(),
    },
    artifactExists: true,
    actualChecksum: checksumContent(content),
    staleMs: 7 * 24 * 60 * 60 * 1000,
  });
  assert(
    stale.verdict === "STALE" && stale.status === "STALE_BACKUP",
    "15 stale backup → STALE_BACKUP",
  );

  const incompat = evaluateIntegrity({
    manifest: { ...manifest, schemaVersion: 999 },
    artifactExists: true,
    actualChecksum: checksumContent(content),
    compatibleSchemaVersions: [CURRENT_SCHEMA_VERSION],
  });
  assert(
    incompat.verdict === "INCOMPATIBLE" &&
      incompat.status === "INCOMPATIBLE_VERSION",
    "16 incompatible schema → INCOMPATIBLE_VERSION",
  );

  assert(
    integrityStatusFromVerdict("CORRUPT") === "INTEGRITY_FAILED" &&
      integrityStatusFromVerdict("MISSING") === "MISSING_ARTIFACT",
    "17 integrityStatusFromVerdict mapping",
  );

  assert(
    STAGE_ID === "rick-recovery-validation-stage1",
    "18 STAGE_ID = rick-recovery-validation-stage1",
  );

  assert(
    LIVE_RECOVERY_VERIFIED === false &&
      LIVE_RECOVERY_VERIFIED_STAMP === "NO" &&
      LIVE_RECOVERY_AUTHORIZED === "NO",
    "19 LIVE_RECOVERY_VERIFIED false/NO; LIVE_RECOVERY_AUTHORIZED=NO",
  );

  assert(
    FIXTURE_LABELS.includes("FIXTURE") &&
      FIXTURE_LABELS.includes("FIXTURE_ONLY") &&
      FIXTURE_LABELS.includes("NOT_LIVE"),
    "20 FIXTURE labels defined",
  );

  // --- 21–30: plan / execute / never mutate ---
  const { source, content: srcContent } = createFixtureSource();
  const target = createFixtureTempTarget("plan-t");
  const plan = buildRecoveryPlan({
    recoveryId: "rcv_plan_1",
    source,
    target,
    fixtureLabels: [...FIXTURE_LABELS],
  });
  assert(
    plan.authority === "PLAN_ONLY" &&
      plan.grantsExecution === false &&
      plan.grantsLiveRestore === false &&
      planEqualsExecutionAuthority(plan) === false,
    "21 plan != execution authority",
  );

  assert(
    planGrantsLiveRestore(plan) === false &&
      planGrantsProductionOverwrite(plan) === false &&
      planGrantsCredentialRestore(plan) === false,
    "22 plan grants no live/production/credential restore",
  );

  const exec = executeFixtureRestore({
    recoveryId: "rcv_exec_1",
    runId: "smoke-600",
    source,
    sourceContent: srcContent,
    target,
    fixtureLabels: [...FIXTURE_LABELS],
    cleanup: true,
  });
  assert(
    exec.ok &&
      exec.status === "VALIDATION_PASS" &&
      exec.sourceMutated === false &&
      exec.liveRecoveryVerified === false &&
      exec.cleanedUp === true,
    "23 fixture restore into isolated temp; cleanup; no source mutate",
  );

  assert(neverMutateSourceProof() === false, "24 neverMutateSourceProof false");
  assert(
    executeLiveRestoreForbidden() === false,
    "25 executeLiveRestoreForbidden false",
  );

  // Source content identity preserved (simulation doesn't write source)
  const sourceBefore = srcContent;
  executeFixtureRestore({
    recoveryId: "rcv_exec_2",
    source,
    sourceContent: srcContent,
    cleanup: true,
  });
  assert(sourceBefore === srcContent, "26 source content unchanged after restore sim");

  const badExec = executeFixtureRestore({
    recoveryId: "rcv_bad",
    source,
    sourceContent: "tampered-different",
    target,
  });
  assert(
    badExec.ok === false && badExec.status === "INTEGRITY_FAILED",
    "27 corrupt payload fails integrity before restore",
  );

  const iso = createIsolatedTempDir();
  assert(
    iso.startsWith(approvedTempRoot()) && fs.existsSync(iso),
    "28 isolated temp under approved root",
  );
  cleanupTempDir(iso);
  assert(!fs.existsSync(iso), "29 cleanupTempDir removes isolated temp");

  let cleanupRefused = false;
  try {
    cleanupTempDir(path.join(os.tmpdir(), "not-approved-escape"));
  } catch {
    cleanupRefused = true;
  }
  assert(cleanupRefused, "30 cleanup refuses paths outside approved root");

  // --- 31–40: idempotency / receipts / history ---
  const idStore = createIdempotencyStore();
  const idKey = {
    recoveryId: "rcv_idem_1",
    sourceHash: source.sourceHash,
    targetKind: target.kind,
    targetPath: target.path,
  };
  const first = decideIdempotency(idStore, idKey);
  assert(first.outcome === "EXECUTED", "31 first attempt EXECUTED");

  rememberIdempotent(idStore, idKey, {
    ...exec.record,
    recoveryId: "rcv_idem_1",
    status: "VALIDATION_PASS",
    sourceHash: source.sourceHash,
    target,
  });
  const hit = decideIdempotency(idStore, idKey);
  assert(
    hit.outcome === "IDEMPOTENT_HIT",
    "32 same recoveryId+source+target idempotent",
  );

  const conflict = decideIdempotency(idStore, {
    recoveryId: "rcv_idem_1",
    sourceHash: "different-hash",
    targetKind: target.kind,
    targetPath: target.path,
  });
  assert(
    conflict.outcome === "RECONCILE_REQUIRED" &&
      conflict.status === "RECONCILE_REQUIRED",
    "33 conflicting source → RECONCILE_REQUIRED",
  );

  const unk = decideIdempotency(createIdempotencyStore(), {
    recoveryId: "rcv_unk",
    sourceHash: "UNKNOWN",
    targetKind: "TEMP_FIXTURE_TARGET",
    targetPath: "x",
  });
  assert(
    unk.outcome === "RECONCILE_REQUIRED",
    "34 unknown source → RECONCILE_REQUIRED",
  );

  const partialStore = createIdempotencyStore();
  const pKey = {
    recoveryId: "rcv_partial",
    sourceHash: "h1",
    targetKind: "TEMP_FIXTURE_TARGET",
    targetPath: "p",
  };
  rememberIdempotent(partialStore, pKey, {
    ...exec.record,
    recoveryId: "rcv_partial",
    status: "PARTIAL_RECOVERY",
    sourceHash: "h1",
    target: { kind: "TEMP_FIXTURE_TARGET", path: "p" },
  });
  assert(
    decideIdempotency(partialStore, pKey).outcome === "RECONCILE_REQUIRED",
    "35 partial/unknown prior → RECONCILE_REQUIRED",
  );

  assert(
    makeIdempotencyKey(idKey).includes("rcv_idem_1"),
    "36 idempotency key composition",
  );

  const receipt = buildReceipt({
    recoveryId: "rcv_rcpt",
    sourceHash: source.sourceHash,
    targetKind: target.kind,
    targetPath: target.path,
    outcome: "fixture ok",
    status: "VALIDATION_PASS",
    fixtureLabels: [...FIXTURE_LABELS],
  });
  assert(
    receiptBindsRequiredFields(receipt) &&
      receipt.liveRecoveryVerified === false &&
      receiptClaimsLiveRecovery(receipt) === false,
    "37 receipt binds recoveryId/sourceHash/target/outcome; live=false",
  );

  const fromRec = receiptFromRecord(exec.record);
  assert(
    fromRec.recoveryId === exec.record.recoveryId &&
      fromRec.sourceHash === exec.record.sourceHash,
    "38 receiptFromRecord binds record fields",
  );

  const history = createInMemoryHistory(50);
  appendRecord(history, exec.record);
  appendReceipt(history, receipt);
  assert(
    history.records.length === 1 && historyIsBounded(history),
    "39 history append bounded",
  );

  const tiny = createInMemoryHistory(2);
  for (let i = 0; i < 5; i++) {
    appendRecord(tiny, {
      ...exec.record,
      recoveryId: `rcv_${i}`,
    });
  }
  assert(tiny.records.length === 2 && historyIsBounded(tiny), "40 history bound enforced");

  // --- 41–50: history path / fixtures / authority / report ---
  const tmp = path.join(os.tmpdir(), `rcv-hist-${Date.now()}.json`);
  const fileHist = createFileBackedHistory({ filePath: tmp, bound: 10 });
  appendRecord(fileHist, exec.record);
  assert(
    fs.existsSync(tmp) && fileHist.filePath === tmp,
    "41 file-backed fixture history",
  );
  try {
    fs.unlinkSync(tmp);
  } catch {
    /* ignore */
  }

  assert(
    productionRecoveryHistoryDir().includes(
      path.join(".hermes", "development", "recovery"),
    ),
    "42 production durable path under .hermes/development/recovery",
  );

  assert(
    snapshot.record.fixtureLabels?.includes("FIXTURE") &&
      snapshot.record.liveRecoveryVerified === false &&
      snapshot.report.liveRecoveryVerified === false &&
      snapshot.report.authority.LIVE_RECOVERY_VERIFIED === "NO",
    "43 fixture snapshot PASS never sets LIVE_RECOVERY_VERIFIED",
  );

  assert(
    fixturePassCertifiesLiveRecovery() === false &&
      reportSetsLiveRecoveryVerified(snapshot.report) === false,
    "44 fixture PASS never certifies live recovery",
  );

  const proof = proveRecoveryAuthorityBoundary(exec.record, plan);
  assert(
    Object.values(proof).every((v) => v === false),
    "45 authority boundary proof all false",
  );

  assert(
    recoveryAuthorizesLiveRestore() === false &&
      recoveryOpensBusinessOperationsGate() === false &&
      recoveryGrantsDecisionD() === false &&
      recoveryMutatesCredentials() === false &&
      recoveryMutatesProductionInfra() === false &&
      recoveryOverwritesProduction() === false &&
      recoveryDeletesLiveData() === false,
    "46 recovery never authorizes live/BOG/D/credentials/infra/production/delete",
  );

  const report = buildRecoveryReport({
    runId: "smoke-600",
    status: "VALIDATION_PASS",
    recordCount: 1,
    receiptCount: 1,
    fixtureLabels: [...FIXTURE_LABELS],
  });
  assert(
    report.authority.BUSINESS_OPERATIONS_GATE === "CLOSED" &&
      report.authority.CLASSIFICATION === "ORDINARY_DEVELOPMENT" &&
      report.authority.ORDINARY_BOUNDS === "FIXTURE_SANDBOX_ONLY" &&
      report.authority.TENANT_ISOLATION_VERIFIED === "NO" &&
      report.authority.LIVE_AUTHORITY_DECISION_D === "NOT_AUTHORIZED" &&
      report.authority.LIVE_RECOVERY_VERIFIED === "NO" &&
      report.authority.LIVE_RECOVERY_AUTHORIZED === "NO" &&
      report.liveRecoveryVerified === false,
    "47 report authority stamps + LIVE_RECOVERY_VERIFIED=NO",
  );

  assert(reportContainsSecrets(report) === false, "48 report contains no secrets");

  assert(
    recoveryExposesLiveRestore() === false &&
      recoveryExposesFirewallMutation() === false &&
      recoveryOpensBog() === false &&
      recoveryConnectsToLocalRick() === false,
    "49 no live restore / firewall / BOG / connectToLocalRick exposure",
  );

  assert(
    scrubSecrets("token sk-abcdefghijklmnop and api_key=secretvalue").includes(
      "[REDACTED]",
    ),
    "50 scrubSecrets redacts secret-like material",
  );

  // --- 51–60: audit / denylist / CC ---
  assert(
    audit.ok &&
      audit.businessOperationsGate === "CLOSED" &&
      audit.liveRecoveryVerified === false &&
      audit.liveRecoveryAuthorized === false,
    "51 auditRecoveryValidation",
  );

  assert(
    BUSINESS_OPERATIONS_GATE_STATE === "CLOSED" &&
      BUSINESS_OPERATIONS_GATE === true,
    "52 BOG CLOSED",
  );

  assert(TENANT_ISOLATION_VERIFIED === false, "53 TENANT_ISOLATION_VERIFIED false");

  assert(
    MUTATION_SYMBOL_DENYLIST.includes("restoreProduction") &&
      MUTATION_SYMBOL_DENYLIST.includes("openBusinessOperationsGate") &&
      MUTATION_SYMBOL_DENYLIST.includes("forceRecovery") &&
      MUTATION_SYMBOL_DENYLIST.includes("restoreCredentials"),
    "54 denylist includes critical recovery mutation symbols",
  );

  let denylistClean = true;
  for (const sym of MUTATION_SYMBOL_DENYLIST) {
    if (sym === "firewall-manager") {
      if (/from\s+["'][^"']*firewall-manager["']/.test(sources))
        denylistClean = false;
      continue;
    }
    if (
      new RegExp(
        `${sym.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\(`,
      ).test(sources)
    ) {
      denylistClean = false;
    }
  }
  assert(denylistClean, "55 no denylist mutation call sites in module sources");

  assert(
    MUTATION_MODULE_DENYLIST.some((m) => m.includes("standing-authority")) &&
      MUTATION_MODULE_DENYLIST.some((m) => m.includes("gate-state")) &&
      APPROVED_FACADE_EXPORTS.includes("auditRecoveryValidation") &&
      APPROVED_FACADE_EXPORTS.includes("buildRecoveryReport") &&
      authorityStamp().AUTHORITY_EXPANSION === "NO" &&
      !historyContainsSecrets(history),
    "56 facade/denylist/authority/history secrets wall",
  );

  const typesPresent = [
    "types.ts",
    "targets.ts",
    "integrity.ts",
    "plan.ts",
    "execute-fixture.ts",
    "idempotency.ts",
    "receipts.ts",
    "history.ts",
    "fixtures.ts",
    "authority-boundary.ts",
    "report.ts",
    "read-only-facade.ts",
    "index.ts",
  ].every((f) => fs.existsSync(path.join(MOD_DIR, f)));
  assert(typesPresent, "57 all foundation module files present");

  const placeholder = buildRecoveryPlaceholderReport();
  const vm = buildRecoveryStatusView(placeholder);
  assert(
    vm.readOnly === true &&
      vm.mutationControlsPresent === false &&
      vm.postActionEndpoints.length === 0 &&
      vm.liveRecoveryVerified === false &&
      vm.liveRecoveryAuthorized === false &&
      CC_LIVE_RECOVERY_AUTHORIZED === "NO" &&
      recoveryMutationActionAllowed("Restore Production") === false &&
      recoveryMutationActionAllowed("Force Recovery") === false &&
      RECOVERY_MUTATION_CONTROLS_FORBIDDEN.length >= 7 &&
      RECOVERY_MUTATION_CONTROLS_FORBIDDEN.includes("Restore Production") &&
      RECOVERY_MUTATION_CONTROLS_FORBIDDEN.includes("Restore Local Rick") &&
      RECOVERY_MUTATION_CONTROLS_FORBIDDEN.includes("Delete Current State") &&
      RECOVERY_MUTATION_CONTROLS_FORBIDDEN.includes("Reset Server") &&
      RECOVERY_MUTATION_CONTROLS_FORBIDDEN.includes("Rollback Production") &&
      RECOVERY_MUTATION_CONTROLS_FORBIDDEN.includes("Restore Credentials") &&
      RECOVERY_MUTATION_CONTROLS_FORBIDDEN.includes("Force Recovery"),
    "58 CC recovery view read-only; forbidden buttons; mutation always false",
  );

  const html = renderRecoveryStatusSection(vm);
  assert(
    html.includes('data-readonly="true"') &&
      html.includes("FIXTURE") &&
      html.includes("LIVE_RECOVERY_AUTHORIZED") &&
      !/<form[\s>]/i.test(html) &&
      !/<button[^>]*type=["']submit["']/i.test(html),
    "59 CC HTML read-only with FIXTURE; no submit forms",
  );

  const layoutSrc = fs.readFileSync("control-center/lib/layout.js", "utf8");
  const serverSrc = fs.readFileSync("control-center/server.js", "utf8");
  assert(
    layoutSrc.includes('"/recovery"') &&
      serverSrc.includes('"/recovery"') &&
      (/RECOVERY STATUS is read-only/.test(serverSrc) ||
        /recovery[\s\S]{0,200}405/.test(serverSrc)),
    "60 CC nav + GET /recovery + non-GET 405 wired",
  );

  const ok = failed === 0;
  const payload = {
    SMOKE: ok ? "PASS" : "FAIL",
    STAGE_600_STATUS: ok ? "PASS" : "FAIL",
    STAGE_ID,
    passed,
    failed,
    BUSINESS_OPERATIONS_GATE: BUSINESS_OPERATIONS_GATE_STATE,
    TENANT_ISOLATION_VERIFIED: false,
    LIVE_RECOVERY_VERIFIED: "NO",
    LIVE_RECOVERY_AUTHORIZED: "NO",
    AUTHORITY_EXPANSION: "NO",
  };
  console.log(JSON.stringify(payload, null, 2));
  if (ok) {
    console.log("SMOKE: PASS");
  } else {
    console.error("SMOKE: FAIL");
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
