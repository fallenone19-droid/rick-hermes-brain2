#!/usr/bin/env npx tsx
/**
 * TI-D4 smoke — ledger / idempotency / claims / processedKeys / recovery DESIGN (≥100 tests).
 * NO live .hermes rewrite. NO D5/D6 execution. NO silent rick bind. NO C2B reopen.
 */
import fs from "node:fs";
import path from "node:path";
import {
  BUSINESS_OPERATIONS_GATE,
  BUSINESS_OPERATIONS_GATE_STATE,
  TENANT_ISOLATION_VERIFIED,
} from "@/lib/rick-business-operations-gate";
import {
  D4_BOUNDARY,
  D4_MIGRATION_VERSION,
  D4_SCHEMA_VERSION,
  SELECTED_LEDGER_PATTERN,
  KEY_NAMESPACE_DESIGN,
  CLAIM_OWNERSHIP_DESIGN,
  PROCESSED_KEYS_DESIGN,
  RECOVERY_NAMESPACE_DESIGN,
  APPROVAL_KEY_SEMANTICS_DESIGN,
  D4_LEGACY_UNBOUND_POLICY,
  REPLAY_PROTECTION_DESIGN,
  D4_TI_D6_PREREQUISITES,
  LIVE_LEDGER_PATHS,
  listD4Surfaces,
  validateLedgerBindingPair,
  d4RejectsSilentRickDefault,
  defaultTenantIdForLegacyLedger,
  d4InferTenantFromDefaultNamespace,
  deriveBoundDurableKey,
  deriveLegacyUnboundDurableKey,
  classifyLedgerRawKey,
  assertTenantsDoNotCollideOnRawKey,
  tenantKeysCollide,
  designClaimRecord,
  handleStaleClaim,
  mayBlindReplayAfterCrash,
  crashAfterClaimDisposition,
  dryRunLedgerPartition,
  d4DryRunIsIdempotent,
  d4ValidateTenantContext,
  validateLedgerDryRun,
  d4DetectVersionMismatchFailClosed,
  designLedgerRollbackPlan,
  validateLedgerRollbackPlan,
  d4SimulateFixtureRollback,
  detectD4MigrationState,
  d4PartialMigrationDisposition,
  evaluateCrashAfterClaim,
  resetD4ReplayGuard,
  d4ClaimDryRunProcessingKey,
  writeSimulatedLedgerPartition,
  createD4SyntheticFixtures,
  destroyD4Fixtures,
  d4FixtureContainsSecrets,
  hashD4File,
  isForbiddenLiveLedgerPath,
  assertHarnessForbidsLiveLedger,
  fixtureRawKeysFromClaims,
  fixtureRawKeysFromProcessed,
  fixtureRawKeysFromRecovery,
  getD4LedgerDesignStatusReadonly,
  executeLedgerMigration,
  applyLedgerPartition,
  migrateLedgerStore,
  backfillLedgerTenant,
  rewriteLiveLedger,
  bindLegacyLedgerToRick,
  repartitionProcessedKeys,
  rewriteRecoveryHistory,
  d4PublicApiCanExecuteMigration,
  d4PublicApiCanMigrateLedger,
  d4PublicApiCanBackfill,
  d4PublicApiCanRewriteLive,
  d4Authorizes,
  d4AuthorizesD5,
  d4AuthorizesD6,
  d4ReopensC2B,
  d4LetterLockStamp,
  auditD4Scope,
  silentlyAssignRickToHistorical,
  isLiveDurablePath,
  getDescriptor,
  APPROVAL_KEY_WALL,
  type D4FixtureBundle,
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
  const bundle: D4FixtureBundle = createD4SyntheticFixtures();
  const liveCandidates = [
    path.join(process.cwd(), ".hermes/memory/rick-ordered-execution-claims.json"),
    path.join(process.cwd(), ".hermes/memory/workers/store.json"),
    path.join(process.cwd(), ".hermes/development/recovery/"),
  ];

  try {
    // —— Pattern / design constants ——
    assert(
      SELECTED_LEDGER_PATTERN ===
        "TENANT_PREFIXED_KEY_NAMESPACE_PLUS_LEGACY_UNBOUND_BUCKET",
      "01 selected ledger pattern",
    );
    assert(
      KEY_NAMESPACE_DESIGN.silentRickBindForbidden === true,
      "02 silent rick bind forbidden in key design",
    );
    assert(
      KEY_NAMESPACE_DESIGN.defaultNamespaceIsNotProof === true,
      "03 default namespace is not proof",
    );
    assert(
      CLAIM_OWNERSHIP_DESIGN.blindReplayAfterUnknownEffect === "FORBIDDEN",
      "04 blind replay forbidden",
    );
    assert(
      CLAIM_OWNERSHIP_DESIGN.crashAfterClaimDisposition === "RECONCILE_REQUIRED",
      "05 crash-after-claim → RECONCILE_REQUIRED",
    );
    assert(
      PROCESSED_KEYS_DESIGN.crossTenantConsume === "FORBIDDEN",
      "06 processedKeys cross-tenant consume forbidden",
    );
    assert(
      PROCESSED_KEYS_DESIGN.legacyReinterpretAsBound === "FORBIDDEN",
      "07 legacy processedKeys reinterpret forbidden",
    );
    assert(
      RECOVERY_NAMESPACE_DESIGN.crossTenantMutation === "FORBIDDEN",
      "08 recovery cross-tenant mutation forbidden",
    );
    assert(
      RECOVERY_NAMESPACE_DESIGN.unboundInferredTenant === "FORBIDDEN",
      "09 recovery unbound inferred tenant forbidden",
    );
    assert(
      REPLAY_PROTECTION_DESIGN.weakened === false,
      "10 replay protection not weakened",
    );
    assert(
      D4_LEGACY_UNBOUND_POLICY.maySilentlyBindToRick === false,
      "11 legacy policy no silent rick",
    );
    assert(
      APPROVAL_KEY_SEMANTICS_DESIGN.APPROVAL_KEY_SEMANTICS === "DESIGNED_IN_D4",
      "12 approval key semantics designed in D4",
    );
    assert(
      APPROVAL_KEY_WALL.APPROVAL_KEY_SEMANTICS === "DESIGNED_IN_D4",
      "13 APPROVAL_KEY_WALL semantics DESIGNED_IN_D4",
    );
    assert(
      APPROVAL_KEY_WALL.LEGACY_KEY_RECONCILIATION === "DESIGNED_IN_D5",
      "14 legacy key reconciliation designed in D5",
    );
    assert(listD4Surfaces().length === 4, "15 four D4 surfaces");
    assert(
      LIVE_LEDGER_PATHS.ago_durable_ledger.includes(
        "rick-ordered-execution-claims.json",
      ),
      "16 AGO live path inventoried",
    );
    assert(D4_MIGRATION_VERSION.length > 0, "17 D4 migration version set");
    assert(D4_SCHEMA_VERSION === "hermes.tenant-ledger.v1", "18 D4 schema version");

    // —— Collision resistance ——
    const a = deriveBoundDurableKey("tenant-a", "op:same-raw");
    const b = deriveBoundDurableKey("tenant-b", "op:same-raw");
    assert(a.durableKey !== b.durableKey, "19 tenant A/B same raw key do not collide");
    assert(
      assertTenantsDoNotCollideOnRawKey("tenant-a", "tenant-b", "op:same-raw").ok ===
        true,
      "20 assertTenantsDoNotCollideOnRawKey PASS",
    );
    assert(
      tenantKeysCollide("tenant-a", "tenant-b", "op:x") === false,
      "21 tenantKeysCollide false for distinct tenants",
    );
    assert(a.tenant_id === "tenant-a" && b.tenant_id === "tenant-b", "22 claim IDs tenant scoped");
    assert(
      a.namespaceClass === "BOUND" && b.namespaceClass === "BOUND",
      "23 bound namespace class",
    );

    // —— LEGACY_UNBOUND ——
    const legacy = deriveLegacyUnboundDurableKey("op:legacy");
    assert(legacy.tenant_id === null, "24 legacy tenant_id null");
    assert(
      legacy.tenant_binding_status === "LEGACY_UNBOUND",
      "25 legacy status LEGACY_UNBOUND",
    );
    assert(
      legacy.durableKey.startsWith("legacy-unbound::"),
      "26 legacy durable key prefix",
    );
    const rickUnproven = classifyLedgerRawKey({
      rawKey: "op:rick-unproven",
      claimedTenantId: "rick",
      provenBinding: false,
    });
    assert(
      rickUnproven.tenant_binding_status === "LEGACY_UNBOUND",
      "27 unproven rick stays LEGACY_UNBOUND",
    );
    assert(rickUnproven.tenant_id === null, "28 unproven rick tenant_id null");
    assert(
      d4InferTenantFromDefaultNamespace("rick").allowed === false,
      "29 infer from default namespace forbidden",
    );
    assert(defaultTenantIdForLegacyLedger() === null, "30 default legacy tenant null");
    assert(d4RejectsSilentRickDefault() === true, "31 rejectsSilentRickDefault");
    throws(
      () => silentlyAssignRickToHistorical({}),
      "32 silentlyAssignRickToHistorical forbidden",
      "FORBIDDEN",
    );

    // —— Missing / ambiguous tenant ——
    const missing = d4ValidateTenantContext({ tenantId: null });
    assert(missing.ok === false, "33 missing tenant fails closed");
    const amb = d4ValidateTenantContext({ tenantId: "tenant-a", ambiguous: true });
    assert(amb.ok === false, "34 ambiguous tenant fails closed");
    const ambKey = classifyLedgerRawKey({
      rawKey: "amb1",
      claimedTenantId: " Tenant-A ",
      ambiguous: true,
    });
    assert(
      ambKey.tenant_binding_status === "TENANT_BINDING_UNKNOWN",
      "35 ambiguous classify → TENANT_BINDING_UNKNOWN",
    );

    // —— Binding pair ——
    assert(
      validateLedgerBindingPair("tenant-a", "BOUND").ok === true,
      "36 BOUND + tenant ok",
    );
    assert(
      validateLedgerBindingPair(null, "LEGACY_UNBOUND").ok === true,
      "37 LEGACY_UNBOUND + null ok",
    );
    assert(
      validateLedgerBindingPair("rick", "LEGACY_UNBOUND").ok === false,
      "38 non-BOUND with tenant fails",
    );
    assert(
      validateLedgerBindingPair(null, "BOUND").ok === false,
      "39 BOUND without tenant fails",
    );

    // —— Claims / stale / crash ——
    const claim = designClaimRecord({
      identity: a,
      claim_state: "CLAIMED",
    });
    assert(claim.claim_state === "CLAIMED", "40 claim claimed state");
    const stale = handleStaleClaim(claim);
    assert(stale.claim_state === "STALE", "41 stale claim handled");
    const crash = evaluateCrashAfterClaim(claim);
    assert(crash.disposition === "RECONCILE_REQUIRED", "42 crash → RECONCILE_REQUIRED");
    assert(crash.mayBlindReplay === false, "43 crash mayBlindReplay false");
    assert(
      crash.updated.claim_state === "CRASH_AFTER_CLAIM",
      "44 crash claim_state CRASH_AFTER_CLAIM",
    );
    assert(mayBlindReplayAfterCrash(crash.updated) === false, "45 mayBlindReplay helper");
    assert(crashAfterClaimDisposition() === "RECONCILE_REQUIRED", "46 disposition helper");

    // —— Dry-run AGO ——
    const agoKeys = fixtureRawKeysFromClaims(bundle.agoClaimsPath);
    const ago1 = dryRunLedgerPartition({
      component: "ago_durable_ledger",
      rawKeys: agoKeys,
      sourcePayload: fs.readFileSync(bundle.agoClaimsPath, "utf8"),
    });
    const ago2 = dryRunLedgerPartition({
      component: "ago_durable_ledger",
      rawKeys: agoKeys,
      sourcePayload: fs.readFileSync(bundle.agoClaimsPath, "utf8"),
    });
    assert(ago1.wouldMutate === false, "47 dry-run wouldMutate false");
    assert(ago1.simulated === true, "48 dry-run simulated");
    assert(ago1.liveHermesMutated === false, "49 dry-run liveHermesMutated false");
    assert(ago1.sourcePreserved === true, "50 fixture source preserved flag");
    assert(ago1.tenantIsolationVerified === "NO", "51 dry-run TI verified NO");
    assert(d4DryRunIsIdempotent(ago1, ago2) === true, "52 repeated dry-run idempotent");
    assert(ago1.evidenceHash === ago2.evidenceHash, "53 dry-run evidence deterministic");
    assert(ago1.boundCount >= 2, "54 ago bound count");
    assert(ago1.legacyUnboundCount >= 1, "55 ago legacy unbound count");
    assert(
      hashD4File(bundle.agoClaimsPath) === bundle.sourceAgoHash,
      "56 ago source hash unchanged after dry-run",
    );

    // —— processedKeys tenant scoped ——
    const pkKeys = fixtureRawKeysFromProcessed(bundle.processedKeysPath);
    const pkReport = dryRunLedgerPartition({
      component: "worker_processed_keys",
      rawKeys: pkKeys,
    });
    const pkBound = pkReport.identities.filter((i) => i.namespaceClass === "BOUND");
    const sameRaw = pkBound.filter((i) => i.rawKey === "pk:same-raw" || i.rawKey.includes("same-raw"));
    // fixture uses key pk:same-raw
    const sameRawBound = pkReport.identities.filter(
      (i) => i.rawKey === "pk:same-raw" && i.namespaceClass === "BOUND",
    );
    assert(sameRawBound.length === 2, "57 processedKeys same raw under A/B");
    assert(
      sameRawBound[0]!.durableKey !== sameRawBound[1]!.durableKey,
      "58 processedKeys tenant scoped distinct durable keys",
    );
    void sameRaw;

    // —— recovery tenant scoped ——
    const recKeys = fixtureRawKeysFromRecovery(
      path.join(bundle.recoveryDir, "history.json"),
    );
    const recReport = dryRunLedgerPartition({
      component: "recovery_history",
      rawKeys: recKeys,
    });
    const recBound = recReport.identities.filter((i) => i.namespaceClass === "BOUND");
    assert(recBound.length >= 2, "59 recovery history bound tenant scoped");
    assert(
      recBound.every((i) => i.tenant_id === "tenant-a" || i.tenant_id === "tenant-b"),
      "60 recovery bound tenants A/B only",
    );

    // —— Cross-tenant detection ——
    const xrefKeys = fixtureRawKeysFromClaims(bundle.crossTenantClaimsPath);
    const xrefReport = dryRunLedgerPartition({
      component: "ago_durable_ledger",
      rawKeys: xrefKeys,
    });
    assert(xrefReport.crossTenantRefs.length > 0, "61 cross-tenant claims detected");
    const xrefPk = dryRunLedgerPartition({
      component: "worker_processed_keys",
      rawKeys: pkKeys.filter((k) => String(k.rawKey).startsWith("xref:")),
    });
    assert(
      xrefPk.crossTenantRefs.length > 0 ||
        pkReport.crossTenantRefs.length > 0,
      "62 cross-tenant processedKeys detected",
    );
    const xrefRec = dryRunLedgerPartition({
      component: "recovery_history",
      rawKeys: recKeys.filter((k) => String(k.rawKey).startsWith("xref:")),
    });
    assert(xrefRec.crossTenantRefs.length > 0, "63 cross-tenant recovery refs detected");

    // —— Duplicate / replay ——
    resetD4ReplayGuard();
    assert(d4ClaimDryRunProcessingKey("dup:1").ok === true, "64 first claim processing ok");
    assert(
      d4ClaimDryRunProcessingKey("dup:1").ok === false,
      "65 duplicate/replay protection effective",
    );

    // —— Version mismatch ——
    assert(
      d4DetectVersionMismatchFailClosed(null, D4_MIGRATION_VERSION).ok === false,
      "66 version mismatch null fails closed",
    );
    assert(
      d4DetectVersionMismatchFailClosed("wrong", D4_MIGRATION_VERSION).disposition ===
        "fail_closed",
      "67 version mismatch disposition fail_closed",
    );
    assert(
      d4DetectVersionMismatchFailClosed(D4_MIGRATION_VERSION, D4_MIGRATION_VERSION)
        .ok === true,
      "68 version match ok",
    );

    // —— Partial migration ——
    assert(
      d4PartialMigrationDisposition() === "RECONCILE_REQUIRED",
      "69 partial → RECONCILE_REQUIRED",
    );
    assert(
      detectD4MigrationState({ partialOutputs: true }) === "RECONCILE_REQUIRED",
      "70 partial state RECONCILE_REQUIRED",
    );
    assert(
      detectD4MigrationState({ crashAfterClaim: true }) ===
        "CRASH_AFTER_CLAIM_RECONCILE",
      "71 crash-after-claim reconcile state",
    );
    assert(
      detectD4MigrationState({ versionMismatch: true }) ===
        "VERSION_MISMATCH_FAIL_CLOSED",
      "72 version mismatch state",
    );
    assert(
      detectD4MigrationState({ hasDryRun: true }) === "DRY_RUN_ONLY",
      "73 dry-run-only state",
    );

    // —— Rollback ——
    const plan = designLedgerRollbackPlan("ago_durable_ledger");
    assert(validateLedgerRollbackPlan(plan).ok === true, "74 rollback plan valid");
    assert(plan.rollbackWidensAccess === false, "75 rollback does not widen");
    assert(plan.liveExecution === "BLOCKED_BY_TI_D6", "76 rollback live blocked");
    assert(plan.backupRequirement === "REQUIRED", "77 backup required");
    const rb = d4SimulateFixtureRollback({
      fixtureRoot: bundle.root,
      sourceRelative: "shared/ago/claims.json",
      backupRelative: "backups/ago-claims.json.bak",
    });
    assert(rb.ok === true && rb.match === true, "78 fixture rollback checksum match");

    // —— Simulated write preserves source ——
    const write = writeSimulatedLedgerPartition({
      fixtureRoot: bundle.root,
      report: dryRunLedgerPartition({
        component: "ago_durable_ledger",
        rawKeys: [
          {
            rawKey: "op:bound-a",
            claimedTenantId: "tenant-a",
            provenBinding: true,
          },
          { rawKey: "op:legacy" },
        ],
      }),
    });
    assert(write.ok === true && write.sourceDestroyed === false, "79 simulated write ok");
    assert(
      hashD4File(bundle.agoClaimsPath) === bundle.sourceAgoHash,
      "80 source preserved after simulated write",
    );
    assert(
      fs.existsSync(path.join(bundle.root, "tenants/tenant-a/ledger/claims.json")),
      "81 tenant-a ledger written under fixture",
    );
    assert(
      fs.existsSync(path.join(bundle.root, "legacy-unbound/ledger/claims.json")),
      "82 legacy-unbound ledger written under fixture",
    );

    // —— Live path guards ——
    for (const [i, p] of liveCandidates.entries()) {
      assert(isLiveDurablePath(p) === true || isForbiddenLiveLedgerPath(p) === true, `83.${i} live path detected`);
      assert(
        assertHarnessForbidsLiveLedger(p).ok === false,
        `84.${i} harness forbids live ledger`,
      );
    }
    assert(
      writeSimulatedLedgerPartition({
        fixtureRoot: path.join(
          process.cwd(),
          ".hermes/memory/rick-ordered-execution-claims.json",
        ),
        report: ago1,
      }).ok === false,
      "85 refuse write under live .hermes",
    );
    assert(d4FixtureContainsSecrets(bundle.root) === false, "86 fixtures secret-free");

    // —— Descriptors ——
    assert(
      getDescriptor("ago_durable_ledger")?.targetDesignPhase === "TI-D4",
      "87 ago descriptor TI-D4",
    );
    assert(
      getDescriptor("worker_processed_keys")?.targetDesignPhase === "TI-D4",
      "88 processedKeys descriptor TI-D4",
    );
    assert(
      getDescriptor("recovery_history")?.targetDesignPhase === "TI-D4",
      "89 recovery descriptor TI-D4",
    );
    assert(
      getDescriptor("cc_approval_consumptions")?.targetDesignPhase === "TI-D4" ||
        getDescriptor("cc_approval_consumptions")?.requiresD4 === true,
      "90 approval consumptions D4-related",
    );

    // —— Mixed trust dry-run validation ——
    const mixed = dryRunLedgerPartition({
      component: "ago_durable_ledger",
      rawKeys: fixtureRawKeysFromClaims(bundle.mixedTrustClaimsPath),
    });
    const mixedVal = validateLedgerDryRun(mixed);
    assert(mixed.mixedTrustDetected === true, "91 mixed trust detected");
    assert(mixedVal.ok === false, "92 mixed trust fail closed validation");

    // —— Facades / denies ——
    const status = getD4LedgerDesignStatusReadonly();
    assert(status.phase === "TI-D4", "93 readonly facade phase TI-D4");
    assert(status.mutationAllowed === false, "94 facade mutationAllowed false");
    assert(status.tenantIsolationVerified === "NO", "95 facade TI verified NO");
    assert(d4PublicApiCanExecuteMigration() === false, "96 canExecute false");
    assert(d4PublicApiCanMigrateLedger() === false, "97 canMigrate false");
    assert(d4PublicApiCanBackfill() === false, "98 canBackfill false");
    assert(d4PublicApiCanRewriteLive() === false, "99 canRewriteLive false");
    throws(() => executeLedgerMigration("x"), "100 executeLedgerMigration blocked", "BLOCKED_BY_TI_D6");
    throws(() => applyLedgerPartition("x"), "101 applyLedgerPartition blocked", "BLOCKED_BY_TI_D6");
    throws(() => migrateLedgerStore("x"), "102 migrateLedgerStore blocked", "BLOCKED_BY_TI_D6");
    throws(() => backfillLedgerTenant("x"), "103 backfillLedgerTenant blocked", "BLOCKED_BY_TI_D6");
    throws(() => rewriteLiveLedger("x"), "104 rewriteLiveLedger blocked", "BLOCKED_BY_TI_D6");
    throws(() => bindLegacyLedgerToRick({}), "105 bindLegacyLedgerToRick blocked", "BLOCKED_BY_TI_D6");
    throws(() => repartitionProcessedKeys("x"), "106 repartitionProcessedKeys blocked", "BLOCKED_BY_TI_D6");
    throws(() => rewriteRecoveryHistory("x"), "107 rewriteRecoveryHistory blocked", "BLOCKED_BY_TI_D6");

    // —— Letter locks / authority ——
    const locks = d4LetterLockStamp();
    assert(locks.TI_D4_LEDGER_IDEMPOTENCY_DESIGN === "APPROVED", "108 TI-D4 APPROVED (design)");
    assert(locks.TI_D3_HERMES_PARTITION_DESIGN === "APPROVED", "109 TI-D3 remains APPROVED");
    assert(locks.TI_D3_HERMES_PARTITION_DESIGN === "APPROVED", "110 TI-D3 closeout preserved");
    assert(locks.TI_D5_HISTORICAL_RECONCILIATION === "APPROVED", "111 TI-D5 APPROVED (design)");
    assert(locks.TI_D6_MIGRATION_EXECUTION === "NOT_AUTHORIZED", "112 TI-D6 NOT_AUTHORIZED");
    assert(
      locks.TI_C2B_DURABLE_PROPAGATION === "DEFERRED_BLOCKED_BY_TI_D",
      "113 C2B DEFERRED_BLOCKED_BY_TI_D",
    );
    assert(locks.TENANT_ISOLATION_VERIFIED === "NO", "114 TENANT_ISOLATION_VERIFIED NO");
    assert(locks.BUSINESS_OPERATIONS_GATE === "CLOSED", "115 BOG CLOSED");
    assert(locks.LIVE_AUTHORITY_DECISION_D === "NOT_AUTHORIZED", "116 Decision D NOT_AUTHORIZED");
    assert(locks.AUTHORITY_EXPANSION === "NO", "117 AUTHORITY_EXPANSION NO");
    assert(locks.REAL_TENANT_MUTATIONS_EXECUTED === "NO", "118 REAL_TENANT_MUTATIONS_EXECUTED NO");
    assert(d4Authorizes("TI-D4") === true, "119 D4 authorizes D4 design");
    assert(d4AuthorizesD5() === false, "120 D4 does not authorize D5");
    assert(d4AuthorizesD6() === false, "121 D4 does not authorize D6");
    assert(d4ReopensC2B() === false, "122 D4 does not reopen C2B");
    assert(D4_TI_D6_PREREQUISITES.executablePathAuthorizedUnderD4 === false, "123 D6 exec blocked under D4");
    assert(D4_BOUNDARY.TI_D5_STATUS === "APPROVED_DESIGN_ONLY", "124 boundary D5 design approved");
    assert(D4_BOUNDARY.TI_D6_STATUS === "NOT_AUTHORIZED", "125 boundary D6 locked");
    assert(D4_BOUNDARY.TI_C2B_STATUS === "DEFERRED_BLOCKED_BY_TI_D", "126 boundary C2B deferred");
    assert(D4_BOUNDARY.REAL_HERMES_MUTATION === "NO", "127 REAL_HERMES_MUTATION NO");
    assert(D4_BOUNDARY.REAL_LEDGER_REWRITE === "NO", "128 REAL_LEDGER_REWRITE NO");
    assert(D4_BOUNDARY.REPLAY_PROTECTION_WEAKENED === "NO", "129 replay not weakened");

    // —— Scope audit + gate ——
    const scope = auditD4Scope();
    assert(scope.ok === true, "130 auditD4Scope ok", scope.failures.join(";"));
    assert(scope.D4_ONLY_BOUNDARY === "PASS", "131 D4_ONLY_BOUNDARY PASS");
    assert(scope.D5_D6_BOUNDARY === "PASS", "132 D5_D6_BOUNDARY PASS");
    assert(scope.C2B_BOUNDARY === "PASS", "133 C2B_BOUNDARY PASS");
    assert(
      BUSINESS_OPERATIONS_GATE === true &&
        BUSINESS_OPERATIONS_GATE_STATE === "CLOSED",
      "134 BOG runtime CLOSED",
    );
    assert(TENANT_ISOLATION_VERIFIED === false, "135 TI verified runtime wall");

    // —— Extra coverage ——
    assert(
      classifyLedgerRawKey({ rawKey: "x", claimedTenantId: "tenant-a" })
        .tenant_binding_status === "TENANT_BINDING_UNKNOWN",
      "136 claimed without proven → UNKNOWN",
    );
    assert(
      classifyLedgerRawKey({
        rawKey: "x",
        claimedTenantId: "tenant-a",
        provenBinding: true,
      }).namespaceClass === "BOUND",
      "137 proven bind → BOUND",
    );
    assert(
      RECOVERY_NAMESPACE_DESIGN.crashAfterClaimRecovery ===
        "RECONCILE_REQUIRED_NO_BLIND_REPLAY",
      "138 recovery crash design",
    );
    assert(
      CLAIM_OWNERSHIP_DESIGN.crossTenantClaimAlias === "FORBIDDEN",
      "139 claim alias forbidden",
    );
    assert(ago1.blockedBy.includes("TI-D6"), "140 dry-run blockedBy TI-D6");
  } finally {
    destroyD4Fixtures(bundle);
  }

  const testCount = passed + failed;
  const summary = {
    SMOKE: failed === 0 ? "PASS" : "FAIL",
    passed,
    failed,
    TEST_COUNT: testCount,
    TI_D4_TEST_COUNT: testCount,
    TI_D4_IMPLEMENTATION_STATUS: failed === 0 ? "PASS" : "FAIL",
    LEDGER_DESIGN_STATUS: failed === 0 ? "PASS" : "FAIL",
    TENANT_ISOLATION_VERIFIED: "NO",
    BUSINESS_OPERATIONS_GATE: BUSINESS_OPERATIONS_GATE_STATE,
    REAL_TENANT_MUTATIONS_EXECUTED: "NO",
    REAL_HERMES_MUTATION: "NO",
    TI_D1: "APPROVED",
    TI_D2: "APPROVED",
    TI_D3: "APPROVED",
    TI_D3_STATUS: "PASS",
    TI_D3_CLOSEOUT_STATUS: "PASS",
    TI_D4: "APPROVED",
    TI_D5: "APPROVED",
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
      "/opt/cursor/artifacts/ti-d4-smoke.log",
      `${failed === 0 ? "SMOKE: PASS" : "SMOKE: FAIL"}\n${JSON.stringify(summary, null, 2)}\n`,
      "utf8",
    );
  } catch {
    /* ignore */
  }

  if (failed > 0) process.exit(1);
}

main();
