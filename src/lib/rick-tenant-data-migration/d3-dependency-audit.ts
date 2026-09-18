/**
 * TI-D3 scope audit — design/fixtures only; no live hermes mutation executors.
 * After TI-D4 approval, D4 is APPROVED (design); D5–D6 remain locked.
 */
import fs from "node:fs";
import path from "node:path";
import { d3LetterLockStamp } from "./letter-lock";
import { D3_BOUNDARY } from "./partition-design";

const ROOT = path.join(process.cwd(), "src/lib/rick-tenant-data-migration");

export function auditD3Scope(): {
  ok: boolean;
  D3_ONLY_BOUNDARY: "PASS" | "FAIL";
  D5_D6_BOUNDARY: "PASS" | "FAIL";
  /** @deprecated alias — D4 design may be APPROVED; execution still D6 */
  D4_D6_BOUNDARY: "PASS" | "FAIL";
  C2B_BOUNDARY: "PASS" | "FAIL";
  REAL_HERMES_MUTATION: "NO" | "YES";
  TENANT_ISOLATION_VERIFIED: "NO";
  failures: string[];
} {
  const failures: string[] = [];
  const locks = d3LetterLockStamp();

  if (locks.TI_D3_HERMES_PARTITION_DESIGN !== "APPROVED") {
    failures.push("TI_D3_HERMES_PARTITION_DESIGN must be APPROVED");
  }
  if (locks.TI_D1_MIGRATION_ARCHITECTURE !== "APPROVED") {
    failures.push("TI_D1 must remain APPROVED");
  }
  if (locks.TI_D2_APP_DB_SCHEMA_DESIGN !== "APPROVED") {
    failures.push("TI_D2 must remain APPROVED");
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
  if (locks.REAL_TENANT_MUTATIONS_EXECUTED !== "NO") {
    failures.push("REAL_TENANT_MUTATIONS_EXECUTED must be NO");
  }

  if (D3_BOUNDARY.REAL_HERMES_MUTATION !== "NO") {
    failures.push("REAL_HERMES_MUTATION wall broken");
  }
  if (D3_BOUNDARY.D3_REQUIRES_SILENT_HISTORICAL_BIND !== "NO") {
    failures.push("silent historical bind wall broken");
  }
  if (D3_BOUNDARY.TENANT_ISOLATION_VERIFIED_FROM_D3 !== "NO") {
    failures.push("D3 must not certify tenant isolation");
  }

  const facade = path.join(ROOT, "d3-facade.ts");
  if (fs.existsSync(facade)) {
    const src = fs.readFileSync(facade, "utf8");
    if (!src.includes("BLOCKED_BY_TI_D6")) {
      failures.push("d3-facade missing BLOCKED_BY_TI_D6 denies");
    }
    for (const sym of [
      "executeHermesRepartition",
      "applyHermesPartition",
      "migrateHermesStore",
      "backfillHermesTenant",
      "rewriteLiveHermesStore",
      "bindLegacyToRick",
    ]) {
      if (!src.includes(`function ${sym}`)) {
        failures.push(`d3-facade missing deny export ${sym}`);
      }
    }
  } else {
    failures.push("d3-facade.ts missing");
  }

  const required = [
    "partition-design.ts",
    "partition-paths.ts",
    "json-partition.ts",
    "jsonl-partition.ts",
    "partition-ops.ts",
    "hermes-fixtures.ts",
    "d3-facade.ts",
  ];
  for (const f of required) {
    if (!fs.existsSync(path.join(ROOT, f))) {
      failures.push(`missing D3 module: ${f}`);
    }
  }

  const d5d6Pass =
    (locks.TI_D5_HISTORICAL_RECONCILIATION === "NOT_AUTHORIZED" ||
      locks.TI_D5_HISTORICAL_RECONCILIATION === "APPROVED") &&
    locks.TI_D6_MIGRATION_EXECUTION === "NOT_AUTHORIZED";

  const ok = failures.length === 0;
  return {
    ok,
    D3_ONLY_BOUNDARY: ok ? "PASS" : "FAIL",
    D5_D6_BOUNDARY: d5d6Pass ? "PASS" : "FAIL",
    D4_D6_BOUNDARY: d5d6Pass ? "PASS" : "FAIL",
    C2B_BOUNDARY:
      locks.TI_C2B_DURABLE_PROPAGATION === "DEFERRED_BLOCKED_BY_TI_D"
        ? "PASS"
        : "FAIL",
    REAL_HERMES_MUTATION: "NO",
    TENANT_ISOLATION_VERIFIED: "NO",
    failures,
  };
}
