/**
 * The only code that lands a local job's work. The agent never gets here.
 *
 * Since 2026-12-22 Rick lands like Morty: no pull request, no gate, no merger. The job's branch is merged into `main` of the
 * real repo (a merge commit that names the task), then the self-edit guard checks it the way it checks Rick's own live
 * edits (syntax, the matching tests, a startup smoke when a critical file changed; a failure reverts the merge at once) and
 * the Inspector grades the diff in the background: B or better is pushed to GitHub main, below B is reverted.
 * The old Origin publisher (push a branch + `origin pr create`) is gone with Cursor Origin.
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Publisher } from "./runner";

const GUARD_MODULE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../control-center/lib/self-edit-guard.js");

type GuardLanding = (o: { repoDir: string; sha: string; files: string[]; reason: string; post?: (t: string) => void }) => Promise<{ ok: boolean; detail: string }>;

function git(cwd: string, args: string[]): { status: number; out: string } {
  const r = spawnSync("git", ["-c", "core.hooksPath=/dev/null", "-c", "user.name=Rick (local worker)", "-c", "user.email=rick-worker@local", ...args], { cwd, encoding: "utf8" });
  return { status: r.status ?? 1, out: `${r.stdout ?? ""}${r.stderr ?? ""}`.trim() };
}

/** Merge the job branch into main of `repo` and hand the merge to the self-edit guard. `guard` is injectable for tests. */
export function mainPublisher(opts: { repo: string; guard?: GuardLanding; post?: (t: string) => void } ): Publisher {
  return async ({ worktree, branch, title, body }) => {
    const repo = opts.repo;
    const onMain = git(repo, ["symbolic-ref", "-q", "--short", "HEAD"]);
    if (onMain.status !== 0 || onMain.out !== "main") throw new Error(`the repo is not on main (${onMain.out || "detached"}); nothing landed`);
    const dirty = git(repo, ["status", "--porcelain", "--untracked-files=no"]);
    if (dirty.out) throw new Error("main has uncommitted changes; nothing landed");
    const before = git(repo, ["rev-parse", "HEAD"]).out;
    const merge = git(repo, ["merge", "--no-ff", "--no-edit", "-m", `${title}\n\n${body}`.slice(0, 20_000), branch]);
    if (merge.status !== 0) {
      git(repo, ["merge", "--abort"]);
      throw new Error(`the job branch does not merge into main: ${merge.out.replace(/\s+/g, " ").slice(0, 200)}`);
    }
    const sha = git(repo, ["rev-parse", "HEAD"]).out;
    const files = git(repo, ["diff", "--name-only", `${before}..${sha}`]).out.split("\n").filter(Boolean).map((f) => path.join(repo, f));
    const guard: GuardLanding = opts.guard ?? ((await import(GUARD_MODULE)) as { guardLanding: GuardLanding }).guardLanding;
    const g = await guard({ repoDir: repo, sha, files, reason: `${title} (a local worker's job, worktree ${path.basename(worktree)})`, post: opts.post });
    if (!g.ok) throw new Error(g.detail.slice(0, 300));
    return { prNumber: null, url: `commit ${sha.slice(0, 10)} on main: ${g.detail}`, sha };
  };
}
