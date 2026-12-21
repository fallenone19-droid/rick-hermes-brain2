// Tests for lib/rick-security-tools.js: the catastrophic-action blocks and the
// commit-after-every-live-chat-edit behavior added 2026-12-20 ("treat Rick like
// Morty, two hard limits" — spend/publish/deploy stays blocked by task-command.js;
// this covers the second limit, enforced at the tool-call level).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { executeRickSecurityTool, rickToolsFor, sandboxDecisionFromMessage } from "../lib/rick-security-tools.js";

function mkTmpRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rick-sectools-test-"));
  execFileSync("git", ["init", "-q"], { cwd: dir });
  fs.writeFileSync(path.join(dir, "a.txt"), "hello\n");
  execFileSync("git", ["add", "-A"], { cwd: dir });
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "init"], { cwd: dir });
  return dir;
}

test("write_file auto-commits inside a git repo, including from a detached HEAD", async () => {
  const dir = mkTmpRepo();
  execFileSync("git", ["checkout", "-q", "--detach", "HEAD"], { cwd: dir });
  const file = path.join(dir, "a.txt");
  const out = await executeRickSecurityTool("write_file", { path: file, content: "edited\n" });
  assert.match(out, /^ok \(committed\)/);
  const log = execFileSync("git", ["log", "--oneline", "-1"], { cwd: dir }).toString();
  assert.match(log, /Rick live-chat edit/);
  const branch = execFileSync("git", ["symbolic-ref", "-q", "--short", "HEAD"], { cwd: dir }).toString().trim();
  assert.equal(branch, "rick-live-chat-edits");
  fs.rmSync(dir, { recursive: true, force: true });
});

