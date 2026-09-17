#!/usr/bin/env npx tsx
/**
 * TI-B audit — capability / authority / dependency walls.
 */
import fs from "node:fs";
import path from "node:path";
import {
  BUSINESS_OPERATIONS_GATE_STATE,
} from "../src/lib/rick-business-operations-gate";
import {
  assertDependencyGraphIsolated,
  auditTenantIsolationVerification,
  buildTenantIsolationReport,
  MUTATION_MODULE_DENYLIST,
  MUTATION_SYMBOL_DENYLIST,
  setTenantIsolationVerifiedYes,
  inspectAllSharedComponents,
  snapshotExistingPaths,
  snapshotsEqual,
  secretReportContainsMaterial,
} from "../src/lib/rick-tenant-isolation-verification";

const ROOT = path.join(
  process.cwd(),
  "src/lib/rick-tenant-isolation-verification",
);

function sources(): string[] {
  return fs
    .readdirSync(ROOT)
    .filter((f) => f.endsWith(".ts"))
    .map((f) => path.join(ROOT, f));
}

function main() {
  const failures: string[] = [];

  const audit = auditTenantIsolationVerification();
  if (!audit.ok) failures.push("audit.ok");
  if (audit.tenantIsolationVerified !== false) {
    failures.push("tenantIsolationVerified must be false");
  }
  if (audit.businessOperationsGate !== "CLOSED") failures.push("BOG");
  if (BUSINESS_OPERATIONS_GATE_STATE !== "CLOSED") failures.push("BOG state");

  if (setTenantIsolationVerifiedYes(true) !== false) {
    failures.push("set YES must return false");
  }

  const dep = assertDependencyGraphIsolated();
  if (!dep.ok) {
    failures.push(`dependency graph: ${JSON.stringify(dep)}`);
  }

  // Defense-in-depth: strip denylist arrays then scan for forbidden call sites
  // in live inspector modules only.
  const inspectorFiles = [
    "component-classifier.ts",
    "secret-inspector.ts",
    "read-only-facade.ts",
  ];
  for (const f of inspectorFiles) {
    let src = fs.readFileSync(path.join(ROOT, f), "utf8");
    for (const sym of MUTATION_SYMBOL_DENYLIST) {
      // remove string occurrences inside denylist definition
      src = src.replace(
        new RegExp(`["'\`]${sym.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["'\`]`, "g"),
        '""',
      );
    }
    for (const sym of [
      "openBusinessOperationsGate",
      "grantStandingAuthority",
      "runMigrations",
      "initDb",
    ]) {
      if (new RegExp(`\\b${sym}\\s*\\(`).test(src)) {
        failures.push(`${f} calls ${sym}`);
      }
    }
  }

  const watch = [
    path.join(process.cwd(), "control-center", "data", "app.db"),
    path.join(process.cwd(), ".hermes"),
  ];
  const before = snapshotExistingPaths(watch);
  inspectAllSharedComponents();
  const after = snapshotExistingPaths(watch);
  if (!snapshotsEqual(before, after)) {
    failures.push("inspection mutated watched paths");
  }

  const report = buildTenantIsolationReport();
  if (report.authority.TENANT_ISOLATION_VERIFIED !== "NO") {
    failures.push("report TENANT_ISOLATION_VERIFIED");
  }
  if (secretReportContainsMaterial(report)) {
    failures.push("report contains secret material");
  }

  // CC route present
  const server = fs.readFileSync(
    path.join(process.cwd(), "control-center", "server.js"),
    "utf8",
  );
  if (!server.includes("/tenant-isolation")) {
    failures.push("CC missing /tenant-isolation route");
  }
  if (!server.includes("405")) {
    failures.push("CC missing 405 handling pattern");
  }

  for (const denied of MUTATION_MODULE_DENYLIST) {
    if (dep.reachableMutationModules.includes(denied)) {
      failures.push(`reachable ${denied}`);
    }
  }

  void sources;

  const out = {
    STAGE: "rick-tenant-isolation-verification-stage1",
    AUDIT: failures.length === 0 ? "PASS" : "FAIL",
    failures,
    TENANT_ISOLATION_VERIFIED: "NO",
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    REAL_TENANT_MUTATIONS_EXECUTED: "NO",
    TI_C: "NOT_AUTHORIZED",
    TI_D: "NOT_AUTHORIZED",
    TI_E: "NOT_AUTHORIZED",
    TI_F: "NOT_AUTHORIZED",
  };
  console.log(JSON.stringify(out, null, 2));
  console.log(
    failures.length === 0
      ? "rick-tenant-isolation-verification-stage1 audit PASS"
      : "rick-tenant-isolation-verification-stage1 audit FAIL",
  );
  if (failures.length) process.exit(1);
}

main();
