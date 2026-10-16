import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";

const root = process.cwd();
const hasPowerShell = spawnSync("powershell.exe", ["-NoProfile", "-Command", "1"], { encoding: "utf8" }).status === 0;
const WIN_TMP = process.env.RICK_SMOKE_WIN_TMP || "/mnt/c/Users/falle/AppData/Local/Temp";
const made: string[] = [];
after(() => {
  for (const d of made) fs.rmSync(d, { recursive: true, force: true });
});
const tmp = (prefix: string) => {
  const d = fs.mkdtempSync(path.join(WIN_TMP, prefix));
  made.push(d);
  return d;
};
const toWin = (p: string) => spawnSync("wslpath", ["-w", p], { encoding: "utf8" }).stdout.trim();
const ps = (args: string[], env: Record<string, string> = {}, timeout = 120_000) => {
  const names = Object.keys(env).join(":");
  return spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", ...args], {
    encoding: "utf8",
    timeout,
    env: { ...process.env, ...env, WSLENV: names },
  });
};

function runSync(home: string, env: Record<string, string> = {}) {
  const r = ps(["-File", toWin(path.join(root, "scripts", "rick-post-approve-auto-sync.ps1")), "-LockSelfTest", "-HermesHome", toWin(home), "-ExpectedCommit", "a".repeat(40), "-PrNumber", "999"], env);
  return { code: r.status, out: `${r.stdout}\n${r.stderr}` };
}

test("the post-land sync removes its own lock when it ends, so the doctor has nothing to 'clear' (Windows PowerShell 5.1)", { skip: !hasPowerShell }, () => {
  const home = tmp("lock-home-");
  const r = runSync(home);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /POST_LAND_LOCK_HELD pid=\d+/);
  assert.equal(fs.existsSync(path.join(home, "rick-post-approve-auto-sync", "RUNNING.json")), false, "RUNNING.json must be gone after the run");
});

test("a newer run's lock is left alone when an older run ends (Windows PowerShell 5.1)", { skip: !hasPowerShell }, () => {
  const home = tmp("lock-home-");
  const r = runSync(home, { RICK_POST_LAND_LOCK_SELFTEST_TAKEOVER: "1" });
  assert.equal(r.code, 0, r.out);
  const lock = path.join(home, "rick-post-approve-auto-sync", "RUNNING.json");
  assert.equal(fs.existsSync(lock), true, "the newer run's lock must stay");
  assert.equal(JSON.parse(fs.readFileSync(lock, "utf8")).commit, "newer");
});

test("the drain removes the lock of a sync it had to kill, and leaves a lock that is not that sync's (Windows PowerShell 5.1)", { skip: !hasPowerShell }, () => {
  // The drain looks for the sync tool on the Desktop runtime first. Point that at an empty folder so the real
  // installer can never run from this test, and prove the pointer arrived before running anything.
  const empty = tmp("lock-desktop-");
  const probe = ps(["-Command", "Write-Output ('RT=' + $env:RICK_WINDOWS_RUNTIME)"], { RICK_WINDOWS_RUNTIME: toWin(empty) });
  assert.match(probe.stdout, new RegExp(`RT=${toWin(empty).replace(/\\/g, "\\\\")}`), "RICK_WINDOWS_RUNTIME did not reach PowerShell; refusing to run the drain");
  const scenario = (fakeBody: string) => {
    const dir = tmp("lock-drain-");
    fs.copyFileSync(path.join(root, "scripts", "rick-post-land-drain.ps1"), path.join(dir, "rick-post-land-drain.ps1"));
    fs.writeFileSync(path.join(dir, "rick-post-approve-auto-sync.ps1"), fakeBody);
    const home = path.join(dir, "hermes");
    const q = path.join(home, "rick-post-approve-auto-sync");
    fs.mkdirSync(q, { recursive: true });
    const row = { request_id: "paas_test", status: "QUEUED", pr_number: 1, merge_commit: "b".repeat(40), gate_id: "dhg_00000000000000aa" };
    fs.writeFileSync(path.join(q, "LATEST_QUEUED.json"), JSON.stringify(row));
    fs.writeFileSync(path.join(q, "paas_test.json"), JSON.stringify(row));
    const r = ps(["-File", toWin(path.join(dir, "rick-post-land-drain.ps1")), "-HermesHome", toWin(home), "-LimitSeconds", "8"], { RICK_WINDOWS_RUNTIME: toWin(empty) });
    return { q, out: `${r.stdout}\n${r.stderr}`, lock: path.join(q, "RUNNING.json"), wroteLock: fs.existsSync(path.join(q, "WROTE_LOCK")) };
  };
  // a "sync" that writes its lock and then hangs until the drain kills it
  const hang = scenario(`param([string]$ExpectedCommit="",[string]$GateId="",[string]$PrNumber="")\n$d = Split-Path -Parent $PSCommandPath\n$q = Join-Path $d "hermes\\rick-post-approve-auto-sync"\n[System.IO.File]::WriteAllText((Join-Path $q "RUNNING.json"), ('{"pid":' + $PID + ',"commit":"x"}'))\n[System.IO.File]::WriteAllText((Join-Path $q "WROTE_LOCK"), "1")\nStart-Sleep -Seconds 120\n`);
  assert.match(hang.out, /POST_LAND_DRAIN=TIMEOUT/);
  // Non-vacuous: the fake sync really wrote its lock before the drain killed it, so "gone" means the drain removed it.
  assert.equal(hang.wroteLock, true, "the fake sync never wrote its lock (the test would pass for the wrong reason)");
  assert.equal(fs.existsSync(hang.lock), false, "a killed sync's lock must be removed by the drain");
  // a "sync" whose lock belongs to some other process: not ours to remove
  const other = scenario(`param([string]$ExpectedCommit="",[string]$GateId="",[string]$PrNumber="")\n$d = Split-Path -Parent $PSCommandPath\n$q = Join-Path $d "hermes\\rick-post-approve-auto-sync"\n[System.IO.File]::WriteAllText((Join-Path $q "RUNNING.json"), '{"pid":4,"commit":"newer"}')\n[System.IO.File]::WriteAllText((Join-Path $q "WROTE_LOCK"), "1")\nStart-Sleep -Seconds 120\n`);
  assert.match(other.out, /POST_LAND_DRAIN=TIMEOUT/);
  assert.equal(other.wroteLock, true, "the fake sync never wrote its lock");
  assert.equal(fs.existsSync(other.lock), true, "a lock owned by another process must stay");
});

test("the whole run sits inside try/finally that releases the lock (source check)", () => {
  const text = fs.readFileSync(path.join(root, "scripts", "rick-post-approve-auto-sync.ps1"), "utf8");
  const claim = text.lastIndexOf("\nClaim-RickPostLandRun");
  const tryAt = text.indexOf("\ntry {", claim);
  const fin = text.lastIndexOf("} finally {");
  assert.ok(claim > 0 && tryAt > claim && tryAt - claim < 40, "try opens right after the claim");
  assert.match(text.slice(fin), /finally \{\s*Remove-RickPostLandLockIfMine\s*\}\s*$/);
  const drain = fs.readFileSync(path.join(root, "scripts", "rick-post-land-drain.ps1"), "utf8");
  assert.match(drain, /\[int\]\$lockObj\.pid -eq \[int\]\$p\.Id/);
});
