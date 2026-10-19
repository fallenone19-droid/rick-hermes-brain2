#!/usr/bin/env -S npx tsx
/**
 * Config separation audit and ratchet (read-only).
 *   npx tsx scripts/rick-personal-config-scan.mts                 summary: how many of Michael's own values are in the repo, by area and kind, and the worst runtime files
 *   npx tsx scripts/rick-personal-config-scan.mts --check         fail (exit 1) if a runtime file has more personal values than the baseline allows
 *   npx tsx scripts/rick-personal-config-scan.mts --write-baseline  record today's runtime counts (a person does this after REMOVING values)
 * Scans the files git tracks in the repo (--repo <dir>, default the current folder). Baseline: rick/productize/personal-config-baseline.json.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { baselineFrom, isAuditFile, ratchetProblems, scanFiles, type Baseline } from "../src/lib/rick-productize/personal-config-scan";

const argv = process.argv.slice(2);
const arg = (name: string) => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1]! : null;
};
const repo = path.resolve(arg("--repo") || process.cwd());
const baselineFile = path.resolve(arg("--baseline") || path.join(repo, "rick", "productize", "personal-config-baseline.json"));

let names: string[];
try {
  names = execFileSync("git", ["ls-files", "-z"], { cwd: repo, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 }).split("\0").filter(Boolean);
} catch (error) {
  console.log(`PERSONAL_CONFIG_SCAN=FAIL cannot list the tracked files in ${repo}: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`);
  process.exit(1);
}
const files: Array<{ path: string; text: string }> = [];
for (const name of names) {
  if (isAuditFile(name)) continue;
  const full = path.join(repo, name);
  try {
    const stat = fs.lstatSync(full);
    if (!stat.isFile() || stat.size > 2_000_000) continue;
    const buf = fs.readFileSync(full);
    if (buf.includes(0)) continue; // binary
    files.push({ path: name, text: buf.toString("utf8") });
  } catch {
    /* a file git lists but the disk lacks is not scanned */
  }
}
const report = scanFiles(files);
const t = report.totals;

if (argv.includes("--write-baseline")) {
  fs.mkdirSync(path.dirname(baselineFile), { recursive: true });
  fs.writeFileSync(baselineFile, `${JSON.stringify(baselineFrom(report), null, 1)}\n`, "utf8");
  console.log(`PERSONAL_CONFIG_BASELINE=WRITTEN runtimeFiles=${Object.keys(baselineFrom(report).runtime).length} file=${baselineFile}`);
} else if (argv.includes("--check")) {
  let baseline: Baseline;
  try {
    baseline = JSON.parse(fs.readFileSync(baselineFile, "utf8")) as Baseline;
  } catch {
    console.log(`PERSONAL_CONFIG_CHECK=FAIL no readable baseline at ${baselineFile} (write one with --write-baseline)`);
    process.exit(1);
  }
  const problems = ratchetProblems(report, baseline);
  for (const p of problems) console.log(`  ${p}`);
  console.log(`PERSONAL_CONFIG_CHECK=${problems.length ? "FAIL" : "PASS"} runtimeFiles=${t.byArea.runtime.files} runtimeHits=${t.byArea.runtime.hits}`);
  process.exit(problems.length ? 1 : 0);
} else {
  console.log(`PERSONAL_CONFIG_SCAN files=${files.length} filesWithPersonalValues=${t.filesWithHits} hits=${t.hits}`);
  for (const area of ["runtime", "test", "docs-and-data"] as const) console.log(`  ${area}: ${t.byArea[area].files} files, ${t.byArea[area].hits} values`);
  console.log(`  by kind: ${Object.entries(t.byKind).map(([k, n]) => `${k} ${n}`).join(", ")}`);
  console.log("  worst runtime files:");
  for (const f of report.files.filter((x) => x.area === "runtime").slice(0, 15)) console.log(`    ${String(f.total).padStart(3)}  ${f.file}  (${Object.entries(f.byKind).map(([k, n]) => `${k} ${n}`).join(", ")})`);
}
