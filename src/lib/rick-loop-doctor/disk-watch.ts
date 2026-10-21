/**
 * Temp-space measurement, attribution and an early stop (Reliability plan Fix 3). /tmp is a 7.8 GB RAM disk; on 2026-10-17 it reached
 * 100% and every gate and test stopped, although cleanups kept running. Cleanups alone cannot tell us WHAT is filling it, so:
 *  - every 15 minutes the doctor samples used bytes, the biggest top-level folders (du -x -d 2) and the bytes held by deleted-but-open files
 *    (lsof +L1), and how many bytes the cleanups freed since the last sample, into rick-loop-doctor/tmp-usage.jsonl (kept 7 days);
 *  - when writes stay ahead of cleanups for two intervals in a row, it says "temp is leaking" and names the folder that grew most;
 *  - at 90% no new worker starts (tools die at 100%); finished artifacts, the ledger and the gate files are never touched.
 * The 80% warning stays in tmp-guard.ts.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export const SAMPLE_EVERY_MS = 15 * 60 * 1000;
export const KEEP_MS = 7 * 24 * 60 * 60 * 1000;
import { TMP_STOP_PERCENT } from "./decide";
export { TMP_STOP_PERCENT };
/** Growth below this between two samples is noise (a few log files). */
export const LEAK_MIN_BYTES = 64 * 1024 * 1024;
export const LEAK_ALERT_EVERY_MS = 6 * 60 * 60 * 1000;

export type DirSize = { dir: string; bytes: number };
export type Sample = { at: string; usedBytes: number; totalBytes: number; usedPercent: number; top: DirSize[]; deletedOpenBytes: number; freedBytes: number; /** Bytes held by test runs in progress (a suite legitimately needs about a gigabyte while it runs); they are not a leak. */ liveRunBytes?: number };

/** Pure: `du -x -d 2 -B1` lines ("bytes<TAB>path"), the biggest `limit` top-level children of `root` (the root line itself is dropped). */
export function parseDu(text: string, root = "/tmp", limit = 8): DirSize[] {
  const rows: DirSize[] = [];
  for (const line of text.split("\n")) {
    const m = /^(\d+)\s+(.+)$/.exec(line.trim());
    if (!m) continue;
    const dir = m[2];
    if (dir === root || path.dirname(dir) !== root) continue;
    rows.push({ dir, bytes: Number(m[1]) });
  }
  return rows.sort((a, b) => b.bytes - a.bytes).slice(0, limit);
}

/** Pure: total size of deleted-but-still-open files in `lsof +L1` output (they keep using space until the process exits). Counted once per file node. */
export function parseLsofDeleted(text: string): number {
  const seen = new Set<string>();
  let total = 0;
  for (const line of text.split("\n").slice(1)) {
    // Only files in the measured volume count (the Cursor server's own deleted files live under /home).
    if (!/\s\/tmp\//.test(line)) continue;
    const cols = line.trim().split(/\s+/);
    const typeIdx = cols.indexOf("REG");
    if (typeIdx < 0) continue;
    const size = Number(cols[typeIdx + 2]);
    const node = cols[typeIdx + 4];
    if (!Number.isFinite(size) || !node || seen.has(node)) continue;
    seen.add(node);
    total += size;
  }
  return total;
}

export function readSamples(file: string): Sample[] {
  try {
    return fs.readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as Sample);
  } catch {
    return [];
  }
}

