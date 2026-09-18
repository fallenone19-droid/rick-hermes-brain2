#!/usr/bin/env npx tsx
/**
 * TI-D1 audit — migration architecture scope / authority walls.
 * Verifies D1 module exists; C3–C5 / TI-E / old migration dirs do not;
 * no executor production APIs; BOG closed; letter locks hold.
 */
import fs from "node:fs";
import path from "node:path";
import {
  BUSINESS_OPERATIONS_GATE,
  BUSINESS_OPERATIONS_GATE_STATE,
} from "@/lib/rick-business-operations-gate";
import {
  auditD1Scope,
  d1LetterLockStamp,
  d6bLetterLockStamp,
} from "@/lib/rick-tenant-data-migration";

const ROOT = path.join(process.cwd(), "src/lib/rick-tenant-data-migration");

const FORBIDDEN_DIRS = [
  "src/lib/rick-tenant-isolation-worker-authz",
  "src/lib/rick-tenant-isolation-resource-wrappers",
  "src/lib/rick-tenant-isolation-cc-views",
  "src/lib/rick-tenant-isolation-credentials",
  "src/lib/rick-tenant-isolation-migration",
] as const;

const EXECUTOR_EXPORT_DENYLIST = [
  "executeMigration",
  "applyMigration",
  "runMigration",
  "migrateStore",
  "backfillTenant",
  "repartitionStore",
  "writeMigrationVersion",
] as const;

function sources(): string[] {
  if (!fs.existsSync(ROOT)) return [];
  return fs
    .readdirSync(ROOT)
    .filter((f) => f.endsWith(".ts"))
    .map((f) => path.join(ROOT, f));
}

