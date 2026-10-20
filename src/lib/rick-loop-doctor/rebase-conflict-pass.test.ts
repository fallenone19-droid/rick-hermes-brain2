/**
 * L-002, the pass level (Michael, 10-19, choice (a)): the REAL doctor pass (`scripts/rick-loop-doctor.mts`, no arguments), run against temporary repositories, a temporary ledger and
 * Hermes folder and a stand-in forge tool, with a stale gate for a pull request that conflicts with main. Pass after pass the conflict is tried once, then held: the pull
 * request is never closed, no failure is counted toward giving up, and Michael is told once.
 */
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { loadLessons, scanLogLines } from "../rick-lessons/lessons";

const REPO_ROOT = path.resolve(__dirname, "..", "..", "..");
const git = (cwd: string, ...a: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

function sandbox() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "l002-pass-"));
  const origin = path.join(root, "origin");
  const repo = path.join(root, "repo");
  fs.mkdirSync(origin);
  git(origin, "init", "-q", "-b", "main");
  git(origin, "config", "receive.denyCurrentBranch", "ignore");
  fs.writeFileSync(path.join(origin, "a.txt"), "base\n");
  git(origin, "add", ".");
  git(origin, "commit", "-q", "-m", "base");
  git(origin, "checkout", "-q", "-b", "claude/conflicting", "main");
  fs.writeFileSync(path.join(origin, "a.txt"), "branch text\n");
  git(origin, "commit", "-q", "-am", "branch change");
  git(origin, "checkout", "-q", "main");
  fs.writeFileSync(path.join(origin, "a.txt"), "main text\n");
  git(origin, "commit", "-q", "-am", "main change");
  git(root, "clone", "-q", origin, repo);
  const hermes = path.join(root, "hermes");
  const gates = path.join(root, "gates");
  fs.mkdirSync(gates, { recursive: true });
  fs.writeFileSync(path.join(gates, "dhg_l002test.json"), JSON.stringify({ gate_id: "dhg_l002test", pr_number: 9057, branch: "claude/conflicting", status: "STALE", stale_reason: "GATE_SUPERSEDED_BASE_NOT_ORIGIN_MAIN", created_at: new Date().toISOString(), roadmap_item: "l002-pass-test" }));
  const calls = path.join(root, "origin-calls.txt");
  const fake = path.join(root, "origin-tool.sh");
  fs.writeFileSync(
    fake,
    `#!/bin/sh\necho "$@" >> '${calls}'\ncase "$1 $2" in\n  "pr view") echo "A test pull request #9057"; echo "m/r • open • claude/conflicting → main" ;;\n  "pr list") echo "#9057  open  A test pull request  claude/conflicting" ;;\nesac\nexit 0\n`,
    { mode: 0o755 },
  );
  const env = {
    HOME: root,
    PATH: "/usr/bin:/bin",
    RICK_LOOP_DOCTOR_REPO: repo,
    HERMES_HOME: hermes,
    RICK_ORIGIN_CLI: fake,
    RICK_DISCORD_HUMAN_GATE_DIR: gates,
    RICK_DISCORD_HUMAN_GATE_DIR_EXCLUSIVE: "1",
    RICK_ROADMAP_TASKS_PATH: path.join(root, "tasks.json"),
    RICK_WORKER_JOBS_DIR: path.join(root, "jobs"),
    RICK_SCHEDULER_EVENTS_DIR: path.join(root, "events"),
    RICK_WORKER_WAKE_TRIGGER: "0",
    RICK_CONTROLLER_WAKE_INBOX: path.join(root, "wake"),
    RICK_CONTROLLER_WAKE_INBOX_EXCLUSIVE: "1",
    RICK_WORKER_RESULTS_DIR: path.join(root, "results"),
    RICK_WORKER_RUN_LOG_DIR: path.join(root, "run-log"),
    RICK_WORKER_LAUNCH_RECORDS_DIR: path.join(root, "launches"),
  } as unknown as NodeJS.ProcessEnv;
  return { root, origin, repo, hermes, calls, env };
}

