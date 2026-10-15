/**
 * Every income worker pull request adds its npm scripts to package.json, so each one that lands makes the others
 * conflict at the same spot (PRs 592, 593, 597 after 591 landed; lesson L-002 repeated). This merges that kind of
 * conflict by itself: the pull request only ADDED scripts, so the result is main's file plus those scripts.
 *
 * It only resolves what is safe: new script names that main does not already have with a different command, with no
 * change to any other part of the file. Anything else is left as a real conflict for a person.
 */
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { loopGitEnv } from "./git-identity";

export type PackageMergeResult = { ok: true; text: string; added: string[] } | { ok: false; reason: string };

type Pkg = Record<string, unknown> & { scripts?: Record<string, string> };

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Pure. Three versions of package.json: the common ancestor, main (upstream), and the pull request's commit. */
export function mergePackageScripts(baseText: string, mainText: string, branchText: string): PackageMergeResult {
  let base: Pkg;
  let main: Pkg;
  let branch: Pkg;
  try {
    base = JSON.parse(baseText);
    main = JSON.parse(mainText);
    branch = JSON.parse(branchText);
  } catch {
    return { ok: false, reason: "NOT_JSON" };
  }
  // Writing JSON back must reproduce main's formatting, or the result would churn the whole file.
  if (`${JSON.stringify(main, null, 2)}\n` !== mainText) return { ok: false, reason: "MAIN_FORMAT_DIFFERS" };
  const keys = new Set([...Object.keys(base), ...Object.keys(branch)]);
  for (const key of keys) {
    if (key === "scripts") continue;
    if (!same(base[key], branch[key])) return { ok: false, reason: `BRANCH_CHANGED_${key.toUpperCase()}` };
  }
  const baseScripts = base.scripts || {};
  const branchScripts = branch.scripts || {};
  const mainScripts = main.scripts || {};
  const added: string[] = [];
  const result: Record<string, string> = { ...mainScripts };
  for (const name of Object.keys(baseScripts)) {
    if (!(name in branchScripts)) return { ok: false, reason: `BRANCH_REMOVED_${name}` };
  }
  for (const [name, command] of Object.entries(branchScripts)) {
    const wasInBase = name in baseScripts;
    if (wasInBase && baseScripts[name] === command) continue; // untouched by the pull request
    if (wasInBase) {
      // the pull request changed an existing script: only safe if main did not also change it
      if (mainScripts[name] !== baseScripts[name] && mainScripts[name] !== command) return { ok: false, reason: `BOTH_CHANGED_${name}` };
      result[name] = command;
      continue;
    }
    if (name in mainScripts && mainScripts[name] !== command) return { ok: false, reason: `SAME_NAME_DIFFERENT_COMMAND_${name}` };
    if (!(name in mainScripts)) {
      result[name] = command;
      added.push(name);
    }
  }
  const merged: Pkg = { ...main, scripts: result };
  return { ok: true, text: `${JSON.stringify(merged, null, 2)}\n`, added };
}

function git(cwd: string, args: string[]): { code: number; out: string } {
  const r = spawnSync("git", args, { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, env: loopGitEnv() });
  return { code: r.status ?? 1, out: `${r.stdout || ""}` };
}

/**
 * During a rebase stopped on a conflict in package.json: build the merged file from the three stages (1 = ancestor,
 * 2 = main, 3 = the pull request's commit), write it and stage it. Returns the script names it added, or null when it
 * cannot resolve the conflict safely (the caller treats that as a real conflict).
 */
export function resolvePackageJsonConflict(worktree: string): string[] | null {
  const stage = (n: number) => git(worktree, ["show", `:${n}:package.json`]);
  const [base, main, branch] = [stage(1), stage(2), stage(3)];
  if (base.code !== 0 || main.code !== 0 || branch.code !== 0) return null;
  const merged = mergePackageScripts(base.out, main.out, branch.out);
  if (!merged.ok) return null;
  writeFileSync(path.join(worktree, "package.json"), merged.text);
  return git(worktree, ["add", "package.json"]).code === 0 ? merged.added : null;
}
