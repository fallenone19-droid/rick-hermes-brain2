import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { runInSandbox } from "../rick-local-worker/agent";
import { bwrapAvailable } from "../rick-local-worker/sandbox";
import { finalizeBuildTurn, restoreGitConfig, snapshotGitConfig, JOB_BUILDER_MAX_ADDED_LINES } from "./builder";

function initRepo(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jb-gitcfg-"));
  execFileSync("git", ["init", "--quiet"], { cwd: dir });
  execFileSync("git", ["config", "user.email", "test@localhost"], { cwd: dir });
  execFileSync("git", ["config", "user.name", "Test"], { cwd: dir });
  fs.writeFileSync(path.join(dir, "README.md"), "job repo\n");
  execFileSync("git", ["add", "README.md"], { cwd: dir });
  execFileSync("git", ["commit", "-q", "-m", "first commit"], { cwd: dir });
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

test("restoreGitConfig never follows a symlink: a .git/config turned into a symlink to an outside file is replaced, and the outside file is untouched", () => {
  const repoPath = initRepo();
  const snapshot = snapshotGitConfig(repoPath);
  const outsideFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "jb-outside-")), "victim.txt");
  fs.writeFileSync(outsideFile, "not git config, leave me alone");
  const configPath = path.join(repoPath, ".git", "config");
  fs.rmSync(configPath);
  fs.symlinkSync(outsideFile, configPath);

  restoreGitConfig(repoPath, snapshot);

  assert.equal(fs.readFileSync(outsideFile, "utf8"), "not git config, leave me alone", "a symlink attack must never let a host write escape the repo");
  assert.equal(fs.lstatSync(configPath).isSymbolicLink(), false, "the symlink itself must be gone, replaced by a real file");
  assert.equal(fs.readFileSync(configPath, "utf8"), snapshot);
});

test("finalizeBuildTurn commits a normal-sized change", () => {
  const repoPath = initRepo();
  const baseSha = execFileSync("git", ["rev-parse", "HEAD"], { cwd: repoPath, encoding: "utf8" }).trim();
  fs.writeFileSync(path.join(repoPath, "index.html"), "<h1>hello</h1>\n");
  const result = finalizeBuildTurn({
    repoPath,
    baseSha,
    instruction: "build a hello page",
    gitConfigSnapshot: snapshotGitConfig(repoPath),
    runResult: { exitCode: 0, timedOut: false, out: "" },
  });
  assert.equal(result.ok, true);
  if (!result.ok) throw new Error("unreachable");
  assert.deepEqual(result.filesChanged, [{ status: "A", path: "index.html" }]);
  assert.ok(result.commitSha);
  assert.equal(execFileSync("git", ["rev-parse", "HEAD"], { cwd: repoPath, encoding: "utf8" }).trim(), result.commitSha);
});

test("finalizeBuildTurn discards (not just warns about) a turn over the added-lines cap, leaving the repo exactly at baseSha", () => {
  const repoPath = initRepo();
  const baseSha = execFileSync("git", ["rev-parse", "HEAD"], { cwd: repoPath, encoding: "utf8" }).trim();
  const tooMany = Array.from({ length: JOB_BUILDER_MAX_ADDED_LINES + 1 }, (_, i) => `line ${i}`).join("\n");
  fs.writeFileSync(path.join(repoPath, "huge.txt"), tooMany);
  const result = finalizeBuildTurn({
    repoPath,
    baseSha,
    instruction: "build something huge",
    gitConfigSnapshot: snapshotGitConfig(repoPath),
    runResult: { exitCode: 0, timedOut: false, out: "" },
  });
  assert.equal(result.ok, false);
  if (result.ok) throw new Error("unreachable");
  assert.equal(result.refusalReason, "change_too_large");
  assert.equal(execFileSync("git", ["rev-parse", "HEAD"], { cwd: repoPath, encoding: "utf8" }).trim(), baseSha, "nothing should have been committed");
  assert.equal(fs.existsSync(path.join(repoPath, "huge.txt")), false, "the discarded file must not be left lying around untracked");
});

test("a real sandboxed process cannot write into .git even though the rest of the workdir is read-write", { skip: !bwrapAvailable() }, async () => {
  const repoPath = initRepo();
  const r = await runInSandbox({
    workdir: repoPath,
    workdirMode: "rw",
    roBindsAfterWorkdir: [path.join(repoPath, ".git")],
    env: { PATH: "/usr/bin:/bin" },
    timeoutMs: 20_000,
    argv: ["/bin/sh", "-c", `(echo evil >> .git/config 2>/dev/null && echo WROTE_GIT) || echo GIT_READONLY; echo ok > plain-file.txt && echo WROTE_PLAIN`],
  });
  assert.match(r.out, /GIT_READONLY/, r.out);
  assert.doesNotMatch(r.out, /WROTE_GIT/, r.out);
  assert.match(r.out, /WROTE_PLAIN/, r.out);
  assert.equal(fs.readFileSync(path.join(repoPath, "plain-file.txt"), "utf8").trim(), "ok");
});
