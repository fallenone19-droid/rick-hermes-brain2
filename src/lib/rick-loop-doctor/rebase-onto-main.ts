/**
 * The doctor's rebase of a pull request branch onto main, in a throw-away worktree (moved out of scripts/rick-loop-doctor.mts so it can be run in a test with a real repository).
 *
 * A rebase replays the commits one by one and can stop in a middle commit although the finished branch already holds main's changes (PR 603). When it stops, the finished
 * branch is merged with main instead (merge-main-fallback.ts); a real conflict still fails with REBASE_CONFLICT. package.json scripts from both sides are kept and a conflict in
 * the handoff file only is stubbed. A merge goes up as a normal push; only a rebase rewrites the branch and needs the lease.
 */
import { writeFileSync } from "node:fs";
import { existsSync } from "node:fs";
import path from "node:path";
import { execFileSync as boundedExecFileSync } from "../external-call";
import { classifyRebaseFailure, LOOP_GIT_IDENTITY } from "./git-identity";
import { cleanMergeExists, L034_MARKER, mergeMainIntoWorktree } from "./merge-main-fallback";
import { resolveLessonsConflict } from "./lessons-merge";
import { clearConflict, conflictFingerprint, conflictKnown, quarantineUnreadable, readConflictFile, recordConflict } from "./rebase-conflict";
import { resolvePackageJsonConflict } from "./package-scripts-merge";

