import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, symlinkSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const git = (cwd: string, args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", timeout: 60_000, maxBuffer: 16 * 1024 * 1024 }).trim();

export type Checkout = { dir: string; head: string; cleanUp: () => void; isUntouched: () => { ok: true } | { ok: false; detail: string } };

/**
 * A throwaway checkout of the PR at its exact head. After the inspector runs, `isUntouched` proves it changed nothing:
 * HEAD is where it was, and no tracked file differs. (New untracked files are build output and test scratch, not edits.)
 */
export function makeCheckout(repoDir: string, headSha: string, opts: { nodeModulesFrom?: string } = {}): Checkout {
  const dir = path.join(mkdtempSync(path.join(tmpdir(), "rick-inspector-")), "work");
  git(repoDir, ["worktree", "add", "--detach", dir, headSha]);
  const nm = opts.nodeModulesFrom ?? path.join(repoDir, "node_modules");
  if (existsSync(nm) && !existsSync(path.join(dir, "node_modules"))) {
    try {
      symlinkSync(nm, path.join(dir, "node_modules"));
    } catch {
      /* tests that need node_modules will say so */
    }
  }
  return {
    dir,
    head: git(dir, ["rev-parse", "HEAD"]),
    cleanUp: () => {
      try {
        git(repoDir, ["worktree", "remove", "--force", dir]);
      } catch {
        /* already gone */
      }
      try {
        rmSync(path.dirname(dir), { recursive: true, force: true });
      } catch {
        /* best effort */
      }
    },
    isUntouched: () => {
      try {
        const head = git(dir, ["rev-parse", "HEAD"]);
        if (head !== headSha && !headSha.startsWith(head.slice(0, 7))) return { ok: false, detail: `HEAD moved from ${headSha.slice(0, 8)} to ${head.slice(0, 8)}` };
        const changed = git(dir, ["status", "--porcelain", "--untracked-files=no"]);
        if (changed) return { ok: false, detail: `tracked files were changed: ${changed.split("\n").slice(0, 3).join("; ")}` };
        return { ok: true };
      } catch (e) {
        return { ok: false, detail: `could not verify the checkout: ${(e as Error).message.slice(0, 120)}` };
      }
    },
  };
}
