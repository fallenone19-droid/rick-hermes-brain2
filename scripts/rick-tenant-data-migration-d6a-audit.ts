#!/usr/bin/env npx tsx
/**
 * TI-D6A audit — backup/markers scope / authority walls.
 * Verifies D6A modules; D6B–E deny stubs; BOG closed; letter locks;
 * no schema/hermes/ledger/historical mutation APIs.
 */
import fs from "node:fs";
import path from "node:path";
import {
  BUSINESS_OPERATIONS_GATE,
  BUSINESS_OPERATIONS_GATE_STATE,
} from "@/lib/rick-business-operations-gate";
import {
  auditD6AScope,
  d6aLetterLockStamp,
  D6A_BOUNDARY,
  executeD6BSchemaMigration,
  executeD6CHermesRepartition,
  executeD6DLedgerMigration,
  executeD6EHistoricalReconcile,
  applyControlCenterSchemaMigration,
  applyHermesLiveRepartition,
  migrateProcessedKeysLive,
  migrateRecoveryStateLive,
  applyHistoricalBindingsLive,
  bindLegacyHistoryToRickLive,
  rewriteAuditProvenanceInD6A,
  rewriteReceiptProvenanceInD6A,
  inferTenantRickInD6A,
} from "@/lib/rick-tenant-data-migration";

const ROOT = path.join(process.cwd(), "src/lib/rick-tenant-data-migration");

const REQUIRED_FILES = [
  "backup-design.ts",
  "backup-ops.ts",
  "backup-markers.ts",
  "backup-fixtures.ts",
  "d6a-facade.ts",
  "d6a-dependency-audit.ts",
] as const;

const FORBIDDEN_DIRS = [
  "src/lib/rick-tenant-isolation-worker-authz",
  "src/lib/rick-tenant-isolation-resource-wrappers",
  "src/lib/rick-tenant-isolation-cc-views",
  "src/lib/rick-tenant-isolation-credentials",
  "src/lib/rick-tenant-isolation-migration",
] as const;

