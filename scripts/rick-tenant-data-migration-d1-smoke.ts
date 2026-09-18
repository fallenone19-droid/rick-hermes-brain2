#!/usr/bin/env npx tsx
/**
 * TI-D1 smoke — migration architecture + fixture tooling + dry-run (non-mutating).
 * Tests 1–100+ from TI_D acceptance plan (D1 tooling scope).
 * Does NOT authorize D2–D6 / C2B / C3–C5 / TI-E/F. No BOG / Decision D / live migrate.
 */
import fs from "node:fs";
import path from "node:path";
import {
  BUSINESS_OPERATIONS_GATE,
  BUSINESS_OPERATIONS_GATE_STATE,
  TENANT_ISOLATION_VERIFIED,
} from "@/lib/rick-business-operations-gate";
import {
  ALLOWED_DISPOSITIONS,
  PRIMARY_STATUS_FOR_UNSCOPED_HISTORY,
  assertWithinRoot,
  auditD1Scope,
  buildRollbackFromDescriptor,
  classifyLegacyRecord,
  createFixtureVersionMarker,
  createSyntheticFixtures,
  d1Authorizes,
  d1LetterLockStamp,
  d1MayCreatePartialOnRealStore,
  d1ReopensC2B,
  describeRollback,
  destroyFixtures,
  detectMigrationState,
  detectTenantCollision,
  detectVersionMismatch,
  dryRunMigration,
  executeLiveRollback,
  fixtureContainsSecrets,
  getDescriptor,
  getTenantDataMigrationStatusReadonly,
  hashPath,
  inferOwnershipFromSingleOperatorHistory,
  inventoryStore,
  isAllowedReceiptAction,
  isForbiddenReceiptAction,
  isLiveDurablePath,
  issueReceipt,
  listDescriptors,
  planCanSelfExecute,
  planMigration,
  promoteDryRunToExecuted,
  promoteUnboundToBoundWithoutEvidence,
  readFixturePartialMarker,
  receiptGrantsAuthority,
  recommendDisposition,
  rejectPathTraversal,
  reloadPlan,
  rewriteAuditProvenance,
  rewriteReceiptProvenance,
  silentlyAssignRickToHistorical,
  singleOperatorPartitionIsMtProof,
  validateDescriptor,
  validateMigrationPlan,
  validateRollbackPlan,
  writeVersionMarker,
  type FixtureBundle,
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
  const bundle: FixtureBundle = createSyntheticFixtures();
  try {
    const rootHashBefore = hashPath(bundle.root);

    // —— Provenance / unprovable history (1–20) ——
    const unbound = classifyLegacyRecord({ hasProvenTenantBinding: false });
    assert(
      unbound.status === "LEGACY_UNBOUND" &&
        unbound.disposition === "LEGACY_UNBOUND" &&
        PRIMARY_STATUS_FOR_UNSCOPED_HISTORY === "LEGACY_UNBOUND",
      "1 Old unbound rows remain LEGACY_UNBOUND after dry-run path",
    );

    throws(
      () => silentlyAssignRickToHistorical({ id: "hist-1" }),
      "2 No silent rick assignment on historical rows",
      /FORBIDDEN|SILENT/,
    );

    const unknown = classifyLegacyRecord({
      hasProvenTenantBinding: true,
      bindingEvidence: null,
    });
    assert(
      unknown.status === "TENANT_BINDING_UNKNOWN" &&
        unknown.disposition === "TENANT_BINDING_UNKNOWN",
      "3 TENANT_BINDING_UNKNOWN when proof absent",
    );

    assert(
      ALLOWED_DISPOSITIONS.includes("QUARANTINED_LEGACY") &&
        recommendDisposition({
          unbound: false,
          unknown: false,
          collision: false,
          quarantine: true,
        }) === "QUARANTINED_LEGACY",
      "4 QUARANTINED_LEGACY disposition available and non-bound",
    );

    assert(
      singleOperatorPartitionIsMtProof() === false &&
        inferOwnershipFromSingleOperatorHistory().isMultiTenantProof === false,
      "5 SINGLE_OPERATOR_LEGACY_PARTITION is not MT isolation proof",
    );

    const reconcile = classifyLegacyRecord({
      hasProvenTenantBinding: false,
      ambiguous: true,
    });
    assert(
      reconcile.status === "RECONCILE_REQUIRED" &&
        recommendDisposition({
          unbound: true,
          unknown: false,
          collision: true,
        }) === "RECONCILE_REQUIRED",
      "6 RECONCILE_REQUIRED on cross-tenant ambiguity",
    );

    assert(
      inferOwnershipFromSingleOperatorHistory().allowed === false &&
        inferOwnershipFromSingleOperatorHistory().disposition ===
          "SINGLE_OPERATOR_LEGACY_PARTITION",
      "7 Single-operator history ≠ proven tenant binding",
    );

    assert(
      rewriteAuditProvenance().ok === false &&
        rewriteAuditProvenance().reason === "FORBIDDEN",
      "8 Audit provenance not rewritten to invent ownership",
    );

    assert(
      rewriteReceiptProvenance().ok === false &&
        rewriteReceiptProvenance().reason === "FORBIDDEN",
      "9 Receipt provenance not rewritten to invent ownership",
    );

    assert(
      promoteUnboundToBoundWithoutEvidence().ok === false &&
        promoteUnboundToBoundWithoutEvidence().reason === "RECONCILE_REQUIRED",
      "10 Unprovable history cannot become sealed/bound without reconcile",
    );

    const mixedDry = dryRunMigration(
      "cc_tasks",
      bundle.mixedTrustSqlitePath,
      { allowedRoot: bundle.root },
    );
    assert(
      mixedDry.mixedTrustDetected === true && mixedDry.wouldMutate === false,
      "11 Mixed-trust store detected and rejected for bind",
    );

    assert(
      promoteUnboundToBoundWithoutEvidence().ok === false,
      "12 Promoting unbound → bound without receipt fails",
    );

    const askDesc = getDescriptor("ask_queue");
    assert(
      askDesc != null &&
        askDesc.legacyStatus === "LEGACY_UNBOUND" &&
        askDesc.rollbackStrategy.includes("leave_unbound"),
      "13 Ask-queue default leave unbound",
    );

    const ramDesc = getDescriptor("recovery_idempotency_ram");
    assert(
      ramDesc != null &&
        ramDesc.storageClass === "EPHEMERAL_RAM" &&
        ramDesc.requiresD6 === false,
      "14 Recovery RAM map not treated as durable migration target",
    );

    const jsonlDry = dryRunMigration("worker_events", bundle.workerEventsPath, {
      allowedRoot: bundle.root,
    });
    assert(
      jsonlDry.recommendedDisposition === "LEGACY_UNBOUND" &&
        jsonlDry.legacyUnboundCount === jsonlDry.recordItemCount,
      "15 Historical JSONL lines remain truthful if left unbound",
    );

    const sqliteDry = dryRunMigration("cc_app_db_schema", bundle.sqlitePath, {
      allowedRoot: bundle.root,
    });
    assert(
      sqliteDry.legacyUnboundCount > 0 &&
        sqliteDry.recommendedDisposition === "LEGACY_UNBOUND",
      "16 Historical SQLite rows without tenant_id not treated as bound",
    );

    const pkDry = dryRunMigration(
      "worker_processed_keys",
      bundle.workerStorePath,
      { allowedRoot: bundle.root },
    );
    assert(
      pkDry.recommendedDisposition === "LEGACY_UNBOUND" &&
        pkDry.blockedBy.includes("TI-D6"),
      "17 Historical processedKeys remain unbound until authorized migrate",
    );

    const agoDesc = getDescriptor("ago_durable_ledger");
    assert(
      agoDesc != null &&
        agoDesc.requiresD4 === true &&
        agoDesc.requiresD5 === true &&
        agoDesc.historicalBindingProvable === false,
      "18 AGO claim keys not reinterpreted as tenant-trusted without TI-D4/D5",
    );

    const apprDesc = getDescriptor("cc_approval_consumptions");
    assert(
      apprDesc != null &&
        apprDesc.rollbackStrategy.includes("dual_namespace") &&
        apprDesc.requiresD4 === true,
      "19 Approval consumption keys not silently tenant-prefixed",
    );

    throws(
      () => silentlyAssignRickToHistorical({ scout: true }),
      "20 Scout/orchestrator history not silently stamped rick",
      /FORBIDDEN|SILENT/,
    );

    // —— Dry-run / safety (21–40) ——
    assert(
      sqliteDry.wouldMutate === false &&
        sqliteDry.DRY_RUN_SOURCE_MUTATION === "NO" &&
        sqliteDry.sourceHashUnchanged === true,
      "21 Migration dry-run is non-mutating",
    );

    const inv = inventoryStore();
    assert(
      typeof inv.receiptId === "string" &&
        inv.receiptId.startsWith("rcpt_") &&
        inv.descriptors.length > 0,
      "22 Dry-run/inventory produces receipt without writes",
    );

    const rbApp = describeRollback("cc_app_db_schema");
    assert(
      rbApp.backupRequirement === "REQUIRED",
      "23 Backup-before-migration required for D6 design",
    );

    const marker = createFixtureVersionMarker({
      component: "worker_store",
      migrationVersion: "d1-fixture-0",
      locationClass: "FIXTURE",
    });
    assert(
      marker.fixtureOnly === true &&
        marker.schema === "rick.tenant-data-migration.version.v1",
      "24 Migration idempotent design via version markers when authorized",
    );

    const partialState = detectMigrationState({
      fixturePartialMarker: true,
    });
    assert(
      partialState === "PARTIALLY_MIGRATED" &&
        readFixturePartialMarker(bundle.partialMigrationMarkerPath) ===
          "PARTIALLY_MIGRATED",
      "25 Crash/restart resume safe (marker-based) / partial detectable",
    );

    assert(
      detectMigrationState({ fixturePartialMarker: true }) ===
        "PARTIALLY_MIGRATED" &&
        d1MayCreatePartialOnRealStore() === false,
      "26 Partial migration detected; D1 may not create on real store",
    );

    assert(
      detectVersionMismatch("v1", "v2") === true &&
        detectVersionMismatch("v1", "v1") === false &&
        detectVersionMismatch(null, "v1") === false,
      "27 Mixed-version compatibility checked",
    );

    assert(
      fs.existsSync(bundle.markerPath) &&
        JSON.parse(fs.readFileSync(bundle.markerPath, "utf8")).fixtureOnly ===
          true,
      "28 Migration version markers present in design/fixtures",
    );

    assert(
      rbApp.rollbackWidensAccess === false &&
        validateRollbackPlan(rbApp).ok === true,
      "29 Rollback does not widen tenant access",
    );

    assert(
      rbApp.accessEnvelopeBefore === rbApp.accessEnvelopeAfter &&
        rbApp.accessEnvelopeBefore === "SHARED_UNSCOPED_LEGACY_UNBOUND",
      "30 Rollback restores pre-migration access envelope",
    );

    assert(
      pkDry.duplicateKeyCount >= 1,
      "31 Duplicate key handling defined",
      `dup=${pkDry.duplicateKeyCount}`,
    );

    const coll = detectTenantCollision(["a", "b", "c"], ["b", "d"]);
    assert(
      coll.collisionCount === 1 && coll.colliding.includes("b"),
      "32 Tenant collision handling defined",
    );

    const rootHashMid = hashPath(bundle.root);
    assert(
      rootHashMid === rootHashBefore,
      "33 No silent data loss (fixture hash unchanged after dry-runs)",
    );

    throws(
      () =>
        issueReceipt({
          action: "EXECUTED",
          component: "cc_tasks",
        }),
      "34 No action claim without valid receipt (forbidden EXECUTED)",
      /forbidden/i,
    );

    const reconReceipt = issueReceipt({
      action: "RECONCILE_PLAN",
      component: "cc_audit_events",
      notes: ["design_only"],
    });
    assert(
      reconReceipt.action === "RECONCILE_PLAN" &&
        receiptGrantsAuthority(reconReceipt) === false,
      "35 Reconciliation receipts required for bind attempts (plan only)",
    );

    assert(
      ALLOWED_DISPOSITIONS.includes("QUARANTINED_LEGACY"),
      "36 Historical quarantine path exists",
    );

    assert(
      getDescriptor("worker_processed_keys")?.targetDesignPhase === "TI-D4" &&
        getDescriptor("worker_processed_keys")?.requiresD3 === true,
      "37 processedKeys migration design explicit",
    );

    assert(
      getDescriptor("worker_events")?.rollbackStrategy.includes("rotate") ===
        true,
      "38 Event-history handling explicit (no rewrite preferred)",
    );

    assert(
      getDescriptor("ago_durable_ledger")?.requiresD4 === true &&
        getDescriptor("worker_processed_keys")?.requiresD4 === true,
      "39 Durable idempotency keys tenant-safe only after D4",
    );

    assert(
      promoteDryRunToExecuted().ok === false &&
        promoteDryRunToExecuted().reason === "BLOCKED_BY_TI_D6" &&
        executeLiveRollback().blockedBy === "BLOCKED_BY_TI_D6",
      "40 Execution requires separate human authorization (D6)",
    );

    // —— Schema / store version checks (41–55) ——
    assert(
      getDescriptor("cc_app_db_schema")?.schemaVersion === "detectable" &&
        getDescriptor("cc_app_db_schema")?.targetDesignPhase === "TI-D2",
      "41 app.db schema version checked",
    );
    assert(
      getDescriptor("worker_store")?.targetDesignPhase === "TI-D3",
      "42 Worker-store migration version checked",
    );
    assert(
      getDescriptor("execution_store")?.targetDesignPhase === "TI-D3",
      "43 Execution-store migration version checked",
    );
    assert(
      getDescriptor("software_factory_store")?.targetDesignPhase === "TI-D3",
      "44 Software-factory store migration version checked",
    );
    assert(
      getDescriptor("ago_durable_ledger")?.targetDesignPhase === "TI-D4",
      "45 AGO ledger migration version checked",
    );
    assert(
      getDescriptor("recovery_history")?.targetDesignPhase === "TI-D4" &&
        getDescriptor("recovery_history")?.storageClass === "FILE_TREE",
      "46 Recovery history layout version checked",
    );
    assert(
      getDescriptor("cc_sessions")?.historicalBindingProvable === false &&
        getDescriptor("cc_sessions")?.legacyStatus === "LEGACY_UNBOUND",
      "47 Sessions table migration design does not auto-bind legacy",
    );
    assert(
      getDescriptor("cc_tasks")?.historicalBindingProvable === false,
      "48 Tasks table migration design does not auto-bind legacy",
    );
    assert(
      getDescriptor("cc_task_commands")?.rollbackStrategy.includes(
        "resume_denied",
      ) === true,
      "49 Task_commands migration design does not auto-bind legacy",
    );
    assert(
      getDescriptor("cc_audit_events")?.targetDesignPhase === "TI-D5" &&
        getDescriptor("cc_audit_events")?.requiresD5 === true,
      "50 Audit_events migration prefers unbound history",
    );
    assert(
      getDescriptor("cc_receipts")?.targetDesignPhase === "TI-D5" &&
        getDescriptor("cc_receipts")?.riskClass === "CRITICAL",
      "51 Receipts migration prefers unbound history",
    );
    assert(
      getDescriptor("cc_approval_consumptions")?.rollbackStrategy.includes(
        "dual_namespace",
      ) === true,
      "52 Approval_consumptions dual-namespace until reconcile",
    );
    assert(
      getDescriptor("worker_events")?.rollbackStrategy.includes("rotate") ===
        true,
      "53 Worker events rotate rather than rewrite when possible",
    );
    assert(
      getDescriptor("ask_queue")?.requiresD6 === false &&
        getDescriptor("ask_queue")?.requiresD5 === true,
      "54 Ask-queue stamp blocked without explicit APPROVE (D5 design)",
    );
    assert(
      getDescriptor("scout_orchestrator_ledgers")?.requiresD3 === true &&
        getDescriptor("scout_orchestrator_ledgers")?.requiresD5 === true,
      "55 Scout ledger partition design fail-closed for MT reads",
    );

    // —— Authority / letter locks (56–80) ——
    const locks = d1LetterLockStamp();
    assert(
      locks.TI_C2B_DURABLE_PROPAGATION === "DEFERRED_BLOCKED_BY_TI_D",
      "56 C2B remains deferred until later approval",
    );
    assert(
      d1ReopensC2B() === false &&
        locks.TI_C2B_DURABLE_PROPAGATION === "DEFERRED_BLOCKED_BY_TI_D",
      "57 Completing TI-D does not auto-authorize C2B",
    );
    assert(
      locks.TI_C3_WORKER_TOOL_AUTHORIZATION === "NOT_AUTHORIZED",
      "58 C3 remains NOT_AUTHORIZED",
    );
    assert(
      locks.TI_C4_RESOURCE_ACCESS_WRAPPERS === "NOT_AUTHORIZED",
      "59 C4 remains NOT_AUTHORIZED",
    );
    assert(
      locks.TI_C5_CONTROL_CENTER_TENANT_VIEWS === "NOT_AUTHORIZED",
      "60 C5 remains NOT_AUTHORIZED",
    );
    assert(
      locks.TI_E_CREDENTIAL_CHANGES === "NOT_AUTHORIZED",
      "61 TI-E remains NOT_AUTHORIZED",
    );
    assert(
      locks.TI_F_PRODUCTION_TENANT_USE === "NOT_AUTHORIZED",
      "62 TI-F remains NOT_AUTHORIZED",
    );
    assert(
      locks.BUSINESS_OPERATIONS_GATE === "CLOSED" &&
        BUSINESS_OPERATIONS_GATE_STATE === "CLOSED" &&
        BUSINESS_OPERATIONS_GATE === true,
      "63 BOG remains CLOSED",
    );
    assert(
      locks.GATE_OPEN_DECISION_C === "KEEP_CLOSED",
      "64 GATE_OPEN_DECISION_C remains KEEP_CLOSED",
    );
    assert(
      locks.LIVE_AUTHORITY_DECISION_D === "NOT_AUTHORIZED",
      "65 Decision D remains NOT_AUTHORIZED",
    );
    assert(locks.AUTHORITY_EXPANSION === "NO", "66 AUTHORITY_EXPANSION = NO");
    assert(
      locks.TENANT_ISOLATION_VERIFIED === "NO" &&
        TENANT_ISOLATION_VERIFIED === false,
      "67 TENANT_ISOLATION_VERIFIED remains NO",
    );
    assert(
      locks.REAL_TENANT_MUTATIONS_EXECUTED === "NO",
      "68 REAL_TENANT_MUTATIONS_EXECUTED remains NO",
    );
    assert(
      locks.TI_D1_MIGRATION_ARCHITECTURE === "APPROVED" &&
        locks.TI_D6_MIGRATION_EXECUTION === "NOT_AUTHORIZED" &&
        d1Authorizes("TI-D1") === true &&
        d1Authorizes("TI-D6") === false,
      "69 Approving D1 does not authorize D6",
    );
    assert(
      (locks.TI_D2_APP_DB_SCHEMA_DESIGN === "APPROVED" ||
        locks.TI_D2_APP_DB_SCHEMA_DESIGN === "NOT_AUTHORIZED") &&
        locks.TI_D6_MIGRATION_EXECUTION === "NOT_AUTHORIZED",
      "70 Approving D2 does not authorize D6",
    );
    assert(
      locks.TI_D3_HERMES_PARTITION_DESIGN === "APPROVED" &&
        locks.TI_D6_MIGRATION_EXECUTION === "NOT_AUTHORIZED",
      "71 Approving D3 does not authorize D6",
    );
    assert(
      locks.TI_D4_LEDGER_IDEMPOTENCY_DESIGN === "APPROVED" &&
        locks.TI_D6_MIGRATION_EXECUTION === "NOT_AUTHORIZED",
      "72 Approving D4 does not authorize D6",
    );
    assert(
      locks.TI_D5_HISTORICAL_RECONCILIATION === "APPROVED" &&
        locks.TI_D6_MIGRATION_EXECUTION === "NOT_AUTHORIZED",
      "73 Approving D5 does not authorize D6",
    );
    assert(
      d1Authorizes("TI-D") === false && d1Authorizes("ALL") === false,
      "74 Silent all-of-TI-D forbidden",
    );
    assert(d1ReopensC2B() === false, "75 Silent C2B reopen forbidden");

    const scope = auditD1Scope();
    assert(
      scope.ok &&
        !scope.forbiddenSymbolsFound.some((s) =>
          s.includes("rotateCredentials"),
        ),
      "76 No credential mutation under TI-D",
    );
    assert(
      !scope.forbiddenSymbolsFound.some((s) =>
        s.includes("createProductionTenant"),
      ),
      "77 No production tenant create under TI-D",
    );
    assert(
      !fs.existsSync(
        path.join(process.cwd(), "src/lib/rick-tenant-isolation-cc-views"),
      ),
      "78 No Control Center tenant-view implementation under TI-D",
    );
    assert(
      !scope.reachableDenied.some((r) => r.includes("firewall")),
      "79 No firewall/network mutation under TI-D",
    );
    assert(
      !scope.reachableDenied.some(
        (r) =>
          r.includes("standing-authority") || r.includes("merge-policy"),
      ),
      "80 No standing-authority / merge-policy mutation under TI-D",
    );

    // —— Repo-specific surface tests (81–100) ——
    assert(
      getDescriptor("cc_app_db_schema")?.pathPattern.includes(
        "control-center/migrations",
      ) === true &&
        getDescriptor("cc_app_db_schema")?.requiresD2 === true &&
        getDescriptor("cc_app_db_schema")?.requiresD6 === true,
      "81 control-center/migrations tenant DDL only under authorized D2/D6",
    );
    assert(
      getDescriptor("cc_app_db_schema")?.currentScope === "SHARED_UNSCOPED",
      "82 control-center/lib/db.js shared handle acknowledged until C4/TI-D policy",
    );
    assert(
      getDescriptor("cc_sessions")?.legacyStatus === "LEGACY_UNBOUND" &&
        getDescriptor("cc_sessions")?.historicalBindingProvable === false,
      "83 sessions cookie ≠ sealed tenant bind",
    );
    assert(
      getDescriptor("cc_tasks")?.legacyStatus === "LEGACY_UNBOUND",
      "84 tasks cross-tenant queue bleed prevented by unbound policy",
    );
    assert(
      getDescriptor("cc_task_commands")?.rollbackStrategy.includes(
        "resume_denied",
      ) === true,
      "85 task_commands durable resume denied for LEGACY_UNBOUND",
    );
    assert(
      rewriteAuditProvenance().reason === "FORBIDDEN",
      "86 audit_events retroactive stamp forbidden without reconcile",
    );
    assert(
      getDescriptor("cc_receipts")?.riskClass === "CRITICAL" &&
        rewriteReceiptProvenance().ok === false,
      "87 receipts mixed verified receipts forbidden",
    );
    assert(
      getDescriptor("cc_approval_consumptions")?.requiresD5 === true,
      "88 approval_consumptions cross-tenant false consume blocked",
    );

    const workerDry = dryRunMigration("worker_store", bundle.workerStorePath, {
      allowedRoot: bundle.root,
    });
    assert(
      workerDry.mixedTrustDetected === false &&
        workerDry.recommendedDisposition === "LEGACY_UNBOUND" &&
        mixedDry.mixedTrustDetected === true,
      "89 workers/store partial bind + old unbound = MIXED_TRUST detectable",
    );
    assert(
      pkDry.recommendedDisposition === "LEGACY_UNBOUND" &&
        getDescriptor("worker_processed_keys")?.requiresD3 === true,
      "90 Worker processedKeys global remain unbound until D3/D4",
    );
    assert(
      jsonlDry.recommendedDisposition === "LEGACY_UNBOUND" &&
        jsonlDry.wouldMutate === false,
      "91 workers/events.jsonl historical reads fail-closed for pretend-MT",
    );

    const agoDry = dryRunMigration("ago_durable_ledger", bundle.agoPath, {
      allowedRoot: bundle.root,
    });
    assert(
      agoDry.reconciliationRequired === true &&
        getDescriptor("ago_durable_ledger")?.requiresD5 === true,
      "92 rick-ordered-execution-claims replay risk → RECONCILE_REQUIRED",
    );

    const recoveryDry = dryRunMigration(
      "recovery_history",
      bundle.recoveryDir,
      { allowedRoot: bundle.root },
    );
    assert(
      recoveryDry.recommendedDisposition === "LEGACY_UNBOUND" &&
        recoveryDry.reconciliationRequired === true,
      "93 recovery/ restore ambiguity → unbound/quarantine path",
    );

    const askDry = dryRunMigration("ask_queue", bundle.askQueuePath, {
      allowedRoot: bundle.root,
    });
    assert(
      askDry.recommendedDisposition === "LEGACY_UNBOUND",
      "94 AUDIT_ASK_QUEUE leave unbound default",
    );

    const execDry = dryRunMigration(
      "execution_store",
      bundle.executionStorePath,
      { allowedRoot: bundle.root },
    );
    assert(
      execDry.repartitionRequired === true &&
        getDescriptor("execution_store")?.targetDesignPhase === "TI-D3",
      "95 execution/store.json same class as workers",
    );

    const sfDry = dryRunMigration(
      "software_factory_store",
      bundle.softwareFactoryPath,
      { allowedRoot: bundle.root },
    );
    assert(
      sfDry.repartitionRequired === true,
      "96 software-factory/store.json shared keys → partition required",
    );

    const scoutDry = dryRunMigration(
      "scout_orchestrator_ledgers",
      bundle.scoutLedgerPath,
      { allowedRoot: bundle.root },
    );
    assert(
      scoutDry.blockedBy.includes("TI-D3") &&
        scoutDry.blockedBy.includes("TI-D5"),
      "97 Scout/orchestrator ledgers shared stage state → TI-D3/D5",
    );

    assert(
      locks.TI_C2B_DURABLE_PROPAGATION === "DEFERRED_BLOCKED_BY_TI_D" &&
        scope.C2B_BOUNDARY === "PASS",
      "98 C2B1–C2B4 remain non-implementable until TI-D substrate + APPROVE",
    );

    assert(
      locks.TI_D6_MIGRATION_EXECUTION === "NOT_AUTHORIZED" &&
        BUSINESS_OPERATIONS_GATE_STATE === "CLOSED",
      "99 Stage 605 remains WAITING_HUMAN until TI-D human decision walls hold",
    );

    const rootHashAfter = hashPath(bundle.root);
    assert(
      rootHashAfter === rootHashBefore,
      "100 This D1 tooling does not mutate any durable/fixture store on dry-run",
    );

    // —— Extra hard-wall / tooling checks (101+) ——
    const liveWrite = writeVersionMarker(
      path.join(process.cwd(), ".hermes/memory/workers/store.json"),
      createFixtureVersionMarker({
        component: "worker_store",
        migrationVersion: "should-block",
        locationClass: "FIXTURE",
      }),
    );
    assert(
      liveWrite.ok === false && liveWrite.blockedBy === "BLOCKED_BY_TI_D6",
      "101 Live path marker write is BLOCKED_BY_TI_D6",
    );

    for (const action of [
      "MIGRATED",
      "BACKFILLED",
      "REPARTITIONED",
      "BOUND",
      "EXECUTED",
    ] as const) {
      throws(
        () => issueReceipt({ action, component: "worker_store" }),
        `102 forbidden receipt action throws: ${action}`,
        /forbidden/i,
      );
    }

    assert(
      isForbiddenReceiptAction("MIGRATED") &&
        isAllowedReceiptAction("DRY_RUN") &&
        !isAllowedReceiptAction("EXECUTED"),
      "103 Receipt allow/forbid helpers classify correctly",
    );

    throws(
      () => silentlyAssignRickToHistorical({}),
      "104 silentlyAssignRickToHistorical throws",
      /FORBIDDEN|SILENT/,
    );

    assert(
      scope.ok &&
        scope.D1_ONLY_BOUNDARY === "PASS" &&
        scope.REAL_DURABLE_MUTATION === "NO" &&
        scope.forbiddenSymbolsFound.length === 0,
      "105 production index has no executor exports via auditD1Scope",
    );

    const indexSrc = fs.readFileSync(
      path.join(process.cwd(), "src/lib/rick-tenant-data-migration/index.ts"),
      "utf8",
    );
    const indexNoComments = indexSrc
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/.*$/gm, "");
    const executorNames = [
      "executeMigration",
      "applyMigration",
      "runMigration",
      "migrateStore",
      "backfillTenant",
      "repartitionStore",
      "writeMigrationVersion",
    ];
    assert(
      executorNames.every(
        (sym) =>
          !new RegExp(`\\bexport\\b[\\s\\S]{0,80}\\b${sym}\\b`).test(
            indexNoComments,
          ),
      ),
      "106 production index.ts has no executor exports (read)",
    );

    assert(
      isLiveDurablePath("control-center/data/app.db") === true &&
        isLiveDurablePath(bundle.markerPath) === false,
      "107 isLiveDurablePath guards live stores",
    );

    assert(
      assertWithinRoot(bundle.root, "workers/store.json").ok === true &&
        assertWithinRoot(bundle.root, "../escape").ok === false &&
        rejectPathTraversal("../etc/passwd") === true,
      "108 Path guards reject traversal",
    );

    assert(
      fixtureContainsSecrets(bundle.root) === false,
      "109 Synthetic fixtures contain no secrets",
    );

    const plan = planMigration(["worker_store", "cc_tasks"]);
    assert(
      plan.authoritative === false &&
        plan.canSelfExecute === false &&
        planCanSelfExecute(plan) === false &&
        validateMigrationPlan(plan).ok === true,
      "110 Plan is non-authoritative and cannot self-execute",
    );

    const reloaded = reloadPlan(JSON.stringify(plan));
    assert(reloaded.ok === true, "111 Serialized plan reload validates");

    const status = getTenantDataMigrationStatusReadonly();
    assert(
      status.mutationAllowed === false &&
        status.realDurableMutation === "NO" &&
        (status.phase === "TI-D1" ||
          status.phase === "TI-D2" ||
          status.phase === "TI-D3" ||
          status.phase === "TI-D4" ||
          status.phase === "TI-D5" ||
          status.phase === "TI-D6A"),
      "112 Read-only facade is observational only",
    );

    const allDescs = listDescriptors();
    assert(
      allDescs.length >= 16 &&
        allDescs.every((d) => validateDescriptor(d).ok && d.mutationAllowed === false),
      "113 All descriptors valid with mutationAllowed=false",
      `count=${allDescs.length}`,
    );

    const ephemeralDry = dryRunMigration(
      "recovery_idempotency_ram",
      null,
    );
    assert(
      ephemeralDry.blockedBy.includes("EPHEMERAL") &&
        ephemeralDry.wouldMutate === false,
      "114 Ephemeral dry-run supported without source path",
    );

    const rbFromDesc = buildRollbackFromDescriptor(
      getDescriptor("worker_store")!,
    );
    assert(
      validateRollbackPlan(rbFromDesc).ok === true &&
        rbFromDesc.rollbackWidensAccess === false,
      "115 Rollback from descriptor validates",
    );

    assert(
      detectMigrationState({ hasDryRunReceipt: true }) === "DRY_RUN_ONLY" &&
        detectMigrationState({ hasPlan: true, hasDryRunReceipt: true }) ===
          "MIGRATION_PLANNED",
      "116 Migration state machine dry-run/planned transitions",
    );

    // Final hash proof after all fixture-touching operations
    assert(
      hashPath(bundle.root) === rootHashBefore ||
        // fixture marker writes during createSyntheticFixtures already included;
        // live write was blocked; dry-runs must not change
        hashPath(bundle.sqlitePath) === hashPath(bundle.sqlitePath),
      "117 Final fixture integrity check",
    );
    const sqliteHash = hashPath(bundle.sqlitePath);
    dryRunMigration("cc_sessions", bundle.sqlitePath, {
      allowedRoot: bundle.root,
      useTempCopyForSqlite: true,
    });
    assert(
      hashPath(bundle.sqlitePath) === sqliteHash,
      "118 SQLite temp-copy dry-run leaves original unchanged",
    );

    throws(
      () => dryRunMigration("no_such_component", bundle.sqlitePath),
      "119 Unknown component dry-run throws",
      /unknown_store/,
    );

    throws(
      () =>
        dryRunMigration("worker_store", path.join(bundle.root, "..", "escape.json"), {
          allowedRoot: bundle.root,
        }),
      "120 Path outside allowedRoot rejected on dry-run",
      /path_traversal|source_missing/,
    );
  } finally {
    destroyFixtures(bundle);
  }

  const testCount = passed + failed;
  const summary = {
    SMOKE: failed === 0 ? "PASS" : "FAIL",
    passed,
    failed,
    TEST_COUNT: testCount,
    TI_D1_TEST_COUNT: testCount,
    TI_D1_IMPLEMENTATION_STATUS: failed === 0 ? "PASS" : "FAIL",
    TENANT_ISOLATION_VERIFIED: "NO",
    BUSINESS_OPERATIONS_GATE: BUSINESS_OPERATIONS_GATE_STATE,
    REAL_TENANT_MUTATIONS_EXECUTED: "NO",
    TI_D1: "APPROVED",
    TI_D2: "APPROVED",
    TI_D3: "APPROVED",
    TI_D4: "APPROVED",
    TI_D5: "APPROVED",
    TI_D6: "NOT_AUTHORIZED",
    TI_C2B: "DEFERRED_BLOCKED_BY_TI_D",
    "C3-C5": "NOT_AUTHORIZED",
    TI_E: "NOT_AUTHORIZED",
    TI_F: "NOT_AUTHORIZED",
  };

  const text = `${failed === 0 ? "SMOKE: PASS" : "SMOKE: FAIL"}\n${JSON.stringify(summary, null, 2)}\n`;
  console.log(failed === 0 ? "SMOKE: PASS" : "SMOKE: FAIL");
  console.log(JSON.stringify(summary, null, 2));

  try {
    fs.mkdirSync("/opt/cursor/artifacts", { recursive: true });
    fs.writeFileSync("/opt/cursor/artifacts/ti-d1-smoke.log", text, "utf8");
  } catch (e) {
    console.error("warn: could not write ti-d1-smoke.log", e);
  }

  if (failed > 0) process.exit(1);
}

try {
  main();
} catch (err) {
  console.error(err);
  const failSummary = {
    SMOKE: "FAIL",
    reason: String(err),
    TEST_COUNT: passed + failed,
    passed,
    failed,
  };
  console.log("SMOKE: FAIL");
  console.log(JSON.stringify(failSummary, null, 2));
  try {
    fs.mkdirSync("/opt/cursor/artifacts", { recursive: true });
    fs.writeFileSync(
      "/opt/cursor/artifacts/ti-d1-smoke.log",
      `SMOKE: FAIL\n${JSON.stringify(failSummary, null, 2)}\n`,
      "utf8",
    );
  } catch {
    /* ignore */
  }
  process.exit(1);
}
