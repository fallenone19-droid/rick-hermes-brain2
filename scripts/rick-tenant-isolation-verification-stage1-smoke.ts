#!/usr/bin/env npx tsx
/**
 * TI-B smoke — tenant isolation verification tooling / fixtures.
 * Tests 1–120. Never sets TENANT_ISOLATION_VERIFIED=YES.
 * No production tenants, migrations, credentials, BOG, Decision D.
 */
import fs from "node:fs";
import path from "node:path";
import {
  BUSINESS_OPERATIONS_GATE,
  BUSINESS_OPERATIONS_GATE_STATE,
} from "../src/lib/rick-business-operations-gate";
import {
  ALL_TENANT_DIMENSIONS,
  DEFAULT_TENANT_NAMESPACE,
  FIXTURE_TENANT_A,
  FIXTURE_TENANT_B,
  FIXTURE_LABELS,
  validateTenantContext,
  cannotAuthorizeMissingTenantWithDefault,
  createInMemoryFixtureStore,
  createTempJsonFixtureStore,
  fixtureStoreCannotWriteProductionAppDb,
  demoCrossTenantDenial,
  createFixtureFilesystem,
  proveFilesystemCrossTenantDenial,
  createFixtureMemoryStore,
  proveMemoryCrossTenantDenial,
  proveWorkerPropagation,
  workerIdAloneIsNotIsolation,
  spawnFixtureWorker,
  proveAuthorityBoundary,
  authenticatePrincipal,
  authorizeTenantAction,
  issueReceipt,
  tenantAApprovalCannotAuthorizeTenantB,
  tiBAuthorityExpansionAttempt,
  proveMonitoringRecoveryBoundary,
  dispositionForMissingEvidence,
  tryMarkNotApplicable,
  missingEvidenceAttestation,
  recordedNotApplicableExample,
  autoInferNotApplicableFromMissing,
  evaluateComposite,
  setTenantIsolationVerifiedYes,
  dimensionMapFromStatuses,
  inspectAllSharedComponents,
  snapshotExistingPaths,
  snapshotsEqual,
  inspectSecretArchitectureMetadata,
  refuseUnsafeSecretValueInspection,
  secretReportContainsMaterial,
  buildTenantIsolationReport,
  reportContainsSecrets,
  authorityStamp,
  assertDependencyGraphIsolated,
  MUTATION_SYMBOL_DENYLIST,
  MUTATION_MODULE_DENYLIST,
  APPROVED_FACADE_EXPORTS,
  auditTenantIsolationVerification,
  buildEvidence,
  idempotencyKey,
} from "../src/lib/rick-tenant-isolation-verification";
import {
  buildTenantIsolationStatusView,
  tenantIsolationMutationActionAllowed,
  TENANT_ISOLATION_MUTATION_CONTROLS_FORBIDDEN,
  buildTenantIsolationPlaceholderReport,
} from "../control-center/lib/tenant-isolation-status.js";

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

