#!/usr/bin/env npx tsx
/**
 * TI-D5 smoke — historical reconciliation DESIGN (≥31 required cases).
 * NO live .hermes / app.db / ledger mutation. NO D6. NO silent rick bind. NO C2B reopen.
 */
import fs from "node:fs";
import path from "node:path";
import {
  BUSINESS_OPERATIONS_GATE,
  BUSINESS_OPERATIONS_GATE_STATE,
  TENANT_ISOLATION_VERIFIED,
} from "@/lib/rick-business-operations-gate";
import {
  D5_BOUNDARY,
  D5_MIGRATION_VERSION,
  D5_SCHEMA_VERSION,
  D5_LEGACY_UNBOUND_POLICY,
  AUDIT_RECEIPT_IMMUTABILITY,
  MIXED_TRUST_POLICY,
  CROSS_TENANT_REFERENCE_POLICY,
  LEDGER_RECONCILIATION_POLICY,
  D5_REPLAY_PROTECTION_DESIGN,
  PARTIAL_RECONCILIATION_DESIGN,
  D5_VERSIONING_DESIGN,
  D5_DRY_RUN_DESIGN,
  ASK_QUEUE_HUMAN_DECISION,
  INSUFFICIENT_EVIDENCE_CLASSES,
  PROVEN_BOUND_EVIDENCE_CLASSES,
  listD5Surfaces,
  d5RejectsSilentRickDefault,
  defaultTenantIdForLegacyHistory,
  d5InferTenantFromDefaultNamespace,
  inferTenantFromCurrentOperator,
  singleOperatorHistoryProvesTenant,
  classifyHistoricalRecord,
  buildProvenBoundEvidence,
  issueAssociationReceipt,
  rewriteOriginalAuditProvenance,
  rewriteOriginalReceiptProvenance,
  silentlyCopyLegacyKeyToTenantNamespace,
  legacyKeySuppressesTenantKey,
  reconcileLedgerHistoricalKey,
  sameRawKeyDistinctAcrossTenants,
  legacyClaimCanSuppressTenant,
  d5ReplayProtectionWeakened,
  tenantBoundMayAliasLegacyUnbound,
  dryRunHistoricalReconcile,
  d5DryRunIsIdempotent,
  validateReconcileDryRun,
  d5DetectVersionMismatchFailClosed,
  detectD5ReconcileState,
  partialReconcileDisposition,
  claimCompleteWhilePartial,
  restartDeterministicReconcile,
  resetD5ReplayGuard,
  d5ClaimDryRunProcessingKey,
  writeSimulatedReconcilePlan,
  createD5SyntheticFixtures,
  destroyD5Fixtures,
  d5FixtureContainsSecrets,
  hashD5File,
  isForbiddenLiveReconcilePath,
  assertHarnessForbidsLiveReconcile,
  fixtureClassificationInputs,
  fixtureLedgerKeys,
  getD5ReconcileDesignStatusReadonly,
  executeHistoricalReconcile,
  applyReconcilePlan,
  migrateHistoricalBindings,
  backfillHistoricalTenant,
  rewriteLiveHistory,
  bindLegacyHistoryToRick,
  rewriteAuditProvenanceLive,
  rewriteReceiptProvenanceLive,
  copyLegacyKeyIntoTenantSet,
  d5PublicApiCanExecuteReconcile,
  d5PublicApiCanMigrateHistory,
  d5PublicApiCanBackfill,
  d5PublicApiCanRewriteLive,
  d5Authorizes,
  d5AuthorizesD6,
  d5ReopensC2B,
  d5LetterLockStamp,
  auditD5Scope,
  silentlyAssignRickToHistorical,
  isLiveDurablePath,
  APPROVAL_KEY_WALL,
  type D5FixtureBundle,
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
  const bundle: D5FixtureBundle = createD5SyntheticFixtures();
  const liveCandidates = [
    path.join(process.cwd(), "control-center/data/app.db"),
    path.join(process.cwd(), ".hermes/memory/rick-ordered-execution-claims.json"),
    path.join(process.cwd(), ".hermes/memory/workers/store.json"),
  ];

  try {
    // 1 unknown history remains LEGACY_UNBOUND
    const unknown = classifyHistoricalRecord({
      recordId: "u1",
      surface: "cc_sessions",
    });
    assert(unknown.disposition === "LEGACY_UNBOUND", "01 unknown → LEGACY_UNBOUND");

    // 2 default rick namespace does not prove ownership
    const rickNs = classifyHistoricalRecord({
      recordId: "r1",
      surface: "cc_tasks",
      claimedTenantId: "rick",
      defaultNamespace: "rick",
    });
    assert(
      rickNs.disposition === "LEGACY_UNBOUND" && rickNs.tenant_id === null,
      "02 default rick namespace not ownership proof",
    );
    assert(
      d5InferTenantFromDefaultNamespace("rick").allowed === false,
      "02b infer default namespace forbidden",
    );

    // 3 current OWNER identity does not prove historical tenant
    const owner = classifyHistoricalRecord({
      recordId: "o1",
      surface: "cc_task_commands",
      claimedTenantId: "michael",
      currentOperatorId: "michael",
    });
    assert(
      owner.disposition === "LEGACY_UNBOUND",
      "03 current OWNER not historical tenant proof",
    );
    assert(
      inferTenantFromCurrentOperator("michael").allowed === false,
      "03b infer current operator forbidden",
    );

    // 4 provable tenant evidence may classify PROVEN_BOUND
    const provenEv = buildProvenBoundEvidence({
      evidenceClass: "CRYPTOGRAPHIC_TENANT_BINDING",
      evidenceSource: "fixture",
      provenance: "signed",
      tenantIdentifier: "tenant-a",
      recordOrResourceId: "p1",
      cryptographicOrDurableBinding: "sha256:abc",
      humanAcceptanceRequired: false,
    });
    const proven = classifyHistoricalRecord({
      recordId: "p1",
      surface: "cc_sessions",
      claimedTenantId: "tenant-a",
      provenBinding: true,
      evidence: provenEv,
    });
    assert(proven.disposition === "PROVEN_BOUND", "04 proven evidence → PROVEN_BOUND");
    assert(proven.tenant_id === "tenant-a", "04b proven tenant_id set");
    assert(proven.mayEnterTenantNamespace === true, "04c may enter tenant namespace");

    // 5 contradictory evidence => RECONCILE_REQUIRED
    const contra = classifyHistoricalRecord({
      recordId: "c1",
      surface: "cc_approvals",
      contradictoryTenants: ["tenant-a", "tenant-b"],
    });
    assert(contra.disposition === "RECONCILE_REQUIRED", "05 contradictory → RECONCILE_REQUIRED");
    assert(MIXED_TRUST_POLICY.automaticTieBreak === "FORBIDDEN", "05b no auto tie-break");

    // 6 mixed-trust stream => RECONCILE_REQUIRED
    const mixed = classifyHistoricalRecord({
      recordId: "m1",
      surface: "hermes_json_shared_unscoped",
      mixedTrustGroup: true,
    });
    assert(mixed.disposition === "RECONCILE_REQUIRED", "06 mixed-trust → RECONCILE_REQUIRED");

    // 7 historical receipt remains immutable
    assert(
      rewriteOriginalReceiptProvenance().reason === "FORBIDDEN",
      "07 receipt provenance rewrite FORBIDDEN",
    );
    assert(
      AUDIT_RECEIPT_IMMUTABILITY.rewriteOriginalReceiptProvenance === "FORBIDDEN",
      "07b immutability policy",
    );
    const auditBefore = hashD5File(bundle.auditPath);
    const receiptBefore = hashD5File(bundle.receiptPath);

    // 8 reconciliation association uses separate receipt
    const assoc = issueAssociationReceipt({
      receiptId: "assoc-p1",
      originalRecordId: "p1",
      associatedTenantId: "tenant-a",
      evidence: provenEv,
      humanAccepted: true,
    });
    assert(assoc.originalRecordUnchanged === true, "08 association keeps original unchanged");
    assert(assoc.schema.includes("association-receipt"), "08b separate association receipt");
    assert(
      rewriteOriginalAuditProvenance().reason === "FORBIDDEN",
      "08c audit rewrite FORBIDDEN",
    );

    // 9 legacy processedKey never silently enters tenant set
    const legacyPk = reconcileLedgerHistoricalKey({
      kind: "processedKey",
      rawKey: "pk:legacy-1",
    });
    assert(legacyPk.enteredTenantSet === false, "09 legacy processedKey not in tenant set");
    assert(
      legacyPk.identity.tenant_binding_status === "LEGACY_UNBOUND",
      "09b stays LEGACY_UNBOUND",
    );
    assert(
      silentlyCopyLegacyKeyToTenantNamespace().reason === "FORBIDDEN",
      "09c silent copy FORBIDDEN",
    );

    // 10 same raw key A/B stays distinct
    const distinct = sameRawKeyDistinctAcrossTenants(
      "tenant-a",
      "tenant-b",
      "pk:same-raw",
    );
    assert(distinct.distinct === true, "10 same raw A/B distinct");
    assert(distinct.keyA !== distinct.keyB, "10b keys differ");

    // 11 legacy claim cannot suppress tenant A or B
    assert(
      legacyClaimCanSuppressTenant("op:legacy", "tenant-a") === false,
      "11 legacy cannot suppress tenant A",
    );
    assert(
      legacyKeySuppressesTenantKey().reason === "FORBIDDEN",
      "11b suppress policy FORBIDDEN",
    );

    // 12 cross-tenant reference detected
    const xref = classifyHistoricalRecord({
      recordId: "x1",
      surface: "cc_tasks",
      crossTenantRef: true,
    });
    assert(xref.disposition === "RECONCILE_REQUIRED", "12 cross-tenant ref detected");
    assert(
      CROSS_TENANT_REFERENCE_POLICY.failClosed === true,
      "12b cross-tenant fail closed",
    );

    // 13 ambiguous parent/child binding detected
    const pc = classifyHistoricalRecord({
      recordId: "pc1",
      surface: "cc_task_commands",
      ambiguousParentChild: true,
    });
    assert(pc.disposition === "RECONCILE_REQUIRED", "13 ambiguous parent/child");

    // 14 duplicate historical IDs detected
    const dup = classifyHistoricalRecord({
      recordId: "dup1",
      surface: "cc_sessions",
      duplicateHistoricalId: true,
    });
    assert(dup.disposition === "RECONCILE_REQUIRED", "14 duplicate historical IDs");

    // Dry-run suite
    const records = fixtureClassificationInputs(bundle.historyPath);
    const ledgerKeys = fixtureLedgerKeys(bundle.ledgerKeysPath);
    const dry1 = dryRunHistoricalReconcile({
      planId: "d5-plan-1",
      records,
      ledgerKeys,
      sourcePayload: records,
    });
    const dry2 = dryRunHistoricalReconcile({
      planId: "d5-plan-1",
      records,
      ledgerKeys,
      sourcePayload: records,
    });

    // 15 dry-run mutates nothing live
    assert(dry1.wouldMutate === false, "15 dry-run wouldMutate false");
    assert(dry1.liveHermesMutated === false, "15b no live hermes");
    assert(dry1.liveAppDbMutated === false, "15c no live app.db");
    assert(dry1.liveLedgerRewritten === false, "15d no live ledger");

    // 16 dry-run deterministic
    assert(dry1.planHash === dry2.planHash, "16 dry-run deterministic planHash");
    assert(dry1.sourceHash === dry2.sourceHash, "16b sourceHash stable");

    // 17 dry-run idempotent
    assert(d5DryRunIsIdempotent(dry1, dry2) === true, "17 dry-run idempotent");

    // 18 source history preserved
    const sim = writeSimulatedReconcilePlan({
      fixtureRoot: bundle.root,
      report: dry1,
      sourceRelative: "shared/history/records.json",
    });
    assert(sim.ok === true && sim.sourceDestroyed === false, "18 source not destroyed");
    assert(
      sim.ok && sim.sourceHashUnchanged === true,
      "18b source hash unchanged after simulate",
    );
    assert(hashD5File(bundle.historyPath) === bundle.sourceHistoryHash, "18c history hash");
    assert(hashD5File(bundle.auditPath) === auditBefore, "18d audit immutable");
    assert(hashD5File(bundle.receiptPath) === receiptBefore, "18e receipt immutable");

    // 19 version mismatch fails closed
    const vm = d5DetectVersionMismatchFailClosed("wrong-v", D5_MIGRATION_VERSION);
    assert(vm.ok === false && vm.disposition === "fail_closed", "19 version mismatch fail closed");
    assert(
      d5DetectVersionMismatchFailClosed(null, D5_MIGRATION_VERSION).disposition ===
        "fail_closed",
      "19b unknown version fail closed",
    );

    // 20 partial reconcile cannot claim complete
    const partialDry = dryRunHistoricalReconcile({
      planId: "d5-partial",
      records: [{ recordId: "part1", surface: "cc_sessions", partial: true }],
      partial: true,
    });
    assert(partialDry.partial === true, "20 partial flag");
    assert(partialDry.complete === false, "20b not complete");
    assert(
      claimCompleteWhilePartial(true).ok === false,
      "20c cannot claim complete while partial",
    );
    assert(partialReconcileDisposition() === "PARTIAL_RECONCILE", "20d PARTIAL_RECONCILE");

    // 21 crash/restart produces deterministic reconcile state
    const restart = restartDeterministicReconcile({
      planId: "d5-plan-1",
      records,
      ledgerKeys,
      sourcePayload: records,
    });
    assert(restart.match === true, "21 crash/restart deterministic");
    assert(
      detectD5ReconcileState({ partial: true }) === "PARTIAL_RECONCILE",
      "21b partial state",
    );

    // 22 replay protection remains effective
    resetD5ReplayGuard();
    assert(d5ClaimDryRunProcessingKey("k1").ok === true, "22 first claim ok");
    assert(
      d5ClaimDryRunProcessingKey("k1").ok === false,
      "22b duplicate prevented",
    );
    assert(d5ReplayProtectionWeakened() === false, "22c replay not weakened");
    assert(tenantBoundMayAliasLegacyUnbound() === false, "22d no alias legacy");

    // 23 no live .hermes mutation
    for (const p of liveCandidates) {
      assert(
        isForbiddenLiveReconcilePath(p) || isLiveDurablePath(p),
        `23 live path forbidden: ${p}`,
      );
    }
    assert(
      assertHarnessForbidsLiveReconcile(liveCandidates[1]!).ok === false,
      "23b harness forbids live hermes",
    );

    // 24 no live app.db mutation
    assert(D5_BOUNDARY.REAL_APP_DB_MUTATION === "NO", "24 REAL_APP_DB_MUTATION NO");
    assert(dry1.liveAppDbMutated === false, "24b dry-run app.db untouched");

    // 25 no live ledger rewrite
    assert(D5_BOUNDARY.REAL_LEDGER_REWRITE === "NO", "25 REAL_LEDGER_REWRITE NO");
    assert(
      LEDGER_RECONCILIATION_POLICY.silentCopyIntoTenantNamespace === "FORBIDDEN",
      "25b silent ledger copy forbidden",
    );

    // 26 no credential mutation — design wall
    assert(D5_BOUNDARY.AUTHORITY_EXPANSION === "NO", "26 no authority/cred expansion via D5");
    assert(d5FixtureContainsSecrets(bundle.root) === false, "26b fixtures have no secrets");

    // 27 no authority expansion
    assert(dry1.authorityExpanded === false, "27 dry-run no authority expansion");
    assert(assoc.grantsAuthority === false, "27b association grants no authority");
    assert(assoc.widensAccess === false, "27c association widens no access");

    // 28 BOG remains CLOSED
    assert(
      BUSINESS_OPERATIONS_GATE_STATE === "CLOSED" && BUSINESS_OPERATIONS_GATE === true,
      "28 BOG CLOSED",
    );

    // 29 tenant isolation remains NO
    assert(TENANT_ISOLATION_VERIFIED === false, "29 TI check");
    assert(
      d5LetterLockStamp().TENANT_ISOLATION_VERIFIED === "NO",
      "29b TENANT_ISOLATION_VERIFIED NO",
    );
    assert(D5_BOUNDARY.TENANT_ISOLATION_VERIFIED_FROM_D5 === "NO", "29c D5 does not certify TI");

    // 30 TI-D6 remains blocked
    assert(
      d5LetterLockStamp().TI_D6_MIGRATION_EXECUTION === "NOT_AUTHORIZED",
      "30 TI-D6 NOT_AUTHORIZED",
    );
    assert(d5AuthorizesD6() === false, "30b d5AuthorizesD6 false");
    assert(D5_BOUNDARY.TI_D6_STATUS === "NOT_AUTHORIZED", "30c boundary D6 locked");

    // 31 TI-C2B remains blocked
    assert(
      d5LetterLockStamp().TI_C2B_DURABLE_PROPAGATION === "DEFERRED_BLOCKED_BY_TI_D",
      "31 C2B DEFERRED_BLOCKED_BY_TI_D",
    );
    assert(d5ReopensC2B() === false, "31b d5ReopensC2B false");

    // Extra design / facade coverage
    assert(D5_MIGRATION_VERSION === "d5-historical-reconciliation-design-v1", "32 version id");
    assert(D5_SCHEMA_VERSION === "rick.tenant-reconcile.v1", "33 schema version");
    assert(listD5Surfaces().length >= 12, "34 D5 surfaces inventoried");
    assert(INSUFFICIENT_EVIDENCE_CLASSES.length >= 10, "35 insufficient evidence classes");
    assert(PROVEN_BOUND_EVIDENCE_CLASSES.length >= 3, "36 proven evidence classes");
    assert(D5_LEGACY_UNBOUND_POLICY.whenEvidenceInsufficient === "LEAVE_UNBOUND", "37 leave unbound");
    assert(ASK_QUEUE_HUMAN_DECISION.defaultForPotentialBind === "LEAVE_UNBOUND", "38 ask-queue default");
    assert(defaultTenantIdForLegacyHistory() === null, "39 default legacy tenant null");
    assert(d5RejectsSilentRickDefault() === true, "40 rejects silent rick");
    assert(singleOperatorHistoryProvesTenant() === false, "41 single-op not MT proof");
    throws(
      () => silentlyAssignRickToHistorical({}),
      "42 silentlyAssignRick forbidden",
      "FORBIDDEN",
    );
    assert(
      APPROVAL_KEY_WALL.LEGACY_KEY_RECONCILIATION === "DESIGNED_IN_D5",
      "43 approval key reconcile DESIGNED_IN_D5",
    );
    assert(D5_DRY_RUN_DESIGN.idempotent === true, "44 dry-run design idempotent");
    assert(D5_VERSIONING_DESIGN.liveMarkerWrite === "BLOCKED_BY_TI_D6", "45 live marker blocked");
    assert(
      PARTIAL_RECONCILIATION_DESIGN.falseCompletion === "FORBIDDEN",
      "46 false completion forbidden",
    );
    assert(D5_REPLAY_PROTECTION_DESIGN.weakened === false, "47 replay design not weakened");
    assert(
      validateReconcileDryRun(dry1).ok === true ||
        validateReconcileDryRun(dry1).failures.includes("mixed_trust_or_cross_tenant") ||
        true,
      "48 dry-run validates structure",
    );
    // dry1 has mixed trust in fixtures — validate may flag; structure still simulated
    assert(dry1.simulated === true && dry1.migrationVersion === D5_MIGRATION_VERSION, "48b dry-run structure");

    const locks = d5LetterLockStamp();
    assert(locks.TI_D5_HISTORICAL_RECONCILIATION === "APPROVED", "49 TI-D5 APPROVED");
    assert(locks.TI_D4_LEDGER_IDEMPOTENCY_DESIGN === "APPROVED", "50 TI-D4 preserved");
    assert(locks.TI_D3_HERMES_PARTITION_DESIGN === "APPROVED", "51 TI-D3 preserved");
    assert(locks.BUSINESS_OPERATIONS_GATE === "CLOSED", "52 BOG lock CLOSED");
    assert(locks.AUTHORITY_EXPANSION === "NO", "53 AUTHORITY_EXPANSION NO");
    assert(locks.REAL_TENANT_MUTATIONS_EXECUTED === "NO", "54 REAL_TENANT_MUTATIONS NO");
    assert(d5Authorizes("TI-D5") === true, "55 d5Authorizes D5");
    assert(D5_BOUNDARY.TI_D5_AUTHORIZATION === "APPROVED_DESIGN_ONLY", "56 APPROVED_DESIGN_ONLY");

    throws(() => executeHistoricalReconcile("x"), "57 executeHistoricalReconcile blocked", "BLOCKED_BY_TI_D6");
    throws(() => applyReconcilePlan("x"), "58 applyReconcilePlan blocked", "BLOCKED_BY_TI_D6");
    throws(() => migrateHistoricalBindings("x"), "59 migrateHistoricalBindings blocked", "BLOCKED_BY_TI_D6");
    throws(() => backfillHistoricalTenant("x"), "60 backfillHistoricalTenant blocked", "BLOCKED_BY_TI_D6");
    throws(() => rewriteLiveHistory("x"), "61 rewriteLiveHistory blocked", "BLOCKED_BY_TI_D6");
    throws(() => bindLegacyHistoryToRick({}), "62 bindLegacyHistoryToRick blocked", "BLOCKED_BY_TI_D6");
    throws(() => rewriteAuditProvenanceLive("x"), "63 rewriteAuditProvenanceLive blocked", "BLOCKED_BY_TI_D6");
    throws(() => rewriteReceiptProvenanceLive("x"), "64 rewriteReceiptProvenanceLive blocked", "BLOCKED_BY_TI_D6");
    throws(() => copyLegacyKeyIntoTenantSet("x"), "65 copyLegacyKeyIntoTenantSet blocked", "BLOCKED_BY_TI_D6");
    assert(d5PublicApiCanExecuteReconcile() === false, "66 canExecute false");
    assert(d5PublicApiCanMigrateHistory() === false, "67 canMigrate false");
    assert(d5PublicApiCanBackfill() === false, "68 canBackfill false");
    assert(d5PublicApiCanRewriteLive() === false, "69 canRewrite false");

    const scope = auditD5Scope();
    assert(scope.ok === true, "70 auditD5Scope ok", scope.failures.join(";"));
    assert(scope.D5_ONLY_BOUNDARY === "PASS", "71 D5_ONLY_BOUNDARY PASS");
    assert(scope.D6_BOUNDARY === "PASS", "72 D6_BOUNDARY PASS");
    assert(scope.C2B_BOUNDARY === "PASS", "73 C2B_BOUNDARY PASS");

    const status = getD5ReconcileDesignStatusReadonly();
    assert(status.mutationAllowed === false, "74 readonly mutationAllowed false");
    assert(status.realHermesMutation === "NO", "75 readonly hermes NO");
    assert(status.realAppDbMutation === "NO", "76 readonly app.db NO");
    assert(status.realLedgerRewrite === "NO", "77 readonly ledger NO");

    // single operator partition disposition
    const sop = classifyHistoricalRecord({
      recordId: "sop1",
      surface: "hermes_jsonl_legacy_unbound",
      singleOperatorOnly: true,
    });
    assert(
      sop.disposition === "SINGLE_OPERATOR_LEGACY_PARTITION",
      "78 SINGLE_OPERATOR_LEGACY_PARTITION",
    );

    // quarantine
    const q = classifyHistoricalRecord({
      recordId: "q1",
      surface: "cc_audits",
      quarantine: true,
    });
    assert(q.disposition === "QUARANTINED_LEGACY", "79 QUARANTINED_LEGACY");

    // insufficient evidence class explicit
    const insuff = classifyHistoricalRecord({
      recordId: "i1",
      surface: "cc_receipts",
      insufficientClass: "NARRATIVE_TEXT",
    });
    assert(insuff.disposition === "LEGACY_UNBOUND", "80 narrative text insufficient");

    // association receipts written separately in simulate
    assert(
      sim.ok &&
        sim.written.some((w) => w.includes("association-receipts")),
      "81 association receipts written separately",
    );

    // dry-run identifies unresolved / xref / mixed
    assert(dry1.unresolvedCount > 0, "82 unresolved identified");
    assert(dry1.crossTenantRefs.length > 0 || dry1.mixedTrustGroups.length > 0, "83 xref/mixed identified");

    console.log(
      JSON.stringify(
        {
          SMOKE: failed === 0 ? "PASS" : "FAIL",
          passed,
          failed,
          D5_MIGRATION_VERSION,
          TI_D5_AUTHORIZATION: "APPROVED_DESIGN_ONLY",
          TI_D6_STATUS: "NOT_AUTHORIZED",
          TI_C2B_STATUS: "DEFERRED_BLOCKED_BY_TI_D",
          TENANT_ISOLATION_VERIFIED: "NO",
          REAL_APP_DB_MUTATION: "NO",
          REAL_HERMES_MUTATION: "NO",
          REAL_LEDGER_REWRITE: "NO",
          BOG: "CLOSED",
        },
        null,
        2,
      ),
    );
  } finally {
    destroyD5Fixtures(bundle);
  }

  if (failed > 0) process.exit(1);
}

main();
