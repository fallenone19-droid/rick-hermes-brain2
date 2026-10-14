import { mkdtempSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { runMigrations, closeDb } from "../control-center/lib/db.js";
import { runWeeklyIncomeOpportunityScan } from "../control-center/lib/income-opportunity-engine.js";

const dir = mkdtempSync(path.join(tmpdir(), "iop-weekly-smoke-"));
const rickRoot = path.join(dir, "rick");
mkdirSync(path.join(rickRoot, ".hermes", "memory"), { recursive: true });

process.env.RICK_ROOT = rickRoot;
process.env.CONTROL_CENTER_DATA_DIR = dir;
process.env.INCOME_OPPORTUNITY_WEEKLY_ENABLED = "1";
closeDb();
runMigrations();

const result = runWeeklyIncomeOpportunityScan({ force: true, now: "2026-10-14T12:00:00.000Z" });
if (result.status !== "OK") {
  console.error("FAIL:", result);
  process.exit(1);
}
console.log(`OK: week ${result.weekId} pool=${result.poolSize}`);
console.log("ok income-opportunity-weekly smoke");
