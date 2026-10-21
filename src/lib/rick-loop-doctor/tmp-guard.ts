/**
 * /tmp is a small RAM disk here. Tests used to leave thousands of folders in it until it hit 100% and the
 * loop lost its tool output. Two defences:
 *  1. Test runs go through scripts/with-test-tmp.mjs, which gives them one private folder and deletes it at the end.
 *  2. The doctor warns Michael when /tmp passes 80%, and removes only folders left by a test run that was killed
 *     (named rick-test-run-*, older than six hours, owned by this user). It touches nothing else in /tmp, and
 *     never /tmp/rick-loop-scheduled, which the doctor itself runs from.
 *  3. Smoke scripts and tests started without the wrapper still leave mkdtemp folders (name from the list below,
 *     then a dash and exactly six random characters). The same six-hour sweep removes those too, and only those.
 */
import fs from "node:fs";
import path from "node:path";

export const TEST_RUN_PREFIX = "rick-test-run-";
/** mkdtemp prefixes the repo's own tests and smoke scripts use. Exact list on purpose: no wildcard ever matches a real working folder. */
export const LEAKED_TEST_PREFIXES = [
  "abp-smoke", "abp-test", "alerts-home", "cc-health-ops", "cc-test", "ieg-smoke", "inbox-ledger", "kpp-smoke", "kpp-test",
  "launch-fb", "ledger", "mfb", "plain-gate", "rick-app-reports", "rick-cc-deploy", "rick-cc-fail", "rick-cc-invalid", "rick-cc-noop",
  "rick-cursor-loop", "rick-desk-log", "rick-merge-queue-merge", "rick-pack-fail", "rick-upd-int", "rick-upd-nov", "rick-upd-pres",
  "rick-upd-rb", "rick-upd-sha", "rick-upd-vf", "rick-wsl-stage", "sup-home", "wd-to", "wd-tree",
];
/**
 * The Inspector checks pull requests out into /tmp/rick-inspector-XXXXXX (about 80 MB each) and removes them when it finishes. An inspection that is
 * killed leaves its folder behind, and /tmp reached 100% on 2026-10-17 (a 7.8 GB RAM disk, 40 leaked checkouts), which stopped gates and tests.
 * `rick-inspector-openai` (the OpenAI Inspector's scratch copy, which a killed run left behind on 2026-10-18) is on the list too.
 * An inspection never runs longer than 40 minutes, so these go after 90 minutes, not six hours.
 */
export const INSPECTOR_PREFIXES = ["rick-inspector", "rick-inspector-claude", "rick-inspector-sandbox", "rick-inspector-openai"];
export const STALE_INSPECTOR_MS = 90 * 60 * 1000;
const INSPECTOR_NAME = new RegExp(`^(?:${INSPECTOR_PREFIXES.join("|")})-[A-Za-z0-9]{6}$`);
const LEAKED_NAME = new RegExp(`^(?:${LEAKED_TEST_PREFIXES.join("|")})-[A-Za-z0-9]{6}$`);

export const TMP_WARN_PERCENT = 80;
export const TMP_WARN_EVERY_MS = 6 * 60 * 60 * 1000;
export const STALE_TEST_RUN_MS = 6 * 60 * 60 * 1000;
/** A test-run folder whose wrapper process is gone (killed) is garbage after ten minutes, not six hours. */
export const STALE_DEAD_RUN_MS = 10 * 60 * 1000;
/** A run whose wrapper is alive is in progress; the suite is cut off after 45 minutes, so one older than three hours is stuck and may go. */
export const LIVE_RUN_MAX_MS = 3 * 60 * 60 * 1000;
/** tsx keeps a compiled-file cache in /tmp/tsx-<uid>; every doctor pass runs from a new folder, so old entries are never used again. */
export const TSX_CACHE_MAX_AGE_MS = 2 * 60 * 60 * 1000;