test("write_file outside any git repo does not error and says so", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rick-sectools-norepo-"));
  const file = path.join(dir, "a.txt");
  const out = await executeRickSecurityTool("write_file", { path: file, content: "x\n" });
  assert.match(out, /not inside a git repo/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("write_file refuses hermes.env / .env paths", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rick-sectools-env-"));
  const out = await executeRickSecurityTool("write_file", { path: path.join(dir, "hermes.env"), content: "X=1\n" });
  assert.match(out, /^BLOCKED:/);
  assert.ok(!fs.existsSync(path.join(dir, "hermes.env")));
  fs.rmSync(dir, { recursive: true, force: true });
});

test("run_shell refuses to rm -rf a repo or .git directory", async () => {
  const out = await executeRickSecurityTool("run_shell", { command: "rm -rf /home/omni/wt-security/.git" });
  assert.match(out, /^BLOCKED:.*deletes a repo or \.git directory/);
});

test("run_shell refuses a force-push over main/master", async () => {
  const out = await executeRickSecurityTool("run_shell", { command: "git push --force origin main" });
  assert.match(out, /^BLOCKED:.*force-pushes over main\/master/);
});

test("run_shell refuses git reset --hard", async () => {
  const out = await executeRickSecurityTool("run_shell", { command: "git reset --hard HEAD~1" });
  assert.match(out, /^BLOCKED:.*reset --hard/);
});

test("run_shell still allows an ordinary rm -rf of a scratch directory", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rick-sectools-scratch-"));
  const out = await executeRickSecurityTool("run_shell", { command: `rm -rf ${dir}/sub && mkdir ${dir}/sub` });
  assert.doesNotMatch(out, /^BLOCKED:/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("ask_morty reports a clear error when Morty's token file is missing", async () => {
  const prevFile = process.env.MORTY_INTERNAL_TOKEN_FILE;
  process.env.MORTY_INTERNAL_TOKEN_FILE = "/tmp/rick-sectools-test-no-such-token-file";
  const mod = await import(`../lib/rick-security-tools.js?cachebust=${Date.now()}`);
  const out = await mod.executeRickSecurityTool("ask_morty", { message: "hi" });
  assert.match(out, /error: can't reach Morty/);
  if (prevFile === undefined) delete process.env.MORTY_INTERNAL_TOKEN_FILE;
  else process.env.MORTY_INTERNAL_TOKEN_FILE = prevFile;
});

test("ask_morty requires a non-empty message", async () => {
  const out = await executeRickSecurityTool("ask_morty", { message: "" });
  assert.match(out, /^error: message is required/);
});

test("read_file refuses a secrets file by name, and nothing from it is returned", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rick-sectools-secret-"));
  try {
    for (const name of ["hermes.env", ".env", ".env.local"]) {
      const p = path.join(dir, name);
      fs.writeFileSync(p, "API_KEY=supersecret\n");
      const out = await executeRickSecurityTool("read_file", { path: p });
      assert.match(out, /^BLOCKED: .* is a secrets file/);
      assert.doesNotMatch(out, /supersecret/);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the refused-command list is a seat belt, not a wall: another spelling runs, and the repo comes back from the spare copy made first", async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "rick-sectools-backup-"));
  const repo = path.join(base, "demo-repo");
  fs.mkdirSync(repo);
  const git = (cwd, ...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd, encoding: "utf8" }).trim();
  git(repo, "init", "-q", "-b", "main");
  fs.writeFileSync(path.join(repo, "a.txt"), "committed work\n");
  git(repo, "add", "-A");
  git(repo, "commit", "-q", "-m", "work worth keeping");
  process.env.RICK_BACKUP_REPOS = repo;
  process.env.RICK_REPO_BACKUP_DIR = path.join(base, "backups");
  try {
    // the plain spelling is refused and nothing is deleted
    assert.match(await executeRickSecurityTool("run_shell", { command: `rm -rf ${repo}/.git` }), /^BLOCKED: /);
    assert.equal(fs.existsSync(path.join(repo, ".git")), true);
    // the Inspector's own probe (2026-12-20): this spelling is not recognised, so it runs
    const out = await executeRickSecurityTool("run_shell", { command: `find ${repo} -name .git -exec rm -r -f {} +` });
    assert.match(out, /^exit 0/);
    assert.equal(fs.existsSync(path.join(repo, ".git")), false);
    // recovery: the spare copy was refreshed before the command ran
    const restored = path.join(base, "restored");
    git(base, "clone", "-q", path.join(base, "backups", "demo-repo.git"), restored);
    assert.equal(git(restored, "log", "--format=%s", "-1", "origin/main"), "work worth keeping");
    assert.equal(fs.readFileSync(path.join(restored, "a.txt"), "utf8"), "committed work\n");
  } finally {
    delete process.env.RICK_BACKUP_REPOS;
    delete process.env.RICK_REPO_BACKUP_DIR;
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test("a secrets file is refused under every spelling: a link to it, a ../ path, a ~/ path, and any file in a secrets folder", async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "rick-sectools-secret-"));
  const home = path.join(base, "home");
  fs.mkdirSync(path.join(home, "cfg"), { recursive: true });
  fs.mkdirSync(path.join(home, "work", "deep"), { recursive: true });
  fs.mkdirSync(path.join(home, ".ssh"));
  const SECRET = "STAND-IN-SECRET-VALUE-0000";
  fs.writeFileSync(path.join(home, "cfg", "hermes.env"), `OLLAMA_API_KEY=${SECRET}\n`);
  fs.writeFileSync(path.join(home, ".ssh", "config"), `Host x ${SECRET}\n`);
  fs.symlinkSync(path.join(home, "cfg", "hermes.env"), path.join(home, "work", "notes.txt"));
  fs.symlinkSync(path.join(home, ".ssh"), path.join(home, "work", "folder-link"));
  const oldHome = process.env.HOME;
  process.env.HOME = home;
  try {
    const spellings = [
      path.join(home, "work", "notes.txt"), // a link with a harmless name
      `${home}/work/deep/../../cfg/hermes.env`, // a ../ path
      "~/cfg/hermes.env", // a ~/ path
      path.join(home, ".ssh", "config"), // a harmless name inside a secrets folder
      path.join(home, "work", "folder-link", "config"), // the same folder through a link
    ];
    for (const p of spellings) {
      const read = await executeRickSecurityTool("read_file", { path: p });
      assert.match(read, /^BLOCKED: /, `read ${p}`);
      assert.doesNotMatch(read, new RegExp(SECRET), `read ${p}`);
      assert.match(await executeRickSecurityTool("write_file", { path: p, content: "overwritten" }), /^BLOCKED: /, `write ${p}`);
    }
    // nothing on disk changed
    assert.equal(fs.readFileSync(path.join(home, "cfg", "hermes.env"), "utf8"), `OLLAMA_API_KEY=${SECRET}\n`);
    assert.equal(fs.readFileSync(path.join(home, ".ssh", "config"), "utf8"), `Host x ${SECRET}\n`);
    // an ordinary file beside them still reads
    fs.writeFileSync(path.join(home, "work", "plain.txt"), "plain\n");
    assert.equal(await executeRickSecurityTool("read_file", { path: path.join(home, "work", "plain.txt") }), "plain\n");
  } finally {
    process.env.HOME = oldHome;
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test("only Michael's own message or his button can keep or throw away the sandbox's changes", async () => {
  assert.equal(sandboxDecisionFromMessage("I like it, make the change"), "apply");
  assert.equal(sandboxDecisionFromMessage("alright commit"), "apply");
  assert.equal(sandboxDecisionFromMessage("ok make the app"), "apply");
  assert.equal(sandboxDecisionFromMessage("no, throw it away"), "discard");
  assert.equal(sandboxDecisionFromMessage("what changed?"), null);
  const names = (text) => rickToolsFor(false, text).map((t) => t.function.name);
  assert.ok(!names("what changed?").includes("apply_sandbox_changes"));
  assert.ok(!names("what changed?").includes("discard_sandbox"));
  assert.ok(names("make the change").includes("apply_sandbox_changes"));
  assert.ok(!names("make the change").includes("discard_sandbox"));
  assert.ok(names("throw it away").includes("discard_sandbox"));
  for (const name of ["apply_sandbox_changes", "discard_sandbox"]) {
    assert.match(await executeRickSecurityTool(name, {}, { userText: "what changed?" }), /^Not run: Michael has not said/);
    assert.match(await executeRickSecurityTool(name, {}), /^Not run: Michael has not said/);
  }
  // saying keep does not allow throwing away, and the other way round
  assert.match(await executeRickSecurityTool("discard_sandbox", {}, { userText: "make the change" }), /^Not run: /);
  assert.match(await executeRickSecurityTool("apply_sandbox_changes", {}, { userText: "throw it away" }), /^Not run: /);
});
