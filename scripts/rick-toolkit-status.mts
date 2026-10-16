#!/usr/bin/env npx tsx
/**
 * Print the Rick Toolkit status rows and write %HERMES_HOME%/rick-toolkit/status.json
 * (installed / waiting for GPU / error per capability). Read-only apart from that file.
 *
 * Usage: npx tsx scripts/rick-toolkit-status.mts [--hermes /path] [--run-evals]
 */
import path from "node:path";
import { buildStatusRows, loadToolkitConfig, writeStatusFile } from "../src/lib/rick-toolkit/registry";
import { runToolkitEvals } from "../src/lib/rick-toolkit/evals";

function arg(name: string): string | null {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : null;
}
function defaultHermesHome(): string {
  if (process.env.HERMES_HOME?.trim()) return path.resolve(process.env.HERMES_HOME.trim());
  if (process.env.LOCALAPPDATA?.trim()) return path.join(process.env.LOCALAPPDATA.trim(), "hermes");
  return "/mnt/c/Users/falle/AppData/Local/hermes";
}

const rows = buildStatusRows(loadToolkitConfig());
const file = writeStatusFile(path.resolve(arg("--hermes") || defaultHermesHome()), rows);
for (const r of rows) console.log(`${r.capability} engine=${r.engine}@${r.pinned} state=${r.state} ${r.detail}`);
console.log(`RICK_TOOLKIT_STATUS=${file}`);
if (process.argv.includes("--run-evals")) {
  const r = runToolkitEvals();
  console.log(`RICK_EVALS engine=${r.engine} ok=${r.ok ? "YES" : "NO"} ${r.passed}/${r.total}`);
  if (!r.ok) process.exit(1);
}
