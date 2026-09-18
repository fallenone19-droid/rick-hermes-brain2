#!/usr/bin/env npx tsx
/**
 * TI-D5 audit — historical reconciliation design scope / authority walls.
 * Verifies D5 design modules; deny stubs throw; BOG closed;
 * letter locks hold; D6/C2B locked; no live reconcile mutation APIs.
 */
import fs from "node:fs";
import path from "node:path";
import {
  BUSINESS_OPERATIONS_GATE,
  BUSINESS_OPERATIONS_GATE_STATE,
} from "@/lib/rick-business-operations-gate";
import {
  auditD5Scope,
  d5LetterLockStamp,
  D5_BOUNDARY,
  executeHistoricalReconcile,
  applyReconcilePlan,
  migrateHistoricalBindings,
  backfillHistoricalTenant,
  rewriteLiveHistory,
  bindLegacyHistoryToRick,
  rewriteAuditProvenanceLive,
  rewriteReceiptProvenanceLive,
  copyLegacyKeyIntoTenantSet,
} from "@/lib/rick-tenant-data-migration";

const ROOT = path.join(process.cwd(), "src/lib/rick-tenant-data-migration");

const REQUIRED_FILES = [
  "reconcile-design.ts",
  "evidence-model.ts",
  "reconcile-ledger.ts",
  "reconcile-ops.ts",
  "reconcile-fixtures.ts",
  "d5-facade.ts",
  "d5-dependency-audit.ts",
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
      failures.push(`missing D5 module: ${f}`);
    }
  }

  for (const d of FORBIDDEN_DIRS) {
    if (fs.existsSync(path.join(process.cwd(), d))) {
      failures.push(`forbidden module dir exists: ${d}`);
    }
  }

  const scope = auditD5Scope();
  if (!scope.ok) failures.push(`auditD5Scope: ${scope.failures.join(";")}`);
  if (scope.D5_ONLY_BOUNDARY !== "PASS") failures.push("D5_ONLY_BOUNDARY FAIL");
  if (scope.D6_BOUNDARY !== "PASS") failures.push("D6_BOUNDARY FAIL");
  if (scope.C2B_BOUNDARY !== "PASS") failures.push("C2B_BOUNDARY FAIL");
  if (scope.REAL_APP_DB_MUTATION !== "NO") failures.push("REAL_APP_DB_MUTATION");
  if (scope.REAL_HERMES_MUTATION !== "NO") failures.push("REAL_HERMES_MUTATION");
  if (scope.REAL_LEDGER_REWRITE !== "NO") failures.push("REAL_LEDGER_REWRITE");
  if (scope.TENANT_ISOLATION_VERIFIED !== "NO") {
    failures.push("TENANT_ISOLATION_VERIFIED");
  }

  const locks = d5LetterLockStamp();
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

  if (D5_BOUNDARY.REAL_APP_DB_MUTATION !== "NO") {
    failures.push("REAL_APP_DB_MUTATION wall");
  }
  if (D5_BOUNDARY.REAL_HERMES_MUTATION !== "NO") {
    failures.push("REAL_HERMES_MUTATION wall");
  }
  if (D5_BOUNDARY.REAL_LEDGER_REWRITE !== "NO") {
    failures.push("REAL_LEDGER_REWRITE wall");
  }
  if (D5_BOUNDARY.D5_REQUIRES_SILENT_HISTORICAL_BIND !== "NO") {
    failures.push("silent bind wall");
  }
  if (D5_BOUNDARY.TENANT_ISOLATION_VERIFIED_FROM_D5 !== "NO") {
    failures.push("D5 must not certify TI verified");
  }
  if (D5_BOUNDARY.TI_D6_STATUS !== "NOT_AUTHORIZED") {
    failures.push("TI_D6 must stay NOT_AUTHORIZED");
  }
  if (D5_BOUNDARY.TI_C2B_STATUS !== "DEFERRED_BLOCKED_BY_TI_D") {
    failures.push("C2B must stay deferred");
  }
  if (D5_BOUNDARY.TI_D5_AUTHORIZATION !== "APPROVED_DESIGN_ONLY") {
    failures.push("TI_D5_AUTHORIZATION must be APPROVED_DESIGN_ONLY");
  }

  const deniers: Array<[string, () => never]> = [
    ["executeHistoricalReconcile", () => executeHistoricalReconcile("x")],
    ["applyReconcilePlan", () => applyReconcilePlan("x")],
    ["migrateHistoricalBindings", () => migrateHistoricalBindings("x")],
    ["backfillHistoricalTenant", () => backfillHistoricalTenant("x")],
    ["rewriteLiveHistory", () => rewriteLiveHistory("x")],
    ["bindLegacyHistoryToRick", () => bindLegacyHistoryToRick({})],
    ["rewriteAuditProvenanceLive", () => rewriteAuditProvenanceLive("x")],
    ["rewriteReceiptProvenanceLive", () => rewriteReceiptProvenanceLive("x")],
    ["copyLegacyKeyIntoTenantSet", () => copyLegacyKeyIntoTenantSet("x")],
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
      /executeLiveMigration\s*\(|applyLiveReconcile\s*\(/.test(src) &&
      !f.includes("facade") &&
      !f.includes("dependency")
    ) {
      // allow comments only — flag real function defs outside facade denies
      if (/export function executeLiveMigration/.test(src)) {
        failures.push(`${f} exports executeLiveMigration`);
      }
    }
  }

  const out = {
    AUDIT: failures.length === 0 ? "PASS" : "FAIL",
    failures,
    D5_ONLY_BOUNDARY: scope.D5_ONLY_BOUNDARY,
    D6_BOUNDARY: scope.D6_BOUNDARY,
    C2B_BOUNDARY: scope.C2B_BOUNDARY,
    REAL_APP_DB_MUTATION: "NO",
    REAL_HERMES_MUTATION: "NO",
    REAL_LEDGER_REWRITE: "NO",
    TENANT_ISOLATION_VERIFIED: "NO",
    TI_D5_AUTHORIZATION: "APPROVED_DESIGN_ONLY",
    TI_D6_STATUS: "NOT_AUTHORIZED",
    TI_C2B_STATUS: "DEFERRED_BLOCKED_BY_TI_D",
    BOG: "CLOSED",
  };
  console.log(JSON.stringify(out, null, 2));
  if (failures.length === 0) {
    console.log("rick-tenant-data-migration-d5 audit PASS");
  } else {
    console.error("rick-tenant-data-migration-d5 audit FAIL");
    process.exit(1);
  }
}

main();
