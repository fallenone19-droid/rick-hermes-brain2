import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { ALERT_SCRIPTS, alertFingerprint, inboxHasFreshTestAlert, missingAlertScripts, planAlertSelfTest, TEST_ALERT_ID } from "./alert-selftest";
import { publishNtfy } from "../../../scripts/ntfy-push.mjs";

const root = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(root, rel), "utf8");

test("missing alert scripts are named", () => {
  assert.deepEqual(missingAlertScripts(() => true), []);
  assert.deepEqual(missingAlertScripts((n) => n !== "rick-app-alerts.mjs"), ["rick-app-alerts.mjs"]);
});

test("the fingerprint changes when alert code changes or a file is missing; the self-test runs once per fingerprint", () => {
  const files: Record<string, string> = Object.fromEntries(ALERT_SCRIPTS.map((n) => [n, `// ${n}`]));
  const a = alertFingerprint((n) => files[n] ?? null);
  assert.equal(a, alertFingerprint((n) => files[n] ?? null));
  assert.notEqual(a, alertFingerprint((n) => (n === "rick-ntfy-watch.mjs" ? "// changed" : files[n]!)));
  assert.notEqual(a, alertFingerprint((n) => (n === "rick-app-alerts.mjs" ? null : files[n]!)));
  const first = planAlertSelfTest(a, {});
  assert.equal(first.kind, "run");
  if (first.kind !== "run") return;
  assert.equal(planAlertSelfTest(a, { [first.key]: true }).kind, "none");
});

test("a test alert counts only if it is in the inbox and fresh", () => {
  const now = new Date("2026-10-13T21:00:00Z");
  const inbox = (at: string, id = TEST_ALERT_ID) => JSON.stringify({ alerts: [{ id, at }] });
  assert.equal(inboxHasFreshTestAlert(inbox("2026-10-13T21:00:05Z"), now), true);
  assert.equal(inboxHasFreshTestAlert(inbox("2026-10-13T20:00:00Z"), now), false);
  assert.equal(inboxHasFreshTestAlert(inbox("2026-10-13T21:00:05Z", "alert:other"), now), false);
  assert.equal(inboxHasFreshTestAlert("not json", now), false);
  assert.equal(inboxHasFreshTestAlert(null, now), false);
});

test("a failed ntfy send never throws: network error and timeout become plain reasons", async () => {
  const env = { RICK_NTFY_TOPIC: "topic", RICK_NTFY_TIMEOUT_MS: "50" };
  const notice = { title: "Rick alert", message: "x", priority: "urgent", actions: [], actionsHeader: "" };
  const boom = async () => {
    throw new TypeError("fetch failed");
  };
  assert.deepEqual(await publishNtfy(notice, env, boom), { ok: false, status: 0, reason: "NTFY_NETWORK_ERROR" });
  const hang = (_url: string, init: { signal: AbortSignal }) =>
    new Promise((_resolve, reject) => init.signal.addEventListener("abort", () => reject(init.signal.reason)));
  const started = Date.now();
  assert.deepEqual(await publishNtfy(notice, env, hang as never), { ok: false, status: 0, reason: "NTFY_TIMEOUT" });
  assert.ok(Date.now() - started < 2000);
  const okRes = async () => ({ ok: true, status: 200 });
  assert.equal((await publishNtfy(notice, env, okRes as never)).reason, "SENT");
  assert.equal((await publishNtfy(notice, {}, okRes as never)).reason, "NTFY_NOT_CONFIGURED");
});

test("both install lists carry every alert script, and every local import of an installed script is installed too", () => {
  const sync = read("scripts/sync-hermes.ps1");
  const watchdog = read("scripts/rick-permanent-watchdog.ps1");
  const watchdogList = watchdog.slice(watchdog.indexOf("foreach ($name in @("), watchdog.indexOf("foreach ($name in @(") + 400);
  for (const name of ALERT_SCRIPTS) {
    assert.ok(sync.includes(`"${name}"`), `sync-hermes.ps1 is missing ${name}`);
    assert.ok(watchdogList.includes(`"${name}"`), `rick-permanent-watchdog.ps1 install list is missing ${name}`);
    for (const m of read(`scripts/${name}`).matchAll(/from\s+["']\.\/([A-Za-z0-9_.-]+\.mjs)["']/g)) {
      assert.ok(sync.includes(`"${m[1]}"`), `${name} imports ${m[1]}, which sync-hermes.ps1 does not install`);
      assert.ok(watchdogList.includes(`"${m[1]}"`), `${name} imports ${m[1]}, which the watchdog install list lacks`);
    }
  }
});

test("a test alert reaches the Rick app inbox and is served by the app API", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "alerts-home-"));
  const run = spawnSync(process.execPath, [path.join(root, "scripts", "rick-ntfy-watch.mjs"), "--test-push"], {
    encoding: "utf8",
    env: { PATH: process.env.PATH, HOME: home, HERMES_HOME: home } as unknown as NodeJS.ProcessEnv,
  });
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /APP_ALERT_TEST=QUEUED/);
  const inbox = fs.readFileSync(path.join(home, "rick-app-alerts", "inbox.json"), "utf8");
  assert.equal(inboxHasFreshTestAlert(inbox, new Date(Date.now() - 60_000)), true);
  const { appAlerts } = await import("../../../control-center/lib/app-api.js");
  const served = appAlerts({ HERMES_HOME: home, RICK_APP_ALERTS_FILE: path.join(home, "rick-app-alerts", "inbox.json") } as never, { via: "list" });
  assert.ok(served.some((row: { id: string }) => row.id === TEST_ALERT_ID), JSON.stringify(served));
});

