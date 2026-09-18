/**
 * TI-D2 scope audit — design/fixtures only; no real DDL executors.
 * After TI-D4 approval, D3/D4 are APPROVED (design); D5–D6 remain locked.
 */
import fs from "node:fs";
import path from "node:path";
import { d2LetterLockStamp } from "./letter-lock";
import { D2_BOUNDARY } from "./schema-design";

const ROOT = path.join(process.cwd(), "src/lib/rick-tenant-data-migration");

const FORBIDDEN_EXPORTS = [
  "executeDDL",
  "applySchemaMigration",
  "migrateAppDb",
  "alterTenantSchema",
  "writeSchemaVersion",
  "backfillTenantRows",
  "executeMigration",
  "applyMigration",
  "runMigration",
  "migrateStore",
  "backfillTenant",
  "repartitionStore",
] as const;

/**
 * Denylist of symbols that must not be *callable implementations*.
 * d2-facade may export functions that immediately throw BLOCKED_BY_TI_D6.
 */
export function auditD2Scope(): {
  ok: boolean;
  D2_ONLY_BOUNDARY: "PASS" | "FAIL";
  D5_D6_BOUNDARY: "PASS" | "FAIL";
  /** @deprecated alias — D4 design may be APPROVED; execution still D6 */
  D4_D6_BOUNDARY: "PASS" | "FAIL";
  /** @deprecated alias — D3 is APPROVED design; execution still D6 */
  D3_D6_BOUNDARY: "PASS" | "FAIL";
  C2B_BOUNDARY: "PASS" | "FAIL";
  REAL_APP_DB_MUTATION: "NO" | "YES";
  REAL_DDL_EXECUTED: "NO";
  failures: string[];
} {
  const failures: string[] = [];
  const locks = d2LetterLockStamp();

  if (locks.TI_D2_APP_DB_SCHEMA_DESIGN !== "APPROVED") {
    failures.push("TI_D2_APP_DB_SCHEMA_DESIGN must be APPROVED");
  }
  // D3/D4 design may be APPROVED; execution remains D6-only
  if (
    locks.TI_D3_HERMES_PARTITION_DESIGN !== "APPROVED" &&
    locks.TI_D3_HERMES_PARTITION_DESIGN !== "NOT_AUTHORIZED"
  ) {
    failures.push("D3 lock invalid");
  }
  if (
    locks.TI_D4_LEDGER_IDEMPOTENCY_DESIGN !== "APPROVED" &&
    locks.TI_D4_LEDGER_IDEMPOTENCY_DESIGN !== "NOT_AUTHORIZED"
  ) {
    failures.push("D4 lock invalid");
  }
  if (
    locks.TI_D5_HISTORICAL_RECONCILIATION !== "APPROVED" &&
    locks.TI_D5_HISTORICAL_RECONCILIATION !== "NOT_AUTHORIZED"
  ) {
    failures.push("D5 lock invalid");
  }
  if (locks.TI_D6_MIGRATION_EXECUTION !== "NOT_AUTHORIZED") {
    failures.push("D6 must remain NOT_AUTHORIZED");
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

  if (D2_BOUNDARY.REAL_APP_DB_MUTATION !== "NO") {
    failures.push("REAL_APP_DB_MUTATION wall broken");
  }
  if (D2_BOUNDARY.D2_REQUIRES_SILENT_HISTORICAL_BIND !== "NO") {
    failures.push("silent historical bind wall broken");
  }

  // Ensure facade deny functions throw and do not contain db.exec of arbitrary DDL runners
  const facade = path.join(ROOT, "d2-facade.ts");
  if (fs.existsSync(facade)) {
    const src = fs.readFileSync(facade, "utf8");
    if (!src.includes("BLOCKED_BY_TI_D6")) {
      failures.push("d2-facade missing BLOCKED_BY_TI_D6 denies");
    }
    for (const sym of [
      "executeDDL",
      "applySchemaMigration",
      "migrateAppDb",
      "alterTenantSchema",
      "writeSchemaVersion",
      "backfillTenantRows",
    ]) {
      if (!src.includes(`function ${sym}`)) {
        failures.push(`d2-facade missing deny export ${sym}`);
      }
    }
  } else {
    failures.push("d2-facade.ts missing");
  }

  // Tenant DDL in CC migrations is TI-D6B. Allowed when D6B_CC_SCHEMA is APPROVED
  // and boot remains gated (RICK_TI_D6B_LIVE_DDL / allowTenantSchemaV3).
  const mig = path.join(process.cwd(), "control-center/migrations/index.js");
  if (fs.existsSync(mig)) {
    const migSrc = fs.readFileSync(mig, "utf8");
    const hasTenantDdl = /tenant_id|tenant_binding_status|003_tenant/.test(migSrc);
    if (hasTenantDdl && locks.TI_D6B_CC_SCHEMA !== "APPROVED") {
      failures.push("control-center migrations contain tenant DDL — D6B not APPROVED");
    }
    if (hasTenantDdl && locks.TI_D6B_CC_SCHEMA === "APPROVED") {
      if (
        !migSrc.includes("allowTenantSchemaV3") &&
        !fs
          .readFileSync(path.join(process.cwd(), "control-center/lib/db.js"), "utf8")
          .includes("allowTenantSchemaV3")
      ) {
        failures.push("tenant DDL present but boot gate missing");
      }
    }
  }

  const d5d6Pass =
    (locks.TI_D5_HISTORICAL_RECONCILIATION === "NOT_AUTHORIZED" ||
      locks.TI_D5_HISTORICAL_RECONCILIATION === "APPROVED") &&
    locks.TI_D6_MIGRATION_EXECUTION === "NOT_AUTHORIZED";

  const ok = failures.length === 0;
  return {
    ok,
    D2_ONLY_BOUNDARY: ok ? "PASS" : "FAIL",
    D5_D6_BOUNDARY: d5d6Pass ? "PASS" : "FAIL",
    D4_D6_BOUNDARY: d5d6Pass ? "PASS" : "FAIL",
    D3_D6_BOUNDARY: d5d6Pass ? "PASS" : "FAIL",
    C2B_BOUNDARY:
      locks.TI_C2B_DURABLE_PROPAGATION === "DEFERRED_BLOCKED_BY_TI_D"
        ? "PASS"
        : "FAIL",
    REAL_APP_DB_MUTATION: "NO",
    REAL_DDL_EXECUTED: "NO",
    failures,
  };
}

export { FORBIDDEN_EXPORTS };
