/**
 * A rebase replays a pull request's commits one at a time, so it stops on a conflict in a middle commit even when the
 * finished branch already contains main's changes (PR 603: its first commit conflicted although the later merge commits
 * had resolved everything). Merging main into the branch looks only at the finished result, so it succeeds there.
 *
 * This is the fallback after a rebase gives up: merge origin/main into the worktree's branch, keep both sides' npm
 * scripts, stub a handoff-only conflict the way the rebase does, and refuse anything else (a real conflict stays one).
 * The caller pushes the merge commit as a normal fast-forward push, so no force push is needed.
 */
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { loopGitEnv } from "./git-identity";
import { resolveLessonsConflict } from "./lessons-merge";
import { resolvePackageJsonConflict } from "./package-scripts-merge";

/** Every outside call has a limit (L-009): a hung git must not freeze the doctor pass. */
const GIT_LIMIT_MS = 120_000;

/** The line the doctor and the merge queue write when they give a pull request up as a conflict although a plain merge of main into it is clean (L-034). Nothing else prints it; the lesson counts it. */
export const L034_MARKER = "L034_REBASE_GAVE_UP_WITH_CLEAN_MERGE";

/** True when `git merge-tree --write-tree <main> <head>` (no worktree, nothing written to a branch) says the finished branch merges with main without a conflict. Any git error counts as "no". */
export function cleanMergeExists(cwd: string, mainRef: string, headRef: string, env: NodeJS.ProcessEnv = loopGitEnv()): boolean {
  return git(cwd, ["merge-tree", "--write-tree", mainRef, headRef], env).code === 0;
}

export type MergeFallbackResult =
  | { ok: true; head: string; addedScripts: string[]; stubbedHandoff: boolean }
  | { ok: false; reason: string; unmerged: string[] };

function git(wt: string, args: string[], env: NodeJS.ProcessEnv) {
  const r = spawnSync("git", args, { cwd: wt, encoding: "utf8", env, maxBuffer: 64 * 1024 * 1024, timeout: GIT_LIMIT_MS, killSignal: "SIGKILL" });
  return { code: r.status ?? 1, out: `${r.stdout || ""}${r.stderr || ""}`.trim() };
}

export function mergeMainIntoWorktree(wt: string, opts: { pr: number; mainRef?: string; env?: NodeJS.ProcessEnv }): MergeFallbackResult {
  const env = opts.env ?? loopGitEnv();
  const mainRef = opts.mainRef ?? "origin/main";
  const merged = git(wt, ["merge", "--no-edit", "-m", `Merge main into the branch (PR ${opts.pr})\n\nCo-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`, mainRef], env);
  let addedScripts: string[] = [];
  let stubbedHandoff = false;
  if (merged.code !== 0) {
    const unmerged = () => git(wt, ["diff", "--name-only", "--diff-filter=U"], env).out.split("\n").filter(Boolean);
    let conflicts = unmerged();
    if (conflicts.includes("package.json")) {
      const added = resolvePackageJsonConflict(wt);
      if (added) {
        addedScripts = added;
        conflicts = conflicts.filter((f) => f !== "package.json");
      }
    }
    if (conflicts.some((f) => f === "lessons/LESSONS.json" || f === "lessons/LESSONS.md")) {
      if (resolveLessonsConflict(wt)) conflicts = conflicts.filter((f) => f !== "lessons/LESSONS.json" && f !== "lessons/LESSONS.md");
    }
    const handoffOnly = conflicts.length > 0 && conflicts.every((f) => f.endsWith("RICK_HANDOFF__CURRENT.md"));
    if (conflicts.length && !handoffOnly) {
      git(wt, ["merge", "--abort"], env);
      return { ok: false, reason: "REBASE_CONFLICT", unmerged: conflicts };
    }
    for (const file of conflicts) {
      writeFileSync(
        path.join(wt, file),
        ["# Rick handoff", "", "CURRENT_STAGE: WAITING_HUMAN", `ROADMAP_ITEM: worker-pr-${opts.pr}`, `PR: ${opts.pr}`, "MERGE_AUTHORIZED: NO", ""].join("\n"),
      );
      git(wt, ["add", file], env);
      stubbedHandoff = true;
    }
    const done = git(wt, ["-c", "core.editor=true", "commit", "--no-edit"], env);
    if (done.code !== 0) {
      git(wt, ["merge", "--abort"], env);
      return { ok: false, reason: "REBASE_CONFLICT", unmerged: [] };
    }
  }
  const head = git(wt, ["rev-parse", "HEAD"], env).out.toLowerCase();
  return { ok: true, head, addedScripts, stubbedHandoff };
}
