#!/usr/bin/env npx tsx
/**
 * Run fixed Rick eval sets (code, books, listings, video scripts, research).
 * Writes %HERMES_HOME%/rick-evals/latest.json for Health and model-switch guard.
 *
 * Usage:
 *   npx tsx scripts/rick-evals-run.mts
 *   npx tsx scripts/rick-evals-run.mts --hermes /path/to/hermes
 */
import path from "node:path";
import { runRickEvals } from "../src/lib/rick-evals/run";
import { writeRickEvalReport } from "../src/lib/rick-evals/persist";

function arg(name: string): string | null {
  const i = process.argv.indexOf(name);
  if (i < 0 || !process.argv[i + 1]) return null;
  return process.argv[i + 1];
}

function defaultHermesHome(): string {
  if (process.env.HERMES_HOME?.trim()) return path.resolve(process.env.HERMES_HOME.trim());
  if (process.env.LOCALAPPDATA?.trim()) {
    return path.join(process.env.LOCALAPPDATA.trim(), "hermes");
  }
  return "/mnt/c/Users/falle/AppData/Local/hermes";
}

const hermes = path.resolve(arg("--hermes") || defaultHermesHome());
const report = runRickEvals();
const latestPath = writeRickEvalReport(hermes, report);

console.log(`RICK_EVALS_OK=${report.ok ? "YES" : "NO"}`);
console.log(`RICK_EVALS_OVERALL=${report.overallScore}`);
console.log(`RICK_EVALS_FIXTURE_SET=${report.fixtureSetVersion}`);
console.log(`RICK_EVALS_LATEST=${latestPath}`);
for (const area of report.areas) {
  console.log(`RICK_EVALS_AREA ${area.area} score=${area.score} pass=${area.passed ? "YES" : "NO"}`);
}

if (!report.ok) process.exit(1);
