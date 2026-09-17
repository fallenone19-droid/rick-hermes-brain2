#!/usr/bin/env npx tsx
/**
 * TI-C1 audit — capability / authority / dependency walls for enforcement framework.
 * Framework only — no C2–C5 wiring. No control-center task command imports.
 */
import fs from "node:fs";
import path from "node:path";
import {
  BUSINESS_OPERATIONS_GATE_STATE,
} from "../src/lib/rick-business-operations-gate";
import {
  assertDependencyGraphIsolated,
  auditTenantIsolationEnforcementC1,
  letterLockStamp,
  MUTATION_MODULE_DENYLIST,
  MUTATION_SYMBOL_DENYLIST,
  C2_C5_SURFACE_DENYLIST,
} from "../src/lib/rick-tenant-isolation-enforcement";

const ROOT = path.join(
  process.cwd(),
  "src/lib/rick-tenant-isolation-enforcement",
);

const CONTROL_CENTER_TASK_WIRING = [
  "control-center/lib/task-command",
  "control-center/lib/tenant-isolation-status",
  "src/lib/rick-control-center",
];

function sources(): string[] {
  return fs
    .readdirSync(ROOT)
    .filter((f) => f.endsWith(".ts"))
    .map((f) => path.join(ROOT, f));
}

function stripDenylistArrays(src: string): string {
  return src
    .replace(
      /MUTATION_SYMBOL_DENYLIST\s*=\s*\[[\s\S]*?\]\s*as const/,
      "MUTATION_SYMBOL_DENYLIST=[]",
    )
    .replace(
      /MUTATION_MODULE_DENYLIST\s*=\s*\[[\s\S]*?\]\s*as const/,
      "MUTATION_MODULE_DENYLIST=[]",
    )
    .replace(
      /C2_C5_SURFACE_DENYLIST\s*=\s*\[[\s\S]*?\]\s*as const/,
      "C2_C5_SURFACE_DENYLIST=[]",
    );
}

