/**
 * Import-graph isolation — prove mutation/live-connector modules are
 * unreachable from the CL-B public API. String scanning is defense-in-depth only.
 */
import fs from "node:fs";
import path from "node:path";
import { MUTATION_MODULE_DENYLIST } from "./read-only-facade";

const CL_B_ROOT = path.join(
  process.cwd(),
  "src/lib/rick-cloud-local-secure-transport",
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
      path.join(CL_B_ROOT, "index.ts"),
      path.join(CL_B_ROOT, "read-only-facade.ts"),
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

export function mutationModulesReachableFromClB(): string[] {
  const reachable = collectReachableModules();
  const hits: string[] = [];
  for (const denied of MUTATION_MODULE_DENYLIST) {
    const abs = path.normalize(path.join(process.cwd(), denied));
    if (reachable.has(abs)) hits.push(denied);
  }
  return hits;
}

export function publicApiExportsLoadOrCreateNodeIdentity(): boolean {
  const indexPath = path.join(CL_B_ROOT, "index.ts");
  if (!fs.existsSync(indexPath)) return false;
  const src = fs.readFileSync(indexPath, "utf8");
  return /\bloadOrCreateNodeIdentity\b/.test(src);
}

export function facadeReExportsMutationApis(): boolean {
  const facade = path.join(CL_B_ROOT, "read-only-facade.ts");
  if (!fs.existsSync(facade)) return true;
  const src = fs.readFileSync(facade, "utf8");
  if (
    /export\s*\{[^}]*\bloadOrCreateNodeIdentity\b/.test(src) ||
    /export\s*\{[^}]*\bconnectToLocalRick\b/.test(src) ||
    /export\s*\{[^}]*\bstartTransportDaemon\b/.test(src) ||
    /export\s+\*\s+from\s+['"]@\/lib\/rick-cyber['"]/.test(src)
  ) {
    return true;
  }
  return false;
}

export function liveReadOnlyPathCallsLoadOrCreate(): boolean {
  const files = [
    "identity-readonly.ts",
    "inspect.ts",
    "read-only-facade.ts",
    "report.ts",
  ];
  for (const f of files) {
    const p = path.join(CL_B_ROOT, f);
    if (!fs.existsSync(p)) continue;
    const src = fs
      .readFileSync(p, "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/.*$/gm, "");
    if (/loadOrCreateNodeIdentity\s*\(/.test(src)) return true;
    if (
      /import\s*\{[^}]*\bloadOrCreateNodeIdentity\b/.test(src)
    ) {
      return true;
    }
  }
  return false;
}

export function reachableContainsShellExecutor(): boolean {
  const reachable = collectReachableModules();
  for (const f of reachable) {
    const rel = path.relative(process.cwd(), f).replace(/\\/g, "/");
    if (
      rel.includes("firewall-enforce") ||
      rel.includes("constrained-runner") && rel.includes("exec")
    ) {
      // constrained-runner may be OK if only types — check call sites instead
    }
    if (rel === "src/lib/rick-cyber/worker-sandbox.ts") {
      // must not reach runInWorkerSandbox module via CL-B
      return true;
    }
  }
  return false;
}

export function assertDependencyGraphIsolated(): {
  ok: boolean;
  reachableMutationModules: string[];
  exportsLoadOrCreate: boolean;
  facadeReExportsMutation: boolean;
  livePathCallsLoadOrCreate: boolean;
} {
  const reachableMutationModules = mutationModulesReachableFromClB();
  const exportsLoadOrCreate = publicApiExportsLoadOrCreateNodeIdentity();
  const facadeReExportsMutation = facadeReExportsMutationApis();
  const livePathCallsLoadOrCreate = liveReadOnlyPathCallsLoadOrCreate();
  return {
    ok:
      reachableMutationModules.length === 0 &&
      !exportsLoadOrCreate &&
      !facadeReExportsMutation &&
      !livePathCallsLoadOrCreate,
    reachableMutationModules,
    exportsLoadOrCreate,
    facadeReExportsMutation,
    livePathCallsLoadOrCreate,
  };
}
