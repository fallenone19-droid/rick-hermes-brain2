/**
 * Home "Launch next task". Starts one loop pass now, the same pass the
 * 5-minute schedule runs (rick-watchdog-once.sh). The doctor in that pass
 * launches the next READY task when the worker slot is free.
 * Refused while the kill switch is on or another pass holds the watchdog lock
 * (the lock is taken by the pass script itself; this file has no lock check of its own).
 */
import { spawn } from "node:child_process";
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

/** Exit code the pass script uses, when asked, to say "another pass holds the lock". */
export const BUSY_EXIT = 75;
const BUSY_WAIT_MS = 3000;

/**
 * Starts the real pass. The pass takes the one watchdog lock itself, so there is no
 * second check here: if it cannot get the lock it exits BUSY_EXIT right away.
 * Resolves { started } once it is running past the lock, or { busy } if it was refused.
 */
function defaultStart(script, logFile, env) {
  return new Promise((resolve) => {
    const out = openSync(logFile, "a");
    const child = spawn("bash", [script], {
      detached: true,
      stdio: ["ignore", out, out],
      env: { ...env, RICK_WATCHDOG_BUSY_EXIT: String(BUSY_EXIT) },
    });
    let settled = false;
    const done = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => {
      child.unref();
      done({ started: Boolean(child.pid) });
    }, BUSY_WAIT_MS);
    child.on("error", () => done({ started: false }));
    child.on("exit", (code) => done(code === BUSY_EXIT ? { busy: true } : { started: code === 0 }));
  });
}

export async function launchNextTask(opts = {}) {
  const env = opts.env || process.env;
  if (readKillSwitch(env)) return { ok: false, note: "Rick is paused. Resume him first." };
  const script = launchScriptPath(env);
  if (!existsSync(script)) return { ok: false, note: "The loop pass script is missing on this PC." };
  const logDir = path.join(hermesHome(env), "rick-loop-doctor");
  mkdirSync(logDir, { recursive: true });
  const start = opts.start || defaultStart;
  const result = await start(script, path.join(logDir, "cc-launch.log"), env);
  const r = typeof result === "object" && result !== null ? result : { started: Boolean(result) };
  if (r.busy) return { ok: false, note: "A loop pass is already running. It launches the next task if the slot is free." };
  return r.started
    ? { ok: true, note: "Loop pass started. It launches the next ready task if no worker is running." }
    : { ok: false, note: "The loop pass did not start." };
}
