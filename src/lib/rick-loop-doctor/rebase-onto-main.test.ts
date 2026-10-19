/**
 * L-034, through the real code the doctor calls (rebaseBranchOntoMain, the rebase of a pull request branch onto main) in a temporary bare origin and clones. PR 603's shape: the branch's FIRST
 * commit conflicts with main during the rebase, a LATER commit already adopts main's text, so the finished branch merges with main cleanly.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { rebaseBranchOntoMain } from "./rebase-onto-main";

const ENV = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t", GIT_CONFIG_GLOBAL: "/dev/null" } as NodeJS.ProcessEnv;
const git = (cwd: string, ...a: string[]) => execFileSync("git", a, { cwd, env: ENV, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

function world(branchCommits: Array<{ file: string; text: string; msg: string }>, mainText: string) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "l034-real-"));
  const origin = path.join(root, "origin.git");
  const repo = path.join(root, "repo");
  git(root, "init", "-q", "--bare", "-b", "main", origin);
  git(root, "clone", "-q", origin, repo);
  fs.writeFileSync(path.join(repo, "f.txt"), "base\n");
  git(repo, "add", ".");
  git(repo, "commit", "-q", "-m", "base");
  git(repo, "push", "-q", "origin", "HEAD:main");
  git(repo, "checkout", "-q", "-b", "pr-branch");
  for (const c of branchCommits) {
    fs.writeFileSync(path.join(repo, c.file), c.text);
    git(repo, "add", ".");
    git(repo, "commit", "-q", "-m", c.msg);
  }
  git(repo, "push", "-q", "origin", "pr-branch");
  git(repo, "checkout", "-q", "main");
  fs.writeFileSync(path.join(repo, "f.txt"), mainText);
  git(repo, "commit", "-q", "-am", "main moves f.txt");
  git(repo, "push", "-q", "origin", "main");
  git(repo, "fetch", "-q", "origin");
  const refs = () => ({ main: git(repo, "rev-parse", "origin/main"), branch: git(origin, "rev-parse", "refs/heads/pr-branch") });
  return { root, repo, origin, refs, wt: path.join(root, "wt") };
}

const run = (w: ReturnType<typeof world>, extra: { env?: NodeJS.ProcessEnv } = {}) => {
  const said: string[] = [];
  const head = rebaseBranchOntoMain({ repo: w.repo, wt: w.wt, branch: "pr-branch", pr: 603, main: git(w.repo, "rev-parse", "origin/main"), say: (l) => said.push(l), env: { ...ENV, ...(extra.env ?? {}) } });
  return { head, said };
};

test("PR 603's shape through the real doctor code: no REBASE_CONFLICT, ONE merge commit is pushed to the feature branch, main is untouched, the worktree is gone", () => {
  const w = world([{ file: "f.txt", text: "first version\n", msg: "pr first" }, { file: "f.txt", text: "main text\n", msg: "pr second adopts main" }], "main text\n");
  try {
    const before = w.refs();
    const { head, said } = run(w);
    const after = w.refs();
    assert.equal(after.main, before.main, "main is not touched");
    assert.notEqual(after.branch, before.branch, "the feature branch received the merge");
    assert.equal(after.branch, head, "the pushed head is the head the doctor continues with");
    git(w.repo, "fetch", "-q", "origin");
    const line = git(w.repo, "rev-list", "--parents", "-n", "1", "origin/pr-branch").split(" ");
    assert.equal(line.length, 3, "a merge commit has two parents");
    assert.ok(line.includes(before.main), "one parent is main");
    assert.equal(git(w.repo, "rev-list", "--count", `${before.branch}..origin/pr-branch`), "2", "the old branch head plus ONE merge commit (and main's commit): no rewriting");
    assert.ok(said.some((l) => /would not rebase, so main was merged into it instead/.test(l)));
    assert.equal(fs.existsSync(w.wt), false, "the throw-away worktree is removed");
  } finally {
    fs.rmSync(w.root, { recursive: true, force: true });
  }
});

test("a real conflict (the finished branch keeps different text from main) is refused as REBASE_CONFLICT: the remote feature head and main do not move, the worktree is gone", () => {
  const w = world([{ file: "f.txt", text: "branch text\n", msg: "pr edits f.txt" }], "main text\n");
  try {
    const before = w.refs();
    assert.throws(() => run(w), /REBASE_CONFLICT/);
    assert.deepEqual(w.refs(), before, "no ref moved");
    assert.equal(fs.existsSync(w.wt), false);
  } finally {
    fs.rmSync(w.root, { recursive: true, force: true });
  }
});

test("a branch that rebases cleanly is rebased (force-with-lease), not merged", () => {
  const w = world([{ file: "other.txt", text: "mine\n", msg: "pr adds another file" }], "main text\n");
  try {
    const before = w.refs();
    const { head, said } = run(w);
    assert.equal(w.refs().branch, head);
    assert.equal(git(w.repo, "rev-list", "--parents", "-n", "1", "origin/pr-branch").split(" ").length, 2, "one parent: a rebased commit, not a merge");
    git(w.repo, "fetch", "-q", "origin");
    git(w.repo, "merge-base", "--is-ancestor", before.main, "origin/pr-branch"); // throws if main is not in the rebased branch
    assert.ok(!said.some((l) => /merged into it instead/.test(l)));
  } finally {
    fs.rmSync(w.root, { recursive: true, force: true });
  }
});

test("without git on the PATH the path refuses with an error and nothing moves (it never passes)", () => {
  const w = world([{ file: "f.txt", text: "first version\n", msg: "pr first" }, { file: "f.txt", text: "main text\n", msg: "pr second adopts main" }], "main text\n");
  try {
    const before = w.refs();
    assert.throws(() => run(w, { env: { PATH: "/nonexistent-dir" } as NodeJS.ProcessEnv }));
    assert.deepEqual(w.refs(), before);
  } finally {
    fs.rmSync(w.root, { recursive: true, force: true });
  }
});
