/**
 * The scheduled pass starts in C:\Windows\System32. The doctor's land step must still land an
 * APPROVED gate there: no cwd-relative ".hermes" path (EACCES mkdir System32/.hermes).
 * Runs the real doctor (`--land-approved`) as a child with cwd = System32. The origin binary,
 * remote and gate store are fixtures. This does not merge a real pull request.
 */
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const root = mkdtempSync(path.join(tmpdir(), "rick-land-system32-"));
const repo = path.join(root, "repo");
const bare = path.join(root, "bare.git");
const hermes = path.join(root, "hermes");
const gates = path.join(hermes, "rick-discord-human-gates");
const stateRoot = path.join(root, "doctor-tree");
const originBin = path.join(root, "origin");
for (const dir of [repo, bare, gates, stateRoot]) mkdirSync(dir, { recursive: true });

// Read-only start dir: the real System32 when present, else a locked temp dir.
let startDir = "/mnt/c/Windows/System32";
if (!existsSync(startDir)) {
  startDir = path.join(root, "System32");
  mkdirSync(startDir);
  chmodSync(startDir, 0o555);
}

const gitEnv = {
  ...process.env,
  GIT_AUTHOR_NAME: "root",
  GIT_AUTHOR_EMAIL: "root@michaelpc.localdomain",
  GIT_COMMITTER_NAME: "root",
  GIT_COMMITTER_EMAIL: "root@michaelpc.localdomain",
};
const git = (args: string[], cwd = repo) => execFileSync("/usr/bin/git", args, { cwd, encoding: "utf8", env: gitEnv }).trim();
git(["init", "-q", "--bare", "-b", "main"], bare);
git(["init", "-q", "-b", "main"]);
writeFileSync(path.join(repo, "README"), "land\n");
git(["add", "README"]);
git(["commit", "-q", "-m", "base"]);
const base = git(["rev-parse", "HEAD"]);
git(["remote", "add", "origin", bare]);
git(["push", "-q", "origin", "main"]);
writeFileSync(path.join(repo, "README"), "feature\n");
git(["commit", "-q", "-am", "feature"]);
const head = git(["rev-parse", "HEAD"]);
const diff = execFileSync("/usr/bin/git", ["-c", "diff.renames=true", "-c", "diff.noprefix=false", "-c", "core.autocrlf=false", "-c", "core.eol=lf", "diff", "--binary", "--full-index", `${base}..${head}`], { cwd: repo });
const boundDiff = createHash("sha256").update(diff).digest("hex");
git(["update-ref", "refs/remotes/origin/main", base]);
writeFileSync(
  originBin,
  `#!/bin/bash
if [[ "$1" == "pr" && "$2" == "view" ]]; then
  printf '%s\\n' '{"status":"open","number":9201,"baseRef":"main","baseSha":"${base}","headSha":"${head}","headRef":"cursor/system32-fixture","mergeCommitSha":"${head}"}'
  exit 0
fi
if [[ "$1" == "pr" && "$2" == "merge" ]]; then
  /usr/bin/git -C '${repo}' push -q origin ${head}:refs/heads/main
  exit 0
fi
exit 1
`,
);
chmodSync(originBin, 0o755);

const gateId = "dhg_5e5732000000aa";
writeFileSync(
  path.join(gates, `${gateId}.json`),
  JSON.stringify({
    schemaVersion: 1,
    kind: "discord_human_gate_v1",
    gate_id: gateId,
    gate_type: "PR_MERGE",
    roadmap_item: "loop-land-system32",
    stage_id: "loop-land-system32",
    task_id: null,
    run_id: "run_system32",
    requested_action: "MERGE_APPROVED_PR",
    scope: "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD",
    pr_number: 9201,
    branch: "cursor/system32-fixture",
    bound_head: head,
    bound_diff_sha256: boundDiff,
    bound_base_ref: "main",
    bound_base_sha: base,
    supervisor_review_id: "sup_fixture",
    supervisor_verdict: "APPROVE",
    normalized_internal_verdict: "APPROVE",
    status: "APPROVED",
    approved_by: "michael",
    approved_at: new Date().toISOString(),
    human_gate_channel_id: "1555002829209600060",
    human_gate_channel_verified: true,
    walls: {},
  }),
);

// Like the watchdog: RICK_REPO_ROOT is the doctor tree. No waiting/wake path overrides, so the
// land step uses its default ".hermes" paths.
const env: NodeJS.ProcessEnv = {
  ...gitEnv,
  HERMES_HOME: hermes,
  RICK_LOOP_DOCTOR_REPO: repo,
  RICK_REPO_ROOT: stateRoot,
  RICK_ORIGIN_BIN: originBin,
  RICK_CC_WAKE_SPAWN: "0",
  RICK_POST_APPROVE_AUTO_SYNC_DIR: path.join(root, "auto-sync"),
  RICK_PC_MERGE_CC_DIR: path.join(root, "merge-reports"),
};
for (const key of ["CURSOR_AGENT", "RICK_WAITING_TASKS_PATH", "RICK_CONTROLLER_WAKE_INBOX", "RICK_DISCORD_HUMAN_GATE_DIR", "RICK_DISCORD_HUMAN_GATE_DIR_EXCLUSIVE"]) {
  delete env[key];
}
const tsx = path.join(repoRoot, "node_modules", ".bin", "tsx");
const run = spawnSync(tsx, ["--tsconfig", path.join(repoRoot, "tsconfig.json"), path.join(repoRoot, "scripts", "rick-loop-doctor.mts"), "--land-approved"], {
  cwd: startDir,
  env,
  encoding: "utf8",
  timeout: 240_000,
});
const out = `${run.stdout || ""}\n${run.stderr || ""}`;
assert.doesNotMatch(out, /EACCES/, out);
assert.equal(run.status, 0, out);
const landed = JSON.parse(readFileSync(path.join(gates, `${gateId}.json`), "utf8"));
assert.equal(landed.status, "CONSUMED", out);
assert.equal(git(["rev-parse", "refs/heads/main"], bare), head);
assert.ok(existsSync(path.join(stateRoot, ".hermes", "development")), "runtime state written under RICK_REPO_ROOT");

// Without RICK_REPO_ROOT the doctor pins it to its own checkout, not the start dir.
const pinned = spawnSync(
  process.execPath,
  ["--input-type=module", "-e", `await import(${JSON.stringify(path.join(repoRoot, "scripts", "rick-repo-root-env.mjs"))}); console.log(process.env.RICK_REPO_ROOT);`],
  { cwd: startDir, env: { ...process.env, RICK_REPO_ROOT: "" }, encoding: "utf8" },
);
assert.equal(pinned.stdout.trim(), repoRoot, pinned.stderr);
console.log(`LAND_FROM_SYSTEM32_SMOKE=PASS start=${startDir}`);
