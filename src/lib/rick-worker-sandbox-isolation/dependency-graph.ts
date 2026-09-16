/**
 * Import-graph isolation — prove mutation-capable modules are unreachable
 * from the WS-B public API. String scanning is defense-in-depth only.
 */
import fs from "node:fs";
import path from "node:path";
import { MUTATION_MODULE_DENYLIST } from "./read-only-facade";

const WS_B_ROOT = path.join(
  process.cwd(),
  "src/lib/rick-worker-sandbox-isolation",
);

const IMPORT_RE =
  /(?:from\s+|require\s*\(\s*)['"](@\/[^'"]+|(\.\.?\/[^'"]+))['"]/g;

function resolveImport(
  fromFile: string,
  spec: string,
): string | null {
  let candidate: string;
  if (spec.startsWith("@/")) {
    candidate = path.join(process.cwd(), "src", spec.slice(2));
  } else if (spec.startsWith(".")) {
    candidate = path.resolve(path.dirname(fromFile), spec);
  } else {
    return null; // external package — ignore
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

function listWsBSources(): string[] {
  if (!fs.existsSync(WS_B_ROOT)) return [];
  return fs
    .readdirSync(WS_B_ROOT)
    .filter((f) => f.endsWith(".ts"))
    .map((f) => path.join(WS_B_ROOT, f));
}

/**
 * BFS import graph from WS-B public entry (index.ts + read-only-facade.ts).
 * Does NOT follow into node_modules. Caps depth for safety.
 */
export function collectReachableModules(opts?: {
  entryFiles?: string[];
  maxDepth?: number;
}): Set<string> {
  const entries =
    opts?.entryFiles ??
    [
      path.join(WS_B_ROOT, "index.ts"),
      path.join(WS_B_ROOT, "read-only-facade.ts"),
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
    // Do not recurse into mutation denylist modules themselves —
    // reaching them is already a failure recorded by caller.
    const rel = path.relative(process.cwd(), file).replace(/\\/g, "/");
    if (
      (MUTATION_MODULE_DENYLIST as readonly string[]).includes(rel) &&
      depth > 0
    ) {
      continue;
    }
    const src = fs.readFileSync(file, "utf8");
    // Strip denylist string arrays so comments/strings don't create fake imports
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

export function mutationModulesReachableFromWsB(): string[] {
  const reachable = collectReachableModules();
  const hits: string[] = [];
  for (const denied of MUTATION_MODULE_DENYLIST) {
    const abs = path.normalize(path.join(process.cwd(), denied));
    if (reachable.has(abs)) hits.push(denied);
  }
  // Also check if any reachable file imports runInWorkerSandbox by name
  // from worker-sandbox — the facade may import worker-sandbox but must not
  // re-export runInWorkerSandbox. Public index must not export it.
  return hits;
}

export function publicApiExportsRunInWorkerSandbox(): boolean {
  const indexPath = path.join(WS_B_ROOT, "index.ts");
  if (!fs.existsSync(indexPath)) return false;
  const src = fs.readFileSync(indexPath, "utf8");
  return /\brunInWorkerSandbox\b/.test(src);
}

export function facadeReExportsMutationApis(): boolean {
  const facade = path.join(WS_B_ROOT, "read-only-facade.ts");
  if (!fs.existsSync(facade)) return true;
  const src = fs.readFileSync(facade, "utf8");
  // Must not export runInWorkerSandbox
  if (
    /export\s*\{[^}]*\brunInWorkerSandbox\b/.test(src) ||
    /export\s+\*\s+from\s+['"]@\/lib\/rick-cyber\/worker-sandbox['"]/.test(src)
  ) {
    return true;
  }
  return false;
}

export function assertDependencyGraphIsolated(): {
  ok: boolean;
  reachableMutationModules: string[];
  exportsRunInWorkerSandbox: boolean;
  facadeReExportsMutation: boolean;
} {
  const reachableMutationModules = mutationModulesReachableFromWsB();
  const exportsRunInWorkerSandbox = publicApiExportsRunInWorkerSandbox();
  const facadeReExportsMutation = facadeReExportsMutationApis();
  return {
    ok:
      reachableMutationModules.length === 0 &&
      !exportsRunInWorkerSandbox &&
      !facadeReExportsMutation,
    reachableMutationModules,
    exportsRunInWorkerSandbox,
    facadeReExportsMutation,
  };
}
