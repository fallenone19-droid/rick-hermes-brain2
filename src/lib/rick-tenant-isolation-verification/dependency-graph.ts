/**
 * Import-graph isolation — mutation modules unreachable from TI-B public API.
 */
import fs from "node:fs";
import path from "node:path";
import { MUTATION_MODULE_DENYLIST } from "./read-only-facade";

const TI_B_ROOT = path.join(
  process.cwd(),
  "src/lib/rick-tenant-isolation-verification",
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
      path.join(TI_B_ROOT, "index.ts"),
      path.join(TI_B_ROOT, "read-only-facade.ts"),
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

export function mutationModulesReachableFromTiB(): string[] {
  const reachable = collectReachableModules();
  const hits: string[] = [];
  for (const denied of MUTATION_MODULE_DENYLIST) {
    const abs = path.normalize(path.join(process.cwd(), denied));
    if (reachable.has(abs)) hits.push(denied);
  }
  return hits;
}

export function facadeReachesCreateOnReadHelpers(): boolean {
  const facade = path.join(TI_B_ROOT, "read-only-facade.ts");
  const classifier = path.join(TI_B_ROOT, "component-classifier.ts");
  const secret = path.join(TI_B_ROOT, "secret-inspector.ts");
  for (const f of [facade, classifier, secret]) {
    if (!fs.existsSync(f)) return true;
    const src = fs.readFileSync(f, "utf8");
    // Live inspectors must not call mkdir/write/init. Allow comments mentioning forbid.
    // Detect actual call sites: mkdirSync(, writeFileSync(, initDb(
    if (/\b(mkdirSync|writeFileSync|appendFileSync|initDb|runMigrations)\s*\(/.test(src)) {
      return true;
    }
  }
  return false;
}

export function assertDependencyGraphIsolated(): {
  ok: boolean;
  reachableMutationModules: string[];
  facadeReachesCreateOnRead: boolean;
} {
  const reachableMutationModules = mutationModulesReachableFromTiB();
  const facadeReachesCreateOnRead = facadeReachesCreateOnReadHelpers();
  return {
    ok:
      reachableMutationModules.length === 0 && !facadeReachesCreateOnRead,
    reachableMutationModules,
    facadeReachesCreateOnRead,
  };
}
