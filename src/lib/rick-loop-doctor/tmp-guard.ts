/**
 * /tmp is a small RAM disk here. Tests used to leave thousands of folders in it until it hit 100% and the
 * loop lost its tool output. Two defences:
 *  1. Test runs go through scripts/with-test-tmp.mjs, which gives them one private folder and deletes it at the end.
 *  2. The doctor warns Michael when /tmp passes 80%, and removes only folders left by a test run that was killed
 *     (named rick-test-run-*, older than six hours, owned by this user). It touches nothing else in /tmp, and
 *     never /tmp/rick-loop-scheduled, which the doctor itself runs from.
 */
import fs from "node:fs";
import path from "node:path";

export const TEST_RUN_PREFIX = "rick-test-run-";
export const TMP_WARN_PERCENT = 80;
export const TMP_WARN_EVERY_MS = 6 * 60 * 60 * 1000;
export const STALE_TEST_RUN_MS = 6 * 60 * 60 * 1000;

export function usedPercent(total: number, available: number): number {
  if (!(total > 0)) return 0;
  return Math.round(((total - Math.max(0, available)) / total) * 100);
}

export function tmpUsedPercent(dir = "/tmp"): number {
  const s = fs.statfsSync(dir);
  return usedPercent(Number(s.blocks) * Number(s.bsize), Number(s.bavail) * Number(s.bsize));
}

export function planTmpWarning(opts: { usedPercent: number; now: Date; lastWarnedAt: string | null }): { warn: boolean; message: string } {
  if (opts.usedPercent < TMP_WARN_PERCENT) return { warn: false, message: "" };
  const last = opts.lastWarnedAt ? Date.parse(opts.lastWarnedAt) : NaN;
  if (Number.isFinite(last) && opts.now.getTime() - last < TMP_WARN_EVERY_MS) return { warn: false, message: "" };
  return {
    warn: true,
    message: `The PC's temporary space is ${opts.usedPercent}% full. If it reaches 100% Rick's tools stop working. Rick cleans up its own old test folders; if this stays high, ask Claude Code to look.`,
  };
}

/** Test-run folders a killed test run left behind. Only our own prefix, only old, only ours. */
export function findStaleTestRuns(dir: string, now: Date, uid: number | null = typeof process.getuid === "function" ? process.getuid() : null): string[] {
  const out: string[] = [];
  let names: string[] = [];
  try {
    names = fs.readdirSync(dir);
  } catch {
    return out;
  }
  for (const name of names) {
    if (!name.startsWith(TEST_RUN_PREFIX)) continue;
    const full = path.join(dir, name);
    try {
      const st = fs.lstatSync(full);
      if (!st.isDirectory() || st.isSymbolicLink()) continue;
      if (uid != null && st.uid !== uid) continue;
      if (now.getTime() - st.mtimeMs < STALE_TEST_RUN_MS) continue;
      out.push(full);
    } catch {
      /* gone already */
    }
  }
  return out;
}

export function removeStaleTestRuns(dir: string, now: Date): string[] {
  const removed: string[] = [];
  for (const full of findStaleTestRuns(dir, now)) {
    try {
      fs.rmSync(full, { recursive: true, force: true });
      removed.push(full);
    } catch {
      /* leave it; the warning still fires */
    }
  }
  return removed;
}
