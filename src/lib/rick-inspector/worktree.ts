import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const git = (cwd: string, args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", timeout: 60_000, maxBuffer: 16 * 1024 * 1024 }).trim();

/**
 * Instruction files the inspector must NOT read. The repo's CLAUDE.md and AGENTS.md tell a working session to read the handoff
 * notes and do tasks; the inspector is only a judge. (Found on the first live run: it tried the start-of-session reads, was denied,
 * and wrongly reported that it could not run anything.)
 */
export const INSTRUCTION_FILES = ["CLAUDE.md", "CLAUDE.local.md", "AGENTS.md", ".claude"] as const;

export type Checkout = { dir: string; scratchDir: string; head: string; cleanUp: () => void; isUntouched: () => { ok: true } | { ok: false; detail: string } };

/**
 * A throwaway checkout of the PR at its exact head. After the inspector runs, `isUntouched` proves it changed nothing:
 * HEAD is where it was, and no tracked file differs. (New untracked files are build output and test scratch, not edits.)
 */
export function makeCheckout(repoDir: string, headSha: string, opts: { nodeModulesFrom?: string } = {}): Checkout {
  const base = mkdtempSync(path.join(tmpdir(), "rick-inspector-"));
  const dir = path.join(base, "work");
  const scratchDir = path.join(base, "scratch");
  git(repoDir, ["worktree", "add", "--detach", dir, headSha]);
  git(repoDir, ["worktree", "add", "--detach", scratchDir, headSha]);
  for (const f of INSTRUCTION_FILES) {
    rmSync(path.join(dir, f), { recursive: true, force: true });
    rmSync(path.join(scratchDir, f), { recursive: true, force: true });
  }
  // What git says right after that cleanup is the baseline: anything beyond it was changed by the inspector.
  const baseline = git(dir, ["status", "--porcelain", "--untracked-files=no"]);
  const nm = opts.nodeModulesFrom ?? path.join(repoDir, "node_modules");
  for (const d of [dir, scratchDir]) {
    if (existsSync(nm) && !existsSync(path.join(d, "node_modules"))) {
      try {
        symlinkSync(nm, path.join(d, "node_modules"));
      } catch {
        /* tests that need node_modules will say so */
      }
    }
  }
  return {
    dir,
    scratchDir,
    head: git(dir, ["rev-parse", "HEAD"]),
    cleanUp: () => {
      for (const d of [dir, scratchDir]) {
        try {
          git(repoDir, ["worktree", "remove", "--force", d]);
        } catch {
          /* already gone */
        }
      }
      try {
        rmSync(base, { recursive: true, force: true });
      } catch {
        /* best effort */
      }
    },
    isUntouched: () => {
      try {
        const head = git(dir, ["rev-parse", "HEAD"]);
        if (head !== headSha && !headSha.startsWith(head.slice(0, 7))) return { ok: false, detail: `HEAD moved from ${headSha.slice(0, 8)} to ${head.slice(0, 8)}` };
        const now = git(dir, ["status", "--porcelain", "--untracked-files=no"]);
        if (now !== baseline) {
          const before = new Set(baseline.split("\n"));
          const changed = now.split("\n").filter((l) => !before.has(l));
          return { ok: false, detail: `tracked files were changed: ${(changed.length ? changed : now.split("\n")).slice(0, 3).join("; ")}` };
        }
        return { ok: true };
      } catch (e) {
        return { ok: false, detail: `could not verify the checkout: ${(e as Error).message.slice(0, 120)}` };
      }
    },
  };
}
