#!/usr/bin/env npx tsx
/**
 * TI-D4 audit — ledger/idempotency design scope / authority walls.
 * Verifies D4 design modules; deny stubs throw; BOG closed;
 * letter locks hold; D5–D6/C2B locked; no live ledger mutation APIs.
 */
import fs from "node:fs";
import path from "node:path";
import {
  BUSINESS_OPERATIONS_GATE,
  BUSINESS_OPERATIONS_GATE_STATE,
} from "@/lib/rick-business-operations-gate";
import {
  auditD4Scope,
  d4LetterLockStamp,
  D4_BOUNDARY,
  executeLedgerMigration,
  applyLedgerPartition,
  migrateLedgerStore,
  backfillLedgerTenant,
  rewriteLiveLedger,
  bindLegacyLedgerToRick,
  repartitionProcessedKeys,
  rewriteRecoveryHistory,
} from "@/lib/rick-tenant-data-migration";

const ROOT = path.join(process.cwd(), "src/lib/rick-tenant-data-migration");

const REQUIRED_FILES = [
  "ledger-design.ts",
  "claim-namespace.ts",
  "ledger-ops.ts",
  "ledger-fixtures.ts",
  "d4-facade.ts",
  "d4-dependency-audit.ts",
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
      failures.push(`missing D4 module: ${f}`);
    }
  }

  for (const d of FORBIDDEN_DIRS) {
    if (fs.existsSync(path.join(process.cwd(), d))) {
      failures.push(`forbidden module dir exists: ${d}`);
    }
  }

  const scope = auditD4Scope();
  if (!scope.ok) failures.push(`auditD4Scope: ${scope.failures.join(";")}`);
  if (scope.D4_ONLY_BOUNDARY !== "PASS") failures.push("D4_ONLY_BOUNDARY FAIL");
  if (scope.D5_D6_BOUNDARY !== "PASS") failures.push("D5_D6_BOUNDARY FAIL");
  if (scope.C2B_BOUNDARY !== "PASS") failures.push("C2B_BOUNDARY FAIL");
  if (scope.REAL_HERMES_MUTATION !== "NO") failures.push("REAL_HERMES_MUTATION");
  if (scope.REAL_LEDGER_REWRITE !== "NO") failures.push("REAL_LEDGER_REWRITE");
  if (scope.TENANT_ISOLATION_VERIFIED !== "NO") {
    failures.push("TENANT_ISOLATION_VERIFIED");
  }

  const locks = d4LetterLockStamp();
  const expected: Record<string, string> = {
    TI_D1_MIGRATION_ARCHITECTURE: "APPROVED",
    TI_D2_APP_DB_SCHEMA_DESIGN: "APPROVED",
    TI_D3_HERMES_PARTITION_DESIGN: "APPROVED",
    TI_D4_LEDGER_IDEMPOTENCY_DESIGN: "APPROVED",
    TI_D5_HISTORICAL_RECONCILIATION: "NOT_AUTHORIZED",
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

  if (D4_BOUNDARY.REAL_HERMES_MUTATION !== "NO") {
    failures.push("REAL_HERMES_MUTATION wall");
  }
  if (D4_BOUNDARY.REAL_LEDGER_REWRITE !== "NO") {
    failures.push("REAL_LEDGER_REWRITE wall");
  }
  if (D4_BOUNDARY.D4_REQUIRES_SILENT_HISTORICAL_BIND !== "NO") {
    failures.push("silent bind wall");
  }
  if (D4_BOUNDARY.TENANT_ISOLATION_VERIFIED_FROM_D4 !== "NO") {
    failures.push("D4 must not certify TI verified");
  }
  if (D4_BOUNDARY.TI_D5_STATUS !== "NOT_AUTHORIZED") {
    failures.push("TI_D5 must stay NOT_AUTHORIZED");
  }
  if (D4_BOUNDARY.TI_D6_STATUS !== "NOT_AUTHORIZED") {
    failures.push("TI_D6 must stay NOT_AUTHORIZED");
  }
  if (D4_BOUNDARY.TI_C2B_STATUS !== "DEFERRED_BLOCKED_BY_TI_D") {
    failures.push("C2B must stay deferred");
  }

  const deniers: Array<[string, () => never]> = [
    ["executeLedgerMigration", () => executeLedgerMigration("x")],
    ["applyLedgerPartition", () => applyLedgerPartition("x")],
    ["migrateLedgerStore", () => migrateLedgerStore("x")],
    ["backfillLedgerTenant", () => backfillLedgerTenant("x")],
    ["rewriteLiveLedger", () => rewriteLiveLedger("x")],
    ["bindLegacyLedgerToRick", () => bindLegacyLedgerToRick({})],
    ["repartitionProcessedKeys", () => repartitionProcessedKeys("x")],
    ["rewriteRecoveryHistory", () => rewriteRecoveryHistory("x")],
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

  for (const f of fs.readdirSync(ROOT).filter((x) => x.endsWith(".ts"))) {
    const src = fs.readFileSync(path.join(ROOT, f), "utf8");
    if (
      /writeFileSync\([^)]*\.hermes\/memory/.test(src) ||
      /fs\.writeFileSync\(\s*["'`].*hermes\/memory/.test(src) ||
      /writeFileSync\([^)]*\.hermes\/development\/recovery/.test(src)
    ) {
      failures.push(`live hermes/ledger write in ${f}`);
    }
  }

  if (failures.length) {
    console.error("AUDIT FAIL");
    for (const f of failures) console.error(" -", f);
    console.log(JSON.stringify({ AUDIT: "FAIL", failures }, null, 2));
    try {
      fs.mkdirSync("/opt/cursor/artifacts", { recursive: true });
      fs.writeFileSync(
        "/opt/cursor/artifacts/ti-d4-audit.log",
        `AUDIT: FAIL\n${JSON.stringify({ AUDIT: "FAIL", failures }, null, 2)}\n`,
      );
    } catch {
      /* ignore */
    }
    process.exit(1);
  }

  console.log("rick-tenant-data-migration-d4 audit PASS");
  const out = {
    AUDIT: "PASS",
    D4_ONLY_BOUNDARY: scope.D4_ONLY_BOUNDARY,
    D5_D6_BOUNDARY: scope.D5_D6_BOUNDARY,
    C2B_BOUNDARY: scope.C2B_BOUNDARY,
    REAL_HERMES_MUTATION: "NO",
    REAL_LEDGER_REWRITE: "NO",
    TENANT_ISOLATION_VERIFIED: "NO",
    TI_D3_STATUS: "PASS",
    TI_D3_CLOSEOUT_STATUS: "PASS",
    TI_D5: "NOT_AUTHORIZED",
    TI_D6: "NOT_AUTHORIZED",
    TI_C2B: "DEFERRED_BLOCKED_BY_TI_D",
  };
  console.log(JSON.stringify(out, null, 2));
  try {
    fs.mkdirSync("/opt/cursor/artifacts", { recursive: true });
    fs.writeFileSync(
      "/opt/cursor/artifacts/ti-d4-audit.log",
      `rick-tenant-data-migration-d4 audit PASS\n${JSON.stringify(out, null, 2)}\n`,
    );
  } catch {
    /* ignore */
  }
}

main();