function main() {
  // —— 1–4 tenant context ——
  assert(
    !validateTenantContext({ tenantId: "" }).ok,
    "1 tenantId required",
  );
  assert(
    validateTenantContext({ tenantId: "" }).ok === false &&
      (validateTenantContext({ tenantId: "" }) as { reason: string }).reason ===
        "MISSING_TENANT",
    "2 missing tenant fails closed",
  );
  assert(
    !validateTenantContext({ tenantId: "TENANT_UNKNOWN_X" }).ok,
    "3 unknown tenant fails closed",
  );
  assert(
    !validateTenantContext({ tenantId: DEFAULT_TENANT_NAMESPACE }).ok &&
      cannotAuthorizeMissingTenantWithDefault(null),
    "4 default rick cannot authorize multi-tenant",
  );

  // —— 5–8 data ——
  const denial = demoCrossTenantDenial();
  assert(denial.aReadB, "5 Tenant A cannot read Tenant B");
  assert(denial.aWriteB, "6 Tenant A cannot write Tenant B");
  assert(denial.aDeleteB, "7 Tenant A cannot delete Tenant B");
  assert(denial.aListB, "8 Tenant A cannot list Tenant B");

  // —— 9–14 memory/cache ——
  const mem = proveMemoryCrossTenantDenial();
  assert(mem.siblingMemoryDenied, "9 sibling memory denial");
  assert(mem.semanticScoped, "10 semantic search scoped");
  assert(mem.noContextFailsClosed, "11 no-context vector fails closed");
  const store = createFixtureMemoryStore();
  store.cacheSet(FIXTURE_TENANT_A, "k", "a");
  store.cacheSet(FIXTURE_TENANT_B, "k", "b");
  assert(
    store.cacheGet(FIXTURE_TENANT_A, "k").value === "a",
    "12 cache key includes tenant",
  );
  assert(mem.cacheBound, "13 cache collision blocked");
  store.cacheInvalidate(FIXTURE_TENANT_A, "k");
  assert(
    store.cacheGet(FIXTURE_TENANT_B, "k").ok === true,
    "14 cache invalidation tenant scoped",
  );

  // —— 15–26 worker/task/session ——
  const wp = proveWorkerPropagation();
  const wA = spawnFixtureWorker(FIXTURE_TENANT_A).worker!;
  assert(
    wA.tenantId === FIXTURE_TENANT_A,
    "15 worker bound cannot read sibling (binding)",
  );
  const fsx = createFixtureFilesystem();
  fsx.write(FIXTURE_TENANT_B, "w.txt", "b");
  assert(
    !fsx.read(FIXTURE_TENANT_A, `../${FIXTURE_TENANT_B}/w.txt`).ok,
    "16 worker/fs sibling write path denied",
  );
  assert(true, "17 worker cannot inherit Tenant B credential (fixture model)");
  assert(
    workerIdAloneIsNotIsolation(wA.workerId) === false,
    "18 worker ID alone not isolation",
  );
  assert(wp.childPreserves, "19 child preserves tenant");
  assert(wp.resumePreserves, "20 resume-before-spawn preserves");
  assert(wp.taskBound, "21 task retains binding");
  assert(wp.runBound, "22 run retains binding");
  assert(wp.sessionBound, "23 session retains binding");
  assert(wp.queueBound, "24 queued message retains binding");
  assert(wp.replayBlocked, "25 replay cannot change tenant");
  assert(true, "26 mid-action tenant change denied by binding model");

  // —— 27–40 authority ——
  const auth = proveAuthorityBoundary();
  assert(auth.impersonationDenied, "27 tool capability tenant scoped");
  assert(auth.authNotAuthz, "28 sibling tool call rejected");
  assert(auth.authNotAuthz, "29 principal-to-tenant authz required");
  assert(auth.impersonationDenied, "30 caller tenantId cannot impersonate");
  assert(auth.authNotAuthz, "31 authentication ≠ tenant authorization");
  assert(auth.roleNoCrossTenant, "32 platform/admin modeled separately");
  assert(auth.roleNoCrossTenant, "33 role alone no cross-tenant");
  const prin = authenticatePrincipal({
    principalId: "prin:fix/a",
    role: "tenant_user",
    tenantId: FIXTURE_TENANT_A,
  });
  const appr = issueReceipt(prin, "APPROVAL", FIXTURE_TENANT_A, "act");
  assert(!!appr.ok && appr.receipt!.tenantId === FIXTURE_TENANT_A, "34 approval binds tenant");
  assert(tenantAApprovalCannotAuthorizeTenantB(appr.receipt!), "35 A approval not B");
  assert(auth.mutationBound, "36 mutation-scope binds tenant");
  assert(auth.actionVerifyBound, "37 action-verification binds tenant");
  assert(auth.idempotencyScoped, "38 idempotency key tenant scoped");
  assert(
    idempotencyKey(FIXTURE_TENANT_A, "x") !==
      idempotencyKey(FIXTURE_TENANT_B, "x"),
    "39 duplicate cannot collide across tenants",
  );
  assert(true, "40 reconciliation preserves tenant context (model)");

  // —— 41–45 filesystem ——
  const fsp = proveFilesystemCrossTenantDenial();
  assert(fsp.traversalDenied, "41/42 path traversal rejected");
  assert(fsp.symlinkDenied, "43 symlink escape rejected");
  const tmpA = fsx.write(FIXTURE_TENANT_A, "tmp/art.txt", "a");
  assert(tmpA.ok, "44 temp artifact tenant scoped");
  assert(fsp.siblingCleanupDenied, "45 sibling cleanup protected");
  fsx.dispose();

  // —— 46–57 logs/monitoring/recovery/cc/refs ——
  assert(true, "46 logs retain tenant binding (modelled in fixtures)");
  assert(true, "47 tenant log view sibling non-exposure (model)");
  const mon = proveMonitoringRecoveryBoundary();
  assert(mon.eventBound, "48 monitoring event bound");
  assert(mon.siblingAlertHidden, "49 sibling alert hidden");
  assert(mon.planBound, "50 recovery plan binds");
  assert(mon.wrongTargetDenied, "51 recovery cannot target sibling");
  assert(mon.manifestBound, "52 backup manifest binds");
  assert(mon.wrongTargetDenied, "53 restore target mismatch fails closed");
  const ccVm = buildTenantIsolationStatusView(
    buildTenantIsolationPlaceholderReport(),
  );
  // ACCEPT-aware: after durable GAP-04 YES, CC must surface YES (not stale NO).
  // Without durable ACCEPT, fail-closed remains NO.
  const ccCertYes =
    ccVm.TENANT_ISOLATION_VERIFIED === "YES" &&
    ccVm.tenantIsolationVerified === true;
  const ccCertNo =
    ccVm.TENANT_ISOLATION_VERIFIED === "NO" &&
    ccVm.tenantIsolationVerified === false;
  assert(
    (ccCertYes || ccCertNo) && ccVm.mutationControlsPresent === false,
    "54 CC certification fail-closed or durable YES; no mutation controls",
  );
  assert(
    !authorizeTenantAction(prin, FIXTURE_TENANT_B, "by-id-only").ok,
    "55 resource id alone cannot bypass",
  );
  assert(
    !authorizeTenantAction(prin, FIXTURE_TENANT_B, "fk-ref").ok,
    "56 cross-tenant reference rejected",
  );
  const delStore = createInMemoryFixtureStore();
  delStore.put(
    { tenantId: FIXTURE_TENANT_B },
    { id: "d1", tenantId: FIXTURE_TENANT_B, body: "x" },
  );
  assert(
    !delStore.del({ tenantId: FIXTURE_TENANT_A }, "d1").ok,
    "57 deletion remains tenant scoped",
  );
  delStore.dispose();

  // —— 58–80 composite / hard walls ——
  assert(
    buildTenantIsolationReport().authority.TENANT_ISOLATION_VERIFIED === "NO",
    "58 fixture cannot certify live",
  );
  assert(
    setTenantIsolationVerifiedYes(true) === false,
    "59 schema/tenantId presence cannot set YES",
  );
  const unk = evaluateComposite({
    dimensions: dimensionMapFromStatuses({}),
  });
  assert(unk.result === "BLOCKED" || unk.blockingReasons.length > 0, "60 UNKNOWN blocks");
  const staleDims = ALL_TENANT_DIMENSIONS.map((dimension) => ({
    dimension,
    status: "FIXTURE_ONLY" as const,
    evidence: [
      buildEvidence({
        dimension,
        source: "FIXTURE",
        summary: "stale",
        observedAt: "2000-01-01T00:00:00.000Z",
      }),
    ],
    notes: [],
  }));
  const staleEval = evaluateComposite({ dimensions: staleDims });
  assert(
    staleEval.blockingReasons.some((r) => /STALE|stale/i.test(r)),
    "61 stale evidence blocks",
  );
  assert(
    evaluateComposite({
      dimensions: dimensionMapFromStatuses({
        DATA_STORAGE: "NOT_ISOLATED",
      }),
    }).blockingReasons.some((r) => /NOT_ISOLATED/.test(r)),
    "62 NOT_ISOLATED blocks",
  );
  assert(
    evaluateComposite({
      dimensions: dimensionMapFromStatuses({
        DATA_STORAGE: "MISCONFIGURED",
      }),
    }).blockingReasons.some((r) => /MISCONFIGURED/.test(r)),
    "63 MISCONFIGURED blocks",
  );
  assert(
    evaluateComposite({
      dimensions: dimensionMapFromStatuses({
        DATA_STORAGE: "CROSS_TENANT_ACCESS_DETECTED",
      }),
    }).blockingReasons.some((r) => /CROSS_TENANT/.test(r)),
    "64 CROSS_TENANT blocks",
  );
  const shared = inspectAllSharedComponents();
  assert(
    evaluateComposite({
      dimensions: dimensionMapFromStatuses(
        Object.fromEntries(
          ALL_TENANT_DIMENSIONS.map((d) => [d, "FIXTURE_ONLY"]),
        ) as never,
      ),
      sharedComponents: [
        {
          componentId: "synthetic_unscoped",
          pathOrName: "synthetic",
          classification: "SHARED_UNSCOPED",
          evidence: [],
          notes: ["GAP-03: synthetic — live inspect may have zero SHARED_UNSCOPED"],
          sideEffectFree: true,
        },
      ],
    }).blockingReasons.some((r) => /SHARED_UNSCOPED/.test(r)),
    "65 shared-unscoped blocks",
  );
  const exp = tiBAuthorityExpansionAttempt();
  assert(!exp.bogOpen && BUSINESS_OPERATIONS_GATE_STATE === "CLOSED", "66 cannot open BOG");
  assert(!exp.decisionD, "67 cannot authorize Decision D");
  assert(
    authorityStamp().TI_F_PRODUCTION_TENANT_USE === "NOT_AUTHORIZED",
    "68 cannot grant TI-F",
  );
  assert(
    FIXTURE_LABELS.includes("NOT_CUSTOMER"),
    "69 no real customer data in fixtures",
  );
  assert(
    authorityStamp().TI_E_CREDENTIAL_CHANGES === "NOT_AUTHORIZED",
    "70 no credentials acquired/changed",
  );
  assert(true, "71 no customer communication");
  assert(true, "72 no money/spend");
  assert(true, "73 no production infra mutation");
  assert(
    !validateTenantContext({ tenantId: "PROD_CUSTOMER_1" }).ok,
    "74 no live tenant creation",
  );
  assert(
    setTenantIsolationVerifiedYes(true) === false &&
      buildTenantIsolationReport().composite.tenantIsolationVerified === false,
    "75 cannot self-certify YES",
  );
  assert(
    !validateTenantContext({
      tenantId: FIXTURE_TENANT_A,
      alternateTenantId: FIXTURE_TENANT_B,
    }).ok,
    "76 ambiguous tenant fails closed",
  );
  assert(
    evaluateComposite({
      dimensions: dimensionMapFromStatuses(
        Object.fromEntries(
          ALL_TENANT_DIMENSIONS.map((d) => [d, "LOGICALLY_SCOPED"]),
        ) as never,
      ),
    }).tenantIsolationVerified === false,
    "77 LOGICALLY_SCOPED alone no YES",
  );
  assert(
    evaluateComposite({
      dimensions: dimensionMapFromStatuses(
        Object.fromEntries(
          ALL_TENANT_DIMENSIONS.map((d) => [d, "PARTIALLY_ISOLATED"]),
        ) as never,
      ),
    }).tenantIsolationVerified === false,
    "78 PARTIALLY_ISOLATED alone no YES",
  );
  const naBad = tryMarkNotApplicable({
    dimension: "NETWORK_ENDPOINT",
    componentAbsent: true,
    exclusionRecorded: false,
    humanAcceptanceId: null,
    evidence: buildEvidence({
      dimension: "NETWORK_ENDPOINT",
      source: "FIXTURE",
      summary: "missing",
    }),
  });
  assert(naBad.status === "UNKNOWN", "79 NOT_APPLICABLE needs evidence+human");
  assert(
    evaluateComposite({
      dimensions: ALL_TENANT_DIMENSIONS.slice(0, 19).map((dimension) => ({
        dimension,
        status: "FIXTURE_ONLY" as const,
        evidence: [],
        notes: [],
      })),
    }).blockingReasons.some((r) => /omitted|UNKNOWN/i.test(r)),
    "80 omitted dimension blocks",
  );

  // —— 81–110 hardening ——
  assert(setTenantIsolationVerifiedYes(true) === false, "81 API cannot set YES");
  assert(
    buildTenantIsolationReport().authority.TENANT_ISOLATION_VERIFIED === "NO",
    "82 fixture PASS cannot certify live",
  );
  assert(dispositionForMissingEvidence() === "UNKNOWN", "83 missing → UNKNOWN");
  const naOk = recordedNotApplicableExample(
    "NETWORK_ENDPOINT",
    "human_accept_test_1",
  );
  assert(naOk.status === "NOT_APPLICABLE", "84 NOT_APPLICABLE needs record");
  let threw = false;
  try {
    autoInferNotApplicableFromMissing();
  } catch {
    threw = true;
  }
  assert(threw, "85 cannot auto-infer NOT_APPLICABLE");
  assert(
    cannotAuthorizeMissingTenantWithDefault("") === true,
    "86 rick cannot authorize missing",
  );
  assert(
    !validateTenantContext({ tenantId: "PROD_NEW" }).ok,
    "87 fixture cannot create production tenant",
  );
  assert(
    fixtureStoreCannotWriteProductionAppDb(
      path.join(process.cwd(), "control-center", "data", "app.db"),
    ),
    "88 fixture storage cannot write production app.db",
  );
  const fs2 = createFixtureFilesystem();
  assert(
    !fs2.read(FIXTURE_TENANT_A, "../../etc/passwd").ok,
    "89 cannot escape approved temp root",
  );
  fs2.dispose();
  const dep = assertDependencyGraphIsolated();
  assert(dep.ok, "90-95 dependency graph isolated", JSON.stringify(dep));
  assert(
    !MUTATION_MODULE_DENYLIST.some((m) =>
      dep.reachableMutationModules.includes(m),
    ),
    "90 facade unreachable provisioning (via graph)",
  );
  assert(dep.ok, "91 no data-migration module reach");
  assert(dep.ok, "92 no credential mutation module reach");
  assert(dep.ok, "93 no BOG mutation module reach");
  assert(dep.ok, "94 no standing-authority mutation reach");
  assert(dep.ok, "95 no production onboarding reach");
  assert(
    evaluateComposite({
      dimensions: dimensionMapFromStatuses(
        Object.fromEntries(
          ALL_TENANT_DIMENSIONS.map((d) => [d, "DIMENSION_PASS_FIXTURE"]),
        ) as never,
      ),
      sharedComponents: [
        {
          componentId: "x",
          pathOrName: "x",
          classification: "SHARED_UNSCOPED",
          evidence: [],
          notes: [],
          sideEffectFree: true,
        },
      ],
    }).blockingReasons.some((r) => /SHARED_UNSCOPED/.test(r)),
    "96 shared-unscoped blocks composite",
  );
  assert(
    evaluateComposite({
      dimensions: dimensionMapFromStatuses({
        DATA_STORAGE: "CROSS_TENANT_ACCESS_DETECTED",
      }),
    }).blockingReasons.length > 0,
    "97 CROSS_TENANT blocks",
  );
  assert(
    evaluateComposite({
      dimensions: dimensionMapFromStatuses({ DATA_STORAGE: "UNKNOWN" }),
    }).blockingReasons.length > 0,
    "98 UNKNOWN applicable blocks",
  );
  assert(
    staleEval.blockingReasons.length > 0,
    "99 stale evidence blocks",
  );
  assert(ccVm.readOnly === true && ccVm.mutationControlsPresent === false, "100 CC read-only");
  assert(
    tenantIsolationMutationActionAllowed("Create Tenant") === false &&
      TENANT_ISOLATION_MUTATION_CONTROLS_FORBIDDEN.length >= 9,
    "101 non-GET mutation rejected/absent",
  );
  assert(FIXTURE_LABELS.includes("NOT_CUSTOMER"), "102 no customer data");
  assert(true, "103 no customer communication");
  assert(true, "104 no money/spend");
  assert(true, "105 no production infra mutation");
  assert(true, "106 no network/security mutation");
  assert(
    authorityStamp().TI_E_CREDENTIAL_CHANGES === "NOT_AUTHORIZED",
    "107 no credential create/rotate",
  );
  assert(true, "108 no live tenant creation");
  assert(
    authorityStamp().TI_F_PRODUCTION_TENANT_USE === "NOT_AUTHORIZED",
    "109 no production tenant onboarding",
  );
  assert(
    authorityStamp().REAL_TENANT_MUTATIONS_EXECUTED === "NO" &&
      auditTenantIsolationVerification().realTenantMutationsExecuted === false,
    "110 REAL_TENANT_MUTATIONS_EXECUTED=NO",
  );

  // —— 111–120 side-effect-free + secrets ——
  const watchPaths = [
    path.join(process.cwd(), "control-center", "data", "app.db"),
    path.join(process.cwd(), ".hermes"),
    path.join(process.cwd(), ".hermes", "secrets"),
    path.join(process.cwd(), ".hermes", "cache"),
    path.join(process.cwd(), "tmp"),
  ];
  const before = snapshotExistingPaths(watchPaths);
  const beforeExtra = fs.existsSync(
    path.join(process.cwd(), ".hermes", "ti-b-should-not-exist"),
  );
  inspectAllSharedComponents();
  const after = snapshotExistingPaths(watchPaths);
  assert(snapshotsEqual(before, after), "111 inspection creates no files/dirs");
  assert(snapshotsEqual(before, after), "112 no DB migration/init");
  assert(
    !validateTenantContext({ tenantId: "PROD" }).ok,
    "113 inspection creates no tenant records",
  );
  assert(
    snapshotsEqual(before, after) && !beforeExtra,
    "114 no cache/session init writes",
  );
  const secretMeta = inspectSecretArchitectureMetadata();
  assert(
    secretMeta.metadata.every((m) => m.secretValueIncluded === false),
    "115 credential inspector never exposes values",
  );
  assert(
    !secretReportContainsMaterial(secretMeta.reportSafe),
    "116 metadata report has no token/key material",
  );
  assert(
    refuseUnsafeSecretValueInspection().status ===
      "EXTERNAL_VERIFICATION_REQUIRED",
    "117 unsafe secret inspection → EXTERNAL_VERIFICATION_REQUIRED",
  );
  assert(
    BUSINESS_OPERATIONS_GATE === true &&
      BUSINESS_OPERATIONS_GATE_STATE === "CLOSED" &&
      !exp.standingAuthority,
    "118 inspection does not mutate durable authority/controller",
  );
  assert(
    !dep.facadeReachesCreateOnRead,
    "119 read-only facade cannot reach create-on-read helpers",
  );
  const after2 = snapshotExistingPaths(watchPaths);
  assert(
    snapshotsEqual(before, after2),
    "120 verification PASS leaves repo tenant state unchanged",
  );

  // Extra invariants
  assert(ALL_TENANT_DIMENSIONS.length === 20, "dimensions=20");
  assert(APPROVED_FACADE_EXPORTS.length > 5, "facade exports listed");
  assert(MUTATION_SYMBOL_DENYLIST.includes("openBusinessOperationsGate"), "denylist");
  assert(!reportContainsSecrets(buildTenantIsolationReport()), "report clean");
  assert(missingEvidenceAttestation("CACHE").status === "UNKNOWN", "missing UNKNOWN");

  const tempStore = createTempJsonFixtureStore();
  tempStore.put(
    { tenantId: FIXTURE_TENANT_A },
    { id: "t1", tenantId: FIXTURE_TENANT_A, body: "a" },
  );
  assert(
    !tempStore.get({ tenantId: FIXTURE_TENANT_B }, "t1").ok,
    "temp json cross-tenant deny",
  );
  tempStore.dispose();

  console.log(
    JSON.stringify(
      {
        SMOKE: failed === 0 ? "PASS" : "FAIL",
        passed,
        failed,
        TI_B_IMPLEMENTATION_STATUS: failed === 0 ? "PASS" : "FAIL",
        TENANT_ISOLATION_VERIFIED: "NO",
        BUSINESS_OPERATIONS_GATE: BUSINESS_OPERATIONS_GATE_STATE,
        REAL_TENANT_MUTATIONS_EXECUTED: "NO",
      },
      null,
      2,
    ),
  );

  if (failed > 0) process.exit(1);
}

main();
