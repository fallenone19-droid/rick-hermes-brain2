/**
 * The REAL doctor pass (scripts/rick-loop-doctor.mts, no arguments) in a temporary Hermes folder, ledger and repository: with the nightly hour set to 0 the first pass starts the nightly run
 * (a detached child: the real script, a real drill, a stand-in for the slow Core Health measurement), a later pass reports the finished run ONCE and writes ONE silent Alerts row because it is
 * worse than the night before, and no pass starts a second run.
 */
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { etParts, type NightlyRecord } from "./nightly";

const REPO_ROOT = path.resolve(__dirname, "..", "..", "..");
const git = (cwd: string, ...a: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

function sandbox() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "nightly-pass-"));
  const origin = path.join(root, "origin");
  const repo = path.join(root, "repo");
  fs.mkdirSync(origin);
  git(origin, "init", "-q", "-b", "main");
  fs.writeFileSync(path.join(origin, "a.txt"), "base\n");
  git(origin, "add", ".");
  git(origin, "commit", "-q", "-m", "base");
  git(root, "clone", "-q", origin, repo);
  const hermes = path.join(root, "hermes");
  const dir = path.join(hermes, "rick-loop-doctor");
  fs.mkdirSync(dir, { recursive: true });
  // the doctor's once-a-week and once-a-day steps (public web pages, OSV, a Windows program) are marked as just done, so the pass makes no outside call
  const at = new Date().toISOString();
  const put = (file: string, body: unknown) => fs.writeFileSync(file, JSON.stringify(body));
  put(path.join(dir, "cursor-models.json"), { at, ok: true, count: 0, invalid: [], ids: [] });
  put(path.join(dir, "hidden-tasks-last.json"), { at, ok: true });
  put(path.join(dir, "hidden-launcher-selftest.json"), { at, attemptAt: at, ok: true });
  put(path.join(dir, "supply-chain-last.json"), { at, attemptAt: at, ok: true, checked: 0, findings: 0, needAction: 0, queued: 0 });
  put(path.join(dir, "drill-last.json"), { at, id: 1, name: "seeded", pass: true, failed: [] });
  put(path.join(hermes, "RICK_POLICY_WATCH.json"), { enabled: false });
  put(path.join(hermes, "RICK_NIGHTLY.json"), { hourEt: 0 });
  // last night's finished run, with a better Core Health than tonight's stand-in will measure
  fs.mkdirSync(path.join(hermes, "rick-health"), { recursive: true });
  const yesterday = etParts(new Date(Date.now() - 24 * 3_600_000)).date;
  const prev: NightlyRecord = { date: yesterday, startedAt: `${yesterday}T12:00:00.000Z`, finishedAt: `${yesterday}T13:00:00.000Z`, steps: [], coreHealthTotal: 90, suiteFailingFiles: 0, badLicenses: [], scannedTo: null, worse: [] };
  put(path.join(hermes, "rick-health", "nightly-last.json"), prev);
  fs.writeFileSync(path.join(hermes, "rick-health", "suite.log"), "ok 1 - fine\n  ---\n  location: '/r/src/a.test.ts:1:1'\n  ...\n# tests 1\n# pass 1\n# fail 0\n");
  const env = {
    HOME: root,
    PATH: "/usr/bin:/bin",
    RICK_LOOP_DOCTOR_REPO: repo,
    HERMES_HOME: hermes,
    RICK_DISCORD_HUMAN_GATE_DIR: path.join(root, "gates"),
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
    RICK_NIGHTLY_CORE_HEALTH_CMD: JSON.stringify([process.execPath, "-e", "console.log('CORE_HEALTH=WRITTEN page total=85.0')"]),
    RICK_NIGHTLY_ABUSE_CMD: JSON.stringify([process.execPath, "-e", "process.exit(0)"]),
    // The rotating drill depends on the date (and one of them needs Windows): the test pins a drill that runs anywhere, so it passes on every day of the year.
    RICK_NIGHTLY_DRILL_INDEX: "0",
  } as unknown as NodeJS.ProcessEnv;
  return { root, hermes, env, last: path.join(hermes, "rick-health", "nightly-last.json") };
}

const runPass = (sb: ReturnType<typeof sandbox>): Promise<void> =>
  new Promise((resolve) => {
    const child = spawn(path.join(REPO_ROOT, "node_modules", ".bin", "tsx"), ["--tsconfig", path.join(REPO_ROOT, "tsconfig.json"), path.join(REPO_ROOT, "scripts", "rick-loop-doctor.mts")], { cwd: sb.root, env: sb.env, stdio: "ignore" });
    const timer = setTimeout(() => child.kill("SIGKILL"), 170_000);
    child.on("close", () => {
      clearTimeout(timer);
      resolve();
    });
  });
const logLines = (sb: ReturnType<typeof sandbox>): string[] => fs.readFileSync(path.join(sb.hermes, "rick-loop-doctor", "LOG.txt"), "utf8").split("\n").filter(Boolean);
const count = (sb: ReturnType<typeof sandbox>, re: RegExp) => logLines(sb).filter((l) => re.test(l)).length;

test("THE REAL DOCTOR PASS: the first pass after the hour starts tonight's nightly run once; the finished run is reported once, WORSE, as one Alerts row; no later pass starts or reports it again", { timeout: 900_000 }, async () => {
  const sb = sandbox();
  try {
    await runPass(sb);
    assert.equal(count(sb, /The nightly hardening test started/), 1, "pass 1 started it");
    const started = JSON.parse(fs.readFileSync(sb.last, "utf8")) as NightlyRecord;
    assert.equal(started.date, etParts(new Date()).date);
    // the detached run finishes by itself
    const deadline = Date.now() + 240_000;
    let finished: NightlyRecord | null = null;
    while (Date.now() < deadline) {
      const rec = JSON.parse(fs.readFileSync(sb.last, "utf8")) as NightlyRecord;
      if (rec.finishedAt) { finished = rec; break; }
      await new Promise((r) => setTimeout(r, 1000));
    }
    assert.ok(finished, "the nightly run finished");
    assert.match(finished!.worse.join(" | "), /Core Health fell from 90\.0% to 85\.0%/);
    await runPass(sb);
    await runPass(sb);
    assert.equal(count(sb, /The nightly hardening test started/), 1, "no later pass started a second run");
    assert.equal(count(sb, /^\S+ Nightly hardening test \d{4}-\d{2}-\d{2}: WORSE \(Core Health fell from 90\.0% to 85\.0%/), 1, "reported once");
    const inbox = fs.readFileSync(path.join(sb.hermes, "rick-app-alerts", "inbox.json"), "utf8");
    assert.equal((inbox.match(/nightly hardening test found something worse/g) ?? []).length, 1, "ONE Alerts row");
  } finally {
    fs.rmSync(sb.root, { recursive: true, force: true });
  }
});
