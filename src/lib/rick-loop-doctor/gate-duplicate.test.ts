/**
 * Drives the real doctor script (`--gate-pr`) in a sandbox: a temp git remote, a temp clone, a temp gate folder.
 * An open gate for the exact same change (same PR, same head, same main) makes it refuse with ALREADY_GATED
 * BEFORE any Inspector or Supervisor work. Nothing here touches the live loop or the real gate folder.
 */
import assert from "node:assert/strict";
import { spawnSync, execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

const REPO_ROOT = path.resolve(__dirname, "..", "..", "..");

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8", env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" } }).trim();
}

function sandbox() {
  const root = mkdtempSync(path.join(tmpdir(), "rick-dupgate-"));
  const remote = path.join(root, "remote.git");
  const clone = path.join(root, "clone");
  const hermes = path.join(root, "hermes");
  const gates = path.join(hermes, "rick-discord-human-gates");
  mkdirSync(gates, { recursive: true });
  git(root, "init", "-q", "--bare", "-b", "main", remote);
  git(root, "clone", "-q", remote, clone);
  writeFileSync(path.join(clone, "a.txt"), "one\n");
  git(clone, "add", "."); git(clone, "commit", "-q", "-m", "base"); git(clone, "push", "-q", "origin", "HEAD:main");
  git(clone, "checkout", "-q", "-b", "feature");
  writeFileSync(path.join(clone, "b.txt"), "two\n");
  git(clone, "add", "."); git(clone, "commit", "-q", "-m", "change"); git(clone, "push", "-q", "origin", "feature");
  return { root, clone, hermes, gates, head: git(clone, "rev-parse", "HEAD"), base: git(clone, "rev-parse", "origin/main") };
}

function runGate(sb: ReturnType<typeof sandbox>) {
  return spawnSync("npx", ["tsx", "--tsconfig", path.join(REPO_ROOT, "tsconfig.json"), path.join(REPO_ROOT, "scripts", "rick-loop-doctor.mts"), "--gate-pr", "9", "feature", "some-item"], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    timeout: 90_000,
    env: { ...process.env, RICK_LOOP_DOCTOR_REPO: sb.clone, HERMES_HOME: sb.hermes, RICK_DISCORD_HUMAN_GATE_DIR: sb.gates },
  });
}

test("the real --gate-pr refuses a second gate for the same PR, head and main, before any inspection", () => {
  const sb = sandbox();
  try {
    writeFileSync(path.join(sb.gates, "dhg_open.json"), JSON.stringify({ gate_id: "dhg_open", status: "PENDING", pr_number: 9, bound_head: sb.head, bound_base_sha: sb.base }));
    const r = runGate(sb);
    const out = `${r.stdout}\n${r.stderr}`;
    assert.notEqual(r.status, 0);
    assert.match(out, /ALREADY_GATED: dhg_open is open for this head and this main/);
    const log = readFileSync(path.join(sb.hermes, "rick-loop-doctor", "LOG.txt"), "utf8");
    assert.match(log, /Pull request 9 already has an open gate \(dhg_open\) for this exact change/);
    assert.equal(existsSync(path.join(sb.hermes, "rick-inspections")), false, "no inspection was started");
  } finally {
    rmSync(sb.root, { recursive: true, force: true });
  }
});

test("the same gate once it is no longer open does not block (the run goes on past the guard)", () => {
  const sb = sandbox();
  try {
    writeFileSync(path.join(sb.gates, "dhg_old.json"), JSON.stringify({ gate_id: "dhg_old", status: "STALE", pr_number: 9, bound_head: sb.head, bound_base_sha: sb.base }));
    const r = runGate(sb);
    assert.doesNotMatch(`${r.stdout}\n${r.stderr}`, /ALREADY_GATED/);
  } finally {
    rmSync(sb.root, { recursive: true, force: true });
  }
});
