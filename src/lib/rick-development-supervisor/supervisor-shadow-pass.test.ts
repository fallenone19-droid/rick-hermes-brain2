/**
 * The REAL doctor pass (scripts/rick-loop-doctor.mts, no arguments) in a temporary Hermes folder: shadow results of the Supervisor (Ollama against OpenAI) are said in the doctor log once; a
 * disagreement is a line, an agreement is silent, and the next pass says nothing again.
 */
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import type { ShadowRecord } from "./supervisor-shadow";

const REPO_ROOT = path.resolve(__dirname, "..", "..", "..");
const git = (cwd: string, ...a: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

function sandbox() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "shadow-pass-"));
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
  put(path.join(hermes, "RICK_NIGHTLY.json"), { enabled: false });
  // two shadow results already written: one agreement, one disagreement
  fs.mkdirSync(path.join(hermes, "rick-health"), { recursive: true });
  const rec = (agree: boolean): ShadowRecord => ({ at, stageId: agree ? "stage-agree" : "stage-differ", diffHash: "h", primary: { provider: "ollama", model: "glm-5.3", decision: "APPROVE", severity: "info" }, shadow: { provider: "openai", model: "gpt", decision: agree ? "APPROVE" : "BLOCK", severity: agree ? "info" : "blocker", status: "OK" }, agree, note: "" });
  fs.writeFileSync(path.join(hermes, "rick-health", "supervisor-shadow.jsonl"), `${JSON.stringify(rec(true))}\n${JSON.stringify(rec(false))}\n`);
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
  } as unknown as NodeJS.ProcessEnv;
  return { root, hermes, env };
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

test("THE REAL DOCTOR PASS says each shadow result once: the disagreement is a line, the agreement is silent, the next pass is quiet", { timeout: 600_000 }, async () => {
  const sb = sandbox();
  try {
    await runPass(sb);
    assert.equal(count(sb, /Supervisor shadow check 2 of 10: the two reviewers DISAGREE on stage-differ \(Ollama APPROVE \/ info, OpenAI BLOCK \/ blocker\)/), 1, "the disagreement is said once");
    assert.equal(count(sb, /stage-agree/), 0, "an agreement is silent");
    await runPass(sb);
    assert.equal(count(sb, /Supervisor shadow check 2 of 10/), 1, "not said again");
  } finally {
    fs.rmSync(sb.root, { recursive: true, force: true });
  }
});
