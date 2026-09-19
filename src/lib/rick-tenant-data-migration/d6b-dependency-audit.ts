/**
 * TI-D6B scope audit — schema migration only; D6C–E / C2B locked; live DDL default-off.
 */
import fs from "node:fs";
import path from "node:path";
import { d6bLetterLockStamp } from "./letter-lock";
import { D6B_AUTHORIZATION, CHECK_ENFORCEMENT_MECHANISM } from "./d6b-ops";

const ROOT = path.join(process.cwd(), "src/lib/rick-tenant-data-migration");

export function auditD6BScope(): {
  ok: boolean;
  failures: string[];
  CHECK_ENFORCEMENT_MECHANISM: string;
  TI_D6B_AUTHORIZATION: string;
} {
  const failures: string[] = [];
  const locks = d6bLetterLockStamp();

  if (locks.TI_D6B_CC_SCHEMA !== "APPROVED") {
    failures.push("TI_D6B_CC_SCHEMA must be APPROVED");
  }
  if (D6B_AUTHORIZATION !== "APPROVED_SCHEMA_MIGRATION_ONLY") {
    failures.push("D6B_AUTHORIZATION mismatch");
  }
  if (CHECK_ENFORCEMENT_MECHANISM !== "APPLICATION_VALIDATION_PLUS_SCHEMA_GATE") {
    failures.push("CHECK_ENFORCEMENT_MECHANISM mismatch");
  }
  if (
    locks.TI_D6C_HERMES_REPARTITION !== "APPROVED" &&
    locks.TI_D6C_HERMES_REPARTITION !== "NOT_AUTHORIZED"
  ) {
    failures.push("TI_D6C_HERMES_REPARTITION must be APPROVED or NOT_AUTHORIZED");
  }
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
  if (locks.TI_D6_MIGRATION_EXECUTION !== "NOT_AUTHORIZED") {
    failures.push("full D6 execution must remain NOT_AUTHORIZED");
  }
  if (locks.TI_C2B_DURABLE_PROPAGATION !== "DEFERRED_BLOCKED_BY_TI_D") {
    failures.push("C2B must remain deferred");
  }
  if (locks.TENANT_ISOLATION_VERIFIED !== "NO") {
    failures.push("TENANT_ISOLATION_VERIFIED must be NO");
  }
  if (locks.BUSINESS_OPERATIONS_GATE !== "CLOSED") {
    failures.push("BOG must be CLOSED");
  }

  for (const f of ["d6b-ops.ts", "d6b-facade.ts", "d6b-preflight.ts"]) {
    if (!fs.existsSync(path.join(ROOT, f))) failures.push(`missing ${f}`);
  }

  const ops = fs.readFileSync(path.join(ROOT, "d6b-ops.ts"), "utf8");
  if (!ops.includes("RICK_TI_D6B_LIVE_DDL")) {
    failures.push("live DDL gate env missing");
  }
  if (!ops.includes("assertNotLiveAppDbPath")) {
    failures.push("live path refusal missing");
  }

  const mig = fs.readFileSync(
    path.join(process.cwd(), "control-center/migrations/index.js"),
    "utf8",
  );
  if (!mig.includes("003_tenant_schema_design")) {
    failures.push("CC migration 003 missing");
  }
  if (!mig.includes("allowTenantSchemaV3") && !mig.includes("RICK_TI_D6B_LIVE_DDL")) {
    failures.push("CC boot must gate v3 migration");
  }

  return {
    ok: failures.length === 0,
    failures,
    CHECK_ENFORCEMENT_MECHANISM,
    TI_D6B_AUTHORIZATION: D6B_AUTHORIZATION,
  };
}
