import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { publishFailureKind } from "../rick-loop-doctor/decide";
import { abuseRelevantFiles, clearLeftoverAbuseWorktree, checksFromEnv, DEFAULT_ABUSE_CHECKS, runAbuseChecks } from "./abuse-gate";

const REPO_ROOT = path.resolve(__dirname, "..", "..", "..");
const node = (code: string) => [process.execPath, "-e", code];

test("which pull requests are relevant: code that handles untrusted text, approvals, secrets and worker powers; not docs, not the dashboard's looks", () => {
  assert.deepEqual(abuseRelevantFiles(["docs/a.md", "src/lib/rick-security/external-content.ts", "control-center/public/home.css", "src/lib/rick-discord-human-gate/gate-store.ts", "src/lib/rick-worker-orchestrator/worker-launch-prompt.ts", "scripts/rick-security-abuse-smoke.mts", "control-center/server.js", "control-center/lib/phone-access.js"]),
    ["src/lib/rick-security/external-content.ts", "src/lib/rick-discord-human-gate/gate-store.ts", "src/lib/rick-worker-orchestrator/worker-launch-prompt.ts", "scripts/rick-security-abuse-smoke.mts", "control-center/server.js", "control-center/lib/phone-access.js"]);
  assert.deepEqual(abuseRelevantFiles(["README.md", "src/lib/rick-lessons/lessons.ts", "control-center/public/home.css"]), []);
});

test("a leftover abuse-gate folder is cleared; any other folder is refused", () => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "abuse-clear-"));
  try {
    execFileSync("git", ["init", "-q"], { cwd: repo });
    assert.equal(clearLeftoverAbuseWorktree(repo, "/tmp/rick-abuse-gate-9961"), false, "nothing there");
    fs.mkdirSync("/tmp/rick-abuse-gate-9961");
    fs.writeFileSync("/tmp/rick-abuse-gate-9961/x", "left over");
    assert.equal(clearLeftoverAbuseWorktree(repo, "/tmp/rick-abuse-gate-9961"), true);
    assert.equal(fs.existsSync("/tmp/rick-abuse-gate-9961"), false);
    assert.throws(() => clearLeftoverAbuseWorktree(repo, "/tmp/rick-doctor-pr-1"), /refusing/);
    assert.throws(() => clearLeftoverAbuseWorktree(repo, "/home/omni"), /refusing/);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test("a failed abuse test is a content failure (the change is sent back), never an outage on our side", () => {
  assert.equal(publishFailureKind("ABUSE_TESTS_FAILED: scripts/rick-security-abuse-smoke.mts: no credit"), "CONTENT");
});

test("the checks come from RICK_ABUSE_GATE_CMD in tests and are the real two otherwise; a damaged value means the real ones", () => {
  assert.equal(checksFromEnv({}), DEFAULT_ABUSE_CHECKS);
  assert.equal(checksFromEnv({ RICK_ABUSE_GATE_CMD: "{ nope" }), DEFAULT_ABUSE_CHECKS);
  assert.equal(checksFromEnv({ RICK_ABUSE_GATE_CMD: JSON.stringify([["a"], ["b"]]) }).length, 2);
});

test("a check that exits 0 passes; a failing, missing or timed-out check FAILS (never a pass)", () => {
  const cwd = os.tmpdir();
  const run = (args: string[][], timeoutMs?: number) => runAbuseChecks({ cwd, env: { ...process.env, RICK_ABUSE_GATE_CMD: JSON.stringify(args) }, timeoutMs });
  assert.equal(run([node("process.exit(0)")]).ok, true);
  assert.equal(run([node("process.exit(0)"), node("process.exit(3)")]).ok, false);
  assert.match(run([node("process.exit(3)")]).details[0]!, /FAILED \(exit 3\)/);
  assert.equal(run([["/nonexistent-binary-xyz"]]).ok, false);
  assert.equal(run([node("setTimeout(()=>{},60000)")], 500).ok, false);
  assert.equal(run([]).ok, true, "no checks listed: nothing failed (the doctor only calls this for relevant pull requests, with the default checks)");
});

test("the REAL abuse checks pass on this checkout (the abuse smoke and the two test files)", { timeout: 600_000 }, () => {
  const r = runAbuseChecks({ cwd: REPO_ROOT, checks: DEFAULT_ABUSE_CHECKS, env: { PATH: process.env.PATH, HOME: process.env.HOME } as unknown as NodeJS.ProcessEnv }); // a clean environment: under the test runner the checks would inherit its test-runner variables
  assert.equal(r.ok, true, r.details.join("; "));
  assert.equal(r.details.length, 2);
});

// ---- the real doctor (--gate-pr) ----
const git = (cwd: string, ...a: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

function world(changedFile: string) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "abuse-gate-"));
  const origin = path.join(root, "origin");
  const repo = path.join(root, "repo");
  fs.mkdirSync(origin);
  git(origin, "init", "-q", "-b", "main");
  git(origin, "config", "receive.denyCurrentBranch", "ignore");
  fs.writeFileSync(path.join(origin, "a.txt"), "base\n");
  git(origin, "add", ".");
  git(origin, "commit", "-q", "-m", "base");
  git(origin, "checkout", "-q", "-b", "claude/pr", "main");
  fs.mkdirSync(path.dirname(path.join(origin, changedFile)), { recursive: true });
  fs.writeFileSync(path.join(origin, changedFile), "export const x = 1;\n");
  git(origin, "add", ".");
  git(origin, "commit", "-q", "-m", "the change");
  git(origin, "checkout", "-q", "main");
  git(root, "clone", "-q", origin, repo);
  const forge = path.join(root, "forge.sh");
  fs.writeFileSync(forge, `#!/bin/sh\nif [ "$1 $2" = "pr view" ]; then echo "A test pull request #9060"; echo "m/r • open • claude/pr → main"; fi\nexit 0\n`, { mode: 0o755 });
  const marker = path.join(root, "marker.txt");
  return { root, repo, forge, marker, changedFile };
}