const runPass = (sb: ReturnType<typeof sandbox>): Promise<string> =>
  new Promise((resolve) => {
    const child = spawn(path.join(REPO_ROOT, "node_modules", ".bin", "tsx"), ["--tsconfig", path.join(REPO_ROOT, "tsconfig.json"), path.join(REPO_ROOT, "scripts", "rick-loop-doctor.mts")], { cwd: sb.root, env: sb.env, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    const timer = setTimeout(() => child.kill("SIGKILL"), 170_000);
    child.on("close", () => {
      clearTimeout(timer);
      resolve(out);
    });
  });

const logLines = (sb: ReturnType<typeof sandbox>): string[] => fs.readFileSync(path.join(sb.hermes, "rick-loop-doctor", "LOG.txt"), "utf8").split("\n").filter(Boolean);

/** The doctor's once-a-week and once-a-day steps (they read public web pages, ask OSV, build a Windows program) are marked as just done, so a test pass makes no outside call. */
function markWeeklyStepsDone(sb: ReturnType<typeof sandbox>) {
  const dir = path.join(sb.hermes, "rick-loop-doctor");
  fs.mkdirSync(dir, { recursive: true });
  const at = new Date().toISOString();
  const put = (file: string, body: unknown) => fs.writeFileSync(file, JSON.stringify(body));
  put(path.join(dir, "cursor-models.json"), { at, ok: true, count: 0, invalid: [], ids: [] });
  put(path.join(dir, "hidden-tasks-last.json"), { at, ok: true });
  put(path.join(dir, "hidden-launcher-selftest.json"), { at, attemptAt: at, ok: true });
  put(path.join(dir, "supply-chain-last.json"), { at, attemptAt: at, ok: true, checked: 0, findings: 0, needAction: 0, queued: 0 });
  put(path.join(dir, "drill-last.json"), { at, id: 1, name: "seeded", pass: true, failed: [] });
  put(path.join(sb.hermes, "RICK_POLICY_WATCH.json"), { enabled: false });
}

test("THE REAL DOCTOR PASS: a stale gate whose pull request conflicts with main is tried once and then held pass after pass (a moved main too): never closed, no failure counted, one alert to Michael, and the lesson counts one line, not one per pass", { timeout: 600_000 }, async () => {
  const sb = sandbox();
  try {
    markWeeklyStepsDone(sb);
    const first = await runPass(sb);
    const afterFirst = logLines(sb);
    assert.equal(afterFirst.filter((l) => /Could not publish a gate for pull request 9057: REBASE_CONFLICT: /.test(l)).length, 1, `pass 1 tried it once:\n${first.slice(-800)}`);
    assert.equal(afterFirst.filter((l) => /App alert \(urgent\): pull request 9057 conflicts with main/.test(l)).length, 1, "pass 1 told Michael once");
    await runPass(sb);
    // main moves: the same change (same head) is still not tried again
    git(sb.origin, "checkout", "-q", "main");
    fs.writeFileSync(path.join(sb.origin, "b.txt"), "other file\n");
    git(sb.origin, "add", ".");
    git(sb.origin, "commit", "-q", "-m", "main moves");
    await runPass(sb);
    const lines = logLines(sb);
    assert.equal(lines.filter((l) => /Could not publish a gate for pull request 9057: REBASE_CONFLICT: /.test(l)).length, 1, "tried once in three passes, main moving does not earn another try");
    assert.equal(lines.filter((l) => /Could not publish a gate for pull request 9057: REBASE_CONFLICT_STOPPED: /.test(l)).length, 2, "the other two passes skipped it");
    assert.equal(lines.filter((l) => /App alert \(urgent\): pull request 9057 conflicts with main/.test(l)).length, 1, "Michael was told once in three passes");
    assert.ok(!fs.readFileSync(sb.calls, "utf8").split("\n").some((l) => /^pr close/.test(l)), "the pull request was never closed");
    const state = JSON.parse(fs.readFileSync(path.join(sb.hermes, "rick-loop-doctor", "state.json"), "utf8")) as { gatePublishFailures: Record<string, number> };
    assert.deepEqual(Object.entries(state.gatePublishFailures).filter(([, n]) => n > 0), [], "no failure was counted toward giving up");
    const dated = lines.filter((l) => /^\d{4}-\d{2}-\d{2}T/.test(l));
    assert.equal(scanLogLines(dated, loadLessons(), {}).hits["L-002"]?.repeats, 1, "the lesson counts the first detection only: the repeat counter stops growing");
  } finally {
    fs.rmSync(sb.root, { recursive: true, force: true });
  }
});

test("THE REAL DOCTOR PASS with a damaged record file: held without closing or counting, told as a damaged record (not as a conflict), and the next pass tries the pull request", { timeout: 600_000 }, async () => {
  const sb = sandbox();
  try {
    markWeeklyStepsDone(sb);
    fs.mkdirSync(path.join(sb.hermes, "rick-loop-doctor"), { recursive: true });
    fs.writeFileSync(path.join(sb.hermes, "rick-loop-doctor", "rebase-conflicts.json"), "{ not json");
    await runPass(sb);
    const first = logLines(sb);
    assert.equal(first.filter((l) => /The record of stopped merge conflicts could not be read/.test(l)).length, 1, "told once, as what it is");
    assert.equal(first.filter((l) => /App alert \(urgent\): Rick's list of stopped merge conflicts was damaged/.test(l)).length, 1);
    assert.equal(first.filter((l) => /conflicts with main and will not merge by itself/.test(l)).length, 0, "not told as a conflict of the pull request");
    assert.ok(fs.readdirSync(path.join(sb.hermes, "rick-loop-doctor")).some((n) => n.startsWith("rebase-conflicts.json.unreadable-")), "the damaged file is kept");
    assert.ok(!fs.existsSync(sb.calls) || !fs.readFileSync(sb.calls, "utf8").split("\n").some((l) => /^pr close/.test(l)), "nothing was closed");
    await runPass(sb);
    assert.equal(logLines(sb).filter((l) => /Could not publish a gate for pull request 9057: REBASE_CONFLICT: /.test(l)).length, 1, "the next pass tried the pull request");
  } finally {
    fs.rmSync(sb.root, { recursive: true, force: true });
  }
});
