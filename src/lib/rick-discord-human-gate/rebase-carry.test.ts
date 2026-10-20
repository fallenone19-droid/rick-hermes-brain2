/**
 * L-034, approved-gate route, through the real code (rebasePrBranchAndCarry) with a temporary bare origin, clones and a temporary gate folder. PR 603's shape: a rebase stops in the branch's
 * FIRST commit (it edits a file main also edited), but a later commit reverts that edit, so the finished branch merges with main cleanly and its patch is unchanged.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { applyDiscordDecision, attachDiscordMessageId, createDurableHumanGate, loadHumanGate, recomputeCompleteDiffSha256 } from "./index";
import { queueRefusalReason, rebasePrBranchAndCarry } from "./rebase-carry";
import { L034_MARKER } from "@/lib/rick-loop-doctor/merge-main-fallback";
import { stablePatchId } from "./patch-id";

const ENV = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t", GIT_CONFIG_GLOBAL: "/dev/null" } as NodeJS.ProcessEnv;
const git = (cwd: string, ...a: string[]) => execFileSync("git", a, { cwd, env: ENV, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const channelBinding = { human_gate_channel_name: "#ricks-approvals" as const, human_gate_channel_id: "1555002829209600060", human_gate_channel_verified: true as const, live_gate_dispatch: "READY" as const, blocker: null };

/** Puts the clone's branch on the origin without `git push` (a sandbox may block pushes; a fixture that cannot be built throws here, in setup). */
const publish = (origin: string, repo: string, ref: string) => git(origin, "fetch", "-q", repo, `+refs/heads/${ref}:refs/heads/${ref}`);

async function setup(kind: "pr603" | "real-conflict" | "clean") {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "l034-carry-"));
  const keys = ["RICK_DISCORD_HUMAN_GATE_DIR", "RICK_DISCORD_HUMAN_GATE_DIR_EXCLUSIVE", "RICK_WAITING_TASKS_PATH"];
  const before = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  Object.assign(process.env, { RICK_DISCORD_HUMAN_GATE_DIR: path.join(root, "gates"), RICK_DISCORD_HUMAN_GATE_DIR_EXCLUSIVE: "1", RICK_WAITING_TASKS_PATH: path.join(root, "WAITING.json") });
  const restore = () => {
    for (const k of keys) before[k] === undefined ? delete process.env[k] : (process.env[k] = before[k]);
    fs.rmSync(root, { recursive: true, force: true });
  };
  const origin = path.join(root, "origin.git");
  const repo = path.join(root, "repo");
  git(root, "init", "-q", "--bare", "-b", "main", origin);
  git(root, "clone", "-q", origin, repo);
  fs.writeFileSync(path.join(repo, "f.txt"), "base\n");
  git(repo, "add", ".");
  git(repo, "commit", "-q", "-m", "base");
  publish(origin, repo, "main");
  const oldBase = git(repo, "rev-parse", "HEAD");
  git(repo, "checkout", "-q", "-b", "pr-branch");
  const edit = (f: string, t: string, m: string) => { fs.writeFileSync(path.join(repo, f), t); git(repo, "add", "."); git(repo, "commit", "-q", "-m", m); };
  if (kind === "pr603") {
    edit("f.txt", "A\n", "pr first edits f.txt");
    edit("f.txt", "base\n", "pr second reverts it");
    edit("g.txt", "mine\n", "pr adds g.txt");
  } else if (kind === "real-conflict") {
    edit("f.txt", "branch text\n", "pr edits f.txt");
  } else {
    edit("g.txt", "mine\n", "pr adds g.txt");
  }
  publish(origin, repo, "pr-branch");
  const oldHead = git(repo, "rev-parse", "HEAD");
  git(repo, "checkout", "-q", "main");
  fs.writeFileSync(path.join(repo, "f.txt"), kind === "clean" ? "base\n" : "main text\n");
  if (kind === "clean") fs.writeFileSync(path.join(repo, "h.txt"), "main moved\n");
  git(repo, "add", ".");
  git(repo, "commit", "-q", "-m", "main moves");
  publish(origin, repo, "main");
  git(repo, "fetch", "-q", "origin");
  const main = git(repo, "rev-parse", "origin/main");
  const gate = await createDurableHumanGate({
    roadmap_item: "l034-carry", stage_id: "stage_l034", task_id: "rt_l034", run_id: "run_l034", scope: "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD", pr_number: 9603, branch: "pr-branch",
    bound_head: oldHead, bound_diff_sha256: recomputeCompleteDiffSha256({ repoDir: repo, baseCommit: oldBase, remoteHead: oldHead }), bound_base_ref: "main", bound_base_sha: oldBase,
    bound_patch_id: stablePatchId(repo, oldBase, oldHead), supervisor_review_id: "sup_l034", supervisor_verdict: "APPROVE", channelBinding,
  });
  await attachDiscordMessageId(gate.gate_id, "1557000000000009603");
  await applyDiscordDecision(gate.gate_id, "APPROVE", "michael");
  const approved = (await loadHumanGate(gate.gate_id))!;
  const refs = () => ({ main: git(origin, "rev-parse", "refs/heads/main"), branch: git(origin, "rev-parse", "refs/heads/pr-branch") });
  return { root, repo, origin, main, oldHead, approved, refs, restore };
}

