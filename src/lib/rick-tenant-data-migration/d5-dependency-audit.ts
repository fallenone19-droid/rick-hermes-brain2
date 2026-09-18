/**
 * TI-D5 scope audit — design/fixtures only; no live reconcile executors.
 * D5 APPROVED (design); D6 / C2B remain locked.
 */
import fs from "node:fs";
import path from "node:path";
import { d5LetterLockStamp } from "./letter-lock";
import { D5_BOUNDARY } from "./reconcile-design";

const ROOT = path.join(process.cwd(), "src/lib/rick-tenant-data-migration");

export function auditD5Scope(): {
  ok: boolean;
  D5_ONLY_BOUNDARY: "PASS" | "FAIL";
  D6_BOUNDARY: "PASS" | "FAIL";
  C2B_BOUNDARY: "PASS" | "FAIL";
  REAL_APP_DB_MUTATION: "NO" | "YES";
  REAL_HERMES_MUTATION: "NO" | "YES";
  REAL_LEDGER_REWRITE: "NO" | "YES";
  TENANT_ISOLATION_VERIFIED: "NO";
  failures: string[];
} {
  const failures: string[] = [];
  const locks = d5LetterLockStamp();

  if (locks.TI_D5_HISTORICAL_RECONCILIATION !== "APPROVED") {
    failures.push("TI_D5_HISTORICAL_RECONCILIATION must be APPROVED");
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
  if (locks.AUTHORITY_EXPANSION !== "NO") {
    failures.push("AUTHORITY_EXPANSION must be NO");
  }

  if (D5_BOUNDARY.REAL_APP_DB_MUTATION !== "NO") {
    failures.push("REAL_APP_DB_MUTATION wall broken");
  }
  if (D5_BOUNDARY.REAL_HERMES_MUTATION !== "NO") {
    failures.push("REAL_HERMES_MUTATION wall broken");
  }
  if (D5_BOUNDARY.REAL_LEDGER_REWRITE !== "NO") {
    failures.push("REAL_LEDGER_REWRITE wall broken");
  }
  if (D5_BOUNDARY.D5_REQUIRES_SILENT_HISTORICAL_BIND !== "NO") {
    failures.push("silent historical bind wall broken");
  }
  if (D5_BOUNDARY.TENANT_ISOLATION_VERIFIED_FROM_D5 !== "NO") {
    failures.push("D5 must not certify tenant isolation");
  }
  if (D5_BOUNDARY.REPLAY_PROTECTION_WEAKENED !== "NO") {
    failures.push("replay protection must not be weakened");
  }
  if (D5_BOUNDARY.TI_D6_STATUS !== "NOT_AUTHORIZED") {
    failures.push("D5 boundary TI_D6 must stay NOT_AUTHORIZED");
  }
  if (D5_BOUNDARY.TI_C2B_STATUS !== "DEFERRED_BLOCKED_BY_TI_D") {
    failures.push("D5 boundary C2B must stay deferred");
  }
  if (D5_BOUNDARY.TI_D5_AUTHORIZATION !== "APPROVED_DESIGN_ONLY") {
    failures.push("TI_D5_AUTHORIZATION must be APPROVED_DESIGN_ONLY");
  }

  const facade = path.join(ROOT, "d5-facade.ts");
  if (fs.existsSync(facade)) {
    const src = fs.readFileSync(facade, "utf8");
    if (!src.includes("BLOCKED_BY_TI_D6")) {
      failures.push("d5-facade missing BLOCKED_BY_TI_D6 denies");
    }
    for (const sym of [
      "executeHistoricalReconcile",
      "applyReconcilePlan",
      "migrateHistoricalBindings",
      "backfillHistoricalTenant",
      "rewriteLiveHistory",
      "bindLegacyHistoryToRick",
      "rewriteAuditProvenanceLive",
      "rewriteReceiptProvenanceLive",
      "copyLegacyKeyIntoTenantSet",
    ]) {
      if (!src.includes(`function ${sym}`)) {
        failures.push(`d5-facade missing deny export ${sym}`);
      }
    }
  } else {
    failures.push("d5-facade.ts missing");
  }

  const required = [
    "reconcile-design.ts",
    "evidence-model.ts",
    "reconcile-ledger.ts",
    "reconcile-ops.ts",
    "reconcile-fixtures.ts",
    "d5-facade.ts",
  ];
  for (const f of required) {
    if (!fs.existsSync(path.join(ROOT, f))) {
      failures.push(`missing D5 module: ${f}`);
    }
  }

  const d6Pass = locks.TI_D6_MIGRATION_EXECUTION === "NOT_AUTHORIZED";

  const ok = failures.length === 0;
  return {
    ok,
    D5_ONLY_BOUNDARY: ok ? "PASS" : "FAIL",
    D6_BOUNDARY: d6Pass ? "PASS" : "FAIL",
    C2B_BOUNDARY:
      locks.TI_C2B_DURABLE_PROPAGATION === "DEFERRED_BLOCKED_BY_TI_D"
        ? "PASS"
        : "FAIL",
    REAL_APP_DB_MUTATION: "NO",
    REAL_HERMES_MUTATION: "NO",
    REAL_LEDGER_REWRITE: "NO",
    TENANT_ISOLATION_VERIFIED: "NO",
    failures,
  };
}
