/**
 * TI-D4 scope audit — design/fixtures only; no live ledger mutation executors.
 * D4 APPROVED (design); D5–D6 / C2B remain locked.
 */
import fs from "node:fs";
import path from "node:path";
import { d4LetterLockStamp } from "./letter-lock";
import { D4_BOUNDARY } from "./ledger-design";

const ROOT = path.join(process.cwd(), "src/lib/rick-tenant-data-migration");

export function auditD4Scope(): {
  ok: boolean;
  D4_ONLY_BOUNDARY: "PASS" | "FAIL";
  D5_D6_BOUNDARY: "PASS" | "FAIL";
  C2B_BOUNDARY: "PASS" | "FAIL";
  REAL_HERMES_MUTATION: "NO" | "YES";
  REAL_LEDGER_REWRITE: "NO" | "YES";
  TENANT_ISOLATION_VERIFIED: "NO";
  failures: string[];
} {
  const failures: string[] = [];
  const locks = d4LetterLockStamp();

  if (locks.TI_D4_LEDGER_IDEMPOTENCY_DESIGN !== "APPROVED") {
    failures.push("TI_D4_LEDGER_IDEMPOTENCY_DESIGN must be APPROVED");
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
  if (locks.REAL_TENANT_MUTATIONS_EXECUTED !== "NO") {
    failures.push("REAL_TENANT_MUTATIONS_EXECUTED must be NO");
  }

  if (D4_BOUNDARY.REAL_HERMES_MUTATION !== "NO") {
    failures.push("REAL_HERMES_MUTATION wall broken");
  }
  if (D4_BOUNDARY.REAL_LEDGER_REWRITE !== "NO") {
    failures.push("REAL_LEDGER_REWRITE wall broken");
  }
  if (D4_BOUNDARY.D4_REQUIRES_SILENT_HISTORICAL_BIND !== "NO") {
    failures.push("silent historical bind wall broken");
  }
  if (D4_BOUNDARY.TENANT_ISOLATION_VERIFIED_FROM_D4 !== "NO") {
    failures.push("D4 must not certify tenant isolation");
  }
  if (D4_BOUNDARY.REPLAY_PROTECTION_WEAKENED !== "NO") {
    failures.push("replay protection must not be weakened");
  }
  if (D4_BOUNDARY.TI_D5_STATUS !== "APPROVED_DESIGN_ONLY") {
    failures.push("D4 boundary TI_D5 must reflect APPROVED_DESIGN_ONLY");
  }
  if (D4_BOUNDARY.TI_D6_STATUS !== "NOT_AUTHORIZED") {
    failures.push("D4 boundary TI_D6 must stay NOT_AUTHORIZED");
  }
  if (D4_BOUNDARY.TI_C2B_STATUS !== "DEFERRED_BLOCKED_BY_TI_D") {
    failures.push("D4 boundary C2B must stay deferred");
  }

  const facade = path.join(ROOT, "d4-facade.ts");
  if (fs.existsSync(facade)) {
    const src = fs.readFileSync(facade, "utf8");
    if (!src.includes("BLOCKED_BY_TI_D6")) {
      failures.push("d4-facade missing BLOCKED_BY_TI_D6 denies");
    }
    for (const sym of [
      "executeLedgerMigration",
      "applyLedgerPartition",
      "migrateLedgerStore",
      "backfillLedgerTenant",
      "rewriteLiveLedger",
      "bindLegacyLedgerToRick",
      "repartitionProcessedKeys",
      "rewriteRecoveryHistory",
    ]) {
      if (!src.includes(`function ${sym}`)) {
        failures.push(`d4-facade missing deny export ${sym}`);
      }
    }
  } else {
    failures.push("d4-facade.ts missing");
  }

  const required = [
    "ledger-design.ts",
    "claim-namespace.ts",
    "ledger-ops.ts",
    "ledger-fixtures.ts",
    "d4-facade.ts",
  ];
  for (const f of required) {
    if (!fs.existsSync(path.join(ROOT, f))) {
      failures.push(`missing D4 module: ${f}`);
    }
  }

  const d5d6Pass =
    (locks.TI_D5_HISTORICAL_RECONCILIATION === "NOT_AUTHORIZED" ||
      locks.TI_D5_HISTORICAL_RECONCILIATION === "APPROVED") &&
    locks.TI_D6_MIGRATION_EXECUTION === "NOT_AUTHORIZED";

  const ok = failures.length === 0;
  return {
    ok,
    D4_ONLY_BOUNDARY: ok ? "PASS" : "FAIL",
    D5_D6_BOUNDARY: d5d6Pass && locks.TI_D6_MIGRATION_EXECUTION === "NOT_AUTHORIZED" ? "PASS" : "FAIL",
    C2B_BOUNDARY:
      locks.TI_C2B_DURABLE_PROPAGATION === "DEFERRED_BLOCKED_BY_TI_D"
        ? "PASS"
        : "FAIL",
    REAL_HERMES_MUTATION: "NO",
    REAL_LEDGER_REWRITE: "NO",
    TENANT_ISOLATION_VERIFIED: "NO",
    failures,
  };
}
