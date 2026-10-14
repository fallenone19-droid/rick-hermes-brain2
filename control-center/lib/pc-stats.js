/**
 * PC memory for the Command Center. The server runs in WSL, so the PC's own
 * memory comes from Windows (one CIM query, cached, never blocks a page).
 * No GPU probe exists; GPU stays null and shows as "—".
 * RICK_CC_PC_PROBE=0 turns the Windows query off (tests).
 * Nothing here runs on a page render: the render only reads the last answer from memory. Every Windows call has a
 * short time limit (PROBE_TIMEOUT_MS per socket, PROBE_TOTAL_MS overall); after that the page shows "—".
 */
import { execFile } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import { access } from "node:fs/promises";

const REFRESH_MS = 60_000;
const HISTORY = 30;
const PROBE_TIMEOUT_MS = 2000;
const PROBE_TOTAL_MS = 6000;
const POWERSHELL = "/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe";
const QUERY =
  '$o=Get-CimInstance Win32_OperatingSystem; "$($o.TotalVisibleMemorySize) $($o.FreePhysicalMemory)"';

let last = null;
let lastError = null;
let lastOkAt = 0;
let lastStartedAt = 0;
let running = false;
const samples = [];

/** "33478736 14123040" (KB) → { totalGb, usedGb, usedPct } or null. */
export function parseWindowsMemory(stdout) {
  const m = String(stdout || "").trim().match(/^(\d+)\s+(\d+)$/);
  if (!m) return null;
  const totalKb = Number(m[1]);
  const freeKb = Number(m[2]);
  if (!totalKb || freeKb > totalKb) return null;
  const usedKb = totalKb - freeKb;
  return {
    totalGb: Math.round((totalKb / 1048576) * 10) / 10,
    usedGb: Math.round((usedKb / 1048576) * 10) / 10,
    usedPct: Math.round((usedKb / totalKb) * 100),
  };
}

function probeEnabled(env) {
  return env.RICK_CC_PC_PROBE !== "0";
}

/**
 * Windows programs are started through a WSL "interop" socket that belongs to the terminal session the server was
 * started from. When that terminal closes (or the server is restarted by hand from one), the server keeps a dead
 * socket path and every memory reading fails. Try the server's own socket first, then any other live one.
 */
export function interopSockets(env, dir = "/run/WSL") {
  const own = env.WSL_INTEROP ? [env.WSL_INTEROP] : [];
  let others = [];
  try {
    others = readdirSync(dir)
      .filter((n) => /_interop$/.test(n))
      .map((n) => `${dir}/${n}`)
      .map((p) => ({ p, t: statSync(p).mtimeMs }))
      .sort((a, b) => b.t - a.t)
      .map((x) => x.p);
  } catch {
    others = [];
  }
  return [...new Set([...own.filter((p) => existsSync(p)), ...others])].slice(0, 4);
}

function tryProbe(env, sockets, i, done) {
  const child = execFile(
    POWERSHELL,
    ["-NoProfile", "-NonInteractive", "-Command", QUERY],
    { timeout: PROBE_TIMEOUT_MS, killSignal: "SIGKILL", windowsHide: true, env: { ...process.env, ...(sockets[i] ? { WSL_INTEROP: sockets[i] } : {}) } },
    (err, stdout) => {
      const mem = err ? null : parseWindowsMemory(stdout);
      if (mem) return done(mem, null);
      const reason = err ? String(err.code || err.message || "failed").slice(0, 80) : "unreadable answer";
      if (i + 1 < sockets.length) return tryProbe(env, sockets, i + 1, done);
      return done(null, reason);
    },
  );
  child.unref?.();
}

function refresh(env) {
  if (running || !probeEnabled(env)) return;
  running = true;
  lastStartedAt = Date.now();
  let finished = false;
  const finish = (mem, reason) => {
    if (finished) return;
    finished = true;
    clearTimeout(deadline);
    running = false;
    if (!mem) {
      lastError = reason;
      return;
    }
    lastError = null;
    lastOkAt = Date.now();
    last = { ...mem, at: new Date().toISOString() };
    samples.push(mem.usedPct);
    if (samples.length > HISTORY) samples.shift();
  };
  // Hard stop for the whole reading, whatever the Windows side does.
  const deadline = setTimeout(() => finish(null, "timed out"), PROBE_TOTAL_MS);
  deadline.unref?.();
  // The existence check is async too: a stalled Windows drive must not block the server.
  access(POWERSHELL).then(
    () => {
      const sockets = interopSockets(env);
      tryProbe(env, sockets.length ? sockets : [null], 0, finish);
    },
    () => finish(null, "powershell not found"),
  );
}

/** Start the first reading when the server starts, so the first page already has one. */
export function warmPcStats(env = process.env) {
  refresh(env);
}

/** Last known PC stats. Starts a refresh in the background when due. */
export function readPcStats(env = process.env) {
  if (Date.now() - lastStartedAt > REFRESH_MS) refresh(env);
  // A reading older than 10 minutes is not shown as current: an old number is worse than "—".
  const fresh = last && Date.now() - lastOkAt < 10 * 60_000 ? last : null;
  return {
    memory: fresh,
    memoryHistory: samples.slice(),
    gpu: null,
    error: fresh ? null : lastError,
  };
}