function main() {
  const failures: string[] = [];

  const audit = auditTenantIsolationEnforcementC1();
  if (!audit.ok) failures.push("audit.ok");
  if (audit.tenantIsolationVerified !== false) {
    failures.push("tenantIsolationVerified must be false");
  }
  if (audit.businessOperationsGate !== "CLOSED") failures.push("audit BOG");
  if (audit.tiC1 !== "APPROVED") failures.push("audit.tiC1");
  if (audit.tiC2 !== "NOT_AUTHORIZED") failures.push("audit.tiC2");
  if (audit.tiC3 !== "NOT_AUTHORIZED") failures.push("audit.tiC3");
  if (audit.tiC4 !== "NOT_AUTHORIZED") failures.push("audit.tiC4");
  if (audit.tiC5 !== "NOT_AUTHORIZED") failures.push("audit.tiC5");
  if (audit.tiD !== "NOT_AUTHORIZED") failures.push("audit.tiD");
  if (audit.tiE !== "NOT_AUTHORIZED") failures.push("audit.tiE");
  if (audit.tiF !== "NOT_AUTHORIZED") failures.push("audit.tiF");
  if (audit.authorityExpansion !== false) failures.push("authorityExpansion");
  if (audit.realTenantMutationsExecuted !== false) {
    failures.push("realTenantMutationsExecuted");
  }
  if (audit.liveAuthorityDecisionD !== "NOT_AUTHORIZED") {
    failures.push("liveAuthorityDecisionD");
  }

  if (BUSINESS_OPERATIONS_GATE_STATE !== "CLOSED") failures.push("BOG state");

  const locks = letterLockStamp();
  const expectedLocks: Record<string, string> = {
    TI_C1_CONTEXT_FRAMEWORK: "APPROVED",
    TI_C2_PROPAGATION: "NOT_AUTHORIZED",
    TI_C3_WORKER_TOOL_AUTHORIZATION: "NOT_AUTHORIZED",
    TI_C4_RESOURCE_ACCESS_WRAPPERS: "NOT_AUTHORIZED",
    TI_C5_CONTROL_CENTER_TENANT_VIEWS: "NOT_AUTHORIZED",
    TI_D_DATA_MIGRATION: "NOT_AUTHORIZED",
    TI_E_CREDENTIAL_CHANGES: "NOT_AUTHORIZED",
    TI_F_PRODUCTION_TENANT_USE: "NOT_AUTHORIZED",
    TENANT_ISOLATION_VERIFIED: "NO",
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    GATE_OPEN_DECISION_C: "KEEP_CLOSED",
    LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
    AUTHORITY_EXPANSION: "NO",
    IMPLEMENTATION_STARTED: "YES",
    REAL_TENANT_MUTATIONS_EXECUTED: "NO",
  };
  for (const [k, v] of Object.entries(expectedLocks)) {
    if ((locks as Record<string, string>)[k] !== v) {
      failures.push(`letterLockStamp.${k}=${(locks as Record<string, string>)[k]}`);
    }
  }

  const dep = assertDependencyGraphIsolated();
  if (!dep.ok) {
    failures.push(`dependency graph: ${JSON.stringify(dep)}`);
  }
  if (dep.productionToTestHelper && dep.productionToTestHelper.length > 0) {
    failures.push(
      `PRODUCTION_TO_TEST_HELPER_DEPENDENCY=${dep.productionToTestHelper.join(",")}`,
    );
  }
  for (const denied of MUTATION_MODULE_DENYLIST) {
    if (dep.reachableMutationModules.includes(denied)) {
      failures.push(`reachable ${denied}`);
    }
  }
  if (dep.reachableC2C5Surfaces.length > 0) {
    failures.push(`reachable C2-C5: ${dep.reachableC2C5Surfaces.join(",")}`);
  }

  // Production barrel must not re-export test-only controls
  const indexSrc = fs.readFileSync(path.join(ROOT, "index.ts"), "utf8");
  for (const forbidden of [
    "getTenancyModeAuthority",
    "setTenancyModeForTests",
    "resetTenancyModeForTests",
    "createFixtureMultiTenantContext",
    "forceMultiTenantForFixtureTest",
    "./testing",
  ]) {
    if (
      forbidden === "./testing"
        ? /from\s+['"]\.\/testing['"]/.test(indexSrc)
        : new RegExp(`\\bexport\\b[\\s\\S]*\\b${forbidden}\\b`).test(indexSrc) ||
          (forbidden.startsWith("get") || forbidden.startsWith("set") || forbidden.startsWith("reset") || forbidden.startsWith("create") || forbidden.startsWith("force")
            ? new RegExp(`\\b${forbidden}\\b`).test(indexSrc) &&
              !indexSrc.includes(`// ${forbidden}`)
            : false)
    ) {
      // Stricter: index must not mention these symbols at all
      if (indexSrc.includes(forbidden)) {
        failures.push(`index.ts must not reference ${forbidden}`);
      }
    }
  }
  const trustedSrc = fs.readFileSync(path.join(ROOT, "trusted-context.ts"), "utf8");
  const createFn = trustedSrc.match(
    /export function createTenantContext\(([\s\S]*?)\): ContextValidationResult/,
  );
  if (createFn && createFn[1].includes("forceMultiTenantForFixtureTest")) {
    failures.push(
      "production createTenantContext signature still accepts forceMultiTenantForFixtureTest",
    );
  }
  const facadeSrc = fs.readFileSync(path.join(ROOT, "read-only-facade.ts"), "utf8");
  if (
    /export\s*\{[^}]*getTenancyModeAuthority/.test(facadeSrc) ||
    /export\s*\{[^}]*setTenancyModeForTests/.test(facadeSrc) ||
    /from\s+['"]\.\/testing['"]/.test(facadeSrc)
  ) {
    failures.push("facade exports test controls");
  }

  // Defense-in-depth: no denylisted module imports from C1 sources
  for (const file of sources()) {
    const src = fs.readFileSync(file, "utf8");
    const rel = path.relative(process.cwd(), file).replace(/\\/g, "/");
    for (const denied of MUTATION_MODULE_DENYLIST) {
      const base = path.basename(denied).replace(/\.ts$/, "");
      if (
        new RegExp(
          `from\\s+['"][^'"]*${base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}['"]`,
        ).test(src) ||
        src.includes(denied)
      ) {
        // Allow listing the path inside denylist string arrays only
        const stripped = stripDenylistArrays(src);
        if (
          stripped.includes(denied) ||
          new RegExp(
            `from\\s+['"][^'"]*${base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}['"]`,
          ).test(stripped)
        ) {
          failures.push(`${rel} imports denylisted ${denied}`);
        }
      }
    }
    for (const prefix of C2_C5_SURFACE_DENYLIST) {
      const stripped = stripDenylistArrays(src);
      if (stripped.includes(prefix)) {
        failures.push(`${rel} references C2-C5 surface ${prefix}`);
      }
    }
    for (const wiring of CONTROL_CENTER_TASK_WIRING) {
      if (
        /from\s+['"][^'"]*task-command/.test(src) ||
        /from\s+['"][^'"]*tenant-isolation-status/.test(src) ||
        src.includes(wiring)
      ) {
        const stripped = stripDenylistArrays(src);
        if (
          /from\s+['"][^'"]*task-command/.test(stripped) ||
          /from\s+['"][^'"]*tenant-isolation-status/.test(stripped) ||
          stripped.includes(wiring)
        ) {
          failures.push(`${rel} imports control-center wiring ${wiring}`);
        }
      }
    }
  }

  // Strip denylist arrays then scan for forbidden call sites (like TI-B)
  for (const file of sources()) {
    let src = stripDenylistArrays(fs.readFileSync(file, "utf8"));
    for (const sym of MUTATION_SYMBOL_DENYLIST) {
      src = src.replace(
        new RegExp(
          `["'\`]${sym.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["'\`]`,
          "g",
        ),
        '""',
      );
    }
    for (const sym of MUTATION_SYMBOL_DENYLIST) {
      if (new RegExp(`\\b${sym}\\s*\\(`).test(src)) {
        failures.push(
          `${path.basename(file)} calls denylisted ${sym}`,
        );
      }
    }
  }

  // C2–C5 module dirs: C2A propagation may exist; C3–C5 / TI-D/E must not
  for (const prefix of C2_C5_SURFACE_DENYLIST) {
    if (prefix.includes("propagation")) continue; // C2A authorized
    const abs = path.join(process.cwd(), prefix);
    if (fs.existsSync(abs)) {
      failures.push(`C2-C5 module dir exists: ${prefix}`);
    }
  }

  const out = {
    STAGE: "rick-tenant-isolation-enforcement-c1",
    AUDIT: failures.length === 0 ? "PASS" : "FAIL",
    failures,
    TENANT_ISOLATION_VERIFIED: "NO",
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    REAL_TENANT_MUTATIONS_EXECUTED: "NO",
    TI_C1: "APPROVED",
    "C2-C5": "NOT_AUTHORIZED",
    TI_D: "NOT_AUTHORIZED",
    TI_E: "NOT_AUTHORIZED",
    TI_F: "NOT_AUTHORIZED",
    IMPLEMENTATION: "framework_only",
  };
  console.log(JSON.stringify(out, null, 2));
  console.log(
    failures.length === 0
      ? "rick-tenant-isolation-enforcement-c1 audit PASS"
      : "rick-tenant-isolation-enforcement-c1 audit FAIL",
  );
  if (failures.length) process.exit(1);
}

main();
