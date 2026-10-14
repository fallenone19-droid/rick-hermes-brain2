#!/usr/bin/env npx tsx
/**
 * List income experiments due for scale / improve / kill decision.
 * Source: 01 Human/Goals.md · roadmap_item=income-experiment-tracker
 *
 * Usage:
 *   npx tsx scripts/rick-income-experiment-check.mts
 *   npx tsx scripts/rick-income-experiment-check.mts --today 2026-10-15
 */
import path from "node:path";
import { runMigrations, closeDb } from "../control-center/lib/db.js";
import { listDueIncomeExperiments } from "../control-center/lib/income-experiment-tracker.js";

function arg(name: string): string | null {
  const i = process.argv.indexOf(name);
  if (i < 0 || !process.argv[i + 1]) return null;
  return process.argv[i + 1];
}

function defaultDataDir() {
  if (process.env.CONTROL_CENTER_DATA_DIR) return process.env.CONTROL_CENTER_DATA_DIR;
  const local =
    process.env.LOCALAPPDATA ||
    "/mnt/c/Users/falle/AppData/Local";
  return path.join(local, "rick-control-center", "data");
}

async function main() {
  process.env.CONTROL_CENTER_DATA_DIR =
    arg("--data") || defaultDataDir();
  closeDb();
  runMigrations();
  const today = (arg("--today") || new Date().toISOString()).slice(0, 10);
  let due;
  try {
    due = listDueIncomeExperiments(today);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error(`FAIL: ${msg}`);
    process.exit(1);
  }
  if (!due.length) {
    console.log(`OK: no experiments due on ${today}`);
    return;
  }
  console.log(`DUE on ${today}: ${due.length}`);
  for (const exp of due) {
    console.log(
      `- ${exp.experimentId} | ${exp.kind} | ${exp.avenue} | check ${exp.checkOn} | ${exp.title}`,
    );
  }
}

main().catch((e) => {
  console.error("FAIL:", e instanceof Error ? e.message : e);
  process.exit(1);
});
