/**
 * The real doctor (`--gate-pr`) refuses a worker-item pull request that edits loop files with LOOP_FREEZE. The security line that says so is
 * written to the doctor log ONCE for the same pull request and head (a retry every few minutes used to write it every pass), and again for a new head.
 * A loop-… roadmap item is let through that check. Nothing is pushed: the sandbox remote is a plain repository made without `git push`.
 */
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

const REPO_ROOT = path.resolve(__dirname, "..", "..", "..");
const ident = { GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" };
const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", env: { ...process.env, ...ident } }).trim();

function sandbox() {
  const root = mkdtempSync(path.join(tmpdir(), "rick-loopfreeze-"));
  const remote = path.join(root, "remote");
  const hermes = path.join(root, "hermes");
  mkdirSync(path.join(hermes, "rick-discord-human-gates"), { recursive: true });
  mkdirSync(remote);
  git(remote, "init", "-q", "-b", "main");
  writeFileSync(path.join(remote, "a.txt"), "one\n");
  git(remote, "add", "."); git(remote, "commit", "-q", "-m", "base");
  git(remote, "checkout", "-q", "-b", "feature");
  mkdirSync(path.join(remote, "src", "lib", "rick-loop-doctor"), { recursive: true });
  writeFileSync(path.join(remote, "src", "lib", "rick-loop-doctor", "x.ts"), "export const x = 1;\n");
  git(remote, "add", "."); git(remote, "commit", "-q", "-m", "edit a loop file");
  git(remote, "branch", "cursor/loop-feature");
  git(remote, "branch", "claude/loop-feature");
  git(remote, "checkout", "-q", "main");
  const clone = path.join(root, "clone");
  git(root, "clone", "-q", remote, clone);
  return { root, remote, clone, hermes };
}

function runGate(sb: ReturnType<typeof sandbox>, item: string, branch = "feature") {
  return spawnSync(process.execPath, [path.join(REPO_ROOT, "node_modules", "tsx", "dist", "cli.mjs"), "--tsconfig", path.join(REPO_ROOT, "tsconfig.json"), path.join(REPO_ROOT, "scripts", "rick-loop-doctor.mts"), "--gate-pr", "9", branch, item], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    timeout: 90_000,
    env: { PATH: "/usr/bin:/bin", HOME: process.env.HOME || "/tmp", RICK_LOOP_DOCTOR_REPO: sb.clone, HERMES_HOME: sb.hermes, RICK_DISCORD_HUMAN_GATE_DIR: path.join(sb.hermes, "rick-discord-human-gates") } as unknown as NodeJS.ProcessEnv,
  });
}

const alerts = (sb: ReturnType<typeof sandbox>) => (readFileSync(path.join(sb.hermes, "rick-loop-doctor", "LOG.txt"), "utf8").match(/Security alert: security-supply-chain edited loop files/g) ?? []).length;

test("the real doctor logs the loop-freeze security alert once for the same pull request and head, and again for a new head", () => {
  const sb = sandbox();
  try {
    for (let i = 0; i < 3; i++) {
      const r = runGate(sb, "security-supply-chain");
      assert.notEqual(r.status, 0);
      assert.match(`${r.stdout}\n${r.stderr}`, /LOOP_FREEZE/, "it still refuses every time");
    }
    assert.equal(alerts(sb), 1, "three passes, one log line");
    assert.match(readFileSync(path.join(sb.hermes, "rick-loop-doctor", "LOG.txt"), "utf8"), /gate it under a roadmap item that starts with "loop-"/);
    git(sb.remote, "checkout", "-q", "feature");
    writeFileSync(path.join(sb.remote, "src", "lib", "rick-loop-doctor", "x.ts"), "export const x = 2;\n");
    git(sb.remote, "commit", "-q", "-am", "another edit");
    const again = runGate(sb, "security-supply-chain");
    assert.match(`${again.stdout}\n${again.stderr}`, /LOOP_FREEZE/);
    assert.equal(alerts(sb), 2, "a new head is new news");
    assert.equal(existsSync(path.join(sb.hermes, "rick-app-alerts")), false, "nothing was written to the phone alert inbox");
  } finally {
    rmSync(sb.root, { recursive: true, force: true });
  }
});

test("the same pull request under a loop- roadmap item is not stopped by the loop freeze", () => {
  const sb = sandbox();
  try {
    const r = runGate(sb, "loop-supply-chain-check");
    assert.doesNotMatch(`${r.stdout}\n${r.stderr}`, /LOOP_FREEZE/);
    assert.equal(alerts(sb), 0);
  } finally {
    rmSync(sb.root, { recursive: true, force: true });
  }
});

const setLevel = (sb: ReturnType<typeof sandbox>, level: number) => writeFileSync(path.join(sb.hermes, "RICK_TRUST_LADDER.json"), JSON.stringify({ level, streak: 0, proposed: null, history: [] }));
const out = (r: ReturnType<typeof runGate>) => `${r.stdout}\n${r.stderr}`;

test("the trust ladder, not the task name, decides: a worker's loop-* pull request is refused at Level 1 and passes the freeze at Level 2; Claude Code's branch passes at Level 1", () => {
  const sb = sandbox();
  try {
    for (const level of [undefined, 0, 1]) {
      if (level !== undefined) setLevel(sb, level);
      assert.match(out(runGate(sb, "loop-supply-chain-check", "cursor/loop-feature")), /LOOP_FREEZE/, `a worker renamed to loop-* at Level ${level ?? "(no ladder file)"}`);
    }
    assert.match(readFileSync(path.join(sb.hermes, "rick-loop-doctor", "LOG.txt"), "utf8"), /only Claude Code's branches may edit them until the trust ladder is at Level 2 \(it is at Level 0; the task name alone never opens it\)/);
    assert.doesNotMatch(out(runGate(sb, "loop-supply-chain-check", "claude/loop-feature")), /LOOP_FREEZE/, "Claude Code's branch at Level 1");
    setLevel(sb, 2);
    assert.doesNotMatch(out(runGate(sb, "loop-supply-chain-check", "cursor/loop-feature")), /LOOP_FREEZE/, "the same worker pull request at Level 2");
    assert.match(out(runGate(sb, "security-supply-chain", "cursor/loop-feature")), /LOOP_FREEZE/, "an ordinary task name is refused even at Level 2");
  } finally {
    rmSync(sb.root, { recursive: true, force: true });
  }
});
