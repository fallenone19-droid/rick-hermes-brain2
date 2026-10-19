/**
 * L-034: a rebase gave up on a middle commit although the finished branch merged with main cleanly. Rule: if a pull request will not rebase, try merging main into it before
 * calling it a conflict. Locked: the merge itself (behaviour, a real temp repo) and every place a gated pull request is rebased (it must have the merge fallback).
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { mergeMainIntoWorktree } from "./merge-main-fallback";

const root = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(root, rel), "utf8");

test("PR 603's shape: the branch's first commit conflicts with main but a later commit resolves it, so the finished branch merges cleanly", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "l034-"));
  const env = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" } as NodeJS.ProcessEnv;
  const git = (...a: string[]) => execFileSync("git", a, { cwd: dir, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  try {
    git("init", "-q", "-b", "main");
    fs.writeFileSync(path.join(dir, "f.txt"), "base\n");
    git("add", ".");
    git("commit", "-q", "-m", "base");
    git("checkout", "-q", "-b", "pr");
    fs.writeFileSync(path.join(dir, "f.txt"), "first version\n");
    git("commit", "-q", "-am", "pr first commit");
    git("checkout", "-q", "main");
    fs.writeFileSync(path.join(dir, "f.txt"), "main version\n");
    git("commit", "-q", "-am", "main change");
    git("update-ref", "refs/remotes/origin/main", "main");
    git("checkout", "-q", "pr");
    // the branch later takes main's version (a merge commit or edit that resolved it): the finished result equals main's file
    fs.writeFileSync(path.join(dir, "f.txt"), "main version\n");
    git("commit", "-q", "-am", "pr second commit adopts main's text");
    let rebased = true;
    try {
      git("rebase", "origin/main");
    } catch {
      rebased = false;
      git("rebase", "--abort");
    }
    assert.equal(rebased, false, "the fixture really makes the rebase stop in the middle commit");
    const merged = mergeMainIntoWorktree(dir, { pr: 603, env });
    assert.equal(merged.ok, true, "the merge of main looks only at the finished branch and succeeds");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("every place that rebases a gated pull request falls back to merging main before it calls the failure a conflict", () => {
  const doctor = read("scripts/rick-loop-doctor.mts");
  const carry = read("src/lib/rick-discord-human-gate/rebase-carry.ts");
  const stale = read("src/lib/rick-discord-human-gate/stale-base-reconciliation.ts");
  // the doctor's re-post rebase: the fallback is defined and called when the rebase will not finish
  assert.match(doctor, /mergeMainIntoWorktree\(wt, \{ pr,/);
  assert.match(doctor, /mergeFallback\(\)/);
  assert.ok(doctor.indexOf('git(["rebase", "origin/main"], wt)') < doctor.indexOf("mergeFallback()"), "the doctor tries the rebase, then the merge");
  // the merge queue's rebase-carry
  assert.match(carry, /mergeMainIntoWorktree\(wt, \{ pr: gate\.pr_number \|\| 0, mainRef: main \}\)/);
  assert.ok(carry.indexOf('git(wt, ["rebase", main])') < carry.indexOf("mergeMainIntoWorktree(wt"), "rebase-carry tries the rebase, then the merge");
  // the stale-base reconciliation: rebase, abort, then a merge of main
  assert.match(stale, /"rebase", opts\.originMainSha/);
  assert.match(stale, /"merge",\s*"--no-ff",\s*opts\.originMainSha/);
});

test("the lesson's signature no longer counts L-002's repeats as this lesson's", () => {
  const lessons = JSON.parse(read("lessons/LESSONS.json")).lessons as Array<{ id: string; signature: string }>;
  const l034 = lessons.find((l) => l.id === "L-034");
  assert.ok(l034);
  assert.doesNotMatch(l034.signature, /known problem L-002/);
});
