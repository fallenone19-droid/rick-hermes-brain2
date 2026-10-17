/**
 * Smoke: morning summary watch, phone-alert poll wiring, installer lists.
 * Fixture Hermes home only. No live Discord.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runMorningSummaryWatch } from "./rick-morning-summary-watch.mjs";
import { writeMorningSummaryConfig } from "../control-center/lib/morning-summary.js";

const EIGHT_TEN = new Date("2026-10-14T12:10:00.000Z");

const home = fs.mkdtempSync(path.join(os.tmpdir(), "rick-morning-smoke-"));
const env = { HERMES_HOME: home, LOCALAPPDATA: home };
writeMorningSummaryConfig({ enabled: true, reportHour: 8, timezone: "America/New_York" }, env);

let calls = 0;
const fetchImpl = async () => {
  calls += 1;
  return { ok: true };
};

const first = await runMorningSummaryWatch({
  env,
  home,
  now: EIGHT_TEN,
  skipLock: true,
  fetchImpl,
  token: "123456789012345678",
  inputs: {
    ledger: {
      tasks: [],
      jobs: [],
      gates: [{ gate_id: "dhg_x", status: "PENDING", pr_number: 9, roadmap_item: "loop-x", created_at: EIGHT_TEN.toISOString() }],
    },
    goalsPlan: ["Smoke test plan"],
    nightShiftEnabled: false,
    nightShiftBulkCount: 0,
  },
});
assert.equal(first.posted, 1);
assert.equal(calls, 1);

const second = await runMorningSummaryWatch({
  env,
  home,
  now: EIGHT_TEN,
  skipLock: true,
  fetchImpl,
  token: "123456789012345678",
  inputs: {
    ledger: { tasks: [], jobs: [], gates: [] },
    goalsPlan: [],
    nightShiftEnabled: false,
    nightShiftBulkCount: 0,
  },
});
assert.equal(second.posted, 0);

const off = await runMorningSummaryWatch({
  env: { ...env, HERMES_HOME: fs.mkdtempSync(path.join(os.tmpdir(), "rick-morning-off-")) },
  now: EIGHT_TEN,
  skipLock: true,
  cfg: { enabled: false, reportHour: 8, quietStartHour: 22, timezone: "America/New_York" },
});
assert.equal(off.skipped, "OFF");

const phoneWatch = fs.readFileSync("scripts/rick-phone-alert-watch.mjs", "utf8");
assert.match(phoneWatch, /runMorningSummaryWatch/);

const sync = fs.readFileSync("scripts/rick-canonical-sync.ps1", "utf8");
assert.match(sync, /rick-morning-summary-watch\.mjs/);

const instructions = fs.readFileSync("scripts/RICK_INSTRUCTION_SCRIPTS.txt", "utf8");
assert.match(instructions, /rick-morning-summary-watch\.mjs/);

fs.rmSync(home, { recursive: true, force: true });
console.log("RICK_MORNING_SUMMARY_SMOKE=PASS");