function main() {
  const failures: string[] = [];

  for (const f of REQUIRED_FILES) {
    if (!fs.existsSync(path.join(ROOT, f))) {
      failures.push(`missing D6A module: ${f}`);
    }
  }

  for (const d of FORBIDDEN_DIRS) {
    if (fs.existsSync(path.join(process.cwd(), d))) {
      failures.push(`forbidden module dir exists: ${d}`);
    }
  }

  const scope = auditD6AScope();
  if (!scope.ok) failures.push(`auditD6AScope: ${scope.failures.join(";")}`);
  if (scope.D6A_ONLY_BOUNDARY !== "PASS") failures.push("D6A_ONLY_BOUNDARY FAIL");
  if (scope.D6B_BOUNDARY !== "PASS") failures.push("D6B_BOUNDARY FAIL");
  if (scope.D6C_BOUNDARY !== "PASS") failures.push("D6C_BOUNDARY FAIL");
  if (scope.D6D_BOUNDARY !== "PASS") failures.push("D6D_BOUNDARY FAIL");
  if (scope.D6E_BOUNDARY !== "PASS") failures.push("D6E_BOUNDARY FAIL");
  if (scope.C2B_BOUNDARY !== "PASS") failures.push("C2B_BOUNDARY FAIL");
  if (scope.REAL_APP_DB_SCHEMA_MUTATION !== "NO") {
    failures.push("REAL_APP_DB_SCHEMA_MUTATION");
  }
  if (scope.REAL_HERMES_REPARTITION !== "NO") {
    failures.push("REAL_HERMES_REPARTITION");
  }
  if (scope.REAL_LEDGER_MIGRATION !== "NO") failures.push("REAL_LEDGER_MIGRATION");
  if (scope.REAL_RECOVERY_MIGRATION !== "NO") {
    failures.push("REAL_RECOVERY_MIGRATION");
  }
  if (scope.REAL_HISTORICAL_BACKFILL !== "NO") {
    failures.push("REAL_HISTORICAL_BACKFILL");
  }
  if (scope.TENANT_ISOLATION_VERIFIED !== "NO") {
    failures.push("TENANT_ISOLATION_VERIFIED");
  }

  const locks = d6aLetterLockStamp();
  const expected: Record<string, string> = {
    TI_D1_MIGRATION_ARCHITECTURE: "APPROVED",
    TI_D2_APP_DB_SCHEMA_DESIGN: "APPROVED",
    TI_D3_HERMES_PARTITION_DESIGN: "APPROVED",
    TI_D4_LEDGER_IDEMPOTENCY_DESIGN: "APPROVED",
    TI_D5_HISTORICAL_RECONCILIATION: "APPROVED",
    TI_D6A_BACKUP_MARKERS: "APPROVED",
    TI_D6B_CC_SCHEMA: "APPROVED",
    TI_D6C_HERMES_REPARTITION: "NOT_AUTHORIZED",
    TI_D6D_LEDGER_RECOVERY: "NOT_AUTHORIZED",
    TI_D6E_HISTORICAL_RECONCILE: "NOT_AUTHORIZED",
    TI_D6_MIGRATION_EXECUTION: "NOT_AUTHORIZED",
    TI_C2B_DURABLE_PROPAGATION: "DEFERRED_BLOCKED_BY_TI_D",
    TI_C3_WORKER_TOOL_AUTHORIZATION: "NOT_AUTHORIZED",
    TI_C4_RESOURCE_ACCESS_WRAPPERS: "NOT_AUTHORIZED",
    TI_C5_CONTROL_CENTER_TENANT_VIEWS: "NOT_AUTHORIZED",
    TI_E_CREDENTIAL_CHANGES: "NOT_AUTHORIZED",
    TI_F_PRODUCTION_TENANT_USE: "NOT_AUTHORIZED",
    TENANT_ISOLATION_VERIFIED: "NO",
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    GATE_OPEN_DECISION_C: "KEEP_CLOSED",
    LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
    AUTHORITY_EXPANSION: "NO",
    REAL_TENANT_MUTATIONS_EXECUTED: "NO",
  };
  for (const [k, v] of Object.entries(expected)) {
    if ((locks as Record<string, string>)[k] !== v) {
      failures.push(
        `lock ${k}=${(locks as Record<string, string>)[k]} want ${v}`,
      );
    }
  }

  if (
    BUSINESS_OPERATIONS_GATE_STATE !== "CLOSED" ||
    BUSINESS_OPERATIONS_GATE !== true
  ) {
    failures.push("BOG not CLOSED");
  }

  if (D6A_BOUNDARY.TI_D6A_AUTHORIZATION !== "APPROVED_BACKUP_MARKERS_ONLY") {
    failures.push("TI_D6A_AUTHORIZATION must be APPROVED_BACKUP_MARKERS_ONLY");
  }
  // D6A boundary stamp still asserts D6A alone does not authorize D6B
  if (D6A_BOUNDARY.TI_D6B_STATUS !== "NOT_AUTHORIZED") {
    failures.push("D6A_BOUNDARY.TI_D6B_STATUS must remain NOT_AUTHORIZED (D6A alone)");
  }
  if (locks.TI_D6B_CC_SCHEMA !== "APPROVED") {
    failures.push("letter lock TI_D6B_CC_SCHEMA must be APPROVED after named APPROVE");
  }
  if (D6A_BOUNDARY.TI_D6C_STATUS !== "NOT_AUTHORIZED") {
    failures.push("TI_D6C must stay NOT_AUTHORIZED");
  }
  if (D6A_BOUNDARY.TI_D6D_STATUS !== "NOT_AUTHORIZED") {
    failures.push("TI_D6D must stay NOT_AUTHORIZED");
  }
  if (D6A_BOUNDARY.TI_D6E_STATUS !== "NOT_AUTHORIZED") {
    failures.push("TI_D6E must stay NOT_AUTHORIZED");
  }
  if (D6A_BOUNDARY.TI_C2B_STATUS !== "DEFERRED_BLOCKED_BY_TI_D") {
    failures.push("C2B must stay deferred");
  }
  if (D6A_BOUNDARY.CLAIMS_OVERALL_TI_D6_PASS !== false) {
    failures.push("must not claim overall TI-D6 PASS");
  }
  if (D6A_BOUNDARY.AUTO_MERGE !== false) {
    failures.push("AUTO_MERGE must be false");
  }

  const liveRefuse = executeD6BSchemaMigration("control-center/data");
  if (liveRefuse.ok !== false || liveRefuse.mode !== "REFUSED_LIVE") {
    failures.push("executeD6BSchemaMigration must refuse live path");
  }
  try {
    applyControlCenterSchemaMigration(
      path.resolve("control-center/data/app.db"),
    );
    failures.push("applyControlCenterSchemaMigration live did not throw");
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (!/D6B_LIVE_PATH_REFUSED|D6B_PREFLIGHT_REFUSED/.test(msg)) {
      failures.push(`applyControlCenterSchemaMigration unexpected: ${msg}`);
    }
  }

  const deniers: Array<[string, () => never]> = [
    ["executeD6CHermesRepartition", () => executeD6CHermesRepartition("x")],
    ["executeD6DLedgerMigration", () => executeD6DLedgerMigration("x")],
    ["executeD6EHistoricalReconcile", () => executeD6EHistoricalReconcile("x")],
    ["applyHermesLiveRepartition", () => applyHermesLiveRepartition("x")],
    ["migrateProcessedKeysLive", () => migrateProcessedKeysLive("x")],
    ["migrateRecoveryStateLive", () => migrateRecoveryStateLive("x")],
    ["applyHistoricalBindingsLive", () => applyHistoricalBindingsLive("x")],
    ["bindLegacyHistoryToRickLive", () => bindLegacyHistoryToRickLive({})],
    ["rewriteAuditProvenanceInD6A", () => rewriteAuditProvenanceInD6A("x")],
    ["rewriteReceiptProvenanceInD6A", () => rewriteReceiptProvenanceInD6A("x")],
    ["inferTenantRickInD6A", () => inferTenantRickInD6A({})],
  ];
  for (const [name, fn] of deniers) {
    try {
      fn();
      failures.push(`${name} did not throw`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (!/BLOCKED_BY_TI_D6/.test(msg)) {
        failures.push(`${name} unexpected: ${msg}`);
      }
    }
  }

  // Ensure letter-lock + index wire D6A
  const letterLock = fs.readFileSync(path.join(ROOT, "letter-lock.ts"), "utf8");
  if (!letterLock.includes("d6aLetterLockStamp")) {
    failures.push("letter-lock missing d6aLetterLockStamp");
  }
  if (!letterLock.includes('TI_D6A_BACKUP_MARKERS: "APPROVED"')) {
    failures.push("letter-lock missing TI_D6A APPROVED");
  }

  if (failures.length > 0) {
    console.error("rick-tenant-data-migration-d6a audit FAIL");
    for (const f of failures) console.error(" -", f);
    console.log('"AUDIT": "FAIL"');
    process.exit(1);
  }
  console.log("rick-tenant-data-migration-d6a audit PASS");
  console.log('"AUDIT": "PASS"');
}

main();
