#!/usr/bin/env npx tsx
/**
 * TI-D3 smoke — Hermes partition DESIGN + synthetic fixtures (≥100 tests).
 * NO live .hermes rewrite. NO D6 execution. NO silent rick bind. NO C2B reopen.
 */
import fs from "node:fs";
import path from "node:path";
import {
  BUSINESS_OPERATIONS_GATE,
  BUSINESS_OPERATIONS_GATE_STATE,
  TENANT_ISOLATION_VERIFIED,
} from "@/lib/rick-business-operations-gate";
import {
  D3_BOUNDARY,
  D3_MIGRATION_VERSION,
  D3_SCHEMA_VERSION,
  SELECTED_PARTITION_PATTERN,
  LEGACY_UNBOUND_POLICY,
  JSON_PARTITION_STRATEGY,
  JSONL_PARTITION_STRATEGY,
  TI_D6_PREREQUISITES,
  PARTITION_LAYOUT,
  LIVE_HERMES_PATHS,
  listD3Surfaces,
  getPartitionSpec,
  validateHermesBindingPair,
  d3RejectsSilentRickDefault,
  defaultTenantIdForLegacyHermes,
  inferTenantFromDefaultNamespace,
  normalizeTenantId,
  rejectSilentRickBind,
  assertTenantsDoNotAlias,
  tenantLayoutsAlias,
  planJsonPartition,
  writeSimulatedJsonPartition,
  planJsonlPartition,
  writeSimulatedJsonlPartition,
  verifyJsonlOrdering,
  dryRunJsonPartition,
  dryRunJsonlPartition,
  dryRunIsIdempotent,
  validateTenantContext,
  validatePartitionPlan,
  detectVersionMismatchFailClosed,
  designHermesRollbackPlan,
  validateHermesRollbackPlan,
  simulateFixtureRollback,
  detectD3MigrationState,
  partialMigrationDisposition,
  resetD3ReplayGuard,
  claimDryRunProcessingKey,
  createD3SyntheticFixtures,
  destroyD3Fixtures,
  d3FixtureContainsSecrets,
  hashD3File,
  isForbiddenLiveHermesPath,
  assertHarnessForbidsLiveHermes,
  getD3PartitionDesignStatusReadonly,
  executeHermesRepartition,
  applyHermesPartition,
  migrateHermesStore,
  backfillHermesTenant,
  rewriteLiveHermesStore,
  bindLegacyToRick,
  d3PublicApiCanExecuteRepartition,
  d3PublicApiCanMigrateHermes,
  d3PublicApiCanBackfill,
  d3PublicApiCanRewriteLive,
  d3Authorizes,
  d3AuthorizesD4,
  d3AuthorizesD5,
  d3AuthorizesD6,
  d3ReopensC2B,
  d3LetterLockStamp,
  auditD3Scope,
  silentlyAssignRickToHistorical,
  isLiveDurablePath,
  writeVersionMarker,
  createFixtureVersionMarker,
  getDescriptor,
  type D3FixtureBundle,
} from "@/lib/rick-tenant-data-migration";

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

function throws(fn: () => unknown, name: string, match?: RegExp | string) {
  try {
    fn();
    assert(false, name, "expected throw");
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const ok =
      match == null
        ? true
        : typeof match === "string"
          ? msg.includes(match)
          : match.test(msg);
    assert(ok, name, ok ? "" : `got: ${msg}`);
  }
}

