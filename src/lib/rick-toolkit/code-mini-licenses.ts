/** Builds rick/toolkit/code-mini/dependency-licenses.json from a toolkit venv's installed packages, classified by Rick's license policy. */
import { spawnSync } from "node:child_process";
import { classifyLicense } from "../rick-asset-library/license-policy";

export type VenvPackage = { name: string; version: string; licenseExpression: string; classifiers: string[]; license: string };
export type ScanRow = { name: string; version: string; declared: string; policy: string };
export type Scan = { generated: string; engine: string; venv: string; method: string; counts: Record<string, number>; packages: ScanRow[] };

const DUMP = `
import importlib.metadata as m, json
rows = []
for d in m.distributions():
    md = d.metadata
    cls = [c.split("::")[-1].strip() for c in (md.get_all("Classifier") or []) if c.startswith("License ::")]
    rows.append({"name": md["Name"], "version": md["Version"], "licenseExpression": md.get("License-Expression") or "", "classifiers": cls, "license": (md.get("License") or "")[:80].replace("\\n", " ")})
print(json.dumps(sorted(rows, key=lambda r: r["name"].lower())))
`;

/** Every installed distribution of the venv, read from its own metadata with the venv's own python. */
export function readVenvPackages(venvDir: string): VenvPackage[] {
  const r = spawnSync(`${venvDir}/bin/python`, ["-I", "-c", DUMP], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`could not read the venv at ${venvDir}: ${(r.stderr || "").slice(0, 200)}`);
  return JSON.parse(r.stdout) as VenvPackage[];
}

const ORDER = ["allowed", "allowed_unmodified", "unknown", "disallowed"];
/** The best verdict among the license wordings a package declares (an expression, its classifiers, its license field). */
export function classifyPackage(p: VenvPackage): ScanRow {
  const cands = [p.licenseExpression, ...p.classifiers, p.license].filter((x) => x && x.length < 80);
  let best = "disallowed";
  let shown = "";
  for (const c of cands) {
    const v = classifyLicense(c);
    if (ORDER.indexOf(v) < ORDER.indexOf(best)) { best = v; shown = c; }
  }
  if (!cands.length) return { name: p.name, version: p.version, declared: "(none declared)", policy: "unknown" };
  return { name: p.name, version: p.version, declared: shown || cands[0]!, policy: best };
}

export function buildScan(packages: VenvPackage[], meta: { engine: string; venv: string; generated: string }): Scan {
  const rows = packages.map(classifyPackage);
  const counts: Record<string, number> = {};
  for (const r of rows) counts[r.policy] = (counts[r.policy] ?? 0) + 1;
  return {
    generated: meta.generated,
    engine: meta.engine,
    venv: meta.venv,
    method: "installed package metadata, classified by src/lib/rick-asset-library/license-policy.ts; rows with policy 'unknown' are named in rick/toolkit/ASSETS.json (ast_tk_mini_swe_agent) and were read by hand",
    counts,
    packages: rows,
  };
}
