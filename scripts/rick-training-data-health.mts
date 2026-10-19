#!/usr/bin/env -S npx tsx
/**
 * Plain-English health report on Rick's training data (read-only).
 *   npx tsx scripts/rick-training-data-health.mts [--hermes <dir>] [--out <file.md>] [--json <file.json>]
 * Prints TRAINING_DATA_READY=YES|NO and writes the report (default: <vault>/02 Current State/TRAINING DATA HEALTH.md when the vault exists).
 */
import fs from "node:fs";
import path from "node:path";
import { dataHealth, loadHealthInput, renderHealthMarkdown } from "../src/lib/rick-training/data-health";

const arg = (name: string): string | null => {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1]! : null;
};
const hermes = path.resolve(arg("--hermes") || process.env.HERMES_HOME || (process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, "hermes") : "/mnt/c/Users/falle/AppData/Local/hermes"));
const report = dataHealth(loadHealthInput(hermes));
const md = renderHealthMarkdown(report);
const vault = "/mnt/c/Users/falle/OneDrive/Desktop/RickVault/02 Current State";
const out = arg("--out") || (fs.existsSync(vault) ? path.join(vault, "TRAINING DATA HEALTH.md") : null);
if (out) {
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, md, "utf8");
}
const json = arg("--json");
if (json) fs.writeFileSync(json, `${JSON.stringify(report, null, 1)}\n`, "utf8");
console.log(`TRAINING_DATA_EXAMPLES=${report.totals.examples} GOOD=${report.totals.good} USABLE=${report.totals.usable} GOLD=${report.totals.gold} PAIRS=${report.pairs.prsWithFailThenPass} REFUSED=${report.refused.total}`);
console.log(`TRAINING_DATA_READY=${report.ready.enough ? "YES" : "NO"}`);
for (const m of report.ready.missing) console.log(`  missing: ${m}`);
if (out) console.log(`TRAINING_DATA_REPORT=${out}`);
