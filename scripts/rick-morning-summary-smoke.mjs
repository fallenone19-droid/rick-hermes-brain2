/**
 * Smoke: morning summary watch, phone-alert poll wiring, installer lists.
 * Fixture Hermes home only. No live Discord.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runMorningSummaryWatch } from "./rick-morning-summary-watch.mjs";
import { writeMorningSummaryConfig } from "../control-center/lib/morning-summary.js";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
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
const inboxAfter = JSON.parse(fs.readFileSync(path.join(home, "rick-app-alerts", "inbox.json"), "utf8"));
assert.equal(inboxAfter.alerts.length, 1);
assert.equal(inboxAfter.alerts[0].kind, "morning");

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
if (!phoneWatch.includes("await runMorningSummaryWatch(")) {
  throw new Error("L-040: runMorningSummaryWatch call removed from phone-alert watch");
}

const sync = fs.readFileSync("scripts/rick-canonical-sync.ps1", "utf8");
assert.match(sync, /rick-morning-summary-watch\.mjs/);

const instructions = fs.readFileSync("scripts/RICK_INSTRUCTION_SCRIPTS.txt", "utf8");
assert.match(instructions, /rick-morning-summary-watch\.mjs/);

/** Installed shape: only Hermes scripts, no control-center beside them (L-044). */
const isolatedRoot = fs.mkdtempSync(path.join(os.tmpdir(), "rick-morning-isolated-"));
const hermesScripts = path.join(isolatedRoot, "hermes", "scripts");
const isolatedHome = path.join(isolatedRoot, "hermes-home");
fs.mkdirSync(hermesScripts, { recursive: true });
for (const name of [
  "rick-phone-alert-watch.mjs",
  "rick-phone-alerts.mjs",
  "rick-app-alerts.mjs",
  "rick-morning-summary-watch.mjs",
]) {
  fs.copyFileSync(path.join(REPO_ROOT, "scripts", name), path.join(hermesScripts, name));
}
writeMorningSummaryConfig({ enabled: true, reportHour: 8, timezone: "America/New_York" }, {
  HERMES_HOME: isolatedHome,
  LOCALAPPDATA: isolatedHome,
});

const missingLib = spawnSync(
  process.execPath,
  [path.join(hermesScripts, "rick-morning-summary-watch.mjs")],
  {
    cwd: hermesScripts,
    env: {
      ...process.env,
      HERMES_HOME: isolatedHome,
      LOCALAPPDATA: isolatedHome,
      RICK_MORNING_SUMMARY_NOW: EIGHT_TEN.toISOString(),
      RICK_REPO_ROOT: "",
      RICK_WINDOWS_RUNTIME: path.join(isolatedRoot, "no-runtime"),
    },
    encoding: "utf8",
  },
);
assert.equal(missingLib.status, 0, missingLib.stderr || missingLib.stdout);
assert.match(missingLib.stdout, /MORNING_SUMMARY_WATCH=ERROR/);

const phoneNoLib = spawnSync(
  process.execPath,
  [path.join(hermesScripts, "rick-phone-alert-watch.mjs")],
  {
    cwd: hermesScripts,
    env: {
      ...process.env,
      HERMES_HOME: isolatedHome,
      LOCALAPPDATA: isolatedHome,
      RICK_MORNING_SUMMARY_NOW: EIGHT_TEN.toISOString(),
      RICK_REPO_ROOT: "",
      RICK_WINDOWS_RUNTIME: path.join(isolatedRoot, "no-runtime"),
    },
    encoding: "utf8",
  },
);
assert.equal(phoneNoLib.status, 0, phoneNoLib.stderr || phoneNoLib.stdout);
assert.match(phoneNoLib.stdout, /MORNING_SUMMARY_WATCH=ERROR/);
assert.match(phoneNoLib.stdout, /PHONE_ALERT_WATCH=PASS/);

const postedRun = spawnSync(
  process.execPath,
  [path.join(hermesScripts, "rick-morning-summary-watch.mjs")],
  {
    cwd: hermesScripts,
    env: {
      ...process.env,
      HERMES_HOME: isolatedHome,
      LOCALAPPDATA: isolatedHome,
      RICK_MORNING_SUMMARY_NOW: EIGHT_TEN.toISOString(),
      RICK_WINDOWS_RUNTIME: REPO_ROOT,
      RICK_MORNING_SUMMARY_SMOKE_OK: "1",
      DISCORD_BOT_TOKEN: "123456789012345678",
    },
    encoding: "utf8",
  },
);
assert.equal(postedRun.status, 0, postedRun.stderr || postedRun.stdout);
assert.match(postedRun.stdout, /MORNING_SUMMARY=POSTED/);
const isolatedInbox = JSON.parse(
  fs.readFileSync(path.join(isolatedHome, "rick-app-alerts", "inbox.json"), "utf8"),
);
assert.equal(isolatedInbox.alerts.length, 1);

fs.rmSync(home, { recursive: true, force: true });
fs.rmSync(isolatedRoot, { recursive: true, force: true });
console.log("RICK_MORNING_SUMMARY_SMOKE=PASS");
