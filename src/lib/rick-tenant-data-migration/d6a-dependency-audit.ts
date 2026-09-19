/**
 * TI-D6A scope audit — backup/markers only.
 * After TI-D6B named APPROVE, D6B_CC_SCHEMA may be APPROVED while D6A boundary
 * (no Hermes/ledger/historical from D6A) remains intact. D6C–E stay locked.
 */
import fs from "node:fs";
import path from "node:path";
import { d6aLetterLockStamp } from "./letter-lock";
import { D6A_BOUNDARY } from "./backup-design";

const ROOT = path.join(process.cwd(), "src/lib/rick-tenant-data-migration");

export function auditD6AScope(): {
  ok: boolean;
  D6A_ONLY_BOUNDARY: "PASS" | "FAIL";
  D6B_BOUNDARY: "PASS" | "FAIL";
  D6C_BOUNDARY: "PASS" | "FAIL";
  D6D_BOUNDARY: "PASS" | "FAIL";
  D6E_BOUNDARY: "PASS" | "FAIL";
  C2B_BOUNDARY: "PASS" | "FAIL";
  REAL_APP_DB_SCHEMA_MUTATION: "NO" | "YES";
  REAL_HERMES_REPARTITION: "NO" | "YES";
  REAL_LEDGER_MIGRATION: "NO" | "YES";
  REAL_RECOVERY_MIGRATION: "NO" | "YES";
  REAL_HISTORICAL_BACKFILL: "NO" | "YES";
  TENANT_ISOLATION_VERIFIED: "NO";
  failures: string[];
} {
  const failures: string[] = [];
  const locks = d6aLetterLockStamp();

  if (locks.TI_D6A_BACKUP_MARKERS !== "APPROVED") {
    failures.push("TI_D6A_BACKUP_MARKERS must be APPROVED");
  }
  if (locks.TI_D5_HISTORICAL_RECONCILIATION !== "APPROVED") {
    failures.push("TI_D5 must remain APPROVED");
  }
  if (locks.TI_D1_MIGRATION_ARCHITECTURE !== "APPROVED") {
    failures.push("TI_D1 must remain APPROVED");
  }
  if (locks.TI_D2_APP_DB_SCHEMA_DESIGN !== "APPROVED") {
    failures.push("TI_D2 must remain APPROVED");
  }
  if (locks.TI_D3_HERMES_PARTITION_DESIGN !== "APPROVED") {
    failures.push("TI_D3 must remain APPROVED");
  }
  if (locks.TI_D4_LEDGER_IDEMPOTENCY_DESIGN !== "APPROVED") {
    failures.push("TI_D4 must remain APPROVED");
  }
  if (locks.TI_D6_MIGRATION_EXECUTION !== "NOT_AUTHORIZED") {
    failures.push("full TI_D6_MIGRATION_EXECUTION must remain NOT_AUTHORIZED");
  }
  // D6B may be APPROVED (schema migration only) after named APPROVE_TI_D6B_*
  if (
    locks.TI_D6B_CC_SCHEMA !== "APPROVED" &&
    locks.TI_D6B_CC_SCHEMA !== "NOT_AUTHORIZED"
  ) {
    failures.push("TI_D6B_CC_SCHEMA must be APPROVED or NOT_AUTHORIZED");
  }
  // D6C may be APPROVED (Hermes repartition only) after named APPROVE_TI_D6C_*
  if (
    locks.TI_D6C_HERMES_REPARTITION !== "APPROVED" &&
    locks.TI_D6C_HERMES_REPARTITION !== "NOT_AUTHORIZED"
  ) {
    failures.push("TI_D6C_HERMES_REPARTITION must be APPROVED or NOT_AUTHORIZED");
  }
  // D6D may be APPROVED (ledger/idempotency only) after named APPROVE_TI_D6D_*
  if (
    locks.TI_D6D_LEDGER_RECOVERY !== "APPROVED" &&
    locks.TI_D6D_LEDGER_RECOVERY !== "NOT_AUTHORIZED"
  ) {
    failures.push("TI_D6D_LEDGER_RECOVERY must be APPROVED or NOT_AUTHORIZED");
  }
  if (
    locks.TI_D6E_HISTORICAL_RECONCILE !== "APPROVED" &&
    locks.TI_D6E_HISTORICAL_RECONCILE !== "NOT_AUTHORIZED"
  ) {
    failures.push("TI_D6E_HISTORICAL_RECONCILE must be APPROVED or NOT_AUTHORIZED");
  }
  if (locks.TI_C2B_DURABLE_PROPAGATION !== "DEFERRED_BLOCKED_BY_TI_D") {
    failures.push("C2B must remain DEFERRED_BLOCKED_BY_TI_D");
  }
  if (locks.TENANT_ISOLATION_VERIFIED !== "NO") {
    failures.push("TENANT_ISOLATION_VERIFIED must be NO");
  }
  if (locks.BUSINESS_OPERATIONS_GATE !== "CLOSED") {
    failures.push("BOG must be CLOSED");
  }
  if (locks.REAL_TENANT_MUTATIONS_EXECUTED !== "NO") {
    failures.push("REAL_TENANT_MUTATIONS_EXECUTED must be NO");
  }
  if (locks.AUTHORITY_EXPANSION !== "NO") {
    failures.push("AUTHORITY_EXPANSION must be NO");
  }

  if (D6A_BOUNDARY.REAL_APP_DB_SCHEMA_MUTATION !== "NO") {
    failures.push("REAL_APP_DB_SCHEMA_MUTATION wall broken");
  }
  if (D6A_BOUNDARY.REAL_HERMES_REPARTITION !== "NO") {
    failures.push("REAL_HERMES_REPARTITION wall broken");
  }
  if (D6A_BOUNDARY.REAL_LEDGER_MIGRATION !== "NO") {
    failures.push("REAL_LEDGER_MIGRATION wall broken");
  }
  if (D6A_BOUNDARY.REAL_RECOVERY_MIGRATION !== "NO") {
    failures.push("REAL_RECOVERY_MIGRATION wall broken");
  }
  if (D6A_BOUNDARY.REAL_HISTORICAL_BACKFILL !== "NO") {
    failures.push("REAL_HISTORICAL_BACKFILL wall broken");
  }
  if (D6A_BOUNDARY.TENANT_ISOLATION_VERIFIED_FROM_D6A !== "NO") {
    failures.push("D6A must not certify tenant isolation");
  }
  if (D6A_BOUNDARY.TI_D6A_AUTHORIZATION !== "APPROVED_BACKUP_MARKERS_ONLY") {
    failures.push("TI_D6A_AUTHORIZATION must be APPROVED_BACKUP_MARKERS_ONLY");
  }
  if (D6A_BOUNDARY.CLAIMS_OVERALL_TI_D6_PASS !== false) {
    failures.push("must not claim overall TI-D6 PASS");
  }

  const facade = path.join(ROOT, "d6a-facade.ts");
  if (fs.existsSync(facade)) {
    const src = fs.readFileSync(facade, "utf8");
    for (const sym of [
      "executeD6CHermesRepartition",
      "executeD6DLedgerMigration",
      "executeD6EHistoricalReconcile",
      "applyHermesLiveRepartition",
      "migrateProcessedKeysLive",
      "migrateRecoveryStateLive",
      "applyHistoricalBindingsLive",
      "bindLegacyHistoryToRickLive",
    ]) {
      if (!src.includes(`function ${sym}`)) {
        failures.push(`d6a-facade missing deny export ${sym}`);
      }
    }
    if (src.includes("function executeD6BSchemaMigration")) {
      failures.push(
        "d6a-facade must not own executeD6BSchemaMigration (moved to d6b-ops)",
      );
    }
    if (!src.includes("BLOCKED_BY_TI_D6C")) {
      failures.push("d6a-facade missing BLOCKED_BY_TI_D6C");
    }
    if (!src.includes("BLOCKED_BY_TI_D6D")) {
      failures.push("d6a-facade missing BLOCKED_BY_TI_D6D");
    }
    if (!src.includes("BLOCKED_BY_TI_D6E")) {
      failures.push("d6a-facade missing BLOCKED_BY_TI_D6E");
    }
  } else {
    failures.push("d6a-facade.ts missing");
  }

  if (!fs.existsSync(path.join(ROOT, "d6b-ops.ts"))) {
    failures.push("d6b-ops.ts missing after D6B authorization");
  }

  const required = [
    "backup-design.ts",
    "backup-ops.ts",
    "backup-markers.ts",
    "backup-fixtures.ts",
    "d6a-facade.ts",
  ];
  for (const f of required) {
    if (!fs.existsSync(path.join(ROOT, f))) {
      failures.push(`missing D6A module: ${f}`);
    }
  }

  const ok = failures.length === 0;
  return {
    ok,
    D6A_ONLY_BOUNDARY: ok ? "PASS" : "FAIL",
    D6B_BOUNDARY:
      locks.TI_D6B_CC_SCHEMA === "APPROVED" ||
      locks.TI_D6B_CC_SCHEMA === "NOT_AUTHORIZED"
        ? "PASS"
        : "FAIL",
    D6C_BOUNDARY:
      locks.TI_D6C_HERMES_REPARTITION === "APPROVED" ||
      locks.TI_D6C_HERMES_REPARTITION === "NOT_AUTHORIZED"
        ? "PASS"
        : "FAIL",
    D6D_BOUNDARY:
      locks.TI_D6D_LEDGER_RECOVERY === "APPROVED" ||
      locks.TI_D6D_LEDGER_RECOVERY === "NOT_AUTHORIZED"
        ? "PASS"
        : "FAIL",
    D6E_BOUNDARY:
      locks.TI_D6E_HISTORICAL_RECONCILE === "APPROVED" ||
      locks.TI_D6E_HISTORICAL_RECONCILE === "NOT_AUTHORIZED"
        ? "PASS"
        : "FAIL",
    C2B_BOUNDARY:
      locks.TI_C2B_DURABLE_PROPAGATION === "DEFERRED_BLOCKED_BY_TI_D"
        ? "PASS"
        : "FAIL",
    REAL_APP_DB_SCHEMA_MUTATION: "NO",
    REAL_HERMES_REPARTITION: "NO",
    REAL_LEDGER_MIGRATION: "NO",
    REAL_RECOVERY_MIGRATION: "NO",
    REAL_HISTORICAL_BACKFILL: "NO",
    TENANT_ISOLATION_VERIFIED: "NO",
    failures,
  };
}
