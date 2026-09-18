#!/usr/bin/env npx tsx
/**
 * TI-C2A audit — ephemeral propagation scope / authority walls.
 * Verifies C2A module exists; C3–C5 / TI-D/E dirs do not; no durable tenant_id migrations.
 */
import fs from "node:fs";
import path from "node:path";
import { BUSINESS_OPERATIONS_GATE_STATE } from "@/lib/rick-business-operations-gate";
import {
  auditC2aScope,
  c2aLetterLockStamp,
  durableMutationExecutedUnderC2A,
  listDurableSurfacesBlockedUnderC2A,
} from "@/lib/rick-tenant-isolation-propagation";

const ROOT = path.join(
  process.cwd(),
  "src/lib/rick-tenant-isolation-propagation",
);

const FORBIDDEN_DIRS = [
  "src/lib/rick-tenant-isolation-worker-authz",
  "src/lib/rick-tenant-isolation-resource-wrappers",
  "src/lib/rick-tenant-isolation-cc-views",
  "src/lib/rick-tenant-isolation-migration",
  "src/lib/rick-tenant-isolation-credentials",
] as const;

const MUTATION_SYMBOL_DENYLIST = [
  "openBusinessOperationsGate",
  "grantStandingAuthority",
  "authorizeDecisionD",
  "createProductionTenant",
  "migrateDatabase",
  "migrateTenantData",
  "rotateCredentials",
  "runMigrations",
  "wireWorkerSpawnEnforcement",
  "wireControlCenterTenantViews",
  "persistTenantIdentityToDb",
  "backfillTenantId",
  "repartitionWorkerStore",
] as const;

function sources(): string[] {
  if (!fs.existsSync(ROOT)) return [];
  return fs
    .readdirSync(ROOT)
    .filter((f) => f.endsWith(".ts"))
    .map((f) => path.join(ROOT, f));
}

function stripQuotedSymbols(src: string): string {
  let out = src;
  for (const sym of MUTATION_SYMBOL_DENYLIST) {
    out = out.replace(
      new RegExp(
        `["'\`]${sym.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["'\`]`,
        "g",
      ),
      '""',
    );
  }
  // Also strip denylist array contents in dependency-audit.ts
  out = out.replace(
    /SYMBOL_DENYLIST\s*=\s*\[[\s\S]*?\]\s*as const/,
    "SYMBOL_DENYLIST=[]",
  );
  return out;
}

