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
import { executeRickSecurityTool } from "../lib/rick-security-tools.js";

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
