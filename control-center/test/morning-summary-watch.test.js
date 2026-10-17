import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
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

test("installed script child: fixed 8:10 ET posts once when runtime root is set", () => {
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
      RICK_MORNING_SUMMARY_SMOKE_OK: "1",
      DISCORD_BOT_TOKEN: "123456789012345678",
    },
    encoding: "utf8",
  });
  assert.equal(run.status, 0, run.stderr || run.stdout);
  assert.match(run.stdout, /MORNING_SUMMARY_WATCH=PASS posted=1/);
  assert.doesNotMatch(run.stdout, /SKIP_NOT_REPORT_HOUR/);

  const repeat = spawnSync(process.execPath, [path.join(scriptsDir, "rick-morning-summary-watch.mjs")], {
    cwd: scriptsDir,
    env: {
      ...process.env,
      HERMES_HOME: home,
      LOCALAPPDATA: home,
      RICK_MORNING_SUMMARY_NOW: EIGHT_TEN_ISO,
      RICK_WINDOWS_RUNTIME: REPO_ROOT,
      RICK_MORNING_SUMMARY_SMOKE_OK: "1",
      DISCORD_BOT_TOKEN: "123456789012345678",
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
    },
    encoding: "utf8",
  });
  assert.equal(run.status, 0, run.stderr || run.stdout);
  assert.equal(run.stdout.trim(), "MORNING_SUMMARY_WATCH=ERROR");
  fs.rmSync(tmp, { recursive: true, force: true });
});
