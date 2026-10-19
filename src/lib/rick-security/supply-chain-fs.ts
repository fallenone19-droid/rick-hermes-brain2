/** Reads the dependency manifests git tracks in a checkout (package.json files and requirements*.txt), with the lockfile next to each package.json. Read-only. */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { manifestDeps, requirementDeps, type Dep } from "./supply-chain";

export type Manifest = { file: string; ecosystem: "npm" | "PyPI"; deps: Array<Dep & { ecosystem: "npm" | "PyPI" }>; lock: string | null };

export function trackedManifestFiles(repo: string): string[] {
  const out = execFileSync("git", ["ls-files", "-z"], { cwd: repo, encoding: "utf8", maxBuffer: 256 * 1024 * 1024, timeout: 60_000, killSignal: "SIGKILL" });
  return out.split("\0").filter((f) => /(^|\/)(package\.json|requirements[^/]*\.txt)$/.test(f) && !/(^|\/)node_modules\//.test(f));
}

export function readManifests(repo: string): { manifests: Manifest[]; errors: string[] } {
  const manifests: Manifest[] = [];
  const errors: string[] = [];
  for (const file of trackedManifestFiles(repo)) {
    let text: string;
    try {
      text = fs.readFileSync(path.join(repo, file), "utf8");
    } catch {
      continue;
    }
    if (file.endsWith("package.json")) {
      const r = manifestDeps(text, file);
      if (r.error) errors.push(r.error);
      const lockFile = path.join(path.dirname(path.join(repo, file)), "package-lock.json");
      manifests.push({ file, ecosystem: "npm", deps: r.deps.map((d) => ({ ...d, ecosystem: "npm" as const })), lock: fs.existsSync(lockFile) ? fs.readFileSync(lockFile, "utf8") : null });
    } else manifests.push({ file, ecosystem: "PyPI", deps: requirementDeps(text, file).map((d) => ({ ...d, ecosystem: "PyPI" as const })), lock: null });
  }
  return { manifests, errors };
}