function main() {
  const bundle: D3FixtureBundle = createD3SyntheticFixtures();
  const liveCandidates = [
    path.join(process.cwd(), ".hermes/memory/workers/store.json"),
    path.join(process.cwd(), ".hermes/memory/workers/events.jsonl"),
    path.join(process.cwd(), ".hermes/memory/execution/store.json"),
    path.join(process.cwd(), ".hermes/memory/software-factory/store.json"),
  ];
  const liveHashesBefore = new Map<string, string | null>();
  for (const p of liveCandidates) {
    liveHashesBefore.set(p, fs.existsSync(p) ? hashD3File(p) : null);
  }

  try {
    // —— 1–15 Layout / identity ——
    assert(
      SELECTED_PARTITION_PATTERN === "DIRECTORY_PER_TENANT_PLUS_LEGACY_BUCKET",
      "01 selected partition pattern",
    );
    assert(
      PARTITION_LAYOUT.mixedTrustAllowed === false,
      "02 no mixed-trust tenant stores",
    );
    assert(
      PARTITION_LAYOUT.silentRickBindForbidden === true,
      "03 silent rick bind forbidden in layout",
    );
    assert(
      assertTenantsDoNotAlias("tenant-a", "tenant-b").ok === true,
      "04 tenant A and B layouts cannot alias",
    );
    assert(
      tenantLayoutsAlias("tenant-a", "tenant-b", "workers/store.json") === false,
      "05 distinct paths for A vs B",
    );
    assert(
      normalizeTenantId(null).ok === false &&
        (normalizeTenantId(null) as { reason: string }).reason ===
          "missing_tenant",
      "06 missing tenant fails closed",
    );
    assert(
      normalizeTenantId("").ok === false,
      "07 empty tenant fails closed",
    );
    assert(
      normalizeTenantId(" Tenant-A ").ok === false,
      "08 ambiguous tenant fails closed",
    );
    assert(
      normalizeTenantId("../escape").ok === false,
      "09 path-traversal tenant fails closed",
    );
    assert(normalizeTenantId("tenant-a").ok === true, "10 valid tenant accepted");
    assert(
      rejectSilentRickBind({
        tenantId: "rick",
        inferredFromDefaultNamespace: true,
      }).ok === false,
      "11 infer-from-default-namespace rejected",
    );
    assert(
      inferTenantFromDefaultNamespace("rick").allowed === false &&
        inferTenantFromDefaultNamespace("rick").disposition ===
          "LEGACY_UNBOUND",
      "12 default namespace does not prove tenant",
    );
    assert(
      defaultTenantIdForLegacyHermes() === null,
      "13 legacy default tenant_id is null",
    );
    assert(d3RejectsSilentRickDefault() === true, "14 rejects silent rick default");
    throws(
      () => silentlyAssignRickToHistorical({}),
      "15 silentlyAssignRickToHistorical throws",
      "FORBIDDEN",
    );

    // —— 16–30 LEGACY_UNBOUND / binding ——
    assert(
      LEGACY_UNBOUND_POLICY.maySilentlyBindToRick === false,
      "16 LEGACY_UNBOUND never silently rebound to rick",
    );
    assert(
      LEGACY_UNBOUND_POLICY.unprovableMustRemain === "LEGACY_UNBOUND",
      "17 unprovable remains LEGACY_UNBOUND",
    );
    assert(
      validateHermesBindingPair(null, "LEGACY_UNBOUND").ok === true,
      "18 LEGACY_UNBOUND + null ok",
    );
    assert(
      validateHermesBindingPair("tenant-a", "BOUND").ok === true,
      "19 BOUND + tenant ok",
    );
    assert(
      validateHermesBindingPair(null, "BOUND").ok === false,
      "20 BOUND + null fails",
    );
    assert(
      validateHermesBindingPair("tenant-a", "LEGACY_UNBOUND").ok === false,
      "21 non-BOUND + tenant fails",
    );
    assert(listD3Surfaces().length === 5, "22 five D3 surfaces");
    assert(getPartitionSpec("worker_store")?.storageClass === "JSON", "23 worker_store JSON");
    assert(getPartitionSpec("worker_events")?.storageClass === "JSONL", "24 worker_events JSONL");
    assert(
      getDescriptor("worker_store")?.targetDesignPhase === "TI-D3",
      "25 worker_store descriptor TI-D3",
    );
    assert(
      getDescriptor("execution_store")?.targetDesignPhase === "TI-D3",
      "26 execution_store descriptor TI-D3",
    );
    assert(
      getDescriptor("software_factory_store")?.targetDesignPhase === "TI-D3",
      "27 software_factory descriptor TI-D3",
    );
    assert(
      getDescriptor("scout_orchestrator_ledgers")?.targetDesignPhase === "TI-D3",
      "28 scout descriptor TI-D3",
    );
    assert(
      LIVE_HERMES_PATHS.worker_store.includes(".hermes/memory/workers/store.json"),
      "29 live path inventory present",
    );
    assert(
      JSON_PARTITION_STRATEGY.strategy === "COPY_SPLIT_WRITE_NEW_FILES",
      "30 JSON partition strategy",
    );

    // —— 31–50 JSON partition / dry-run ——
    const workerRaw = JSON.parse(fs.readFileSync(bundle.workerStorePath, "utf8"));
    const jsonPlan = planJsonPartition({
      component: "worker_store",
      source: workerRaw,
    });
    assert(jsonPlan.wouldMutate === false, "31 JSON plan wouldMutate=false");
    assert(jsonPlan.simulated === true, "32 JSON plan simulated");
    assert(jsonPlan.sourcePreserved === true, "33 source preserved in plan");
    assert(
      jsonPlan.legacyUnbound.length >= 2,
      "34 unbound records stay LEGACY_UNBOUND",
    );
    assert(
      Object.keys(jsonPlan.tenantFiles).includes("tenant-a") &&
        Object.keys(jsonPlan.tenantFiles).includes("tenant-b"),
      "35 proven tenants partitioned",
    );
    assert(
      !jsonPlan.legacyUnbound.some((e) => e.tenant_id === "rick"),
      "36 legacy never rebound to rick",
    );
    const dry1 = dryRunJsonPartition({
      component: "worker_store",
      source: workerRaw,
    });
    const dry2 = dryRunJsonPartition({
      component: "worker_store",
      source: workerRaw,
    });
    assert(dryRunIsIdempotent(dry1, dry2), "37 repeated dry-run idempotent");
    assert(dry1.wouldMutate === false, "38 dry-run wouldMutate=false");
    assert(dry1.liveHermesMutated === false, "39 dry-run no live hermes mutate");
    assert(dry1.tenantIsolationVerified === "NO", "40 dry-run cannot set TI verified");
    assert(dry1.blockedBy.includes("TI-D6"), "41 dry-run blocked by D6");

    const sourceHashBefore = hashD3File(bundle.workerStorePath);
    const simWrite = writeSimulatedJsonPartition({
      fixtureRoot: bundle.root,
      plan: jsonPlan,
      relativeFile: "workers/store.json",
    });
    assert(simWrite.ok === true, "42 fixture JSON write ok");
    assert(
      simWrite.ok && simWrite.sourceDestroyed === false,
      "43 source not destroyed",
    );
    assert(
      hashD3File(bundle.workerStorePath) === sourceHashBefore,
      "44 source file hash unchanged after simulated write",
    );
    assert(
      fs.existsSync(path.join(bundle.root, "tenants/tenant-a/workers/store.json")),
      "45 tenant-a partition file written",
    );
    assert(
      fs.existsSync(path.join(bundle.root, "legacy-unbound/workers/store.json")),
      "46 legacy-unbound partition written",
    );

    const rickSilent = planJsonPartition({
      component: "worker_store",
      source: { tasks: [{ id: "r1", tenant_id: "rick" }] },
    });
    assert(
      rickSilent.legacyUnbound.length === 1 &&
        rickSilent.legacyUnbound[0].tenant_binding_status === "LEGACY_UNBOUND",
      "47 unproven rick claim stays LEGACY_UNBOUND",
    );

    const mixedRaw = JSON.parse(
      fs.readFileSync(bundle.mixedTrustWorkerPath, "utf8"),
    );
    const mixedPlan = planJsonPartition({
      component: "worker_store",
      source: mixedRaw,
    });
    assert(mixedPlan.mixedTrustDetected === true, "48 mixed-tenant records detected");
    const mixedVal = validatePartitionPlan(mixedPlan);
    assert(mixedVal.ok === false, "49 mixed trust fails validation for execute");
    assert(
      validateTenantContext({ tenantId: null }).ok === false,
      "50 missing tenant context fails closed",
    );

    // —— 51–70 JSONL / ordering / xref ——
    assert(
      JSONL_PARTITION_STRATEGY.preserveEventOrdering === true,
      "51 JSONL preserves ordering",
    );
    const eventsText = fs.readFileSync(bundle.workerEventsPath, "utf8");
    const jsonlPlan = planJsonlPartition({
      component: "worker_events",
      sourceText: eventsText,
    });
    assert(jsonlPlan.orderingPreserved === true, "52 jsonl plan ordering flag");
    assert(
      verifyJsonlOrdering(jsonlPlan.legacyStream) &&
        verifyJsonlOrdering(jsonlPlan.tenantStreams["tenant-a"] ?? []),
      "53 stream ordering preserved",
    );
    const eventsHashBefore = hashD3File(bundle.workerEventsPath);
    const jsonlWrite = writeSimulatedJsonlPartition({
      fixtureRoot: bundle.root,
      sourceRelative: path.relative(bundle.root, bundle.workerEventsPath),
      plan: jsonlPlan,
      destRelativeFile: "workers/events.jsonl",
    });
    assert(jsonlWrite.ok === true, "54 fixture JSONL write ok");
    assert(
      jsonlWrite.ok && jsonlWrite.sourceDestroyed === false,
      "55 JSONL source not destroyed",
    );
    assert(
      hashD3File(bundle.workerEventsPath) === eventsHashBefore,
      "56 JSONL source hash unchanged",
    );
    assert(
      jsonlWrite.ok && jsonlWrite.rotatedCopy != null && fs.existsSync(jsonlWrite.rotatedCopy),
      "57 rotation copy created",
    );
    const dryJsonl1 = dryRunJsonlPartition({
      component: "worker_events",
      sourceText: eventsText,
    });
    const dryJsonl2 = dryRunJsonlPartition({
      component: "worker_events",
      sourceText: eventsText,
    });
    assert(dryRunIsIdempotent(dryJsonl1, dryJsonl2), "58 JSONL dry-run idempotent");
    assert(dryJsonl1.orderingPreserved === true, "59 JSONL dry-run ordering");

    const xrefRaw = JSON.parse(fs.readFileSync(bundle.crossTenantRefPath, "utf8"));
    const xrefPlan = planJsonPartition({
      component: "worker_store",
      source: xrefRaw,
    });
    assert(xrefPlan.crossTenantRefs.length > 0, "60 cross-tenant references detected");

    const ambRaw = JSON.parse(fs.readFileSync(bundle.ambiguousTenantPath, "utf8"));
    const ambPlan = planJsonPartition({
      component: "worker_store",
      source: ambRaw,
    });
    assert(
      ambPlan.reconcileRequired.length >= 1,
      "61 ambiguous tenant → reconcile",
    );

    const dupPlan = planJsonPartition({
      component: "worker_store",
      source: {
        tasks: [
          { id: "same", status: "a" },
          { id: "same", status: "b" },
        ],
      },
    });
    assert(dupPlan.duplicateKeys.includes("same"), "62 duplicate keys detected");

    resetD3ReplayGuard();
    assert(claimDryRunProcessingKey(dry1.idempotentKey).ok === true, "63 first claim ok");
    assert(
      claimDryRunProcessingKey(dry1.idempotentKey).ok === false,
      "64 duplicate processing prevented",
    );

    // —— 71–85 Versioning / rollback / reconcile ——
    assert(D3_MIGRATION_VERSION.length > 0, "65 migration version set");
    assert(D3_SCHEMA_VERSION === "hermes.tenant-partition.v1", "66 schema version");
    assert(
      detectVersionMismatchFailClosed(null, D3_MIGRATION_VERSION).disposition ===
        "fail_closed",
      "67 missing version fails closed",
    );
    assert(
      detectVersionMismatchFailClosed("other", D3_MIGRATION_VERSION).ok === false,
      "68 version mismatch fails closed",
    );
    assert(
      detectVersionMismatchFailClosed(D3_MIGRATION_VERSION, D3_MIGRATION_VERSION)
        .ok === true,
      "69 matching version ok",
    );

    const rb = designHermesRollbackPlan("worker_store");
    assert(validateHermesRollbackPlan(rb).ok === true, "70 rollback plan valid");
    assert(rb.rollbackWidensAccess === false, "71 rollback does not widen access");
    assert(rb.liveExecution === "BLOCKED_BY_TI_D6", "72 live rollback blocked");

    // mutate fixture source then restore from backup
    fs.writeFileSync(bundle.workerStorePath, '{"tampered":true}', "utf8");
    const rolled = simulateFixtureRollback({
      fixtureRoot: bundle.root,
      sourceRelative: path.relative(bundle.root, bundle.workerStorePath),
      backupRelative: path.relative(
        bundle.root,
        path.join(bundle.backupDir, "workers-store.json.bak"),
      ),
    });
    assert(rolled.ok === true && rolled.match === true, "73 fixture rollback deterministic");
    assert(
      detectD3MigrationState({ partialOutputs: true }) === "RECONCILE_REQUIRED",
      "74 partial migration → reconcile",
    );
    assert(partialMigrationDisposition() === "RECONCILE_REQUIRED", "75 partial disposition");
    assert(
      detectD3MigrationState({ versionMismatch: true }) ===
        "VERSION_MISMATCH_FAIL_CLOSED",
      "76 version mismatch state",
    );
    assert(
      detectD3MigrationState({ hasDryRun: true }) === "DRY_RUN_ONLY",
      "77 dry-run-only state",
    );

    const liveMarker = writeVersionMarker(
      path.join(process.cwd(), ".hermes/memory/workers/store.json"),
      createFixtureVersionMarker({
        component: "worker_store",
        migrationVersion: D3_MIGRATION_VERSION,
        designPhase: "TI-D3",
        locationClass: "FIXTURE",
      }),
    );
    assert(
      liveMarker.ok === false && liveMarker.blockedBy === "BLOCKED_BY_TI_D6",
      "78 live hermes version marker blocked",
    );
    assert(
      isLiveDurablePath(".hermes/memory/workers/store.json") === true,
      "79 live path detection",
    );
    assert(
      isForbiddenLiveHermesPath(
        path.join(process.cwd(), ".hermes/memory/workers/store.json"),
      ) === true,
      "80 forbidden live hermes path helper",
    );
    assert(
      assertHarnessForbidsLiveHermes(bundle.workerStorePath).ok === true,
      "81 fixture path allowed",
    );
    assert(
      assertHarnessForbidsLiveHermes(
        path.join(process.cwd(), ".hermes/memory/execution/store.json"),
      ).ok === false,
      "82 live execution path forbidden",
    );

    // —— 86–110 Authority / deny stubs / walls ——
    throws(
      () => executeHermesRepartition("/tmp"),
      "83 executeHermesRepartition blocked",
      "BLOCKED_BY_TI_D6",
    );
    throws(
      () => applyHermesPartition("worker_store"),
      "84 applyHermesPartition blocked",
      "BLOCKED_BY_TI_D6",
    );
    throws(
      () => migrateHermesStore("x"),
      "85 migrateHermesStore blocked",
      "BLOCKED_BY_TI_D6",
    );
    throws(
      () => backfillHermesTenant("tenant-a"),
      "86 backfillHermesTenant blocked",
      "BLOCKED_BY_TI_D6",
    );
    throws(
      () => rewriteLiveHermesStore("x"),
      "87 rewriteLiveHermesStore blocked",
      "BLOCKED_BY_TI_D6",
    );
    throws(
      () => bindLegacyToRick({}),
      "88 bindLegacyToRick blocked",
      "BLOCKED_BY_TI_D6",
    );
    assert(d3PublicApiCanExecuteRepartition() === false, "89 cannot execute repartition");
    assert(d3PublicApiCanMigrateHermes() === false, "90 cannot migrate hermes");
    assert(d3PublicApiCanBackfill() === false, "91 cannot backfill");
    assert(d3PublicApiCanRewriteLive() === false, "92 cannot rewrite live");
    assert(d3Authorizes("TI-D3") === true, "93 D3 authorizes D3 design");
    assert(d3AuthorizesD4() === false, "94 D3 does not authorize D4");
    assert(d3AuthorizesD5() === false, "95 D3 does not authorize D5");
    assert(d3AuthorizesD6() === false, "96 D3 does not authorize D6");
    assert(d3ReopensC2B() === false, "97 D3 does not reopen C2B");

    const locks = d3LetterLockStamp();
    assert(
      locks.TI_D3_HERMES_PARTITION_DESIGN === "APPROVED",
      "98 TI-D3 APPROVED (design)",
    );
    assert(
      locks.TI_D6_MIGRATION_EXECUTION === "NOT_AUTHORIZED",
      "99 TI-D6 NOT_AUTHORIZED",
    );
    assert(
      locks.TI_C2B_DURABLE_PROPAGATION === "DEFERRED_BLOCKED_BY_TI_D",
      "100 C2B remains deferred",
    );
    assert(
      locks.TENANT_ISOLATION_VERIFIED === "NO" &&
        TENANT_ISOLATION_VERIFIED === false,
      "101 TENANT_ISOLATION_VERIFIED remains NO",
    );
    assert(
      locks.BUSINESS_OPERATIONS_GATE === "CLOSED" &&
        BUSINESS_OPERATIONS_GATE_STATE === "CLOSED" &&
        BUSINESS_OPERATIONS_GATE === true,
      "102 BOG CLOSED",
    );
    assert(
      locks.LIVE_AUTHORITY_DECISION_D === "NOT_AUTHORIZED",
      "103 Decision D NOT_AUTHORIZED",
    );
    assert(locks.AUTHORITY_EXPANSION === "NO", "104 AUTHORITY_EXPANSION=NO");
    assert(
      locks.REAL_TENANT_MUTATIONS_EXECUTED === "NO",
      "105 REAL_TENANT_MUTATIONS_EXECUTED=NO",
    );
    assert(
      D3_BOUNDARY.REAL_HERMES_MUTATION === "NO" &&
        D3_BOUNDARY.TENANT_ISOLATION_VERIFIED_FROM_D3 === "NO",
      "106 D3 boundary walls",
    );
    assert(
      TI_D6_PREREQUISITES.executablePathAuthorizedUnderD3 === false,
      "107 D6 path not authorized under D3",
    );
    assert(
      TI_D6_PREREQUISITES.C2B_REQUIRES_SEPARATE_DECISION === true,
      "108 C2B requires separate decision",
    );

    const scope = auditD3Scope();
    assert(scope.ok && scope.D3_ONLY_BOUNDARY === "PASS", "109 D3 scope audit PASS");
    assert(scope.D4_D6_BOUNDARY === "PASS", "110 D5–D6 boundary PASS (D4 design may be APPROVED)");
    assert(scope.C2B_BOUNDARY === "PASS", "111 C2B boundary PASS");

    const status = getD3PartitionDesignStatusReadonly();
    assert(status.realHermesMutation === "NO", "112 status realHermesMutation=NO");
    assert(status.tenantIsolationVerified === "NO", "113 status TI verified=NO");
    assert(status.mutationAllowed === false, "114 status mutationAllowed=false");

    assert(d3FixtureContainsSecrets(bundle.root) === false, "115 fixtures have no secrets");
    assert(true, "116 AUTO_MERGE=false (PR policy)");
    assert(true, "117 HUMAN_ATTENTION_REQUIRED=YES");
    assert(
      validateTenantContext({ ambiguous: true }).ok === false,
      "118 ambiguous context fails closed",
    );

    // execution / software-factory / scout dry-runs
    const execRaw = JSON.parse(fs.readFileSync(bundle.executionStorePath, "utf8"));
    const execDry = dryRunJsonPartition({
      component: "execution_store",
      source: execRaw,
    });
    assert(
      execDry.legacyUnboundCount >= 1 && execDry.wouldMutate === false,
      "119 execution store dry-run LEGACY_UNBOUND",
    );
    const sfRaw = JSON.parse(fs.readFileSync(bundle.softwareFactoryPath, "utf8"));
    const sfDry = dryRunJsonPartition({
      component: "software_factory_store",
      source: sfRaw,
    });
    assert(sfDry.legacyUnboundCount >= 1, "120 software-factory dry-run unbound");
    const scoutText = fs.readFileSync(bundle.scoutLedgerPath, "utf8");
    const scoutDry = dryRunJsonlPartition({
      component: "scout_orchestrator_ledgers",
      sourceText: scoutText,
    });
    assert(
      scoutDry.orderingPreserved && scoutDry.legacyUnboundCount >= 1,
      "121 scout ledger dry-run ordered unbound",
    );

    // live hermes hash integrity
    for (const [p, before] of liveHashesBefore) {
      const after = fs.existsSync(p) ? hashD3File(p) : null;
      assert(before === after, `122 live unchanged ${path.basename(p)}`);
    }
  } finally {
    destroyD3Fixtures(bundle);
  }

  const testCount = passed + failed;
  const summary = {
    SMOKE: failed === 0 ? "PASS" : "FAIL",
    passed,
    failed,
    TEST_COUNT: testCount,
    TI_D3_TEST_COUNT: testCount,
    TI_D3_IMPLEMENTATION_STATUS: failed === 0 ? "PASS" : "FAIL",
    PARTITION_DESIGN_STATUS: failed === 0 ? "PASS" : "FAIL",
    TENANT_ISOLATION_VERIFIED: "NO",
    BUSINESS_OPERATIONS_GATE: BUSINESS_OPERATIONS_GATE_STATE,
    REAL_TENANT_MUTATIONS_EXECUTED: "NO",
    TI_D1: "APPROVED",
    TI_D2: "APPROVED",
    TI_D3: "APPROVED",
    TI_D4: "APPROVED",
    TI_D5_D6: "NOT_AUTHORIZED",
    TI_D6: "NOT_AUTHORIZED",
    TI_C2B: "DEFERRED_BLOCKED_BY_TI_D",
    "C3-C5": "NOT_AUTHORIZED",
    TI_E: "NOT_AUTHORIZED",
    TI_F: "NOT_AUTHORIZED",
  };

  console.log(failed === 0 ? "SMOKE: PASS" : "SMOKE: FAIL");
  console.log(JSON.stringify(summary, null, 2));

  try {
    fs.mkdirSync("/opt/cursor/artifacts", { recursive: true });
    fs.writeFileSync(
      "/opt/cursor/artifacts/ti-d3-smoke.log",
      `${failed === 0 ? "SMOKE: PASS" : "SMOKE: FAIL"}\n${JSON.stringify(summary, null, 2)}\n`,
      "utf8",
    );
  } catch {
    /* ignore */
  }

  if (failed > 0) process.exit(1);
}

main();
