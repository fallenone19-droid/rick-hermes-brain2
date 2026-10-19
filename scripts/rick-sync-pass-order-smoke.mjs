// Sync must reach SYNC_RESULT=PASS without admin, stamp the installed commit only after PASS,
// and run each post-sync test only from a place where it exists. Static checks; no Windows calls.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const sync = readFileSync("scripts/sync-hermes.ps1", "utf8");
const boot = readFileSync("scripts/rick-canonical-sync.ps1", "utf8");
const survive = readFileSync("scripts/rick-survive-reboots.ps1", "utf8");
const watchdog = readFileSync("scripts/rick-permanent-watchdog.ps1", "utf8");
const heal = readFileSync("scripts/rick-discord-self-heal.ps1", "utf8");

// RICK_INSTALLED_COMMIT.txt: one write, after POST_SYNC_SMOKE=PASS and before SYNC_RESULT = PASS.
const stamps = [...sync.matchAll(/Set-Content[^\n]*RICK_INSTALLED_COMMIT\.txt/g)];
assert.equal(stamps.length, 1, "sync writes RICK_INSTALLED_COMMIT.txt once");
const stampAt = stamps[0].index;
const smokePassAt = sync.indexOf('Write-Host "    POST_SYNC_SMOKE=PASS"');
const passAt = sync.indexOf('Write-Host "SYNC_RESULT = PASS"');
assert.ok(smokePassAt > 0 && stampAt > smokePassAt && passAt > stampAt, "stamp only after every check passed");
assert.doesNotMatch(heal, /Set-Content[^\n]*RICK_INSTALLED_COMMIT/, "self-heal never stamps the installed commit");

// Every post-sync test exists where it runs from.
assert.ok(boot.includes('"control-center/test/app-api-contract.test.js"'), "staging export ships the contract test");
assert.ok(existsSync("control-center/test/app-api-contract.test.js"));
const presentAt = sync.indexOf("Assert-RickPostSyncTestPresent -LiteralPath $contractFile");
const runAt = sync.indexOf("node --test test/app-api-contract.test.js");
assert.ok(presentAt > 0 && runAt > presentAt, "contract test existence is checked before it runs");
assert.match(sync, /POST_SYNC_TEST_MISSING=\$REPO\/scripts\/rick-loop-doctor\.mts/);

// Survive-reboots: an already-current at-logon task is kept (no admin-only schtasks /Create).
const checkAt = survive.indexOf("$surviveState = Test-RickSurviveTaskCurrent -CmdPath $cmdPath");
const createAt = survive.indexOf("schtasks.exe /Create /TN $TaskName");
assert.ok(checkAt > 0 && createAt > checkAt, "existing task check runs before schtasks /Create");
assert.match(survive, /SCHTASKS_CREATE_SKIPPED=TASK_ALREADY_CURRENT/);
assert.match(survive, /NOTE=RUN_Install-RickHiddenTasks/, "a legacy wscript task is kept with a note, not re-created");
assert.equal(survive, readFileSync("control-center/lib/rick-survive-reboots.ps1", "utf8"));

// Watchdog: removing the absent RickLoopDoctor task must not fail the install (PS 5.1 stderr under Stop).
const removeAt = watchdog.indexOf("schtasks.exe /Delete /TN RickLoopDoctor");
const guardAt = watchdog.lastIndexOf('$ErrorActionPreference = "Continue"', removeAt);
assert.ok(guardAt > 0 && removeAt > guardAt, "RickLoopDoctor removal runs under Continue");
assert.match(watchdog, /RICK_LOOP_DOCTOR_TASK=ABSENT/);

console.log("RICK_SYNC_PASS_ORDER_SMOKE=PASS");
