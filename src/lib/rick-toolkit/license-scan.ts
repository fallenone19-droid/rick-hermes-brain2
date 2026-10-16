import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { classifyLicense } from "@/lib/rick-asset-library/license-policy";
import { toolkitRoot } from "./registry";

export type LicenseFlag = { name: string; version: string; license: string };

function licenseOf(pkg: { license?: unknown; licenses?: unknown }): string {
  const l = pkg.license ?? pkg.licenses;
  if (typeof l === "string") return l;
  if (Array.isArray(l)) return l.map((x) => (typeof x === "string" ? x : String((x as { type?: string }).type ?? ""))).join(" OR ");
  if (l && typeof l === "object") return String((l as { type?: string }).type ?? "");
  return "";
}

/** npm packages under a node_modules dir whose declared license the Rick license rule refuses (copyleft, non-commercial). Missing and unusual licenses are not flagged here: see `unusual`. */
export function scanNodeModules(dir: string): { disallowed: LicenseFlag[]; unusual: LicenseFlag[] } {
  const disallowed: LicenseFlag[] = [];
  const unusual: LicenseFlag[] = [];
  const walk = (nm: string) => {
    if (!fs.existsSync(nm)) return;
    for (const entry of fs.readdirSync(nm)) {
      if (entry.startsWith(".")) continue;
      const p = path.join(nm, entry);
      const scoped = entry.startsWith("@");
      for (const pkgDir of scoped ? fs.readdirSync(p).map((s) => path.join(p, s)) : [p]) {
        const f = path.join(pkgDir, "package.json");
        if (!fs.existsSync(f)) continue;
        let pkg: { name?: string; version?: string; license?: unknown; licenses?: unknown };
        try {
          pkg = JSON.parse(fs.readFileSync(f, "utf8"));
        } catch {
          continue;
        }
        const lic = licenseOf(pkg);
        const flag = { name: pkg.name ?? path.basename(pkgDir), version: pkg.version ?? "?", license: lic };
        if (lic) {
          const v = classifyLicense(lic);
          if (v === "disallowed") disallowed.push(flag);
          else if (v === "unknown") unusual.push(flag);
        }
        walk(path.join(pkgDir, "node_modules"));
      }
    }
  };
  walk(dir);
  return { disallowed, unusual };
}

/** Python packages in a venv whose metadata names a copyleft / non-commercial license. */
export function scanPythonVenv(venvPython: string, repoRoot = process.cwd()): LicenseFlag[] {
  const r = spawnSync(venvPython, ["-I", path.join(toolkitRoot(repoRoot), "license_scan.py")], { encoding: "utf8", timeout: 60_000 });
  if (r.status !== 0) throw new Error(`license_scan_failed:${(r.stderr || "").slice(-200)}`);
  return JSON.parse(r.stdout) as LicenseFlag[];
}
