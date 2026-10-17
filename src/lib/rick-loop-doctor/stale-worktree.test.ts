import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { clearStaleWorktree, isDoctorWorktreePath } from "./stale-worktree";

const made: string[] = [];
after(() => {
  for (const d of made) fs.rmSync(d, { recursive: true, force: true });
});
const git = (cwd: string, ...a: string[]) => execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...a], { cwd, encoding: "utf8" }).trim();

test("a leftover gate worktree no longer blocks the next git worktree add", () => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "sw-repo-"));
  made.push(repo);
  git(repo, "init", "-q", "-b", "main", ".");
  fs.writeFileSync(path.join(repo, "a"), "1");
  git(repo, "add", "-A");
  git(repo, "commit", "-q", "-m", "c");
  const head = git(repo, "rev-parse", "HEAD");
  const wt = "/tmp/rick-doctor-pr-987654";
  made.push(wt);
  git(repo, "worktree", "add", "--detach", wt, head);
  assert.throws(() => git(repo, "worktree", "add", "--detach", wt, head), /already exists|already registered|is not empty/i, "this is the failure the scheduled doctor hit");
  assert.equal(clearStaleWorktree(repo, wt), true);
  git(repo, "worktree", "add", "--detach", wt, head);
  assert.ok(fs.existsSync(path.join(wt, "a")));
  assert.equal(clearStaleWorktree(repo, wt), true);
  assert.equal(clearStaleWorktree(repo, wt), false, "nothing left to clear");
});

test("only the doctor's own throwaway folders can be cleared", () => {
  assert.equal(isDoctorWorktreePath("/tmp/rick-doctor-pr-712"), true);
  for (const bad of ["/home/omni", "/tmp", "/tmp/rick-doctor-pr-", "/tmp/other-712", "/tmp/x/../home", "/home/omni/rick-doctor-pr-1"]) assert.equal(isDoctorWorktreePath(bad), false, bad);
  assert.throws(() => clearStaleWorktree("/tmp", "/home/omni"), /refusing/);
});

test("wiring: the gate publish clears the leftover before adding the worktree", () => {
  const raw = fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../scripts/rick-loop-doctor.mts"), "utf8");
  const code = raw.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const clear = code.indexOf("clearStaleWorktree(repo, wt)");
  const add = code.indexOf('git(["worktree", "add", "--detach", wt, prepared.head])');
  assert.ok(clear > 0 && add > clear);
});
