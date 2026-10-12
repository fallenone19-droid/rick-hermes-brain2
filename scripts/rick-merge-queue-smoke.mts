/**
 * Merge queue: approved gates land one at a time in approval order, with no manual step.
 * After each land, the next approved PR is rebased onto main and its `git patch-id --stable`
 * is compared with the approved change: same → approval carried and landed; changed → re-gate.
 * The origin binary, remote and gate store are fixtures. This does not merge a real pull request.
 * The code under test runs with NO git identity (like the PC): empty HOME, no global or system
 * config, user.useConfigOnly=true. Only the fixture setup and the fake Origin server have one.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const root = mkdtempSync(path.join(tmpdir(), "rick-merge-queue-"));
const repo = path.join(root, "repo");
const bare = path.join(root, "bare.git");
const gates = path.join(root, "gates");
const prs = path.join(root, "prs.json");
const originBin = path.join(root, "origin");
mkdirSync(repo);
mkdirSync(gates);
mkdirSync(bare);
const fixtureIdentity = {
  GIT_AUTHOR_NAME: "fixture",
  GIT_AUTHOR_EMAIL: "fixture@test",
  GIT_COMMITTER_NAME: "fixture",
  GIT_COMMITTER_EMAIL: "fixture@test",
};
// No identity anywhere for the code under test: git must not guess one from the user or host.
const emptyHome = path.join(root, "home");
mkdirSync(emptyHome);
for (const key of ["GIT_AUTHOR_NAME", "GIT_AUTHOR_EMAIL", "GIT_COMMITTER_NAME", "GIT_COMMITTER_EMAIL", "EMAIL"]) delete process.env[key];
Object.assign(process.env, {
  HOME: emptyHome,
  XDG_CONFIG_HOME: emptyHome,
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_CONFIG_COUNT: "1",
  GIT_CONFIG_KEY_0: "user.useConfigOnly",
  GIT_CONFIG_VALUE_0: "true",
});
const fixtureEnv = { ...process.env, ...fixtureIdentity };
const git = (args: string[], cwd = repo) => execFileSync("/usr/bin/git", args, { cwd, encoding: "utf8", env: fixtureEnv }).trim();
// Guard: without the loop's own identity, a commit here must fail like it did on the PC.
assert.throws(
  () => execFileSync("/usr/bin/git", ["-C", root, "var", "GIT_COMMITTER_IDENT"], { env: process.env, stdio: "pipe" }),
  "the smoke must run without a global git identity",
);
const lines = (n: number, tag: string) => Array.from({ length: n }, (_, i) => `${tag} line ${i + 1}`).join("\n") + "\n";

git(["init", "-q", "--bare", "-b", "main"], bare);
git(["init", "-q", "-b", "main"]);
writeFileSync(path.join(repo, "a.txt"), lines(12, "a"));
writeFileSync(path.join(repo, "b.txt"), lines(12, "b"));
git(["add", "."]);
git(["commit", "-q", "-m", "base"]);
const base = git(["rev-parse", "HEAD"]);
git(["remote", "add", "origin", bare]);
git(["push", "-q", "origin", "main"]);

function branchWith(branch: string, file: string, lineNo: number) {
  git(["checkout", "-q", "-b", branch, base]);
  const p = path.join(repo, file);
  const body = readFileSync(p, "utf8").split("\n");
  body[lineNo - 1] = `${body[lineNo - 1]} changed by ${branch}`;
  writeFileSync(p, body.join("\n"));
  git(["commit", "-q", "-am", branch]);
  git(["push", "-q", "origin", branch]);
  const head = git(["rev-parse", "HEAD"]);
  git(["checkout", "-q", "main"]);
  return head;
}
// PR 9101 edits a.txt line 1. PR 9102 edits b.txt. PR 9103 edits a.txt line 3 (inside 9101's context).
const heads: Record<number, string> = {
  9101: branchWith("cursor/queue-a1", "a.txt", 1),
  9102: branchWith("cursor/queue-b", "b.txt", 6),
  9103: branchWith("cursor/queue-a3", "a.txt", 3),
};
const branches: Record<number, string> = { 9101: "cursor/queue-a1", 9102: "cursor/queue-b", 9103: "cursor/queue-a3" };
writeFileSync(prs, JSON.stringify(Object.fromEntries(Object.entries(branches).map(([n, b]) => [n, { branch: b, merged: null }]))));

// Fake Origin CLI: reads live refs from the bare remote; `pr merge` merges --no-ff into main.
writeFileSync(
  originBin,
  `#!/usr/bin/env node
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const [cmd, sub, num] = process.argv.slice(2);
const state = JSON.parse(fs.readFileSync(${JSON.stringify(prs)}, "utf8"));
const pr = state[num];
const g = (args, cwd) => execFileSync("/usr/bin/git", args, { cwd, encoding: "utf8", env: { ...process.env, ...${JSON.stringify(fixtureIdentity)} } }).trim();
const ref = (r) => g(["rev-parse", r], ${JSON.stringify(bare)});
if (cmd !== "pr" || !pr) process.exit(1);
if (sub === "view") {
  const headSha = ref("refs/heads/" + pr.branch);
  process.stdout.write(JSON.stringify({
    number: Number(num), status: pr.merged ? "merged" : "open", baseRef: "main", baseSha: ref("refs/heads/main"),
    headSha, headRef: pr.branch, mergeCommitSha: pr.merged,
  }) + "\\n");
  process.exit(0);
}
if (sub === "merge") {
  const wt = fs.mkdtempSync("/tmp/rick-merge-queue-merge-");
  g(["clone", "-q", ${JSON.stringify(bare)}, wt]);
  g(["fetch", "-q", "origin", pr.branch], wt);
  g(["merge", "--no-ff", "-q", "-m", "Merge #" + num, "FETCH_HEAD"], wt);
  g(["push", "-q", "origin", "HEAD:refs/heads/main"], wt);
  pr.merged = g(["rev-parse", "HEAD"], wt);
  fs.writeFileSync(${JSON.stringify(prs)}, JSON.stringify(state));
  fs.appendFileSync(${JSON.stringify(path.join(root, "merge-order.txt"))}, num + "\\n");
  process.exit(0);
}
process.exit(0);
`,
);
execFileSync("chmod", ["+x", originBin]);

process.env.RICK_DISCORD_HUMAN_GATE_DIR = gates;
process.env.RICK_DISCORD_HUMAN_GATE_DIR_EXCLUSIVE = "1";
process.env.RICK_CONTROLLER_WAKE_INBOX = path.join(root, "wakes");
process.env.RICK_WAITING_TASKS_PATH = path.join(root, "waiting.json");
process.env.RICK_ORIGIN_BIN = originBin;
process.env.RICK_CC_WAKE_SPAWN = "0";
process.env.RICK_POST_APPROVE_AUTO_SYNC_DIR = path.join(root, "auto-sync");
process.env.RICK_PC_MERGE_CC_DIR = path.join(root, "merge-reports");
delete process.env.CURSOR_AGENT;

const { recomputeCompleteDiffSha256 } = await import("../src/lib/rick-discord-human-gate/remote-revalidate.ts");
const { landApprovedGates } = await import("../src/lib/rick-loop-doctor/land-approved.ts");

// Approval order: 9102 first, then 9101, then 9103.
const approvedAt: Record<number, string> = {
  9102: "2026-10-12T10:00:00.000Z",
  9101: "2026-10-12T10:01:00.000Z",
  9103: "2026-10-12T10:02:00.000Z",
};
const gateIds: Record<number, string> = {};
for (const n of [9101, 9102, 9103]) {
  const gateId = `dhg_00000000000${n}`;
  gateIds[n] = gateId;
  const gate = {
    schemaVersion: 1,
    kind: "discord_human_gate_v1",
    gate_id: gateId,
    gate_type: "PR_MERGE",
    roadmap_item: `merge-queue-${n}`,
    stage_id: `merge-queue-${n}`,
    task_id: null,
    run_id: `run_${n}`,
    requested_action: "MERGE_APPROVED_PR",
    scope: "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD",
    pr_number: n,
    branch: branches[n],
    bound_head: heads[n],
    bound_diff_sha256: recomputeCompleteDiffSha256({ repoDir: repo, baseCommit: base, remoteHead: heads[n] }),
    bound_base_ref: "main",
    bound_base_sha: base,
    supervisor_review_id: `sup_fixture_${n}`,
    supervisor_verdict: "APPROVE",
    normalized_internal_verdict: "APPROVE",
    status: "APPROVED",
    approved_by: "michael",
    approved_at: approvedAt[n],
    created_at: approvedAt[n],
    human_gate_channel_id: "1555002829209600060",
    human_gate_channel_verified: true,
    walls: {},
  };
  writeFileSync(path.join(gates, `${gateId}.json`), JSON.stringify(gate));
}

const readGates = () =>
  readdirSync(gates)
    .filter((name) => name.endsWith(".json"))
    .map((name) => JSON.parse(readFileSync(path.join(gates, name), "utf8")));

const out = await landApprovedGates({ repoDir: repo, gates: readGates() });
const order = readFileSync(path.join(root, "merge-order.txt"), "utf8").trim().split("\n");
const all = readGates();
const byId = (id: string) => all.find((g) => g.gate_id === id);

// Two approved PRs land in approval order with no manual step.
assert.deepEqual(order, ["9102", "9101"], out.join(" | "));
assert.equal(byId(gateIds[9102]).status, "CONSUMED");
// 9101: identical change after rebase → approval carried to a successor gate, which landed.
const carried = all.find((g) => g.approval_carried_from === gateIds[9101]);
assert.ok(carried, "9101 successor gate with approval_carried_from");
assert.equal(carried.status, "CONSUMED");
assert.equal(carried.approved_by, "michael");
assert.equal(byId(gateIds[9101]).status, "STALE");
// 9103: its context changed after 9101 landed → patch-id changed → not merged, needs re-approval.
assert.equal(byId(gateIds[9103]).status, "STALE");
assert.equal(byId(gateIds[9103]).stale_reason, "PATCH_ID_CHANGED");
assert.ok(!all.some((g) => g.approval_carried_from === gateIds[9103]), "9103 must not carry");
assert.ok(out.some((line) => line.includes("REGATE_PATCH_ID_CHANGED")), out.join(" | "));
assert.ok(out[0].startsWith("Checked for APPROVED gates: 3"), out[0]);
console.log("MERGE_QUEUE_SMOKE=PASS order=9102,9101 carried=9101 regate=9103");