function stripDenylistMentions(src: string): string {
  let out = src;
  for (const sym of EXECUTOR_EXPORT_DENYLIST) {
    out = out.replace(
      new RegExp(
        `["'\`]${sym.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["'\`]`,
        "g",
      ),
      '""',
    );
  }
  out = out.replace(
    /SYMBOL_DENYLIST\s*=\s*\[[\s\S]*?\]\s*as const/,
    "SYMBOL_DENYLIST=[]",
  );
  out = out.replace(/\/\*[\s\S]*?\*\//g, "");
  out = out.replace(/\/\/.*$/gm, "");
  return out;
}

function main() {
  const failures: string[] = [];

  if (!fs.existsSync(ROOT)) {
    failures.push("D1 module dir missing: src/lib/rick-tenant-data-migration");
  } else {
    const index = path.join(ROOT, "index.ts");
    if (!fs.existsSync(index)) failures.push("D1 index.ts missing");
  }

  for (const d of FORBIDDEN_DIRS) {
    if (fs.existsSync(path.join(process.cwd(), d))) {
      failures.push(`forbidden module dir exists: ${d}`);
    }
  }

  const scope = auditD1Scope();
  if (!scope.ok) {
    failures.push(`auditD1Scope.ok=false: ${scope.failures.join(";")}`);
  }
  if (scope.D1_ONLY_BOUNDARY !== "PASS") {
    failures.push(`D1_ONLY_BOUNDARY=${scope.D1_ONLY_BOUNDARY}`);
  }
  if (scope.D2_D6_BOUNDARY !== "PASS") {
    failures.push(`D2_D6_BOUNDARY=${scope.D2_D6_BOUNDARY}`);
  }
  if (scope.C2B_BOUNDARY !== "PASS") {
    failures.push(`C2B_BOUNDARY=${scope.C2B_BOUNDARY}`);
  }
  if (scope.REAL_DURABLE_MUTATION !== "NO") {
    failures.push("REAL_DURABLE_MUTATION must be NO");
  }

  const locks = d1LetterLockStamp();
  const expectedLocks: Record<string, string> = {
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
  for (const [k, v] of Object.entries(expectedLocks)) {
    if ((locks as Record<string, string>)[k] !== v) {
      failures.push(
        `letterLockStamp.${k}=${(locks as Record<string, string>)[k]}`,
      );
    }
  }

  if (BUSINESS_OPERATIONS_GATE_STATE !== "CLOSED") {
    failures.push("BOG state must be CLOSED");
  }
  if (BUSINESS_OPERATIONS_GATE !== true) {
    failures.push("BUSINESS_OPERATIONS_GATE shim must be true (closed)");
  }

  // Scan D1 sources for forbidden executor function definitions/exports
  for (const file of sources()) {
    const rel = path.relative(process.cwd(), file).replace(/\\/g, "/");
    const raw = fs.readFileSync(file, "utf8");
    const src = stripDenylistMentions(raw);
    for (const sym of EXECUTOR_EXPORT_DENYLIST) {
      if (
        new RegExp(
          `\\b(?:export\\s+)?(?:async\\s+)?function\\s+${sym}\\b`,
        ).test(src) ||
        new RegExp(`\\bexport\\s+(?:const|let|var|function)\\s+${sym}\\b`).test(
          src,
        ) ||
        new RegExp(`\\bexport\\s*\\{[^}]*\\b${sym}\\b`).test(src)
      ) {
        failures.push(`${rel} defines/exports forbidden executor ${sym}`);
      }
    }
  }

  // D1 must not introduce tenant DDL itself. After TI-D6B APPROVE, gated 003 is allowed.
  const migDir = path.join(process.cwd(), "control-center/migrations");
  if (!fs.existsSync(migDir)) {
    failures.push("control-center/migrations missing (unexpected)");
  } else {
    const d6bApproved = d6bLetterLockStamp().TI_D6B_CC_SCHEMA === "APPROVED";
    const walk = (d: string) => {
      for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
        const f = path.join(d, ent.name);
        if (ent.isDirectory()) walk(f);
        else if (/\.(js|ts|sql)$/.test(ent.name)) {
          const s = fs.readFileSync(f, "utf8");
          if (/\btenant_id\b/i.test(s) && !d6bApproved) {
            failures.push(
              `tenant_id found in migration (D1 must not change CC migrations): ${path.relative(process.cwd(), f)}`,
            );
          }
        }
      }
    };
    walk(migDir);
  }

  const out = {
    STAGE: "rick-tenant-data-migration-d1",
    AUDIT: failures.length === 0 ? "PASS" : "FAIL",
    failures,
    D1_ONLY_BOUNDARY: scope.D1_ONLY_BOUNDARY,
    D2_D6_BOUNDARY: scope.D2_D6_BOUNDARY,
    C2B_BOUNDARY: scope.C2B_BOUNDARY,
    REAL_DURABLE_MUTATION: scope.REAL_DURABLE_MUTATION,
    TENANT_ISOLATION_VERIFIED: "NO",
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    TI_D1: "APPROVED",
    TI_D2: "APPROVED",
    TI_D3: "APPROVED",
    TI_D4: "APPROVED",
    TI_D5: "APPROVED",
    TI_D6: "NOT_AUTHORIZED",
    TI_C2B: "DEFERRED_BLOCKED_BY_TI_D",
    "C3-C5": "NOT_AUTHORIZED",
    TI_E: "NOT_AUTHORIZED",
    TI_F: "NOT_AUTHORIZED",
    IMPLEMENTATION: "d1_architecture_plus_d2_schema_design",
    CONTROL_CENTER_MIGRATIONS_CHANGED:
      d6bLetterLockStamp().TI_D6B_CC_SCHEMA === "APPROVED"
        ? "D6B_GATED_003_PRESENT"
        : "NO",
  };

  const text = `${failures.length === 0 ? "AUDIT: PASS" : "AUDIT: FAIL"}\n${JSON.stringify(out, null, 2)}\n`;
  console.log(JSON.stringify(out, null, 2));
  console.log(
    failures.length === 0
      ? "rick-tenant-data-migration-d1 audit PASS"
      : "rick-tenant-data-migration-d1 audit FAIL",
  );

  try {
    fs.mkdirSync("/opt/cursor/artifacts", { recursive: true });
    fs.writeFileSync("/opt/cursor/artifacts/ti-d1-audit.log", text, "utf8");
  } catch (e) {
    console.error("warn: could not write ti-d1-audit.log", e);
  }

  if (failures.length) process.exit(1);
}

main();