test("PR 603's shape, approved route: the rebase stops in the first commit, main is merged into the branch instead, the patch is unchanged, the old gate goes stale and ONE successor carries Michael's approval", async () => {
  const w = await setup("pr603");
  try {
    let rebaseStops = true;
    try { git(w.repo, "checkout", "-q", "--detach", w.oldHead); git(w.repo, "rebase", w.main); rebaseStops = false; } catch { git(w.repo, "rebase", "--abort"); }
    assert.equal(rebaseStops, true, "the fixture really makes the plain rebase stop");
    const before = w.refs();
    const result = await rebasePrBranchAndCarry({ repoDir: w.repo, gate: w.approved, originMainSha: w.main });
    assert.equal(result.kind, "CARRIED", JSON.stringify(result));
    if (result.kind !== "CARRIED") return;
    assert.equal(result.successor.approved_by, "michael");
    assert.equal(result.successor.approval_carried_from, w.approved.gate_id);
    assert.equal(result.successor.status, "APPROVED");
    assert.equal((await loadHumanGate(w.approved.gate_id))!.status, "STALE", "the old gate is stale");
    const after = w.refs();
    assert.equal(after.main, before.main, "main is untouched");
    assert.equal(after.branch, result.new_head);
    assert.equal(git(w.repo, "rev-list", "--parents", "-n", "1", result.new_head).split(" ").length, 3, "the branch got a merge commit");
  } finally {
    w.restore();
  }
});

test("approved route, a real conflict: REGATE with REBASE_CONFLICT, only the old gate becomes stale, no successor approval, no ref moves", async () => {
  const w = await setup("real-conflict");
  try {
    const before = w.refs();
    const result = await rebasePrBranchAndCarry({ repoDir: w.repo, gate: w.approved, originMainSha: w.main });
    assert.deepEqual(result, { kind: "REGATE", reason: "REBASE_CONFLICT", old_gate_id: w.approved.gate_id });
    assert.equal((await loadHumanGate(w.approved.gate_id))!.status, "STALE");
    assert.deepEqual(w.refs(), before, "no ref moved");
    const gatesDir = path.join(w.root, "gates");
    assert.equal(fs.readdirSync(gatesDir).filter((f) => f.endsWith(".json")).length, 1, "no successor gate was created");
  } finally {
    w.restore();
  }
});

test("approved route, the remote head moved after approval: refused as PR_HEAD_MOVED_AFTER_APPROVAL, nothing is carried and nothing is pushed", async () => {
  const w = await setup("clean");
  try {
    git(w.repo, "checkout", "-q", "pr-branch");
    fs.writeFileSync(path.join(w.repo, "extra.txt"), "unreviewed\n");
    git(w.repo, "add", ".");
    git(w.repo, "commit", "-q", "-m", "someone pushes after approval");
    publish(w.origin, w.repo, "pr-branch");
    const before = w.refs();
    const result = await rebasePrBranchAndCarry({ repoDir: w.repo, gate: w.approved, originMainSha: w.main });
    assert.deepEqual(result, { kind: "REGATE", reason: "PR_HEAD_MOVED_AFTER_APPROVAL", old_gate_id: w.approved.gate_id });
    assert.deepEqual(w.refs(), before);
    assert.equal(fs.readdirSync(path.join(w.root, "gates")).filter((f) => f.endsWith(".json")).length, 1);
  } finally {
    w.restore();
  }
});

test("L-034 is a line the code prints, approved route: the rebase stops, the merge fallback fails although a plain merge of main is clean: REGATE carries the flag, the merge queue's reason names the L034 line, nothing moves; a real conflict has no flag", async () => {
  const w = await setup("pr603");
  try {
    for (const name of ["pre-merge-commit", "pre-commit"]) fs.writeFileSync(path.join(w.repo, ".git", "hooks", name), "#!/bin/sh\nexit 1\n", { mode: 0o755 }); // the merge fallback cannot commit, a plain merge of main stays clean
    const before = w.refs();
    const result = await rebasePrBranchAndCarry({ repoDir: w.repo, gate: w.approved, originMainSha: w.main });
    assert.deepEqual(result, { kind: "REGATE", reason: "REBASE_CONFLICT", old_gate_id: w.approved.gate_id, gaveUpWithCleanMerge: true });
    if (result.kind !== "REGATE") return;
    assert.equal(queueRefusalReason(result), `REGATE_REBASE_CONFLICT; ${L034_MARKER}`);
    assert.deepEqual(w.refs(), before, "no ref moved");
  } finally {
    w.restore();
  }
  const real = await setup("real-conflict");
  try {
    const result = await rebasePrBranchAndCarry({ repoDir: real.repo, gate: real.approved, originMainSha: real.main });
    if (result.kind !== "REGATE") throw new Error(JSON.stringify(result));
    assert.equal(queueRefusalReason(result), "REGATE_REBASE_CONFLICT", "a real conflict does not carry the L034 line");
  } finally {
    real.restore();
  }
});
