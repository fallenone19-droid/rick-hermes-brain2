/**
 * Phone/CC Approve uses the same land path as Discord and finishes well inside 5 minutes.
 * The origin binary and the gate store are fixtures. This does not merge a real pull request.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const root = mkdtempSync(path.join(tmpdir(), "rick-phone-land-"));
const repo = path.join(root, "repo");
const bare = path.join(root, "bare.git");
const gates = path.join(root, "gates");
const wakes = path.join(root, "wakes");
const waiting = path.join(root, "waiting.json");
const originBin = path.join(root, "origin");
mkdirSync(repo);
mkdirSync(gates);
mkdirSync(bare);
const gitEnv = {
  ...process.env,
  GIT_AUTHOR_NAME: "root",
  GIT_AUTHOR_EMAIL: "root@michaelpc.localdomain",
  GIT_COMMITTER_NAME: "root",
  GIT_COMMITTER_EMAIL: "root@michaelpc.localdomain",
};
const git = (args, cwd = repo) =>
  execFileSync("/usr/bin/git", args, { cwd, encoding: "utf8", env: gitEnv });
git(["init", "-q", "--bare", "-b", "main"], bare);
git(["init", "-q", "-b", "main"]);
writeFileSync(path.join(repo, "README"), "land\n");
git(["add", "README"]);
git(["commit", "-q", "-m", "base"]);
const base = git(["rev-parse", "HEAD"]).trim();
git(["remote", "add", "origin", bare]);
git(["push", "-q", "origin", "main"]);
writeFileSync(path.join(repo, "README"), "feature\n");
git(["commit", "-q", "-am", "feature"]);
const head = git(["rev-parse", "HEAD"]).trim();
const diff = execFileSync("/usr/bin/git", ["-c", "diff.renames=true", "-c", "diff.noprefix=false", "-c", "core.autocrlf=false", "-c", "core.eol=lf", "diff", "--binary", "--full-index", `${base}..${head}`], { cwd: repo });
const boundDiff = createHash("sha256").update(diff).digest("hex");
git(["update-ref", "refs/remotes/origin/main", base]);
git(["push", "-q", "origin", `${base}:refs/heads/main`]);
writeFileSync(
  originBin,
  `#!/bin/bash
if [[ "$1" == "pr" && "$2" == "view" ]]; then
  if [[ "$*" == *mergeCommitSha* ]]; then
    printf '%s\n' '{"status":"merged","number":9001,"mergeCommitSha":"${head}","baseRef":"main","baseSha":"${base}","headSha":"${head}","headRef":"cursor/phone-approve-land-fixture"}'
  else
    printf '%s\n' '{"status":"open","number":9001,"baseRef":"main","baseSha":"${base}","headSha":"${head}","headRef":"cursor/phone-approve-land-fixture"}'
  fi
  exit 0
fi
if [[ "$1" == "pr" && "$2" == "merge" ]]; then
  /usr/bin/git -C '${repo}' push -q origin ${head}:refs/heads/main
  exit 0
fi
exit 1
`,
);
execFileSync("chmod", ["+x", originBin]);

process.env.RICK_DISCORD_HUMAN_GATE_DIR = gates;
process.env.RICK_DISCORD_HUMAN_GATE_DIR_EXCLUSIVE = "1";
process.env.RICK_CONTROLLER_WAKE_INBOX = wakes;
process.env.RICK_WAITING_TASKS_PATH = waiting;
process.env.RICK_ORIGIN_BIN = originBin;
process.env.RICK_CC_WAKE_SPAWN = "0";
process.env.RICK_POST_APPROVE_AUTO_SYNC_DIR = path.join(root, "auto-sync");
process.env.RICK_PC_MERGE_CC_DIR = path.join(root, "merge-reports");
delete process.env.CURSOR_AGENT;

const { decideDiscordGate } = await import("../control-center/lib/discord-gate-inbox.js");
const { landApprovedGates } = await import("../src/lib/rick-loop-doctor/land-approved.ts");

const gateId = "dhg_c0ffee00aa01bb";
const pending = {
  schemaVersion: 1,
  kind: "discord_human_gate_v1",
  gate_id: gateId,
  gate_type: "PR_MERGE",
  roadmap_item: "phone-approve-land",
  stage_id: "phone-approve-land",
  task_id: null,
  requested_action: "MERGE_APPROVED_PR",
  scope: "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD",
  pr_number: 9001,
  branch: "cursor/phone-approve-land-fixture",
  bound_head: head,
  bound_diff_sha256: boundDiff,
  bound_base_ref: "main",
  bound_base_sha: base,
  supervisor_review_id: "sup_fixture",
  supervisor_verdict: "APPROVE",
  normalized_internal_verdict: "APPROVE",
  status: "PENDING",
  human_gate_channel_id: "1555002829209600060",
  human_gate_channel_verified: true,
  walls: {},
};
writeFileSync(path.join(gates, `${gateId}.json`), JSON.stringify(pending));

const started = Date.now();
const approved = decideDiscordGate({
  gateId,
  decision: "APPROVE",
  actor: "michael",
  env: process.env,
});
assert.equal(approved.ok, true);
const wakeFile = readFileSync(path.join(wakes, `cwe_${gateId.slice(4, 20)}.json`), "utf8");
const wake = JSON.parse(wakeFile);
assert.equal(wake.wake_reason, "HUMAN_GATE_APPROVED");
assert.equal(wake.source, "apply_discord_decision");
assert.equal(wake.authority, "NOTIFICATION_ONLY_NOT_AUTHORITY");
assert.equal(wake.forbidden_payload.merge_instruction, null);

const lines = await landApprovedGates({
  repoDir: repo,
  gates: [JSON.parse(readFileSync(path.join(gates, `${gateId}.json`), "utf8"))],
});
const elapsed = Date.now() - started;
const landed = JSON.parse(readFileSync(path.join(gates, `${gateId}.json`), "utf8"));
assert.equal(landed.status, "CONSUMED", lines.join(" | "));
assert.ok(elapsed < 5 * 60 * 1000, `land took ${elapsed}ms`);
console.log(`PHONE_APPROVE_LAND_SMOKE=PASS elapsed_ms=${elapsed}`);