/** The wrapper's pid written by scripts/with-test-tmp.mjs, or null when there is no owner file. */
export function testRunOwner(dir: string): { pid: number; alive: boolean } | null {
  try {
    const pid = Number(JSON.parse(fs.readFileSync(path.join(dir, ".owner.json"), "utf8")).pid);
    if (!Number.isInteger(pid) || pid <= 0) return null;
    try {
      process.kill(pid, 0);
      return { pid, alive: true };
    } catch (e) {
      return { pid, alive: (e as NodeJS.ErrnoException)?.code === "EPERM" };
    }
  } catch {
    return null;
  }
}

/** When the wrapper says the run began (.owner.json "at"), else the fallback (the folder's own time). */
function ownerStartedMs(dir: string, fallback: number): number {
  try {
    const at = Date.parse(String(JSON.parse(fs.readFileSync(path.join(dir, ".owner.json"), "utf8")).at));
    return Number.isFinite(at) ? at : fallback;
  } catch {
    return fallback;
  }
}

/** Test-run folders whose wrapper is alive and not stuck: work in progress, counted separately by the leak watch and never swept. */
export function liveTestRuns(dir: string, now: Date): string[] {
  const out: string[] = [];
  let names: string[] = [];
  try { names = fs.readdirSync(dir); } catch { return out; }
  for (const name of names) {
    if (!name.startsWith(TEST_RUN_PREFIX)) continue;
    const full = path.join(dir, name);
    try {
      const st = fs.lstatSync(full);
      if (!st.isDirectory() || st.isSymbolicLink()) continue;
      const owner = testRunOwner(full);
      if (owner?.alive && now.getTime() - ownerStartedMs(full, st.mtimeMs) < LIVE_RUN_MAX_MS) out.push(full);
    } catch {
      /* gone already */
    }
  }
  return out;
}

/** Removes compiled-file cache entries older than `maxAgeMs` from <dir>/tsx-<uid> and returns how many files and bytes went. Never throws, never touches anything else. */
export function trimTsxCache(dir: string, now: Date, uid: number | null = typeof process.getuid === "function" ? process.getuid() : null, maxAgeMs = TSX_CACHE_MAX_AGE_MS): { files: number; bytes: number } {
  const res = { files: 0, bytes: 0 };
  if (uid == null) return res;
  const cache = path.join(dir, `tsx-${uid}`);
  let names: string[] = [];
  try { names = fs.readdirSync(cache); } catch { return res; }
  for (const name of names) {
    const f = path.join(cache, name);
    try {
      const st = fs.lstatSync(f);
      if (!st.isFile() || now.getTime() - st.mtimeMs < maxAgeMs) continue;
      fs.rmSync(f, { force: true });
      res.files++;
      res.bytes += st.size;
    } catch {
      /* in use or gone */
    }
  }
  return res;
}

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

/** Test folders a killed or unwrapped test run left behind. Only our own names, only old, only ours. */
export function findStaleTestRuns(dir: string, now: Date, uid: number | null = typeof process.getuid === "function" ? process.getuid() : null): string[] {
  const out: string[] = [];
  let names: string[] = [];
  try {
    names = fs.readdirSync(dir);
  } catch {
    return out;
  }
  for (const name of names) {
    const inspector = INSPECTOR_NAME.test(name);
    if (!inspector && !name.startsWith(TEST_RUN_PREFIX) && !LEAKED_NAME.test(name)) continue;
    const full = path.join(dir, name);
    try {
      const st = fs.lstatSync(full);
      if (!st.isDirectory() || st.isSymbolicLink()) continue;
      if (uid != null && st.uid !== uid) continue;
      if (!inspector && name.startsWith(TEST_RUN_PREFIX)) {
        const owner = testRunOwner(full);
        // A run in progress is never garbage (until it is stuck); one whose wrapper is gone is garbage after ten minutes.
        // The same clock as liveTestRuns: when the owner says the run began (the folder's own time if it does not say).
        if (owner?.alive) { if (now.getTime() - ownerStartedMs(full, st.mtimeMs) >= LIVE_RUN_MAX_MS) out.push(full); continue; }
        if (owner && !owner.alive && now.getTime() - st.mtimeMs >= STALE_DEAD_RUN_MS) { out.push(full); continue; }
      }
      if (now.getTime() - st.mtimeMs < (inspector ? STALE_INSPECTOR_MS : STALE_TEST_RUN_MS)) continue;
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
