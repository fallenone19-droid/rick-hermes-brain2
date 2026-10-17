/**
 * A gate publish builds a throwaway worktree at /tmp/rick-doctor-pr-N. If an earlier run was killed (a time limit, a restart) the
 * folder and its git record stay behind and the next `git worktree add` to the same path fails, so the pull request can never be
 * gated again ("Could not publish a gate for pull request 712: ... git worktree add ..." every pass, 2026-10-17). Clear any leftover
 * first. Only the doctor's own throwaway folders (under /tmp, named rick-doctor-pr-N) are ever removed.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export function isDoctorWorktreePath(p: string): boolean {
  return /^\/tmp\/rick-doctor-pr-\d+$/.test(path.resolve(p));
}

export function clearStaleWorktree(repoDir: string, wt: string): boolean {
  if (!isDoctorWorktreePath(wt)) throw new Error(`refusing to clear a folder that is not a doctor worktree: ${wt}`);
  let cleared = false;
  try {
    execFileSync("git", ["worktree", "remove", "--force", wt], { cwd: repoDir, stdio: "ignore", timeout: 30_000 });
    cleared = true;
  } catch {
    /* not registered, or already gone */
  }
  if (fs.existsSync(wt)) {
    fs.rmSync(wt, { recursive: true, force: true });
    cleared = true;
  }
  try {
    execFileSync("git", ["worktree", "prune"], { cwd: repoDir, stdio: "ignore", timeout: 30_000 });
  } catch {
    /* best effort */
  }
  return cleared;
}
