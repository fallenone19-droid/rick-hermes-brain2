#!/usr/bin/env npx tsx
/**
 * Weekly income opportunity scout scan (agent_scout).
 * Source: 01 Human/Goals.md · roadmap_item=income-opportunity-engine
 *
 * Ships switched OFF unless INCOME_OPPORTUNITY_WEEKLY_ENABLED=1.
 *
 * Usage:
 *   npx tsx scripts/rick-income-opportunity-weekly.mts
 *   npx tsx scripts/rick-income-opportunity-weekly.mts --force
 */
import path from "node:path";
import { runMigrations, closeDb } from "../control-center/lib/db.js";
import { runWeeklyIncomeOpportunityScan } from "../control-center/lib/income-opportunity-engine.js";

function arg(name: string) {
  return process.argv.includes(name);
}

function defaultDataDir() {
  if (process.env.CONTROL_CENTER_DATA_DIR) return process.env.CONTROL_CENTER_DATA_DIR;
  const local = process.env.LOCALAPPDATA || "/mnt/c/Users/falle/AppData/Local";
  return path.join(local, "rick-control-center", "data");
}

async function main() {
  process.env.CONTROL_CENTER_DATA_DIR = defaultDataDir();
  closeDb();
  runMigrations();
  const force = arg("--force");
  let result;
  try {
    result = runWeeklyIncomeOpportunityScan({
      force,
      enabledOverride: force,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error(`FAIL: ${msg}`);
    process.exit(1);
  }
  if (result.status === "SKIPPED") {
    console.log(`SKIP: ${result.reason || "disabled"}`);
    return;
  }
  console.log(
    `OK: week ${result.weekId} pool=${result.poolSize} top3=${result.proposal?.opportunityIds?.join(",")}`,
  );
}

main().catch((e) => {
  console.error("FAIL:", e instanceof Error ? e.message : e);
  process.exit(1);
});
