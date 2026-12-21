// The spare copy of a repo: a lost .git folder can be cloned back, uncommitted edits included.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { backupReposIfDue, repoRootOf } from "../lib/repo-backup.js";

const git = (cwd, ...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd, encoding: "utf8" }).trim();

function fixture() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "repo-backup-"));
  const repo = path.join(base, "demo-repo");
  fs.mkdirSync(repo);
  git(repo, "init", "-q", "-b", "main");
  fs.writeFileSync(path.join(repo, "a.txt"), "one\n");
  git(repo, "add", "-A");
  git(repo, "commit", "-q", "-m", "first");
  git(repo, "checkout", "-q", "-b", "side");
  fs.writeFileSync(path.join(repo, "b.txt"), "side work\n");
  git(repo, "add", "-A");
  git(repo, "commit", "-q", "-m", "side");
  git(repo, "checkout", "-q", "main");
  return { base, repo, config: { repos: [repo], dir: path.join(base, "backups"), minIntervalMs: 600_000 } };
}

test("after the .git folder is lost, every branch and the uncommitted edit come back from the spare copy", async () => {
  const f = fixture();
  try {
    fs.writeFileSync(path.join(f.repo, "a.txt"), "one\nnot committed yet\n");
    const r = await backupReposIfDue({ config: f.config, now: 1_000_000 });
    assert.deepEqual(r, { ran: true, saved: [f.repo], failed: [] });
    fs.rmSync(path.join(f.repo, ".git"), { recursive: true, force: true }); // the accident
    const restored = path.join(f.base, "restored");
    git(f.base, "clone", "-q", path.join(f.config.dir, "demo-repo.git"), restored);
    assert.equal(git(restored, "log", "--format=%s", "origin/main"), "first");
    assert.equal(git(restored, "log", "--format=%s", "-1", "origin/side"), "side");
    git(restored, "fetch", "-q", "origin", "refs/rick-backup/uncommitted");
    assert.equal(git(restored, "show", "FETCH_HEAD:a.txt"), "one\nnot committed yet");
    assert.match(fs.readFileSync(path.join(f.config.dir, "HOW-TO-RESTORE.txt"), "utf8"), /git clone/);
  } finally {
    fs.rmSync(f.base, { recursive: true, force: true });
  }
});

test("it refreshes at most once in ten minutes, sooner for a repo it has not saved, and picks up new commits", async () => {
  const f = fixture();
  try {
    assert.equal((await backupReposIfDue({ config: f.config, now: 1_000_000 })).ran, true);
    assert.equal((await backupReposIfDue({ config: f.config, now: 1_000_000 + 599_000 })).ran, false);
    fs.writeFileSync(path.join(f.repo, "c.txt"), "later\n");
    git(f.repo, "add", "-A");
    git(f.repo, "commit", "-q", "-m", "later");
    assert.equal((await backupReposIfDue({ config: f.config, now: 1_000_000 + 601_000 })).ran, true);
    assert.equal(git(path.join(f.config.dir, "demo-repo.git"), "log", "--format=%s", "-1", "main"), "later");
    const other = path.join(f.base, "other-repo");
    fs.mkdirSync(other);
    git(other, "init", "-q", "-b", "main");
    fs.writeFileSync(path.join(other, "x"), "x");
    git(other, "add", "-A");
    git(other, "commit", "-q", "-m", "x");
    const again = await backupReposIfDue({ config: f.config, extraRepos: [other], now: 1_000_000 + 602_000 });
    assert.equal(again.ran, true);
    assert.ok(again.saved.includes(other));
  } finally {
    fs.rmSync(f.base, { recursive: true, force: true });
  }
});

test("a folder that is not a repo is reported, never thrown; repoRootOf finds the repo of a file", async () => {
  const f = fixture();
  try {
    const notRepo = path.join(f.base, "plain");
    fs.mkdirSync(notRepo);
    const r = await backupReposIfDue({ config: { ...f.config, repos: [notRepo, f.repo] }, now: 5 });
    assert.deepEqual(r.saved, [f.repo]);
    assert.equal(r.failed[0].why, "not a repo");
    assert.equal(await repoRootOf(path.join(f.repo, "a.txt")), fs.realpathSync(f.repo));
    assert.equal(await repoRootOf(path.join(notRepo, "nothing-here.txt")), null);
  } finally {
    fs.rmSync(f.base, { recursive: true, force: true });
  }
});