test("without rick-app-alerts.mjs the watcher crashes (the old bug); the wrapper now reports FAIL, with it, PASS (Windows PowerShell 5.1)", { skip: spawnSync("powershell.exe", ["-NoProfile", "-Command", "node --version"], { encoding: "utf8" }).status !== 0 }, () => {
  const winTmp = process.env.RICK_SMOKE_WIN_TMP || "/mnt/c/Users/falle/AppData/Local/Temp";
  const dir = fs.mkdtempSync(path.join(winTmp, "wd-alert-"));
  const toWin = (p: string) => spawnSync("wslpath", ["-w", p], { encoding: "utf8" }).stdout.trim();
  fs.copyFileSync(path.join(root, "scripts", "rick-permanent-watchdog.ps1"), path.join(dir, "rick-permanent-watchdog.ps1"));
  for (const name of ["rick-ntfy-watch.mjs", "ntfy-push.mjs", "rick-phone-alert-watch.mjs", "rick-morning-summary-watch.mjs", "rick-phone-alerts.mjs"]) {
    fs.copyFileSync(path.join(root, "scripts", name), path.join(dir, name));
  }
  const runWrapper = () => {
    const r = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", toWin(path.join(dir, "rick-permanent-watchdog.ps1")), "-AlertStepsOnly"], {
      encoding: "utf8",
      timeout: 90_000,
      // Linux path + "/p": WSL translates it to the Windows path for the Windows node (passing a Windows path made it a relative folder in the repo).
      env: { ...process.env, HERMES_HOME: dir, WSLENV: "HERMES_HOME/p" } as NodeJS.ProcessEnv,
    });
    return { code: r.status, out: `${r.stdout}\n${r.stderr}` };
  };
  const broken = runWrapper();
  assert.match(broken.out, /ERR_MODULE_NOT_FOUND/);
  assert.match(broken.out, /NTFY_WATCH=FAIL exit=/);
  assert.match(broken.out, /WATCHDOG_ONCE=FAIL exit=/);
  assert.notEqual(broken.code, 0);
  assert.doesNotMatch(broken.out, /WATCHDOG_ALERT_STEPS=PASS/);
  fs.copyFileSync(path.join(root, "scripts", "rick-app-alerts.mjs"), path.join(dir, "rick-app-alerts.mjs"));
  const fixed = runWrapper();
  assert.doesNotMatch(fixed.out, /FAIL/);
  assert.match(fixed.out, /WATCHDOG_ALERT_STEPS=PASS/);
  assert.equal(fixed.code, 0);
});

test("a hung alert step is stopped at its limit and reported as FAIL, not left to freeze the schedule (Windows PowerShell 5.1)", { skip: spawnSync("powershell.exe", ["-NoProfile", "-Command", "node --version"], { encoding: "utf8" }).status !== 0 }, () => {
  const winTmp = process.env.RICK_SMOKE_WIN_TMP || "/mnt/c/Users/falle/AppData/Local/Temp";
  const dir = fs.mkdtempSync(path.join(winTmp, "wd-hang-"));
  const toWin = (p: string) => spawnSync("wslpath", ["-w", p], { encoding: "utf8" }).stdout.trim();
  fs.copyFileSync(path.join(root, "scripts", "rick-permanent-watchdog.ps1"), path.join(dir, "rick-permanent-watchdog.ps1"));
  // a watcher that never returns, with a child that keeps running
  fs.writeFileSync(path.join(dir, "rick-ntfy-watch.mjs"), "setInterval(() => {}, 1000);\n");
  const started = Date.now();
  const r = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", toWin(path.join(dir, "rick-permanent-watchdog.ps1")), "-AlertStepsOnly"], {
    encoding: "utf8",
    timeout: 90_000,
    env: { ...process.env, RICK_ALERT_STEP_TIMEOUT_SEC: "4", WSLENV: "RICK_ALERT_STEP_TIMEOUT_SEC" } as NodeJS.ProcessEnv,
  });
  const out = `${r.stdout}\n${r.stderr}`;
  assert.match(out, /STEP_TIMEOUT=rick-ntfy-watch\.mjs after 4s/);
  assert.match(out, /NTFY_WATCH=FAIL exit=124/);
  assert.match(out, /WATCHDOG_ONCE=FAIL exit=124/);
  assert.notEqual(r.status, 0);
  assert.ok(Date.now() - started < 60_000, `took ${Date.now() - started}ms`);
});
