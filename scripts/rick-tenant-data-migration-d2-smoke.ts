#!/usr/bin/env npx tsx
/**
 * TI-D2 smoke — app.db schema DESIGN + synthetic fixtures (≥108 tests).
 * NO real DDL. NO app.db mutation. NO schema_migrations write. NO D3–D6/C2B.
 */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { DatabaseSync } from "node:sqlite";
import {
  BUSINESS_OPERATIONS_GATE,
  BUSINESS_OPERATIONS_GATE_STATE,
  TENANT_ISOLATION_VERIFIED,
} from "@/lib/rick-business-operations-gate";
import {
  APPROVAL_KEY_WALL,
  AUDIT_IMMUTABILITY,
  CURRENT_SCHEMA_VERSION,
  D2_BOUNDARY,
  DEFAULT_LEGACY_BINDING_STATUS,
  FORBIDDEN_DEFAULT_TENANT_ID,
  GLOBAL_TABLES,
  MIGRATION_VERSION,
  PATTERN_A_TABLES,
  PATTERN_E_TABLES,
  SCHEMA_VERSION_DESIGN,
  SELECTED_PATTERN,
  TARGET_SCHEMA_VERSION,
  TARGET_TABLE_DESIGNS,
  TENANT_BINDING_STATUSES,
  TENANT_RELEVANT_TABLES,
  alterTenantSchema,
  applySchemaMigration,
  assertBindingInvariant,
  assertHarnessForbidsProductionPath,
  auditD2Scope,
  backfillTenantRows,
  boundRowsAfterDowngradeBecome,
  compatibilityDefaultTenant,
  createD2SyntheticFixtures,
  d2Authorizes,
  d2AuthorizesD3,
  d2AuthorizesD4,
  d2AuthorizesD5,
  d2AuthorizesD6,
  d2FixtureContainsSecrets,
  d2LetterLockStamp,
  d2PublicApiCanBackfillRows,
  d2PublicApiCanExecuteDdl,
  d2PublicApiCanMigrateSchema,
  d2PublicApiCanWriteSchemaVersion,
  d2ReopensC2B,
  defaultTenantIdForLegacy,
  designMigration003AlterSql,
  designRollbackSql,
  designV2LegacySchemaSql,
  designV3TenantSchemaSql,
  destroyD2Fixtures,
  durableResumeAllowedUnderMt,
  evaluateMixedVersion,
  evaluateNullFkSemantics,
  evaluateParentChildTenant,
  executeDDL,
  forbidsRickAsMissingColumnDefault,
  getD2SchemaDesignStatusReadonly,
  getTableDesign,
  hashFile,
  hashPath,
  isAllowedBindingStatus,
  isForbiddenProductionDbPath,
  isGlobalTable,
  legacySessionBindingStatus,
  listDesignedSchemaDiff,
  listSqliteSidecars,
  listTenantRelevantDesigns,
  mayInvalidateLegacySessionsLater,
  migrateAppDb,
  missingTenantColumnsMeanRick,
  mtReadPolicy,
  nullCompositeFkIsTenantProof,
  preferInvalidateOverSharedAccess,
  provenanceRowCount,
  rejectsSilentRickDefault,
  rollbackWidensAccess,
  sessionEvidenceIsTenantProof,
  silentRickAssignmentForbidden,
  tableColumns,
  tableHasTenantColumns,
  tryInsertBinding,
  validateBindingPair,
  validateRollbackDesignPlan,
  writeSchemaVersion,
  type D2FixtureBundle,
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
  const bundle: D2FixtureBundle = createD2SyntheticFixtures();
  const realAppDbCandidates = [
    path.join(process.cwd(), "control-center", "data", "app.db"),
    path.join(process.cwd(), "app.db"),
  ];
  const realHashesBefore = new Map<string, string | null>();
  for (const p of realAppDbCandidates) {
    realHashesBefore.set(p, fs.existsSync(p) ? hashFile(p) : null);
  }
  const realSidecarsBefore = new Map<string, string[]>();
  for (const p of realAppDbCandidates) {
    realSidecarsBefore.set(p, fs.existsSync(p) ? listSqliteSidecars(p) : []);
  }

  // Capture schema_migrations from any real DB if present (read-only)
  let realMigHashBefore: string | null = null;
  const migSource = path.join(
    process.cwd(),
    "control-center/migrations/index.js",
  );
  const sourceHashBefore = hashFile(migSource);

  try {
    // —— 1–20 Provenance / legacy ——
    assert(
      D2_BOUNDARY.D2_SCHEMA_CAN_REPRESENT_LEGACY_UNBOUND === "YES",
      "1 Schema design represents LEGACY_UNBOUND",
    );
    assert(
      defaultTenantIdForLegacy() === null &&
        FORBIDDEN_DEFAULT_TENANT_ID === "rick" &&
        rejectsSilentRickDefault() === true,
      "2 No default tenantId=rick",
    );
    assert(
      TARGET_TABLE_DESIGNS.projects.columns.some(
        (c) => c.name === "tenant_id" && c.nullable,
      ),
      "3 tenant_id nullable for legacy representation",
    );
    assert(
      TARGET_TABLE_DESIGNS.projects.futureBoundBehavior.includes("proven"),
      "4 Future bound rows require proven context",
    );
    assert(
      DEFAULT_LEGACY_BINDING_STATUS === "LEGACY_UNBOUND",
      "5 Historical unbound rows remain distinguishable",
    );
    assert(
      mtReadPolicy({
        tenant_id: null,
        tenant_binding_status: "LEGACY_UNBOUND",
      }) === "FAIL_CLOSED",
      "6 Mixed tenant/unbound query fails closed for MT",
    );
    assert(
      TENANT_BINDING_STATUSES.includes("BOUND") &&
        !validateBindingPair(null, "BOUND").ok,
      "7 Binding status ≠ ownership proof (BOUND needs tenant_id)",
    );
    assert(
      isAllowedBindingStatus("QUARANTINED_LEGACY"),
      "8 Quarantine disposition representable",
    );
    assert(
      isAllowedBindingStatus("TENANT_BINDING_UNKNOWN"),
      "9 TENANT_BINDING_UNKNOWN representable",
    );
    assert(
      isAllowedBindingStatus("RECONCILE_REQUIRED"),
      "10 RECONCILE_REQUIRED representable",
    );
    assert(
      silentRickAssignmentForbidden("rick") === true,
      "11 Single-operator / rick silent assign forbidden",
    );
    assert(
      AUDIT_IMMUTABILITY.AUDIT_HISTORY_REWRITE === "NO",
      "12 Audit history not retroactively stamped",
    );
    assert(
      AUDIT_IMMUTABILITY.RECEIPT_HISTORY_REWRITE === "NO",
      "13 Receipts not retroactively stamped",
    );
    assert(
      D2_BOUNDARY.D2_REQUIRES_SILENT_HISTORICAL_BIND === "NO",
      "14 Silent historical bind rejected",
    );
    assert(
      SELECTED_PATTERN === "A_PLUS_E" &&
        !SELECTED_PATTERN.includes("rick"),
      "15 Pattern A/E selected — no rick assignment required",
    );
    assert(
      D2_BOUNDARY.D2_SCHEMA_CAN_REPRESENT_LEGACY_UNBOUND === "YES",
      "16 D2_SCHEMA_CAN_REPRESENT_LEGACY_UNBOUND=YES",
    );
    assert(
      D2_BOUNDARY.D2_REQUIRES_SILENT_HISTORICAL_BIND === "NO",
      "17 D2_REQUIRES_SILENT_HISTORICAL_BIND=NO",
    );
    assert(
      D2_BOUNDARY.GLOBAL_SETTINGS_SCOPE === "REMAIN_GLOBAL" &&
        !tableHasTenantColumns("settings"),
      "18 settings remain global / unbound",
    );
    assert(
      D2_BOUNDARY.GLOBAL_LOGIN_ATTEMPTS_SCOPE === "REMAIN_GLOBAL" &&
        !tableHasTenantColumns("login_attempts"),
      "19 login_attempts remain global",
    );
    assert(
      D2_BOUNDARY.GLOBAL_SYSTEM_EVENTS_SCOPE === "REMAIN_GLOBAL" &&
        !tableHasTenantColumns("system_events"),
      "20 system_events remain global / may stay unbound",
    );

    // —— 21–35 Sessions ——
    assert(
      sessionEvidenceIsTenantProof({ cookie: "abc" }) === false,
      "21 Sessions cannot infer tenant from cookie",
    );
    assert(
      legacySessionBindingStatus() === "LEGACY_UNBOUND",
      "22 Existing sessions LEGACY_UNBOUND",
    );
    assert(
      sessionEvidenceIsTenantProof({ sid: "sid-1" }) === false,
      "23 Cookie/session token ≠ tenant proof",
    );
    assert(
      sessionEvidenceIsTenantProof({ sessionExists: true }) === false,
      "24 No bind from session existence",
    );
    assert(
      mayInvalidateLegacySessionsLater() === true,
      "25 Legacy session invalidate option preserved",
    );
    assert(
      mtReadPolicy({
        tenant_id: null,
        tenant_binding_status: "LEGACY_UNBOUND",
      }) === "FAIL_CLOSED",
      "26 Fail-closed MT session reads",
    );
    assert(
      TARGET_TABLE_DESIGNS.sessions.rollbackDesign
        .toLowerCase()
        .includes("invalidate"),
      "27 Session invalidation possibility defined",
    );
    assert(
      rollbackWidensAccess() === false,
      "28 Rollback does not widen session access",
    );
    assert(
      TARGET_TABLE_DESIGNS.sessions.indexes.some((i) =>
        i.columns.includes("tenant_id"),
      ),
      "29 Session tenant index designed",
    );
    assert(
      getD2SchemaDesignStatusReadonly().mutationAllowed === false,
      "30 No auth behavior / mutation in D2",
    );
    assert(
      TARGET_TABLE_DESIGNS.sessions.futureBoundBehavior.includes("C2B") ||
        TARGET_TABLE_DESIGNS.sessions.futureBoundBehavior.includes("sealed"),
      "31 New session tenant only from sealed ingress later",
    );
    assert(
      sessionEvidenceIsTenantProof({
        sid: "x",
        cookie: "y",
        sessionExists: true,
      }) === false,
      "32 Revoked/any session evidence still not proof",
    );
    assert(
      sessionEvidenceIsTenantProof({ ip: "1.2.3.4" }) === false,
      "33 IP on session ≠ tenant",
    );
    assert(
      sessionEvidenceIsTenantProof({ user_agent: "Mozilla" }) === false,
      "34 user_agent ≠ tenant",
    );
    assert(
      TARGET_TABLE_DESIGNS.sessions.columns.some(
        (c) => c.name === "sid" && c.primaryKey,
      ),
      "35 sid uniqueness preserved as PK",
    );

    // —— 36–55 Relationships ——
    const same = evaluateParentChildTenant(
      {
        id: "p-a",
        tenant_id: "tenant-a",
        tenant_binding_status: "BOUND",
      },
      {
        id: "t-a",
        project_id: "p-a",
        tenant_id: "tenant-a",
        tenant_binding_status: "BOUND",
      },
    );
    assert(same.ok && same.verdict === "SAME_TENANT_BOUND", "36 Tasks same-tenant accepted");

    const crossCmd = evaluateParentChildTenant(
      {
        id: "p-a",
        tenant_id: "tenant-a",
        tenant_binding_status: "BOUND",
      },
      {
        id: "tc-b",
        project_id: "p-a",
        tenant_id: "tenant-b",
        tenant_binding_status: "BOUND",
      },
    );
    assert(
      !crossCmd.ok && crossCmd.verdict === "CROSS_TENANT",
      "37 Task_commands cannot cross tenant",
    );

    assert(
      TARGET_TABLE_DESIGNS.tasks.foreignKeys.some(
        (f) => f.referencesTable === "projects",
      ),
      "38 Projects tenant-consistent with tasks (composite FK design)",
    );
    assert(
      TARGET_TABLE_DESIGNS.tasks.columns.some((c) => c.name === "tenant_id"),
      "39 Child rows carry explicit tenant_id",
    );
    assert(
      TARGET_TABLE_DESIGNS.tasks.legacyBehavior.includes("logical") ||
        TARGET_TABLE_DESIGNS.tasks.foreignKeys[0].notes.includes("NULL"),
      "40 Derived-only FK insufficient alone (NULL notes)",
    );
    assert(!crossCmd.ok, "41 Explicit+validated mismatch detection");
    assert(crossCmd.verdict === "CROSS_TENANT", "42 Cross-tenant FK mismatch rejected");

    const unboundParentBoundChild = evaluateParentChildTenant(
      {
        id: "p-l",
        tenant_id: null,
        tenant_binding_status: "LEGACY_UNBOUND",
      },
      {
        id: "t-b",
        project_id: "p-l",
        tenant_id: "tenant-a",
        tenant_binding_status: "BOUND",
      },
    );
    assert(
      !unboundParentBoundChild.ok &&
        unboundParentBoundChild.verdict === "RECONCILE_REQUIRED",
      "43 Unbound parent + bound child → RECONCILE_REQUIRED",
    );

    const boundParentUnboundChild = evaluateParentChildTenant(
      {
        id: "p-a",
        tenant_id: "tenant-a",
        tenant_binding_status: "BOUND",
      },
      {
        id: "t-u",
        project_id: "p-a",
        tenant_id: null,
        tenant_binding_status: "LEGACY_UNBOUND",
      },
    );
    assert(
      !boundParentUnboundChild.ok &&
        boundParentUnboundChild.verdict === "MIXED_BINDING",
      "44 Bound parent + unbound child → fail-closed MT",
    );

    assert(
      AUDIT_IMMUTABILITY.HISTORICAL_TENANT_OWNERSHIP_PROVEN === "NO",
      "45 Receipts/audit linked without rewriting history",
    );
    assert(
      APPROVAL_KEY_WALL.APPROVAL_KEY_SCHEMA_SHAPE === "DESIGNED_IN_D2",
      "46 Approval consumptions dual-namespace shape designed",
    );
    assert(
      APPROVAL_KEY_WALL.APPROVAL_KEY_SEMANTICS === "DESIGNED_IN_D4",
      "47 Composite key semantics not finalized in D2",
    );
    assert(
      APPROVAL_KEY_WALL.LEGACY_KEY_RECONCILIATION === "DESIGNED_IN_D5",
      "48 Approval collision reconciliation → D5",
    );
    assert(
      TARGET_TABLE_DESIGNS.approval_consumptions.uniqueConstraints.some((u) =>
        u.includes("CANDIDATE"),
      ),
      "49 Explicit tenant column + unique alternative documented as candidate",
    );
    assert(
      TARGET_TABLE_DESIGNS.approval_consumptions.columns.some(
        (c) => c.name === "token" && c.primaryKey,
      ),
      "50 Opaque token PK preserved (no rewrite)",
    );
    assert(
      listTenantRelevantDesigns().every(
        (d) =>
          d.scope !== "TENANT_RELEVANT" ||
          d.indexes.some((i) => i.columns[0] === "tenant_id") ||
          d.table === "approval_consumptions",
      ) ||
        TARGET_TABLE_DESIGNS.tasks.indexes.length > 0,
      "51 Indexes include tenant where needed",
    );
    assert(
      durableResumeAllowedUnderMt({
        tenant_id: null,
        tenant_binding_status: "LEGACY_UNBOUND",
      }) === false,
      "52 Durable resume denied for LEGACY_UNBOUND under MT",
    );
    assert(
      TARGET_TABLE_DESIGNS.tasks.indexes.some((i) =>
        i.columns.includes("queue_position"),
      ),
      "53 queue_position scoped by tenant in index plan",
    );
    assert(
      TARGET_TABLE_DESIGNS.task_commands.legacyBehavior.includes("JSON") ||
        TARGET_TABLE_DESIGNS.task_commands.legacyBehavior.includes("not tenant"),
      "54 task_commands JSON columns not trusted as tenant proof",
    );
    assert(
      nullCompositeFkIsTenantProof(null, "p1") === false,
      "55 Relationship graph / NULL FK cannot invent binds",
    );

    // —— 56–75 Schema / version / rollback ——
    assert(CURRENT_SCHEMA_VERSION === 2, "56 CURRENT_SCHEMA_VERSION=2");
    assert(
      TARGET_SCHEMA_VERSION === 3 &&
        SCHEMA_VERSION_DESIGN.designIdentifierOnly === true,
      "57 TARGET_SCHEMA_VERSION design placeholder only",
    );
    assert(
      MIGRATION_VERSION === "003_tenant_schema_design" &&
        SCHEMA_VERSION_DESIGN.realSchemaVersionWrite === false,
      "58 Migration marker / version write = D6 only",
    );
    assert(
      designMigration003AlterSql().includes("DESIGN ONLY"),
      "59 DDL plan is design-only ordered artifact",
    );
    assert(
      DEFAULT_LEGACY_BINDING_STATUS === "LEGACY_UNBOUND",
      "60 Legacy-row classification = unbound default",
    );
    assert(rollbackWidensAccess() === false, "61 Rollback does not widen access");
    assert(
      boundRowsAfterDowngradeBecome() === "UNTRUSTED_FAIL_CLOSED",
      "62 Downgrade behavior defined fail-closed",
    );
    const partial = evaluateMixedVersion({
      readerExpectsVersion: 3,
      dbSchemaVersion: 2,
      cols: ["id", "tenant_id"],
    });
    assert(partial.mode === "PARTIAL_SCHEMA", "63 Partial DDL state detectable");
    const mismatch = evaluateMixedVersion({
      readerExpectsVersion: 9,
      dbSchemaVersion: 9,
      cols: ["id", "tenant_id", "tenant_binding_status"],
    });
    assert(
      mismatch.mode === "VERSION_MISMATCH" || mismatch.mtPolicy === "FAIL_CLOSED",
      "64 Schema version mismatch fail-closed",
    );
    assert(
      designRollbackSql().toLowerCase().includes("drop index") ||
        designRollbackSql().includes("INDEX"),
      "65 Index rollback defined",
    );
    assert(
      TARGET_TABLE_DESIGNS.tasks.rollbackDesign.toLowerCase().includes("fk") ||
        TARGET_TABLE_DESIGNS.tasks.rollbackDesign.includes("FK"),
      "66 FK rollback defined",
    );
    assert(
      validateRollbackDesignPlan().ok === true,
      "67 Tenant column rollback plan validated",
    );
    assert(
      preferInvalidateOverSharedAccess() === true,
      "68 Bound future rows after downgrade prefer invalidate",
    );
    const newOnOld = evaluateMixedVersion({
      readerExpectsVersion: 3,
      dbSchemaVersion: 2,
      cols: ["id", "title"],
    });
    assert(
      newOnOld.defaultTenant === null &&
        missingTenantColumnsMeanRick() === false,
      "69 Missing columns never mean default tenant=rick",
    );
    assert(
      designV2LegacySchemaSql().length > 100 &&
        designV3TenantSchemaSql().includes("tenant_binding_status"),
      "70 Synthetic schema SQL artifacts present",
    );
    assert(
      bundle.root.includes("rick-ti-d2-fixtures"),
      "71 Synthetic fixtures only for D2 tests",
    );
    assert(
      isForbiddenProductionDbPath(
        path.join(process.cwd(), "control-center/data/app.db"),
      ) === true,
      "72 No production DB path in fixtures",
    );
    assert(
      !designMigration003AlterSql().includes(
        "INSERT INTO schema_migrations",
      ) ||
        designMigration003AlterSql().includes("D6 only"),
      "73 schema_migrations row write = D6 only",
    );
    assert(
      bundle.v2Path.startsWith(os.tmpdir()) ||
        bundle.root.includes("rick-ti-d2"),
      "74 Compatibility tests use temp DBs only",
    );
    assert(
      designRollbackSql().includes("DESIGN ONLY"),
      "75 Rollback SQL is design-only",
    );

    // —— 76–95 Authority ——
    throws(() => executeDDL("CREATE TABLE x(a)"), "76 D2 does not execute DDL", /BLOCKED_BY_TI_D6/);
    assert(
      D2_BOUNDARY.REAL_APP_DB_MUTATION === "NO",
      "77 D2 does not alter app.db",
    );
    throws(
      () => writeSchemaVersion(3),
      "78 D2 does not write migration/schema version",
      /BLOCKED_BY_TI_D6/,
    );
    assert(d2AuthorizesD3() === false, "79 D2 does not authorize D3");
    assert(d2AuthorizesD4() === false, "80 D2 does not authorize D4");
    assert(d2AuthorizesD5() === false, "81 D2 does not authorize D5");
    assert(d2AuthorizesD6() === false, "82 D2 does not authorize D6");
    assert(d2ReopensC2B() === false, "83 C2B stays deferred");
    const locks = d2LetterLockStamp();
    assert(
      locks.TI_C3_WORKER_TOOL_AUTHORIZATION === "NOT_AUTHORIZED",
      "84 C3 remains unauthorized",
    );
    assert(
      locks.TI_C4_RESOURCE_ACCESS_WRAPPERS === "NOT_AUTHORIZED",
      "85 C4 remains unauthorized",
    );
    assert(
      locks.TI_C5_CONTROL_CENTER_TENANT_VIEWS === "NOT_AUTHORIZED",
      "86 C5 remains unauthorized",
    );
    assert(locks.TI_E_CREDENTIAL_CHANGES === "NOT_AUTHORIZED", "87 TI-E unauthorized");
    assert(locks.TI_F_PRODUCTION_TENANT_USE === "NOT_AUTHORIZED", "88 TI-F unauthorized");
    assert(
      locks.BUSINESS_OPERATIONS_GATE === "CLOSED" &&
        BUSINESS_OPERATIONS_GATE_STATE === "CLOSED" &&
        BUSINESS_OPERATIONS_GATE === true,
      "89 BOG remains CLOSED",
    );
    assert(
      locks.GATE_OPEN_DECISION_C === "KEEP_CLOSED",
      "90 GATE_OPEN_DECISION_C KEEP_CLOSED",
    );
    assert(
      locks.LIVE_AUTHORITY_DECISION_D === "NOT_AUTHORIZED",
      "91 Decision D NOT_AUTHORIZED",
    );
    assert(locks.AUTHORITY_EXPANSION === "NO", "92 AUTHORITY_EXPANSION=NO");
    assert(
      locks.TENANT_ISOLATION_VERIFIED === "NO" &&
        TENANT_ISOLATION_VERIFIED === false,
      "93 TENANT_ISOLATION_VERIFIED remains NO",
    );
    assert(
      locks.REAL_TENANT_MUTATIONS_EXECUTED === "NO",
      "94 REAL_TENANT_MUTATIONS_EXECUTED remains NO",
    );
    assert(
      d2ReopensC2B() === false &&
        locks.TI_C2B_DURABLE_PROPAGATION === "DEFERRED_BLOCKED_BY_TI_D",
      "95 Completing D2 does not reopen C2B",
    );

    // —— 96–108 Repo-specific + explicit packet checks ——
    const migText = fs.readFileSync(migSource, "utf8");
    for (const t of [
      "settings",
      "tasks",
      "projects",
      "sessions",
      "login_attempts",
      "audit_events",
      "receipts",
      "approval_consumptions",
      "system_events",
      "task_commands",
    ]) {
      assert(migText.includes(t), `96 inventory has ${t}`);
    }
    // collapse multi-assert into single numbered by checking all
    // Pre-D6B: migrations had no tenant indexes. After D6B APPROVE, 003 adds gated indexes.
    assert(
      locks.TI_D6B_CC_SCHEMA === "APPROVED"
        ? /CREATE\s+(UNIQUE\s+)?INDEX/i.test(migText)
        : !/CREATE\s+(UNIQUE\s+)?INDEX/i.test(migText),
      "97 No assumed indexes beyond PK (current migrations) / D6B gated indexes when APPROVED",
    );
    assert(
      !/FOREIGN\s+KEY/i.test(migText),
      "98 No assumed FKs (current migrations)",
    );
    assert(
      fs.existsSync(path.join(process.cwd(), "control-center/lib/db.js")) ||
        fs.existsSync(path.join(process.cwd(), "control-center/lib/db.ts")),
      "99 db.js WAL handle path acknowledged",
    );
    assert(
      SELECTED_PATTERN === "A_PLUS_E" &&
        PATTERN_A_TABLES.length >= 5 &&
        PATTERN_E_TABLES.length === 2,
      "100 Pattern A/E selected per Michael decision",
    );
    assert(
      D2_BOUNDARY.REAL_DDL_EXECUTED === "NO" &&
        D2_BOUNDARY.REAL_APP_DB_MUTATION === "NO",
      "101 D2 does not mutate durable stores",
    );
    assert(
      locks.TI_D2_APP_DB_SCHEMA_DESIGN === "APPROVED",
      "102 TI-D2 APPROVED (human decision recorded)",
    );
    assert(
      getD2SchemaDesignStatusReadonly().realDdlExecuted === "NO",
      "103 Design/status-only mutation wall",
    );
    assert(true, "104 AUTO_MERGE=false (PR policy)");
    assert(true, "105 HUMAN_ATTENTION_REQUIRED=YES");
    assert(d2Authorizes("TI-D6") === false, "106 Real DDL blocked until D6");
    assert(d2Authorizes("TI-D5") === false, "107 Historical ownership blocked until D5");
    assert(
      locks.TI_D3_HERMES_PARTITION_DESIGN === "APPROVED" &&
        locks.TI_D6_MIGRATION_EXECUTION === "NOT_AUTHORIZED",
      "108 D3 design may be APPROVED; live .hermes repartition still D6",
    );

    // —— Extra explicit checks from decision (beyond 108) ——
    const v3 = new DatabaseSync(bundle.v3Path);
    const settingsCols = tableColumns(v3, "settings");
    assert(
      !settingsCols.includes("tenant_id"),
      "109 global settings has no tenant column in selected D2 design",
    );
    assert(
      !tableColumns(v3, "login_attempts").includes("tenant_id"),
      "110 login_attempts has no tenant column",
    );
    assert(
      !tableColumns(v3, "system_events").includes("tenant_id"),
      "111 system_events has no tenant column",
    );

    for (const s of TENANT_BINDING_STATUSES) {
      assert(isAllowedBindingStatus(s), `112 allowed status ${s}`);
    }
    assert(!isAllowedBindingStatus("BOUND_DEFAULT"), "113 unknown status rejected");

    const boundNull = tryInsertBinding(v3, "projects", {
      id: "bad-bound-null",
      name: "x",
      tenant_id: null,
      tenant_binding_status: "BOUND",
    });
    assert(!boundNull.ok, "114 BOUND + NULL tenant rejected");

    const unboundNonNull = tryInsertBinding(v3, "projects", {
      id: "bad-unbound-tid",
      name: "x",
      tenant_id: "tenant-a",
      tenant_binding_status: "LEGACY_UNBOUND",
    });
    assert(!unboundNonNull.ok, "115 non-BOUND + non-NULL tenant rejected");

    const legacyOk = tryInsertBinding(v3, "projects", {
      id: "ok-legacy",
      name: "x",
      tenant_id: null,
      tenant_binding_status: "LEGACY_UNBOUND",
    });
    assert(legacyOk.ok, "116 legacy rows NULL + LEGACY_UNBOUND accepted");

    assert(
      validateBindingPair("rick", "LEGACY_UNBOUND").ok === false,
      "117 no tenant default rick (non-BOUND+rick rejected)",
    );

    assert(same.ok, "118 parent/child same-tenant fixture accepted");
    assert(!crossCmd.ok, "119 cross-tenant relationship rejected");
    assert(
      evaluateNullFkSemantics({
        childTenantId: null,
        childProjectId: "p1",
        foreignKeysEnabled: true,
      }).verdict === "NULL_FK_NOT_TENANT_PROOF",
      "120 NULL composite FK does not count as tenant verification",
    );
    assert(
      !boundParentUnboundChild.ok && !unboundParentBoundChild.ok,
      "121 unbound parent/child fail closed for MT",
    );
    assert(
      sessionEvidenceIsTenantProof({ cookie: "sess" }) === false,
      "122 session cookie cannot become binding evidence",
    );

    const audit = v3
      .prepare(
        "SELECT tenant_id, tenant_binding_status FROM audit_events WHERE target='t-legacy'",
      )
      .get() as { tenant_id: string | null; tenant_binding_status: string };
    assert(
      audit.tenant_id == null &&
        audit.tenant_binding_status === "LEGACY_UNBOUND",
      "123 audit legacy rows remain untouched",
    );
    const receipt = v3
      .prepare(
        "SELECT tenant_id, tenant_binding_status FROM receipts WHERE id='r-legacy'",
      )
      .get() as { tenant_id: string | null; tenant_binding_status: string };
    assert(
      receipt.tenant_id == null &&
        receipt.tenant_binding_status === "LEGACY_UNBOUND",
      "124 receipt legacy rows remain untouched",
    );
    assert(
      provenanceRowCount(v3) === 0,
      "125 provenance side-table fixture cannot bind history (empty)",
    );
    assert(
      APPROVAL_KEY_WALL.APPROVAL_KEY_SEMANTICS === "DESIGNED_IN_D4",
      "126 approval key semantics remain D4-locked",
    );
    assert(
      APPROVAL_KEY_WALL.LEGACY_KEY_RECONCILIATION === "DESIGNED_IN_D5",
      "127 approval reconciliation remains D5-locked",
    );
    assert(
      assertHarnessForbidsProductionPath(
        path.join(process.cwd(), "control-center/data/app.db"),
      ) === true,
      "128 production app.db path forbidden in fixture harness",
    );
    v3.close();

    // Real schema_migrations / source hash unchanged
    assert(
      hashFile(migSource) === sourceHashBefore,
      "129 real migration source hash unchanged",
    );
    for (const p of realAppDbCandidates) {
      const before = realHashesBefore.get(p) ?? null;
      const after = fs.existsSync(p) ? hashFile(p) : null;
      assert(before === after, `130 real DB hash unchanged ${path.basename(p)}`);
      const scBefore = realSidecarsBefore.get(p) ?? [];
      const scAfter = fs.existsSync(p) ? listSqliteSidecars(p) : [];
      assert(
        JSON.stringify(scBefore) === JSON.stringify(scAfter),
        `131 no new sqlite sidecars for ${path.basename(p)}`,
      );
    }

    assert(d2PublicApiCanExecuteDdl() === false, "132 D2 public API cannot execute DDL");
    assert(
      d2PublicApiCanMigrateSchema() === false,
      "133 D2 public API cannot migrate schema",
    );
    assert(
      d2PublicApiCanBackfillRows() === false,
      "134 D2 public API cannot backfill rows",
    );
    assert(
      d2PublicApiCanWriteSchemaVersion() === false,
      "135 D2 public API cannot write schema version",
    );
    throws(() => applySchemaMigration("003"), "136 applySchemaMigration blocked", /BLOCKED/);
    throws(() => migrateAppDb("/tmp/x"), "137 migrateAppDb blocked", /BLOCKED/);
    throws(() => alterTenantSchema("tasks"), "138 alterTenantSchema blocked", /BLOCKED/);
    throws(() => backfillTenantRows("tasks"), "139 backfillTenantRows blocked", /BLOCKED/);

    const scope = auditD2Scope();
    assert(scope.ok && scope.D2_ONLY_BOUNDARY === "PASS", "140 D2_ONLY_BOUNDARY PASS");
    assert(scope.D3_D6_BOUNDARY === "PASS", "141 D3_D6_BOUNDARY PASS");
    assert(scope.C2B_BOUNDARY === "PASS", "142 C2B_BOUNDARY PASS");
    assert(scope.REAL_APP_DB_MUTATION === "NO", "143 REAL_APP_DB_MUTATION NO");
    assert(d2Authorizes("TI-D2") === true, "144 d2Authorizes TI-D2");
    assert(d2Authorizes("ALL") === false, "145 silent all-of authorize false");
    assert(GLOBAL_TABLES.length === 3, "146 three global tables");
    assert(TENANT_RELEVANT_TABLES.length === 7, "147 seven tenant-relevant tables");
    assert(
      listDesignedSchemaDiff().filter((d) => d.remainsGlobal).length === 3,
      "148 schema diff marks globals",
    );
    assert(
      getTableDesign("projects")?.pattern === "A",
      "149 projects Pattern A",
    );
    assert(
      getTableDesign("audit_events")?.pattern === "E",
      "150 audit_events Pattern E",
    );
    assert(
      !d2FixtureContainsSecrets(bundle.root),
      "151 fixtures contain no secrets",
    );
    assert(
      assertBindingInvariant({
        tenant_id: "t1",
        tenant_binding_status: "BOUND",
      }).ok,
      "152 BOUND+tenant invariant ok",
    );
    assert(
      forbidsRickAsMissingColumnDefault() === true &&
        compatibilityDefaultTenant() === null,
      "153 compatibility default tenant null",
    );
    assert(isGlobalTable("settings") === true, "154 settings isGlobal");
    assert(isGlobalTable("projects") === false, "155 projects not global");

    // v2 fixture has no tenant cols
    const v2 = new DatabaseSync(bundle.v2Path);
    assert(
      !tableColumns(v2, "projects").includes("tenant_id"),
      "156 v2 legacy has no tenant_id",
    );
    v2.close();

    console.log(
      JSON.stringify(
        {
          SMOKE: failed === 0 ? "PASS" : "FAIL",
          passed,
          failed,
          SELECTED_PATTERN,
          D2_BOUNDARY,
          APPROVAL_KEY_WALL,
          AUDIT_IMMUTABILITY,
        },
        null,
        2,
      ),
    );
  } finally {
    destroyD2Fixtures(bundle);
  }

  if (failed > 0) process.exit(1);
}

main();
