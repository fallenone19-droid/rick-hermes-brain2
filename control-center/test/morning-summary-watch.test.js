import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  morningSummaryRuntimeRoots,
  resolveMorningSummaryLibPath,
} from "../../scripts/rick-morning-summary-watch.mjs";
import { writeMorningSummaryConfig } from "../lib/morning-summary.js";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const EIGHT_TEN_ISO = "2026-10-14T12:10:00.000Z";

test("resolveMorningSummaryLibPath finds control-center on the runtime checkout", () => {
  const found = resolveMorningSummaryLibPath({
    RICK_WINDOWS_RUNTIME: REPO_ROOT,
    RICK_REPO_ROOT: "",
  });
  assert.ok(found);
  assert.match(found, /control-center[\\/]lib[\\/]morning-summary\.js$/);
  const roots = morningSummaryRuntimeRoots({ RICK_WINDOWS_RUNTIME: REPO_ROOT });
  assert.ok(roots.includes(path.resolve(REPO_ROOT)));
});

test("installed script child: fixed 8:10 ET delivers once to the Rick APP inbox (no Discord token, no network) when runtime root is set", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rick-ms-watch-child-"));
  const scriptsDir = path.join(tmp, "scripts");
  const home = path.join(tmp, "home");
  fs.mkdirSync(scriptsDir, { recursive: true });
  for (const name of [
    "rick-morning-summary-watch.mjs",
    "rick-phone-alert-watch.mjs",
    "rick-phone-alerts.mjs",
    "rick-app-alerts.mjs",
  ]) {
    fs.copyFileSync(path.join(REPO_ROOT, "scripts", name), path.join(scriptsDir, name));
  }
  writeMorningSummaryConfig({ enabled: true, reportHour: 8, timezone: "America/New_York" }, {
    HERMES_HOME: home,
    LOCALAPPDATA: home,
  });

  const run = spawnSync(process.execPath, [path.join(scriptsDir, "rick-morning-summary-watch.mjs")], {
    cwd: scriptsDir,
    env: {
      ...process.env,
      HERMES_HOME: home,
      LOCALAPPDATA: home,
      RICK_MORNING_SUMMARY_NOW: EIGHT_TEN_ISO,
      RICK_WINDOWS_RUNTIME: REPO_ROOT,
    },
    encoding: "utf8",
  });
  assert.equal(run.status, 0, run.stderr || run.stdout);
  assert.match(run.stdout, /MORNING_SUMMARY_WATCH=PASS posted=1/);
  const inbox = JSON.parse(fs.readFileSync(path.join(home, "rick-app-alerts", "inbox.json"), "utf8"));
  assert.equal(inbox.alerts.filter((a) => a.kind === "morning").length, 1, "the summary is in the app inbox");
  assert.doesNotMatch(run.stdout, /SKIP_NOT_REPORT_HOUR/);

  const repeat = spawnSync(process.execPath, [path.join(scriptsDir, "rick-morning-summary-watch.mjs")], {
    cwd: scriptsDir,
    env: {
      ...process.env,
      HERMES_HOME: home,
      LOCALAPPDATA: home,
      RICK_MORNING_SUMMARY_NOW: EIGHT_TEN_ISO,
      RICK_WINDOWS_RUNTIME: REPO_ROOT,
    },
    encoding: "utf8",
  });
  assert.match(repeat.stdout, /MORNING_SUMMARY_WATCH=SKIP_ALREADY_POSTED/);

  fs.rmSync(tmp, { recursive: true, force: true });
});

test("installed script without runtime root prints ERROR (not clock-dependent SKIP)", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rick-ms-no-root-"));
  const scriptsDir = path.join(tmp, "scripts");
  const home = path.join(tmp, "home");
  fs.mkdirSync(scriptsDir, { recursive: true });
  for (const name of [
    "rick-morning-summary-watch.mjs",
    "rick-phone-alert-watch.mjs",
    "rick-phone-alerts.mjs",
    "rick-app-alerts.mjs",
  ]) {
    fs.copyFileSync(path.join(REPO_ROOT, "scripts", name), path.join(scriptsDir, name));
  }
  writeMorningSummaryConfig({ enabled: true, reportHour: 8, timezone: "America/New_York" }, {
    HERMES_HOME: home,
    LOCALAPPDATA: home,
  });
  const run = spawnSync(process.execPath, [path.join(scriptsDir, "rick-morning-summary-watch.mjs")], {
    cwd: scriptsDir,
    env: {
      ...process.env,
      HERMES_HOME: home,
      LOCALAPPDATA: home,
      RICK_MORNING_SUMMARY_NOW: EIGHT_TEN_ISO,
      RICK_WINDOWS_RUNTIME: path.join(tmp, "no-runtime"),
      RICK_REPO_ROOT: "",
      RICK_MORNING_SUMMARY_NO_DEFAULT_ROOTS: "1", // the fixed Windows folders hold a real runtime on this PC
    },
    encoding: "utf8",
  });
  assert.equal(run.status, 0, run.stderr || run.stdout);
  assert.equal(run.stdout.trim(), "MORNING_SUMMARY_WATCH=ERROR");
  fs.rmSync(tmp, { recursive: true, force: true });
});

test("the morning summary has no Discord path: no post call, no token, no fetch (Discord is retired)", () => {
  const src = fs.readFileSync(path.join(REPO_ROOT, "scripts", "rick-morning-summary-watch.mjs"), "utf8");
  assert.doesNotMatch(src, /postDiscordAlert|readDiscordBotToken|DISCORD_BOT_TOKEN|globalThis\.fetch|fetchImpl/);
});

test("a failed app-inbox write is reported and not counted as posted (no silent PASS)", async () => {
  const { runMorningSummaryWatch } = await import(pathToFileURL(path.join(REPO_ROOT, "scripts", "rick-morning-summary-watch.mjs")).href);
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "rick-ms-fail-"));
  writeMorningSummaryConfig({ enabled: true, reportHour: 8, timezone: "America/New_York" }, { HERMES_HOME: home, LOCALAPPDATA: home });
  // a FILE where the inbox folder must be makes the write fail
  fs.writeFileSync(path.join(home, "rick-app-alerts"), "not a folder");
  const result = await runMorningSummaryWatch({
    env: { HERMES_HOME: home, LOCALAPPDATA: home },
    home,
    now: new Date(EIGHT_TEN_ISO),
    skipLock: true,
    inputs: { ledger: { tasks: [], jobs: [], gates: [{ gate_id: "dhg_x", status: "PENDING", pr_number: 9, roadmap_item: "loop-x", created_at: EIGHT_TEN_ISO }] }, goalsPlan: ["plan"], nightShiftEnabled: false, nightShiftBulkCount: 0 },
  });
  assert.equal(result.posted, 0);
  fs.rmSync(home, { recursive: true, force: true });
});
