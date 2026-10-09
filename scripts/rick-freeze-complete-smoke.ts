#!/usr/bin/env npx tsx
/**
 * Smoke: COMPLETE freeze hashes committed objects with --full-index + explicit
 * diff config; refuses dirty worktree (or uses detached worktree); two-dot and
 * three-dot must match.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  completeDiffGitArgs,
  generateCompleteArtifact,
  generateCompleteArtifactClean,
  hashCompleteDiff,
} from "../src/lib/rick-complete-artifact";

function pass(m: string): void {
  console.log(`PASS ${m}`);
}

function main(): void {
  const src = fs.readFileSync(
    "src/lib/rick-complete-artifact/index.ts",
    "utf8",
  );
  assert.match(src, /diff\.renames=true/);
  assert.match(src, /diff\.noprefix=false/);
  assert.match(src, /--full-index/);
  assert.match(src, /WORKTREE_DIRTY/);
  assert.match(src, /COMPLETE_TWO_DOT_THREE_DOT_MISMATCH/);
  const cli = fs.readFileSync("scripts/rick-freeze-complete.ts", "utf8");
  assert.match(cli, /FREEZE_GIT_DIFF_COMMAND=/);
  assert.match(cli, /DETACHED_WORKTREE/);
  assert.match(cli, /--expect-sha256/);
  pass("source contracts");

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rick-freeze-smoke-"));
  const repo = path.join(tmp, "repo");
  fs.mkdirSync(repo);
  const git = (args: string[]) =>
    execFileSync("git", args, { cwd: repo, encoding: "utf8" });
  git(["init"]);
  git(["config", "user.email", "t@t"]);
  git(["config", "user.name", "t"]);
  fs.writeFileSync(path.join(repo, "a.txt"), "one\n");
  git(["add", "a.txt"]);
  git(["commit", "-m", "base"]);
  const base = git(["rev-parse", "HEAD"]).trim();
  fs.writeFileSync(path.join(repo, "a.txt"), "two\n");
  fs.writeFileSync(path.join(repo, "b.txt"), "new\n");
  git(["add", "a.txt", "b.txt"]);
  git(["commit", "-m", "head"]);
  const head = git(["rev-parse", "HEAD"]).trim();

  const out = path.join(tmp, "out");
  const art = generateCompleteArtifact({
    repoDir: repo,
    baseCommit: base,
    headCommit: head,
    outDir: out,
    basename: "COMPLETE",
  });
  assert.match(art.gitDiffCommand, /--full-index/);
  assert.match(art.gitDiffCommand, /diff\.renames=true/);
  assert.match(art.gitDiffCommand, /diff\.noprefix=false/);
  assert.equal(art.completeDiffSha256, art.threeDotSha256);
  assert.equal(art.worktreeClean, true);

  // Manual shell must match library (PC contract)
  const args = completeDiffGitArgs(base, head);
  const patch = execFileSync("git", args, { cwd: repo, maxBuffer: 32 * 1024 * 1024 });
  const shellSha = createHash("sha256").update(patch).digest("hex");
  assert.equal(shellSha, art.completeDiffSha256);
  pass("library hash matches shell git -c … diff --binary --full-index");

  // Dirty worktree refused
  fs.writeFileSync(path.join(repo, "dirt.txt"), "x\n");
  assert.throws(
    () =>
      generateCompleteArtifact({
        repoDir: repo,
        baseCommit: base,
        headCommit: head,
        outDir: path.join(tmp, "out2"),
        basename: "COMPLETE",
      }),
    /WORKTREE_DIRTY/,
  );
  pass("refuse dirty worktree");

  // Detached worktree path still hashes committed objects (dirt ignored)
  const clean = generateCompleteArtifactClean({
    repoDir: repo,
    baseCommit: base,
    headCommit: head,
    outDir: path.join(tmp, "out3"),
    basename: "COMPLETE",
  });
  assert.equal(clean.usedDetachedWorktree, true);
  assert.equal(clean.completeDiffSha256, art.completeDiffSha256);
  pass("detached worktree freeze ignores dirt, same COMPLETE hash");

  const hashed = hashCompleteDiff({
    repoDir: repo,
    baseCommit: base,
    headCommit: head,
  });
  assert.equal(hashed.sha256, art.completeDiffSha256);
  pass("hashCompleteDiff stable");

  // Missing --full-index must NOT match (the PR455/456 failure class)
  const short = execFileSync(
    "git",
    ["diff", "--binary", `${base}..${head}`],
    { cwd: repo, maxBuffer: 32 * 1024 * 1024 },
  );
  const shortSha = createHash("sha256").update(short).digest("hex");
  assert.notEqual(shortSha, art.completeDiffSha256);
  pass("diff without --full-index produces different hash (caught)");

  console.log("RICK_FREEZE_COMPLETE_SMOKE=PASS");
}

main();
