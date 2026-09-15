import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { normalizeRelPath } from "./scope";
import type { PlannedFileEdit, SelectedContextFile } from "./types";

const FROM_RE = /(?:from|import)\s+["']([^"']+)["']/g;
const REQUIRE_RE = /require\(\s*["']([^"']+)["']\s*\)/g;

export function extractImportSpecifiers(source: string): string[] {
  const out = new Set<string>();
  for (const re of [FROM_RE, REQUIRE_RE]) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(source))) {
      if (m[1]) out.add(m[1]);
    }
  }
  return [...out];
}

export function listCandidatePaths(fromFile: string, spec: string): string[] {
  if (!spec.startsWith(".")) return [];
  const dir = path.posix.dirname(normalizeRelPath(fromFile));
  const resolved = normalizeRelPath(path.posix.normalize(`${dir}/${spec}`));
  return [
    resolved,
    `${resolved}.ts`,
    `${resolved}.tsx`,
    `${resolved}.js`,
    `${resolved}/index.ts`,
  ];
}

function readRel(root: string, rel: string): string | null {
  const abs = path.join(root, rel);
  if (!existsSync(abs)) return null;
  return readFileSync(abs, "utf8");
}

/**
 * Select repository context: planned files + resolved relative imports +
 * in-tree importers that reference planned files.
 */
export function selectRepositoryContext(opts: {
  root: string;
  plannedEdits: PlannedFileEdit[];
  knownFiles: string[];
}): SelectedContextFile[] {
  const planned = opts.plannedEdits.map((e) => normalizeRelPath(e.path));
  const known = opts.knownFiles.map(normalizeRelPath);
  const byPath = new Map<string, SelectedContextFile>();

  const ensure = (
    rel: string,
    reason: SelectedContextFile["reason"],
  ): SelectedContextFile => {
    const existing = byPath.get(rel);
    if (existing) return existing;
    const source = readRel(opts.root, rel) || "";
    const imports = extractImportSpecifiers(source)
      .flatMap((spec) => listCandidatePaths(rel, spec))
      .filter((p) => known.includes(p) || existsSync(path.join(opts.root, p)));
    const rec: SelectedContextFile = {
      path: rel,
      reason,
      imports: [...new Set(imports.map(normalizeRelPath))],
      importedBy: [],
    };
    byPath.set(rel, rec);
    return rec;
  };

  for (const p of planned) ensure(p, "planned");

  for (const rec of [...byPath.values()]) {
    for (const imp of rec.imports) {
      if (!byPath.has(imp)) ensure(imp, "import");
    }
  }

  for (const file of known) {
    const source = readRel(opts.root, file);
    if (source == null) continue;
    const specs = extractImportSpecifiers(source);
    for (const spec of specs) {
      const candidates = listCandidatePaths(file, spec);
      for (const plannedPath of planned) {
        if (candidates.includes(plannedPath) && file !== plannedPath) {
          const rec = ensure(file, "importer");
          if (!rec.importedBy.includes(plannedPath)) {
            /* importer points at planned */
          }
          const target = byPath.get(plannedPath);
          if (target && !target.importedBy.includes(file)) {
            target.importedBy.push(file);
          }
        }
      }
    }
  }

  for (const rec of byPath.values()) {
    rec.imports.sort();
    rec.importedBy.sort();
  }

  return [...byPath.values()].sort((a, b) => a.path.localeCompare(b.path));
}