export function appendSample(file: string, s: Sample, now: Date): void {
  const keep = readSamples(file).filter((x) => now.getTime() - Date.parse(x.at) < KEEP_MS);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${[...keep, s].map((x) => JSON.stringify(x)).join("\n")}\n`, "utf8");
}

export function shouldSample(samples: readonly Sample[], now: Date): boolean {
  const last = samples.at(-1);
  return !last || now.getTime() - Date.parse(last.at) >= SAMPLE_EVERY_MS;
}

/**
 * Pure: is temp leaking? Used space is already NET of every cleanup, so a leak is used bytes growing by more than the noise floor in each
 * of the last two intervals: writes stayed ahead of the cleanups. A /tmp that stays flat because cleanups keep up is not a leak, however
 * much they freed. `freedBytes` (stale test-run folders only; the Inspector and scheduled-pass sweeps are not counted) is reported in the
 * message as gross cleanup work, never used to decide. Names the top-level folder that grew most over the three samples.
 */
export function detectLeak(samples: readonly Sample[]): { leaking: boolean; culprit: string | null; growthBytes: number } {
  if (samples.length < 3) return { leaking: false, culprit: null, growthBytes: 0 };
  const [a, b, c] = samples.slice(-3);
  // A suite that is running right now holds up to a gigabyte of private temp space and gives it all back when it ends: net of runs in progress.
  const net = (x: Sample) => x.usedBytes - (x.liveRunBytes ?? 0);
  const grew = (x: Sample, y: Sample) => net(y) - net(x) > LEAK_MIN_BYTES;
  if (!(grew(a, b) && grew(b, c))) return { leaking: false, culprit: null, growthBytes: 0 };
  const before = new Map(a.top.map((d) => [d.dir, d.bytes]));
  let culprit: string | null = null;
  let best = 0;
  for (const d of c.top) {
    const growth = d.bytes - (before.get(d.dir) ?? 0);
    if (growth > best) {
      best = growth;
      culprit = d.dir;
    }
  }
  return { leaking: true, culprit, growthBytes: net(c) - net(a) };
}

/** Pure: the plain line for a leak (one alert per 6 hours). */
export function leakMessage(l: { culprit: string | null; growthBytes: number }): string {
  const mb = Math.round(l.growthBytes / 1024 / 1024);
  return `The PC's temporary space is leaking: it grew by about ${mb} MB over the last 30 minutes even after cleanups${l.culprit ? `, mostly in ${l.culprit}` : ""}. New workers stop at ${TMP_STOP_PERCENT}% full.`;
}

export function shouldAlertLeak(lastAlertedAt: string | null, now: Date): boolean {
  const last = lastAlertedAt ? Date.parse(lastAlertedAt) : NaN;
  return !Number.isFinite(last) || now.getTime() - last >= LEAK_ALERT_EVERY_MS;
}

/** Impure: one measurement. Each command has a hard time limit; a failed one is recorded as zero, never thrown. */
export function measureTmp(opts: { dir?: string; now: Date; freedBytes: number; usedPercent: number; usedBytes: number; totalBytes: number; liveRunBytes?: number }): Sample {
  const dir = opts.dir ?? "/tmp";
  let top: DirSize[] = [];
  let deletedOpenBytes = 0;
  try {
    top = parseDu(execFileSync("du", ["-x", "-d", "2", "-B1", dir], { encoding: "utf8", timeout: 25_000, stdio: ["ignore", "pipe", "ignore"], maxBuffer: 16 * 1024 * 1024 }), dir);
  } catch (e) {
    // du exits non-zero when a folder vanishes mid-walk but still prints what it saw
    const out = (e as { stdout?: string }).stdout;
    if (typeof out === "string") top = parseDu(out, dir);
  }
  try {
    deletedOpenBytes = parseLsofDeleted(execFileSync("lsof", ["+L1"], { encoding: "utf8", timeout: 15_000, stdio: ["ignore", "pipe", "ignore"], maxBuffer: 16 * 1024 * 1024 }));
  } catch (e) {
    const out = (e as { stdout?: string }).stdout;
    if (typeof out === "string") deletedOpenBytes = parseLsofDeleted(out);
  }
  return { at: opts.now.toISOString(), usedBytes: opts.usedBytes, totalBytes: opts.totalBytes, usedPercent: opts.usedPercent, top, deletedOpenBytes, freedBytes: opts.freedBytes, liveRunBytes: opts.liveRunBytes ?? 0 };
}

/** Total bytes of some folders (for "bytes freed" before a cleanup removes them). Never throws. */
export function dirsBytes(dirs: readonly string[]): number {
  let total = 0;
  for (const d of dirs) {
    try {
      const out = execFileSync("du", ["-sb", d], { encoding: "utf8", timeout: 10_000, stdio: ["ignore", "pipe", "ignore"] });
      total += Number(out.split(/\s/)[0]) || 0;
    } catch {
      /* gone already */
    }
  }
  return total;
}
