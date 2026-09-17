/**
 * D1 dependency / scope audit — must not reach writers, BOG, authority, credentials, D6.
 */
import fs from "node:fs";
import path from "node:path";

const D1_ROOT = path.join(process.cwd(), "src/lib/rick-tenant-data-migration");

const REACH_DENYLIST = [
  "src/lib/rick-cyber/firewall-manager.ts",
  "src/lib/rick-cyber/firewall-enforce.ts",
  "src/lib/rick-development-supervisor/standing-authority.ts",
  "src/lib/rick-business-operations-gate/gate-state.ts",
  "src/lib/rick-dev-orchestrator/auto-approval-policy.ts",
  "src/lib/rick-dev-orchestrator/merge-policy.ts",
  "src/lib/rick-tenant-isolation-worker-authz/",
  "src/lib/rick-tenant-isolation-resource-wrappers/",
  "src/lib/rick-tenant-isolation-cc-views/",
  "src/lib/rick-tenant-isolation-credentials/",
  "control-center/migrations/",
] as const;

const SYMBOL_DENYLIST = [
  "openBusinessOperationsGate",
  "grantStandingAuthority",
  "authorizeDecisionD",
  "createProductionTenant",
  "executeMigration",
  "applyMigration",
  "runMigration",
  "migrateStore",
  "backfillTenant",
  "repartitionStore",
  "writeMigrationVersion",
  "bindLegacyTenant",
  "rotateCredentials",
  "runMigrations",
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

function listD1SourceFiles(): string[] {
  if (!fs.existsSync(D1_ROOT)) return [];
  return fs
    .readdirSync(D1_ROOT)
    .filter((f) => f.endsWith(".ts"))
    .map((f) => path.join(D1_ROOT, f));
}

export function auditD1Scope(): {
  ok: boolean;
  D1_ONLY_BOUNDARY: "PASS" | "FAIL";
  D2_D6_BOUNDARY: "PASS" | "FAIL";
  C2B_BOUNDARY: "PASS" | "FAIL";
  REAL_DURABLE_MUTATION: "NO";
  failures: string[];
  reachableDenied: string[];
  forbiddenSymbolsFound: string[];
} {
  const failures: string[] = [];
  const reachableDenied: string[] = [];
  const forbiddenSymbolsFound: string[] = [];
  const files = listD1SourceFiles();
  if (!files.length) {
    failures.push("D1 module missing");
  }

  const visited = new Set<string>();
  const queue = [...files];
  while (queue.length) {
    const file = queue.pop()!;
    if (visited.has(file)) continue;
    visited.add(file);
    let src = fs.readFileSync(file, "utf8");
    // Strip denylist declarations themselves
    src = src.replace(/SYMBOL_DENYLIST\s*=\s*\[[\s\S]*?\]\s*as const/, "SYMBOL_DENYLIST=[]");
    src = src.replace(/REACH_DENYLIST\s*=\s*\[[\s\S]*?\]\s*as const/, "REACH_DENYLIST=[]");
    for (const sym of SYMBOL_DENYLIST) {
      const re = new RegExp(
        `\\b${sym.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\$&")}\\s*\\(`,
      );
      // Allow mentions inside string literals of denylist / docs — strip quoted
      const stripped = src.replace(
        new RegExp(`["'\`]${sym.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\$&")}["'\`]`, "g"),
        '""',
      );
      if (re.test(stripped) && !file.endsWith("dependency-audit.ts")) {
        // Still allow function names that throw/block with those names? We don't define them.
        forbiddenSymbolsFound.push(`${sym}@${path.relative(process.cwd(), file)}`);
      }
    }
    IMPORT_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = IMPORT_RE.exec(src))) {
      const spec = m[1];
      const resolved = resolveImport(file, spec);
      if (!resolved) continue;
      const rel = path.relative(process.cwd(), resolved).replace(/\\/g, "/");
      for (const deny of REACH_DENYLIST) {
        if (rel === deny || rel.startsWith(deny) || rel.includes(deny)) {
          reachableDenied.push(rel);
        }
      }
      if (rel.startsWith("src/lib/rick-tenant-data-migration/")) {
        queue.push(resolved);
      }
    }
  }

  // Public index must not export executor-like names
  const indexPath = path.join(D1_ROOT, "index.ts");
  if (fs.existsSync(indexPath)) {
    const indexSrc = fs.readFileSync(indexPath, "utf8");
    for (const sym of [
      "executeMigration",
      "applyMigration",
      "runMigration",
      "migrateStore",
      "backfillTenant",
      "repartitionStore",
      "writeMigrationVersion",
      "bindLegacyTenant",
    ]) {
      if (new RegExp(`\\b${sym}\\b`).test(indexSrc)) {
        // allow only in comments
        const withoutComments = indexSrc
          .replace(/\/\*[\s\S]*?\*\//g, "")
          .replace(/\/\/.*$/gm, "");
        if (new RegExp(`\\bexport\\b[\\s\\S]{0,80}\\b${sym}\\b`).test(withoutComments)) {
          forbiddenSymbolsFound.push(`export:${sym}`);
        }
      }
    }
  }

  if (reachableDenied.length) {
    failures.push(`reachable_denied:${reachableDenied.join(",")}`);
  }
  if (forbiddenSymbolsFound.length) {
    failures.push(`forbidden_symbols:${forbiddenSymbolsFound.join(",")}`);
  }

  const ok = failures.length === 0;
  return {
    ok,
    D1_ONLY_BOUNDARY: ok ? "PASS" : "FAIL",
    D2_D6_BOUNDARY: ok ? "PASS" : "FAIL",
    C2B_BOUNDARY: ok ? "PASS" : "FAIL",
    REAL_DURABLE_MUTATION: "NO",
    failures,
    reachableDenied,
    forbiddenSymbolsFound,
  };
}