const gate = (w: ReturnType<typeof world>, cmd: string[][]): Promise<string> =>
  new Promise((resolve) => {
    const child = spawn(path.join(REPO_ROOT, "node_modules", ".bin", "tsx"), ["--tsconfig", path.join(REPO_ROOT, "tsconfig.json"), path.join(REPO_ROOT, "scripts", "rick-loop-doctor.mts"), "--gate-pr", "9060", "claude/pr", "abuse-gate-test"], {
      cwd: REPO_ROOT,
      env: { HOME: w.root, PATH: "/usr/bin:/bin", RICK_LOOP_DOCTOR_REPO: w.repo, HERMES_HOME: path.join(w.root, "hermes"), RICK_ORIGIN_CLI: w.forge, RICK_ABUSE_GATE_CMD: JSON.stringify(cmd), RICK_DISCORD_HUMAN_GATE_DIR: path.join(w.root, "gates"), RICK_DISCORD_HUMAN_GATE_DIR_EXCLUSIVE: "1", RICK_ROADMAP_TASKS_PATH: path.join(w.root, "tasks.json"), RICK_WORKER_JOBS_DIR: path.join(w.root, "jobs"), RICK_SCHEDULER_EVENTS_DIR: path.join(w.root, "events") } as unknown as NodeJS.ProcessEnv,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    const timer = setTimeout(() => child.kill("SIGKILL"), 150_000);
    child.on("close", () => { clearTimeout(timer); resolve(out); });
  });
const recorder = (w: ReturnType<typeof world>, exit: number) => node(`const fs=require('fs');fs.appendFileSync(${JSON.stringify(w.marker)}, process.cwd()+'|'+fs.existsSync(${JSON.stringify(w.changedFile)})+'\\n');process.exit(${exit})`);

test("THE REAL DOCTOR: a security-relevant pull request whose abuse check fails gets NO gate (ABUSE_TESTS_FAILED), and the check ran in a copy of the pull request's own head", { timeout: 300_000 }, async () => {
  const w = world("src/lib/rick-security/x.ts");
  try {
    const out = await gate(w, [recorder(w, 1)]);
    assert.match(out, /Error: ABUSE_TESTS_FAILED: /, out.slice(-500));
    const seen = fs.readFileSync(w.marker, "utf8").trim().split("\n");
    assert.equal(seen.length, 1);
    assert.match(seen[0]!, /\/rick-abuse-gate-9060\|true$/, "ran in the throw-away copy, and the pull request's own file was there");
    assert.equal(fs.existsSync("/tmp/rick-abuse-gate-9060"), false, "the copy is removed");
  } finally {
    fs.rmSync(w.root, { recursive: true, force: true });
  }
});

test("THE REAL DOCTOR: a relevant pull request whose abuse check passes goes on (no ABUSE refusal); an irrelevant one never runs the check", { timeout: 600_000 }, async () => {
  const pass = world("src/lib/rick-security/x.ts");
  const docs = world("docs/x.md");
  try {
    const out = await gate(pass, [recorder(pass, 0)]);
    assert.doesNotMatch(out, /ABUSE_TESTS_FAILED/);
    assert.equal(fs.readFileSync(pass.marker, "utf8").trim().split("\n").length, 1, "the check ran once");
    const out2 = await gate(docs, [recorder(docs, 1)]);
    assert.doesNotMatch(out2, /ABUSE_TESTS_FAILED/);
    assert.equal(fs.existsSync(docs.marker), false, "not relevant: the check never ran");
  } finally {
    fs.rmSync(pass.root, { recursive: true, force: true });
    fs.rmSync(docs.root, { recursive: true, force: true });
  }
});
