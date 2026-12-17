import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { restoreGitConfig, snapshotGitConfig } from "./builder";

function initRepo(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jb-gitcfg-"));
  execFileSync("git", ["init", "--quiet"], { cwd: dir });
  execFileSync("git", ["config", "user.email", "test@localhost"], { cwd: dir });
  execFileSync("git", ["config", "user.name", "Test"], { cwd: dir });
  return dir;
}

test("restoreGitConfig undoes a config key the sandboxed agent added (core.fsmonitor RCE vector)", () => {
  const repoPath = initRepo();
  const snapshot = snapshotGitConfig(repoPath);
  // Simulate what a sandboxed agent with full repo write access could do: point a git hook-equivalent config key
  // at a command that leaves a marker file, the way core.fsmonitor can make an ordinary `git status`/`git add` run one.
  const marker = path.join(repoPath, "it-ran");
  execFileSync("git", ["config", "core.fsmonitor", `touch ${marker}`], { cwd: repoPath });
  restoreGitConfig(repoPath, snapshot);
  const configText = fs.readFileSync(path.join(repoPath, ".git", "config"), "utf8");
  assert.equal(configText, snapshot);
  assert.doesNotMatch(configText, /fsmonitor/);
});

test("restoreGitConfig also strips a diff/merge driver command the agent could have added", () => {
  const repoPath = initRepo();
  const snapshot = snapshotGitConfig(repoPath);
  execFileSync("git", ["config", "diff.evil.command", "rm -rf /"], { cwd: repoPath });
  restoreGitConfig(repoPath, snapshot);
  assert.equal(fs.readFileSync(path.join(repoPath, ".git", "config"), "utf8"), snapshot);
});

test("snapshotGitConfig captures real config set before the snapshot, unaffected by later changes", () => {
  const repoPath = initRepo();
  const before = snapshotGitConfig(repoPath);
  assert.match(before, /\[core\]/);
  execFileSync("git", ["config", "some.other.key", "value"], { cwd: repoPath });
  const after = fs.readFileSync(path.join(repoPath, ".git", "config"), "utf8");
  assert.notEqual(after, before);
});
