/**
 * C2A scope / dependency audit — must not reach mutation / C2B-C5 / TI-D/E surfaces.
 */
import fs from "node:fs";
import path from "node:path";

const C2A_ROOT = path.join(
  process.cwd(),
  "src/lib/rick-tenant-isolation-propagation",
);

const REACH_DENYLIST = [
  "src/lib/rick-cyber/firewall-manager.ts",
  "src/lib/rick-cyber/firewall-enforce.ts",
  "src/lib/rick-development-supervisor/standing-authority.ts",
  "src/lib/rick-business-operations-gate/gate-state.ts",
  "src/lib/rick-dev-orchestrator/auto-approval-policy.ts",
  "src/lib/rick-dev-orchestrator/merge-policy.ts",
  // Later letters may exist on disk after APPROVE; C2A must still not import them.
  "src/lib/rick-tenant-isolation-cc-views/",
  "src/lib/rick-tenant-isolation-credential/",
  "src/lib/rick-tenant-isolation-credentials/",
  "src/lib/rick-tenant-isolation-production/",
  "src/lib/rick-tenant-isolation-migration/",
  "control-center/migrations/",
] as const;

const SYMBOL_DENYLIST = [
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
] as const;

const IMPORT_RE =
  /(?:from\s+|require\s*\(\s*)['"](@\/[^'"]+|(\.\.?\/[^'"]+))['"]/g;

function resolveImport(fromFile: string, spec: string): string | null {
  let candidate: string;
  if (spec.startsWith("@/")) {
    candidate = path.join(process.cwd(), "src", spec.slice(2));
  } else if (spec.startsWith(".")) {
    candidate = path.resolve(path.dirname(fromFile), spec);
  } else {
    return null;
  }
  const tries = [
    candidate,
    candidate + ".ts",
    candidate + ".js",
    path.join(candidate, "index.ts"),
    path.join(candidate, "index.js"),
  ];
  for (const t of tries) {
    if (fs.existsSync(t) && fs.statSync(t).isFile()) return path.normalize(t);
  }
  return null;
}

function listC2aSourceFiles(): string[] {
  if (!fs.existsSync(C2A_ROOT)) return [];
  return fs
    .readdirSync(C2A_ROOT)
    .filter((f) => f.endsWith(".ts"))
    .map((f) => path.join(C2A_ROOT, f));
}

export function auditC2aScope(): {
  ok: boolean;
  C2A_ONLY_BOUNDARY: "PASS" | "FAIL";
  C2B_BOUNDARY: "PASS" | "FAIL";
  DURABLE_MUTATION_EXECUTED: "NO";
  failures: string[];
  reachableDenied: string[];
} {
  const failures: string[] = [];
  const reachableDenied: string[] = [];
  const seen = new Set<string>();
  const queue = listC2aSourceFiles().map((f) => path.normalize(f));

  while (queue.length) {
    const file = queue.shift()!;
    if (seen.has(file)) continue;
    seen.add(file);
    if (!fs.existsSync(file)) continue;
    const src = fs.readFileSync(file, "utf8");
    for (const sym of SYMBOL_DENYLIST) {
      if (new RegExp(`\\b${sym}\\s*\\(`).test(src)) {
        failures.push(`${path.basename(file)} calls ${sym}`);
      }
    }
    IMPORT_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = IMPORT_RE.exec(src))) {
      const resolved = resolveImport(file, m[1]!);
      if (!resolved) continue;
      const rel = path.relative(process.cwd(), resolved).replace(/\\/g, "/");
      for (const denied of REACH_DENYLIST) {
        if (rel === denied || rel.startsWith(denied)) {
          reachableDenied.push(rel);
          failures.push(`reaches denylisted ${rel}`);
        }
      }
      // Do not traverse into C1 beyond direct import (allowed), or into control-center.
      if (
        rel.startsWith("src/lib/rick-tenant-isolation-enforcement/") ||
        rel.startsWith("src/lib/rick-tenant-isolation-propagation/")
      ) {
        if (!seen.has(resolved)) queue.push(resolved);
      }
    }
  }

  // Post C5/E/F APPROVE: those modules MAY exist. Still forbid misnamed / unapproved shells.
  // C2A isolation is enforced via REACH_DENYLIST (no import reach), not by absent later letters.
  for (const d of [
    "src/lib/rick-tenant-isolation-migration",
    "src/lib/rick-tenant-isolation-credentials",
  ]) {
    if (fs.existsSync(path.join(process.cwd(), d))) {
      failures.push(`forbidden module dir exists: ${d}`);
    }
  }

  const ok = failures.length === 0;
  return {
    ok,
    C2A_ONLY_BOUNDARY: ok ? "PASS" : "FAIL",
    // C2B boundary = C2A did not execute durable mutation / illegal reach (same graph).
    C2B_BOUNDARY: ok ? "PASS" : "FAIL",
    DURABLE_MUTATION_EXECUTED: "NO",
    failures,
    reachableDenied: [...new Set(reachableDenied)],
  };
}
