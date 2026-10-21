/**
 * L-002, approved-gate route, through the real code (rebasePrBranchAndCarry) with a temporary bare origin, clones, a temporary gate folder and a temporary Hermes folder: a real conflict is recorded under
 * the pull request and its head (the record the gate-publish route also uses) and obeyed: the same head is not tried again.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { applyDiscordDecision, attachDiscordMessageId, createDurableHumanGate, loadHumanGate, recomputeCompleteDiffSha256 } from "./index";
import { rebasePrBranchAndCarry } from "./rebase-carry";
import { conflictsFile, readConflicts, recordConflict } from "@/lib/rick-loop-doctor/rebase-conflict";
import { stablePatchId } from "./patch-id";

const ENV = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t", GIT_CONFIG_GLOBAL: "/dev/null" } as NodeJS.ProcessEnv;
const git = (cwd: string, ...a: string[]) => execFileSync("git", a, { cwd, env: ENV, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const channelBinding = { human_gate_channel_name: "#ricks-approvals" as const, human_gate_channel_id: "1555002829209600060", human_gate_channel_verified: true as const, live_gate_dispatch: "READY" as const, blocker: null };

/** Puts the clone's branch on the origin without `git push` (a sandbox may block pushes; a fixture that cannot be built throws here, in setup). */
const publish = (origin: string, repo: string, ref: string) => git(origin, "fetch", "-q", repo, `+refs/heads/${ref}:refs/heads/${ref}`);

async function setup(kind: "pr603" | "real-conflict" | "clean") {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "l034-carry-"));
  const keys = ["RICK_DISCORD_HUMAN_GATE_DIR", "RICK_DISCORD_HUMAN_GATE_DIR_EXCLUSIVE", "RICK_WAITING_TASKS_PATH", "HERMES_HOME"];
  const before = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  Object.assign(process.env, { RICK_DISCORD_HUMAN_GATE_DIR: path.join(root, "gates"), RICK_DISCORD_HUMAN_GATE_DIR_EXCLUSIVE: "1", RICK_WAITING_TASKS_PATH: path.join(root, "WAITING.json"), HERMES_HOME: path.join(root, "hermes") });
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


const gatesIn = (w: Awaited<ReturnType<typeof setup>>) => fs.readdirSync(path.join(w.root, "gates")).filter((f) => f.endsWith(".json")).length;

test("approved route, a real conflict: REGATE, the conflict is RECORDED under the pull request and its head, the old gate is stale, no successor, no ref moves", async () => {
  const w = await setup("real-conflict");
  try {
    const before = w.refs();
    const result = await rebasePrBranchAndCarry({ repoDir: w.repo, gate: w.approved, originMainSha: w.main });
    assert.deepEqual(result, { kind: "REGATE", reason: "REBASE_CONFLICT", old_gate_id: w.approved.gate_id });
    const rec = readConflicts(conflictsFile(path.join(w.root, "hermes")))["9603"];
    assert.equal(rec?.head, w.oldHead, "recorded under the approved head");
    assert.deepEqual(rec?.paths, ["f.txt"]);
    assert.equal((await loadHumanGate(w.approved.gate_id))!.status, "STALE");
    assert.deepEqual(w.refs(), before, "no ref moved");
    assert.equal(gatesIn(w), 1, "no successor gate");
  } finally {
    w.restore();
  }
});

test("approved route, the same pull request at the same head is not tried again: REGATE REBASE_CONFLICT_STOPPED instead of carrying a branch that would rebase cleanly, nothing moves (a record the gate-publish route wrote counts too)", async () => {
  const w = await setup("clean"); // this branch would rebase cleanly: only the record can make the route refuse it
  try {
    recordConflict(conflictsFile(path.join(w.root, "hermes")), 9603, w.oldHead, ["f.txt"]);
    const before = w.refs();
    const result = await rebasePrBranchAndCarry({ repoDir: w.repo, gate: w.approved, originMainSha: w.main });
    assert.deepEqual(result, { kind: "REGATE", reason: "REBASE_CONFLICT_STOPPED", old_gate_id: w.approved.gate_id });
    assert.deepEqual(w.refs(), before);
    assert.equal(gatesIn(w), 1);
    assert.equal((await loadHumanGate(w.approved.gate_id))!.status, "STALE");
  } finally {
    w.restore();
  }
});

test("approved route, a damaged record file: refused for this pass, the file is moved aside", async () => {
  const w = await setup("clean");
  try {
    const file = conflictsFile(path.join(w.root, "hermes"));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, "{ not json");
    const result = await rebasePrBranchAndCarry({ repoDir: w.repo, gate: w.approved, originMainSha: w.main });
    assert.deepEqual(result, { kind: "REGATE", reason: "REBASE_CONFLICT_STOPPED", old_gate_id: w.approved.gate_id });
    assert.ok(fs.readdirSync(path.dirname(file)).some((n) => n.startsWith("rebase-conflicts.json.unreadable-")), "the damaged file is kept");
  } finally {
    w.restore();
  }
});

