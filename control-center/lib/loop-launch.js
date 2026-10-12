/**
 * Home "Launch next task". Starts one loop pass now, the same pass the
 * 5-minute schedule runs (rick-watchdog-once.sh). The doctor in that pass
 * launches the next READY task when the worker slot is free.
 * Refused while the kill switch is on or another pass holds the lock.
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, openSync } from "node:fs";
import path from "node:path";
import { readKillSwitch } from "./kill-switch.js";
import { hermesHome } from "./home-data.js";

export function launchScriptPath(env = process.env) {
  return env.RICK_CC_LAUNCH_SCRIPT || path.join(hermesHome(env), "rick-watchdog-once.sh");
}

export function watchdogLockPath(env = process.env) {
  return env.RICK_WATCHDOG_LOCK || "/tmp/rick-watchdog.lock";
}

function lockFree(lock) {
  if (!existsSync(lock)) return true;
  const r = spawnSync("flock", ["-n", "-E", "75", lock, "true"], { timeout: 5000 });
  return r.status === 0;
}

function defaultStart(script, logFile) {
  const out = openSync(logFile, "a");
  const child = spawn("bash", [script], {
    detached: true,
    stdio: ["ignore", out, out],
  });
  child.unref();
  return Boolean(child.pid);
}

export function launchNextTask(opts = {}) {
  const env = opts.env || process.env;
  if (readKillSwitch(env)) return { ok: false, note: "Rick is paused. Resume him first." };
  const script = launchScriptPath(env);
  if (!existsSync(script)) return { ok: false, note: "The loop pass script is missing on this PC." };
  const isFree = opts.lockFree || lockFree;
  if (!isFree(watchdogLockPath(env))) {
    return { ok: false, note: "A loop pass is already running. It launches the next task if the slot is free." };
  }
  const logDir = path.join(hermesHome(env), "rick-loop-doctor");
  mkdirSync(logDir, { recursive: true });
  const start = opts.start || defaultStart;
  const started = start(script, path.join(logDir, "cc-launch.log"));
  return started
    ? { ok: true, note: "Loop pass started. It launches the next ready task if no worker is running." }
    : { ok: false, note: "The loop pass did not start." };
}