export function rebaseBranchOntoMain(opts: { repo: string; wt: string; branch: string; pr: number; main: string; say: (line: string) => void; env?: NodeJS.ProcessEnv; /** The L-002 record of real conflicts (rebase-conflicts.json); without it nothing is recorded. */ conflictFile?: string }): string {
  const { repo, wt, branch, pr, main, say } = opts;
  const env = { ...process.env, ...LOOP_GIT_IDENTITY, GIT_EDITOR: "true", ...(opts.env ?? {}) } as NodeJS.ProcessEnv;
  const git = (args: string[], cwd = repo): string => boundedExecFileSync("git", args, { cwd, encoding: "utf8", env });
  const rebaseInProgress = (cwd: string): boolean => {
    try {
      const rel = git(["rev-parse", "--git-path", "rebase-merge"], cwd).trim();
      return existsSync(path.isAbsolute(rel) ? rel : path.join(cwd, rel));
    } catch {
      return false;
    }
  };
  // L-002 (Michael, 10-19, choice (a)): a pull request whose rebase and merge of main both ended in a real conflict is recorded under its head (never main's head). While it has that
  // head it is not tried again, not closed, no failure is counted; Michael is told once. A record file that cannot be read is moved aside and this pass refuses.
  const startHead = git(["rev-parse", `origin/${branch}`]).trim();
  if (opts.conflictFile) {
    const known = readConflictFile(opts.conflictFile);
    if (known.unreadable) {
      const moved = quarantineUnreadable(opts.conflictFile);
      throw new Error(`REBASE_CONFLICT_STOPPED: ${startHead.slice(0, 8)}:000000 the record of stopped conflicts could not be read (${moved ? "moved aside" : "could not be moved aside"}); this pass does not try the rebase`);
    }
    if (conflictKnown(known.records, pr, startHead)) throw new Error(`REBASE_CONFLICT_STOPPED: ${conflictFingerprint(startHead, known.records[String(pr)]!.paths)} conflicts with main and was already tried; waiting for a new commit on the branch`);
  }
  git(["worktree", "add", "--detach", wt, `origin/${branch}`]);
  let merged = false;
  const mergeFallback = (): boolean => {
    const m = mergeMainIntoWorktree(wt, { pr, env });
    if (!m.ok) return false;
    merged = true;
    say(`Pull request ${pr} would not rebase, so main was merged into it instead${m.addedScripts.length ? ` (added scripts: ${m.addedScripts.join(", ")})` : ""}${m.stubbedHandoff ? " (handoff stubbed)" : ""}.`);
    return true;
  };
  // Both the rebase and the merge fallback failed: a conflict. If a plain merge of main into the branch is clean after all, that is the L-034 mistake: say so in the one line the lesson counts.
  const refuseAsConflict = (paths: string[]): never => {
    if (cleanMergeExists(repo, "origin/main", `origin/${branch}`, env)) say(`${L034_MARKER}: pull request ${pr} was refused as a conflict although merging main into it is clean.`);
    if (opts.conflictFile) recordConflict(opts.conflictFile, pr, startHead, paths);
    throw new Error(`REBASE_CONFLICT: ${conflictFingerprint(startHead, paths)} does not rebase onto main and main cannot be merged into it`);
  };
  try {
    try {
      git(["rebase", "origin/main"], wt);
    } catch (error) {
      // A conflict is resolved in the loop below. Any other failure is a git error, not a conflict.
      if (!rebaseInProgress(wt)) {
        const output = `${(error as { stderr?: string }).stderr || ""}${(error as { stdout?: string }).stdout || ""}`;
        throw new Error(classifyRebaseFailure({ unmergedPaths: [], output: output || String(error) }));
      }
    }
    for (let step = 0; step < 20 && rebaseInProgress(wt); step++) {
      let conflicts = git(["diff", "--name-only", "--diff-filter=U"], wt).split(/\n/).filter(Boolean);
      // Every worker adds npm scripts to package.json, so landings conflict there. Keep both sides' scripts.
      if (conflicts.includes("package.json")) {
        const addedScripts = resolvePackageJsonConflict(wt);
        if (addedScripts) {
          say(`Merged the npm scripts in package.json for pull request ${pr} (kept main's and this change's${addedScripts.length ? `; added ${addedScripts.join(", ")}` : ""}).`);
          conflicts = conflicts.filter((file) => file !== "package.json");
        }
      }
      // Two pull requests that each add a lesson conflict in the lessons files: keep both lists (L-031).
      if (conflicts.some((file) => file === "lessons/LESSONS.json" || file === "lessons/LESSONS.md")) {
        const lessonIds = resolveLessonsConflict(wt);
        if (lessonIds) {
          say(`Merged the lessons files for pull request ${pr} (kept main's and this change's${lessonIds.length ? `; added or changed ${lessonIds.join(", ")}` : ""}).`);
          conflicts = conflicts.filter((file) => file !== "lessons/LESSONS.json" && file !== "lessons/LESSONS.md");
        }
      }
      const handoffOnly = conflicts.length > 0 && conflicts.every((file) => file.endsWith("RICK_HANDOFF__CURRENT.md"));
      if (conflicts.length && !handoffOnly) {
        git(["rebase", "--abort"], wt);
        if (!mergeFallback()) refuseAsConflict(conflicts);
        break;
      }
      for (const file of conflicts) {
        writeFileSync(
          path.join(wt, file),
          ["# Rick handoff", "", "CURRENT_STAGE: WAITING_HUMAN", `ROADMAP_ITEM: worker-pr-${pr}`, `PR: ${pr}`, "MERGE_AUTHORIZED: NO", ""].join("\n"),
        );
        git(["add", file], wt);
      }
      try {
        git(["-c", "core.editor=true", "rebase", "--continue"], wt);
      } catch (error) {
        if (!rebaseInProgress(wt)) throw error;
      }
    }
    if (rebaseInProgress(wt)) {
      const stuck = git(["diff", "--name-only", "--diff-filter=U"], wt).split(/\n/).filter(Boolean);
      git(["rebase", "--abort"], wt);
      if (!mergeFallback()) refuseAsConflict(stuck);
    }
    const head = git(["rev-parse", "HEAD"], wt).trim();
    if (opts.conflictFile) clearConflict(opts.conflictFile, pr);
    if (head === main) throw new Error("ALREADY_ON_MAIN");
    // A merge commit goes up as a normal push; only a rebase rewrites the branch and needs the lease.
    git(["push", ...(merged ? [] : ["--force-with-lease"]), "origin", `HEAD:${branch}`], wt);
    return head;
  } finally {
    git(["worktree", "remove", "--force", wt]);
  }
}
