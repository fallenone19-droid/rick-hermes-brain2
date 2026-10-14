/**
 * Background snapshot of the slow Home sources. A page render must never wait on file reads on the Windows drive, the PC
 * memory reading or any other Windows call, so the server reads them in a worker thread (lib/home-snapshot-worker.js)
 * every few seconds and pages only read the last result from memory. No result yet (just after a start) shows as empty,
 * which the pages print as "—". A reading that takes longer than WORKER_TIMEOUT_MS is abandoned and the worker restarted.
 */
import { Worker } from "node:worker_threads";

export const REFRESH_MS = 10_000;
export const WORKER_TIMEOUT_MS = 20_000;

let enabled = false;
let worker = null;
let inFlightSince = 0;
let lastStartedAt = 0;
let value = null;
let valueAt = 0;
let lastError = null;
let workerEnv = process.env;

export function heavySnapshotEnabled() {
  return enabled;
}

function startWorker() {
  worker = new Worker(new URL("./home-snapshot-worker.js", import.meta.url));
  worker.on("message", (msg) => {
    inFlightSince = 0;
    if (msg && msg.ok) {
      value = msg.value;
      valueAt = Date.now();
      lastError = null;
    } else {
      lastError = String((msg && msg.error) || "unknown").slice(0, 120);
    }
  });
  worker.on("error", (err) => {
    inFlightSince = 0;
    lastError = String(err && err.message).slice(0, 120);
    worker = null;
  });
  worker.on("exit", () => {
    inFlightSince = 0;
    worker = null;
  });
  worker.unref();
}

function request() {
  const now = Date.now();
  if (inFlightSince && now - inFlightSince > WORKER_TIMEOUT_MS) {
    lastError = `reading took longer than ${WORKER_TIMEOUT_MS / 1000}s; restarted`;
    try {
      worker?.terminate();
    } catch {
      /* already gone */
    }
    worker = null;
    inFlightSince = 0;
  }
  if (inFlightSince) return;
  if (!worker) startWorker();
  inFlightSince = now;
  lastStartedAt = now;
  worker.postMessage({ env: { ...workerEnv } }); // process.env itself cannot be cloned
}

/** Called once by the server at start. Starts the first reading right away and keeps refreshing on its own. */
export function enableHeavySnapshot(env = process.env) {
  enabled = true;
  workerEnv = env;
  request();
  const timer = setInterval(request, REFRESH_MS);
  timer.unref();
}

/** The last snapshot, instantly. Empty sources until the first one arrives. */
export function readHeavySnapshot(env = process.env) {
  workerEnv = env;
  if (!inFlightSince && Date.now() - lastStartedAt > REFRESH_MS) request();
  const v = value;
  return v ? { ...v } : { ...EMPTY };
}

export function heavySnapshotStatus() {
  return { enabled, hasValue: Boolean(value), ageMs: value ? Date.now() - valueAt : null, error: lastError };
}

/** Kept here (not imported from home-data.js) so this file has no import cycle; home-data.js keeps the same shape. */
const EMPTY = {
  tasks: [],
  jobs: [],
  gates: [],
  worker: { active: null, queued: [] },
  heartbeat: null,
  passes: [],
  doctorLog: [],
  statusEvents: [],
  sentinel: null,
};
