/**
 * Overnight batch: three waiting gates stop the launch, disjoint tasks may run,
 * overlapping tasks stay queued, and a clean rebase moves the later branch.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  countWaitingGates,
  gatesNeedingRebase,
  pathsOverlap,
  rebaseBranchOnto,
  selectOvernightTask,
} from "../src/lib/rick-worker-orchestrator/overnight.ts";

assert.equal(pathsOverlap(["control-center/lib/worker-status.js"], ["scripts/ntfy-push.mjs"]), false);
assert.equal(pathsOverlap(["control-center/lib"], ["control-center/lib/nav.js"]), true);
assert.equal(pathsOverlap([], ["scripts/ntfy-push.mjs"]), true);

const tasks = [
  { task_id: "a", roadmap_item: "worker-status", state: "WAITING_HUMAN_FOREGROUND", priority: 1, created_at: "1" },
  { task_id: "b", roadmap_item: "cc-roadmap-view", state: "BLOCKED_DEPENDENCY", priority: 2, created_at: "2" },
  { task_id: "c", roadmap_item: "ntfy-phone", state: "BLOCKED_DEPENDENCY", priority: 3, created_at: "3" },
];
const one = selectOvernightTask({
  tasks,
  openRoadmapItems: ["worker-status"],
  waitingGateCount: 1,
});
assert.equal(one.task_id, "b");
const full = selectOvernightTask({
  tasks,
  openRoadmapItems: ["worker-status"],
  waitingGateCount: 3,
});
assert.equal(full.reason, "SKIP_WAITING_GATE_CAP");
const overlap = selectOvernightTask({
  tasks: [{ task_id: "d", roadmap_item: "worker-status", state: "READY", priority: 1, created_at: "1" }],
  openRoadmapItems: ["worker-status"],
  waitingGateCount: 1,
});
assert.equal(overlap.reason, "SKIP_FILE_OVERLAP");
assert.equal(
  countWaitingGates([
    { status: "PENDING", gate_type: "PR_MERGE" },
    { status: "APPROVED", gate_type: "PR_MERGE" },
    { status: "CONSUMED", gate_type: "PR_MERGE" },
    { status: "PENDING", gate_type: "DETAILS_ONLY" },
  ]),
  2,
);

const main = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const other = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
const drifted = gatesNeedingRebase(
  [
    { status: "PENDING", gate_type: "PR_MERGE", bound_base_sha: other, created_at: "2", pr_number: 2 },
    { status: "PENDING", gate_type: "PR_MERGE", bound_base_sha: main, created_at: "1", pr_number: 1 },
    { status: "APPROVED", gate_type: "PR_MERGE", bound_base_sha: other, created_at: "3", pr_number: 3 },
  ],
  main,
);
assert.equal(drifted.length, 1);
assert.equal(drifted[0].pr_number, 2);

const repo = await mkdtemp(path.join(tmpdir(), "rick-overnight-"));
const git = (args) => execFileSync("git", args, { cwd: repo, encoding: "utf8" });
git(["init", "-b", "main"]);
git(["config", "user.email", "root@michaelpc.localdomain"]);
git(["config", "user.name", "root"]);
await writeFile(path.join(repo, "a.txt"), "one\n");
git(["add", "a.txt"]);
git(["commit", "-m", "base"]);
const base = git(["rev-parse", "HEAD"]).trim();
git(["checkout", "-b", "cursor/later"]);
await writeFile(path.join(repo, "b.txt"), "later\n");
git(["add", "b.txt"]);
git(["commit", "-m", "later"]);
git(["checkout", "main"]);
await writeFile(path.join(repo, "a.txt"), "two\n");
git(["add", "a.txt"]);
git(["commit", "-m", "main moved"]);
const moved = rebaseBranchOnto({ repoDir: repo, branch: "cursor/later", onto: "main" });
assert.equal(moved.ok, true);
if (moved.ok) assert.notEqual(moved.head, base);

const clash = await mkdtemp(path.join(tmpdir(), "rick-overnight-clash-"));
const gitClash = (args) => execFileSync("git", args, { cwd: clash, encoding: "utf8" });
gitClash(["init", "-b", "main"]);
gitClash(["config", "user.email", "root@michaelpc.localdomain"]);
gitClash(["config", "user.name", "root"]);
await mkdir(clash, { recursive: true });
await writeFile(path.join(clash, "a.txt"), "one\n");
gitClash(["add", "a.txt"]);
gitClash(["commit", "-m", "base"]);
gitClash(["checkout", "-b", "cursor/clash"]);
await writeFile(path.join(clash, "a.txt"), "branch\n");
gitClash(["add", "a.txt"]);
gitClash(["commit", "-m", "branch"]);
gitClash(["checkout", "main"]);
await writeFile(path.join(clash, "a.txt"), "main\n");
gitClash(["add", "a.txt"]);
gitClash(["commit", "-m", "main"]);
const conflict = rebaseBranchOnto({ repoDir: clash, branch: "cursor/clash", onto: "main" });
assert.equal(conflict.ok, false);
if (!conflict.ok) assert.equal(conflict.reason, "CONFLICT");

console.log("RICK_OVERNIGHT_SMOKE=PASS");
