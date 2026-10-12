/**
 * PC memory for the Command Center. The server runs in WSL, so the PC's own
 * memory comes from Windows (one CIM query, cached, never blocks a page).
 * No GPU probe exists; GPU stays null and shows as "—".
 * RICK_CC_PC_PROBE=0 turns the Windows query off (tests).
 */
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";

const REFRESH_MS = 60_000;
const HISTORY = 30;
const POWERSHELL = "/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe";
const QUERY =
  '$o=Get-CimInstance Win32_OperatingSystem; "$($o.TotalVisibleMemorySize) $($o.FreePhysicalMemory)"';

let last = null;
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
  return env.RICK_CC_PC_PROBE !== "0" && existsSync(POWERSHELL);
}

function refresh(env) {
  if (running || !probeEnabled(env)) return;
  running = true;
  lastStartedAt = Date.now();
  const child = execFile(
    POWERSHELL,
    ["-NoProfile", "-NonInteractive", "-Command", QUERY],
    { timeout: 8000, windowsHide: true },
    (err, stdout) => {
      running = false;
      const mem = err ? null : parseWindowsMemory(stdout);
      if (!mem) return;
      last = { ...mem, at: new Date().toISOString() };
      samples.push(mem.usedPct);
      if (samples.length > HISTORY) samples.shift();
    },
  );
  child.unref?.();
}

/** Last known PC stats. Starts a refresh in the background when due. */
export function readPcStats(env = process.env) {
  if (Date.now() - lastStartedAt > REFRESH_MS) refresh(env);
  return {
    memory: last,
    memoryHistory: samples.slice(),
    gpu: null,
  };
}
