#!/usr/bin/env npx tsx
/**
 * TI-D2 audit — schema design scope / authority walls.
 * Verifies D2 design modules; no real tenant DDL in migrations;
 * deny stubs throw; BOG closed; letter locks hold; D3–D6/C2B locked.
 */
import fs from "node:fs";
import path from "node:path";
import {
  BUSINESS_OPERATIONS_GATE,
  BUSINESS_OPERATIONS_GATE_STATE,
} from "@/lib/rick-business-operations-gate";
import {
  auditD2Scope,
  d2LetterLockStamp,
  D2_BOUNDARY,
  executeDDL,
  applySchemaMigration,
  migrateAppDb,
  alterTenantSchema,
  writeSchemaVersion,
  backfillTenantRows,
} from "@/lib/rick-tenant-data-migration";

const ROOT = path.join(process.cwd(), "src/lib/rick-tenant-data-migration");

const REQUIRED_FILES = [
  "schema-design.ts",
  "sqlite-schema-model.ts",
  "sqlite-fixtures.ts",
  "schema-compatibility.ts",
  "schema-rollback-design.ts",
  "binding-invariants.ts",
  "d2-facade.ts",
  "d2-dependency-audit.ts",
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
      failures.push(`missing D2 module: ${f}`);
    }
  }

  for (const d of FORBIDDEN_DIRS) {
    if (fs.existsSync(path.join(process.cwd(), d))) {
      failures.push(`forbidden module dir exists: ${d}`);
    }
  }

  const scope = auditD2Scope();
  if (!scope.ok) failures.push(`auditD2Scope: ${scope.failures.join(";")}`);
  if (scope.D2_ONLY_BOUNDARY !== "PASS") failures.push("D2_ONLY_BOUNDARY FAIL");
  if (scope.D3_D6_BOUNDARY !== "PASS") failures.push("D3_D6_BOUNDARY FAIL");
  if (scope.C2B_BOUNDARY !== "PASS") failures.push("C2B_BOUNDARY FAIL");
  if (scope.REAL_APP_DB_MUTATION !== "NO") failures.push("REAL_APP_DB_MUTATION");

  const locks = d2LetterLockStamp();
  const expected: Record<string, string> = {
    TI_D1_MIGRATION_ARCHITECTURE: "APPROVED",
    TI_D2_APP_DB_SCHEMA_DESIGN: "APPROVED",
    TI_D3_HERMES_PARTITION_DESIGN: "APPROVED",
    TI_D4_LEDGER_IDEMPOTENCY_DESIGN: "APPROVED",
    TI_D5_HISTORICAL_RECONCILIATION: "APPROVED",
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
      failures.push(`lock ${k}=${(locks as Record<string, string>)[k]} want ${v}`);
    }
  }

  if (
    BUSINESS_OPERATIONS_GATE_STATE !== "CLOSED" ||
    BUSINESS_OPERATIONS_GATE !== true
  ) {
    failures.push("BOG not CLOSED");
  }

  if (D2_BOUNDARY.REAL_DDL_EXECUTED !== "NO") {
    failures.push("REAL_DDL_EXECUTED wall");
  }
  if (D2_BOUNDARY.D2_REQUIRES_SILENT_HISTORICAL_BIND !== "NO") {
    failures.push("silent bind wall");
  }

  const deniers: Array<[string, () => never]> = [
    ["executeDDL", () => executeDDL("x")],
    ["applySchemaMigration", () => applySchemaMigration("x")],
    ["migrateAppDb", () => migrateAppDb("x")],
    ["alterTenantSchema", () => alterTenantSchema("x")],
    ["writeSchemaVersion", () => writeSchemaVersion(3)],
    ["backfillTenantRows", () => backfillTenantRows("x")],
  ];
  for (const [name, fn] of deniers) {
    try {
      fn();
      failures.push(`${name} did not throw`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (!msg.includes("BLOCKED_BY_TI_D6")) {
        failures.push(`${name} wrong error: ${msg}`);
      }
    }
  }

  const mig = fs.readFileSync(
    path.join(process.cwd(), "control-center/migrations/index.js"),
    "utf8",
  );
  if (/tenant_id|tenant_binding_status|003_tenant/.test(mig)) {
    if (locks.TI_D6B_CC_SCHEMA !== "APPROVED") {
      failures.push("real migrations contain tenant DDL");
    }
  }

  if (failures.length) {
    console.error("AUDIT FAIL");
    for (const f of failures) console.error(" -", f);
    console.log(JSON.stringify({ AUDIT: "FAIL", failures }, null, 2));
    process.exit(1);
  }

  console.log("rick-tenant-data-migration-d2 audit PASS");
  console.log(
    JSON.stringify(
      {
        AUDIT: "PASS",
        D2_ONLY_BOUNDARY: scope.D2_ONLY_BOUNDARY,
        D3_D6_BOUNDARY: scope.D3_D6_BOUNDARY,
        C2B_BOUNDARY: scope.C2B_BOUNDARY,
        REAL_APP_DB_MUTATION: "NO",
        REAL_DDL_EXECUTED: "NO",
      },
      null,
      2,
    ),
  );
}

main();
