import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { mergeMainIntoWorktree } from "./merge-main-fallback";

const ENV = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" } as NodeJS.ProcessEnv;
const git = (cwd: string, ...args: string[]) => {
  const r = spawnSync("git", args, { cwd, encoding: "utf8", env: ENV });
  assert.equal(r.status === 0 || args[0] === "rebase", true, `${args.join(" ")}: ${r.stderr}`);
  return r;
};
const write = (dir: string, name: string, text: string) => writeFileSync(path.join(dir, name), text);

function repo() {
  const dir = mkdtempSync(path.join(os.tmpdir(), "mfb-"));
  git(dir, "init", "-q", "-b", "main");
  write(dir, "a.txt", "one\ntwo\nthree\n");
  write(dir, "package.json", JSON.stringify({ name: "x", scripts: { a: "echo a" } }, null, 2) + "\n");
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "base");
  return dir;
}

test("a rebase stops in a middle commit but the finished branch merges cleanly (PR 603's shape)", () => {
  const dir = repo();
  git(dir, "checkout", "-q", "-b", "pr");
  write(dir, "a.txt", "one\nTWO-PR\nthree\n");
  git(dir, "commit", "-qam", "pr change a");
  // a later commit adopts main's version of the same line, as a merge resolution does
  git(dir, "checkout", "-q", "main");
  write(dir, "a.txt", "one\nTWO-MAIN\nthree\n");
  git(dir, "commit", "-qam", "main change a");
  git(dir, "checkout", "-q", "pr");
  write(dir, "a.txt", "one\nTWO-MAIN\nthree\n");
  git(dir, "commit", "-qam", "pr adopts main");
  write(dir, "b.txt", "new\n");
  git(dir, "add", "b.txt");
  git(dir, "commit", "-qm", "pr adds b");
  const rebase = git(dir, "rebase", "main");
  assert.notEqual(rebase.status, 0, "the rebase does conflict");
  git(dir, "rebase", "--abort");
  const r = mergeMainIntoWorktree(dir, { pr: 1, mainRef: "main", env: ENV });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(readFileSync(path.join(dir, "a.txt"), "utf8"), "one\nTWO-MAIN\nthree\n");
  assert.equal(git(dir, "rev-parse", "HEAD").stdout.trim(), r.ok ? r.head : "");
});

test("package.json scripts from both sides are kept, and a real conflict stays one and leaves the branch untouched", () => {
  const dir = repo();
  git(dir, "checkout", "-q", "-b", "pr");
  write(dir, "package.json", JSON.stringify({ name: "x", scripts: { a: "echo a", pr: "echo pr" } }, null, 2) + "\n");
  git(dir, "commit", "-qam", "pr script");
  git(dir, "checkout", "-q", "main");
  write(dir, "package.json", JSON.stringify({ name: "x", scripts: { a: "echo a", main: "echo main" } }, null, 2) + "\n");
  git(dir, "commit", "-qam", "main script");
  git(dir, "checkout", "-q", "pr");
  const ok = mergeMainIntoWorktree(dir, { pr: 2, mainRef: "main", env: ENV });
  assert.equal(ok.ok, true, JSON.stringify(ok));
  assert.deepEqual(Object.keys(JSON.parse(readFileSync(path.join(dir, "package.json"), "utf8")).scripts).sort(), ["a", "main", "pr"]);

  const dir2 = repo();
  git(dir2, "checkout", "-q", "-b", "pr");
  write(dir2, "a.txt", "one\nPR\nthree\n");
  git(dir2, "commit", "-qam", "pr");
  git(dir2, "checkout", "-q", "main");
  write(dir2, "a.txt", "one\nMAIN\nthree\n");
  git(dir2, "commit", "-qam", "main");
  git(dir2, "checkout", "-q", "pr");
  const before = git(dir2, "rev-parse", "HEAD").stdout.trim();
  const bad = mergeMainIntoWorktree(dir2, { pr: 3, mainRef: "main", env: ENV });
  assert.equal(bad.ok, false);
  assert.deepEqual(!bad.ok && bad.unmerged, ["a.txt"]);
  assert.equal(git(dir2, "rev-parse", "HEAD").stdout.trim(), before, "the branch is left as it was");
  assert.equal(readFileSync(path.join(dir2, "a.txt"), "utf8"), "one\nPR\nthree\n");
});

test("a conflict only in the handoff file is stubbed like the rebase does", () => {
  const dir = repo();
  const h = "RICK_HANDOFF__CURRENT.md";
  write(dir, h, "base\n");
  git(dir, "add", h);
  git(dir, "commit", "-qm", "handoff");
  git(dir, "checkout", "-q", "-b", "pr");
  write(dir, h, "pr\n");
  git(dir, "commit", "-qam", "pr handoff");
  git(dir, "checkout", "-q", "main");
  write(dir, h, "main\n");
  git(dir, "commit", "-qam", "main handoff");
  git(dir, "checkout", "-q", "pr");
  const r = mergeMainIntoWorktree(dir, { pr: 4, mainRef: "main", env: ENV });
  assert.equal(r.ok && r.stubbedHandoff, true, JSON.stringify(r));
  assert.match(readFileSync(path.join(dir, h), "utf8"), /worker-pr-4/);
});
