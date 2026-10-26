#!/usr/bin/env -S npx tsx
/**
 * Rewrites rick/toolkit/code-mini/dependency-licenses.json from the installed code-mini venv (run it after any reinstall or upgrade, then read the "unknown" rows by hand).
 *   npx tsx scripts/rick-toolkit-export-licenses.mts [--venv ~/.rick-toolkit/venvs/code-mini] [--out rick/toolkit/code-mini/dependency-licenses.json]
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildScan, readVenvPackages } from "../src/lib/rick-toolkit/code-mini-licenses";

const argv = process.argv.slice(2);
const arg = (name: string): string | null => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1]! : null;
};
const venv = path.resolve((arg("--venv") ?? "~/.rick-toolkit/venvs/code-mini").replace(/^~/, os.homedir()));
const out = path.resolve(arg("--out") ?? "rick/toolkit/code-mini/dependency-licenses.json");
if (!fs.existsSync(path.join(venv, "bin", "python"))) {
  console.log(`LICENSE_EXPORT=FAIL no venv at ${venv}`);
  process.exit(1);
}
const pin = /^mini-swe-agent==(\S+)/m.exec(fs.readFileSync(path.resolve("rick/toolkit/code-mini/requirements.txt"), "utf8"))?.[1];
const scan = buildScan(readVenvPackages(venv), { engine: `mini-swe-agent==${pin ?? "?"}`, venv: "~/.rick-toolkit/venvs/code-mini", generated: new Date().toISOString().slice(0, 10) });
fs.writeFileSync(out, `${JSON.stringify(scan, null, 1)}\n`, "utf8");
const bad = scan.packages.filter((p) => p.policy === "disallowed");
console.log(`LICENSE_EXPORT=${bad.length ? "REFUSED" : "OK"} ${scan.packages.length} packages ${JSON.stringify(scan.counts)} -> ${out}`);
for (const p of scan.packages.filter((p) => p.policy !== "allowed")) console.log(`  ${p.policy.padEnd(18)} ${p.name} ${p.version} [${p.declared}]`);
process.exit(bad.length ? 1 : 0);