function main() {
  const failures: string[] = [];

  if (!fs.existsSync(ROOT)) {
    failures.push("C2A module dir missing: src/lib/rick-tenant-isolation-propagation");
  } else {
    const index = path.join(ROOT, "index.ts");
    if (!fs.existsSync(index)) failures.push("C2A index.ts missing");
  }

  for (const d of FORBIDDEN_DIRS) {
    if (fs.existsSync(path.join(process.cwd(), d))) {
      failures.push(`forbidden module dir exists: ${d}`);
    }
  }

  const scope = auditC2aScope();
  if (!scope.ok) {
    failures.push(`auditC2aScope.ok=false: ${scope.failures.join(";")}`);
  }
  if (scope.C2A_ONLY_BOUNDARY !== "PASS") {
    failures.push(`C2A_ONLY_BOUNDARY=${scope.C2A_ONLY_BOUNDARY}`);
  }
  if (scope.C2B_BOUNDARY !== "PASS") {
    failures.push(`C2B_BOUNDARY=${scope.C2B_BOUNDARY}`);
  }
  if (scope.DURABLE_MUTATION_EXECUTED !== "NO") {
    failures.push("DURABLE_MUTATION_EXECUTED must be NO");
  }
  if (durableMutationExecutedUnderC2A() !== false) {
    failures.push("durableMutationExecutedUnderC2A() must be false");
  }

  const locks = c2aLetterLockStamp();
  const expectedLocks: Record<string, string> = {
    TI_C1_CONTEXT_FRAMEWORK: "APPROVED",
    TI_C2A_EPHEMERAL_PROPAGATION: "APPROVED",
    TI_C2B_DURABLE_PROPAGATION: "NOT_AUTHORIZED",
    TI_C3_WORKER_TOOL_AUTHORIZATION: "NOT_AUTHORIZED",
    TI_C4_RESOURCE_ACCESS_WRAPPERS: "NOT_AUTHORIZED",
    TI_C5_CONTROL_CENTER_TENANT_VIEWS: "NOT_AUTHORIZED",
    TI_D_DATA_MIGRATION: "NOT_AUTHORIZED",
    TI_E_CREDENTIAL_CHANGES: "NOT_AUTHORIZED",
    TI_F_PRODUCTION_TENANT_USE: "NOT_AUTHORIZED",
    TENANT_ISOLATION_VERIFIED: "NO",
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
    AUTHORITY_EXPANSION: "NO",
    REAL_TENANT_MUTATIONS_EXECUTED: "NO",
    IMPLEMENTATION_AUTHORIZED_SCOPE: "C2A_ONLY",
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

  // Scan C2A sources for denylisted mutation call sites
  for (const file of sources()) {
    let src = stripQuotedSymbols(fs.readFileSync(file, "utf8"));
    const rel = path.relative(process.cwd(), file).replace(/\\/g, "/");
    for (const sym of MUTATION_SYMBOL_DENYLIST) {
      if (new RegExp(`\\b${sym}\\s*\\(`).test(src)) {
        failures.push(`${rel} calls denylisted ${sym}`);
      }
    }
  }

  // Control Center auth must have rejectClientTenantForge
  const authPath = path.join(process.cwd(), "control-center/lib/auth.js");
  if (!fs.existsSync(authPath)) {
    failures.push("control-center/lib/auth.js missing");
  } else {
    const authSrc = fs.readFileSync(authPath, "utf8");
    if (!/function\s+rejectClientTenantForge\s*\(/.test(authSrc)) {
      failures.push("control-center auth missing rejectClientTenantForge");
    }
    if (!/export\s+function\s+rejectClientTenantForge/.test(authSrc)) {
      failures.push("control-center auth does not export rejectClientTenantForge");
    }
  }

  // No tenant_id column migrations under C2A itself; TI-D6B gated 003 allowed when APPROVED
  const migDir = path.join(process.cwd(), "control-center/migrations");
  const d6bApproved = /TI_D6B_CC_SCHEMA:\s*"APPROVED"/.test(
    fs.readFileSync(
      path.join(process.cwd(), "src/lib/rick-tenant-data-migration/letter-lock.ts"),
      "utf8",
    ),
  );
  if (fs.existsSync(migDir)) {
    const walk = (d: string) => {
      for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
        const f = path.join(d, ent.name);
        if (ent.isDirectory()) walk(f);
        else if (/\.(js|ts|sql)$/.test(ent.name)) {
          const s = fs.readFileSync(f, "utf8");
          if (/\btenant_id\b/i.test(s) && !d6bApproved) {
            failures.push(
              `tenant_id found in migration: ${path.relative(process.cwd(), f)}`,
            );
          }
        }
      }
    };
    walk(migDir);
  } else {
    failures.push("control-center/migrations missing");
  }

  const surfaces = listDurableSurfacesBlockedUnderC2A();
  for (const required of [
    "sessions",
    "tasks",
    "task_commands",
    ".hermes/memory/workers/store.json",
    "control-center/app.db",
  ]) {
    if (!surfaces.includes(required)) {
      failures.push(`durable surface list missing ${required}`);
    }
  }

  const out = {
    STAGE: "rick-tenant-isolation-enforcement-c2a",
    AUDIT: failures.length === 0 ? "PASS" : "FAIL",
    failures,
    C2A_ONLY_BOUNDARY: scope.C2A_ONLY_BOUNDARY,
    C2B_BOUNDARY: scope.C2B_BOUNDARY,
    TENANT_ISOLATION_VERIFIED: "NO",
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    REAL_TENANT_MUTATIONS_EXECUTED: "NO",
    TI_C2A: "APPROVED",
    TI_C2B: "NOT_AUTHORIZED",
    "C3-C5": "NOT_AUTHORIZED",
    TI_D: "NOT_AUTHORIZED",
    TI_E: "NOT_AUTHORIZED",
    TI_F: "NOT_AUTHORIZED",
    IMPLEMENTATION: "c2a_ephemeral_only",
  };
  console.log(JSON.stringify(out, null, 2));
  console.log(
    failures.length === 0
      ? "rick-tenant-isolation-enforcement-c2a audit PASS"
      : "rick-tenant-isolation-enforcement-c2a audit FAIL",
  );
  if (failures.length) process.exit(1);
}

main();
