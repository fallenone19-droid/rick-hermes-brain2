/**
 * Import-graph isolation — mutation / C2–C5 / TI-D/E modules unreachable from C1.
 */
import fs from "node:fs";
import path from "node:path";
import {
  MUTATION_MODULE_DENYLIST,
  C2_C5_SURFACE_DENYLIST,
} from "./read-only-facade";

const C1_ROOT = path.join(
  process.cwd(),
  "src/lib/rick-tenant-isolation-enforcement",
);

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

export function collectReachableModules(opts?: {
  entryFiles?: string[];
  maxDepth?: number;
}): Set<string> {
  const entries =
    opts?.entryFiles ??
    [
      path.join(C1_ROOT, "index.ts"),
      path.join(C1_ROOT, "read-only-facade.ts"),
    ].filter((f) => fs.existsSync(f));
  const maxDepth = opts?.maxDepth ?? 8;
  const seen = new Set<string>();
  const queue: { file: string; depth: number }[] = entries.map((file) => ({
    file: path.normalize(file),
    depth: 0,
  }));

  while (queue.length) {
    const { file, depth } = queue.shift()!;
    if (seen.has(file)) continue;
    seen.add(file);
    if (depth >= maxDepth) continue;
    if (!fs.existsSync(file)) continue;
    const rel = path.relative(process.cwd(), file).replace(/\\/g, "/");
    if (
      (MUTATION_MODULE_DENYLIST as readonly string[]).includes(rel) &&
      depth > 0
    ) {
      continue;
    }
    const src = fs.readFileSync(file, "utf8");
    IMPORT_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = IMPORT_RE.exec(src))) {
      const spec = m[1]!;
      const resolved = resolveImport(file, spec);
      if (resolved && !seen.has(resolved)) {
        queue.push({ file: resolved, depth: depth + 1 });
      }
    }
  }
  return seen;
}

export function mutationModulesReachableFromC1(): string[] {
  const reachable = collectReachableModules();
  const hits: string[] = [];
  for (const denied of MUTATION_MODULE_DENYLIST) {
    const abs = path.normalize(path.join(process.cwd(), denied));
    if (reachable.has(abs)) hits.push(denied);
  }
  return hits;
}

export function c2c5SurfacesReachableFromC1(): string[] {
  const reachable = collectReachableModules();
  const hits: string[] = [];
  for (const prefix of C2_C5_SURFACE_DENYLIST) {
    for (const abs of reachable) {
      const rel = path.relative(process.cwd(), abs).replace(/\\/g, "/");
      if (rel.startsWith(prefix) || rel.includes("/rick-tenant-isolation-migration/") || rel.includes("/rick-tenant-isolation-credentials/")) {
        hits.push(rel);
      }
    }
  }
  return hits;
}

export function facadeReachesCreateOnReadHelpers(): boolean {
  const files = [
    path.join(C1_ROOT, "read-only-facade.ts"),
    path.join(C1_ROOT, "trusted-context.ts"),
    path.join(C1_ROOT, "guards.ts"),
  ];
  for (const f of files) {
    if (!fs.existsSync(f)) return true;
    const src = fs.readFileSync(f, "utf8");
    if (/\b(mkdirSync|writeFileSync|appendFileSync|initDb|runMigrations)\s*\(/.test(src)) {
      return true;
    }
  }
  return false;
}

const TESTING_ROOT = path.join(C1_ROOT, "testing");

/**
 * Production C1 modules (everything under the package except testing/)
 * must not import the test-only helper.
 */
export function productionReachesTestHelper(): string[] {
  const hits: string[] = [];
  if (!fs.existsSync(C1_ROOT)) return ["missing_c1_root"];
  const stack = [C1_ROOT];
  while (stack.length) {
    const dir = stack.pop()!;
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if (path.normalize(full) === path.normalize(TESTING_ROOT)) continue;
        stack.push(full);
        continue;
      }
      if (!ent.name.endsWith(".ts")) continue;
      const src = fs.readFileSync(full, "utf8");
      // Only real import/require of testing/ — not documentation or self-scanners.
      if (
        /(?:from\s+|require\s*\(\s*)['"](?:\.\.?\/)+testing(?:\/[^'"]*)?['"]/.test(
          src,
        ) ||
        /(?:from\s+|require\s*\(\s*)['"]@\/lib\/rick-tenant-isolation-enforcement\/testing(?:\/[^'"]*)?['"]/.test(
          src,
        )
      ) {
        hits.push(path.relative(process.cwd(), full).replace(/\\/g, "/"));
      }
    }
  }
  return hits;
}

export function assertDependencyGraphIsolated(): {
  ok: boolean;
  reachableMutationModules: string[];
  reachableC2C5Surfaces: string[];
  facadeReachesCreateOnRead: boolean;
  productionToTestHelper: string[];
} {
  const reachableMutationModules = mutationModulesReachableFromC1();
  const reachableC2C5Surfaces = c2c5SurfacesReachableFromC1();
  const facadeReachesCreateOnRead = facadeReachesCreateOnReadHelpers();
  const productionToTestHelper = productionReachesTestHelper();

  // Public graph must also not reach testing/
  const reachable = collectReachableModules();
  for (const abs of reachable) {
    const rel = path.relative(process.cwd(), abs).replace(/\\/g, "/");
    if (rel.includes("/rick-tenant-isolation-enforcement/testing/")) {
      productionToTestHelper.push(rel);
    }
  }

  return {
    ok:
      reachableMutationModules.length === 0 &&
      reachableC2C5Surfaces.length === 0 &&
      !facadeReachesCreateOnRead &&
      productionToTestHelper.length === 0,
    reachableMutationModules,
    reachableC2C5Surfaces,
    facadeReachesCreateOnRead,
    productionToTestHelper,
  };
}

/** Explicit BLOCKED markers for TI-D / TI-E discovery — no implementation. */
export function blockedByTiD(): "BLOCKED_BY_TI_D" {
  return "BLOCKED_BY_TI_D";
}

export function blockedByTiE(): "BLOCKED_BY_TI_E" {
  return "BLOCKED_BY_TI_E";
}
