/**
 * A PASS is remembered by the PATCH it judged, not by the commit. The scheduled doctor has 150 seconds per pass and an inspection
 * takes about as long, so a pull request that passed was inspected again on every pass and the pass was killed before its gate
 * could be published (712 passed three times and was never gated, 2026-10-17). The doctor also rebases branches, which changes the
 * commit but not the patch. Same patch, passed in the last 48 hours: do not spend Claude usage on it again. Only PASS is cached; a
 * FAIL always goes back through the send-back counting.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { inspectorDir } from "./store";
import type { InspectionVerdict } from "./types";

export const PASS_CACHE_HOURS = 48;

type Entry = { patchId: string; at: string; verdict: InspectionVerdict };

/** git patch-id of what the branch adds on top of origin/main (falls back to the whole commit when there is no origin/main). */
export function patchIdOf(repoDir: string, headSha: string): string | null {
  try {
    const run = (args: string[], input?: string) => execFileSync("git", args, { cwd: repoDir, encoding: "utf8", input, timeout: 60_000, maxBuffer: 64 * 1024 * 1024, stdio: ["pipe", "pipe", "ignore"] });
    let diff: string;
    try {
      diff = run(["diff", run(["merge-base", "origin/main", headSha]).trim(), headSha]);
    } catch {
      diff = run(["diff-tree", "-p", "--root", headSha]); // no origin/main: judge the head commit itself
    }
    if (!diff.trim()) return null;
    return run(["patch-id", "--stable"], diff).split(/\s+/)[0] || null;
  } catch {
    return null;
  }
}

const file = (hermesHome: string) => path.join(inspectorDir(hermesHome), "pass-cache.json");

function read(hermesHome: string): Record<string, Entry> {
  try {
    return JSON.parse(fs.readFileSync(file(hermesHome), "utf8")) as Record<string, Entry>;
  } catch {
    return {};
  }
}

export function cachedPass(hermesHome: string, pr: number, patchId: string | null, now: Date): InspectionVerdict | null {
  if (!patchId) return null;
  const e = read(hermesHome)[String(pr)];
  if (!e || e.patchId !== patchId || e.verdict?.verdict !== "PASS") return null;
  return now.getTime() - Date.parse(e.at) < PASS_CACHE_HOURS * 3_600_000 ? e.verdict : null;
}

export function rememberPass(hermesHome: string, pr: number, patchId: string | null, verdict: InspectionVerdict, now: Date): void {
  if (!patchId || verdict.verdict !== "PASS") return;
  const all = read(hermesHome);
  all[String(pr)] = { patchId, at: now.toISOString(), verdict };
  fs.mkdirSync(path.dirname(file(hermesHome)), { recursive: true });
  fs.writeFileSync(file(hermesHome), `${JSON.stringify(all, null, 1)}\n`, "utf8");
}
