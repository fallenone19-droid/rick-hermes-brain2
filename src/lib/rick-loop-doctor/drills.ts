/**
 * Fire drills (Reliability plan Fix 6): the five failures of 10-16/17 as repeatable, scripted acceptance tests. Each runs in a throw-away
 * sandbox (temp ledger, temp Hermes folder) and never touches the live loop. `npx tsx scripts/rick-reliability-drills.mts --all`.
 *   1 stuck job (and one that backgrounds itself): dead within its limit, slot free, locks released, retried, Michael alerted once
 *   2 Inspector login lost: ONE alert, circuit opens, builds continue, backlog caps at 5, nothing lands; re-login recovers
 *   3 /tmp at 91%: new launches stop, finished artifacts untouched, cleanup frees space
 *   4 the doctor's scheduled task dies: the Windows guard restarts it (dry run against a sandbox) and alerts once
 *   5 the guard dies: no 8 AM message; and while it lives, exactly one per day (dead man's switch)
 *   6 rebase conflict: a conflict that main's later commits already resolved is merged; a real one is refused, the tree left clean, and the conflict recorded under its head (a moved main is not a new change)
 *   7 duplicate gate: a second gate for the same pull request, head and main is never published; a moved head or main may be
 *   8 Cursor timeout: a launch that never gets a worker, or a worker that shows no branch for an hour, is failed and retried; real progress is spared
 *   9 PC sleep and wake: after hours of sleep a finished job is gated, not failed; an overdue one is failed once; the daily launch cap still holds
 *   10 a task registered without the hidden launcher would flash a window: caught
 *   12 conflict hold (L-002): the real doctor tries a conflicting pull request once, then skips it, never closing it
 *   11 scheduled tree incomplete (L-023): the watchdog pass cannot build a complete copy of main, so the doctor does not start (not from the repo checkout either)
 */
import { execFileSync, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { checkInspectorLogin, loginGate, type ProbeResult } from "../rick-inspector/auth-breaker";
import { inspectInBackground, killGroup } from "../rick-inspector/background";
import { passLogLine } from "../rick-inspector/gate";
import { API_SETTINGS_FILE, KEY_SLOT_FILE, readKeyState } from "../rick-inspector/api-credits";
import { claudeHeadlessRunner } from "../rick-inspector/runner";
import { OVERRIDE_PUBLIC_KEY_REL, grantOverride, setOverridePassword } from "../rick-inspector/override";
import { patchIdOf } from "../rick-inspector/pass-cache";
import { createRoadmapTask, getTask, transitionTask } from "../rick-worker-orchestrator/task-state";
import { ingestWorkerObservation } from "../rick-worker-orchestrator/result-ingest";
import { createWorkerJob, loadWorkerJob, updateWorkerJob } from "../rick-worker-orchestrator/worker-job-store";
import { AWAITING_INSPECTION_CAP, planDoctorPass, TMP_STOP_PERCENT, type DoctorJob } from "./decide";
import { stopDecision } from "./confirm-stop";
import { liveReservations } from "./reservations";
import { removeStaleTestRuns } from "./tmp-guard";
import { mergeMainIntoWorktree } from "./merge-main-fallback";
import { findDuplicateOpenGate } from "./carry-over";
import { conflictKnown, readConflictFile, readConflicts, recordConflict } from "./rebase-conflict";
import { liveTasksNotHidden, parseLiveTasks, visibleTaskRegistrations, visibleTaskRegistrationsInRepo } from "./hidden-tasks";
import { makeRepoWithOrigin } from "./watchdog-fixture";

export type DrillResult = { id: number; name: string; pass: boolean; skipped?: boolean; checks: Array<{ ok: boolean; what: string }> };
type Checks = DrillResult["checks"];
const check = (checks: Checks, ok: boolean, what: string) => void checks.push({ ok: Boolean(ok), what });
const done = (id: number, name: string, checks: Checks, skipped = false): DrillResult => ({ id, name, pass: checks.every((c) => c.ok), skipped, checks });
const tmpDir = (p: string) => fs.mkdtempSync(path.join(os.tmpdir(), p));
const MIN = 60_000;

const baseOpts = (now: Date) => ({ now, runnableTaskCount: 3, waitingGateCount: 0, launchesToday: 0, lastProgressAt: null, idleAlertOpen: false, heals: [] as Array<{ key: string; line: string }> });

function useSandboxLedger(): { restore: () => void; root: string } {
  const root = tmpDir("drill-ledger-");
  const keys = ["RICK_ROADMAP_TASKS_PATH", "RICK_WORKER_JOBS_DIR", "RICK_SCHEDULER_EVENTS_DIR", "RICK_WORKER_WAKE_TRIGGER", "RICK_CONTROLLER_WAKE_INBOX", "RICK_CONTROLLER_WAKE_INBOX_EXCLUSIVE", "HERMES_HOME", "RICK_WORKER_RESULTS_DIR", "RICK_WORKER_RUN_LOG_DIR", "RICK_WORKER_LAUNCH_RECORDS_DIR"];
  const before = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  Object.assign(process.env, { RICK_ROADMAP_TASKS_PATH: path.join(root, "ROADMAP_TASKS.json"), RICK_WORKER_JOBS_DIR: path.join(root, "jobs"), RICK_SCHEDULER_EVENTS_DIR: path.join(root, "events"), RICK_WORKER_WAKE_TRIGGER: "0", RICK_CONTROLLER_WAKE_INBOX: path.join(root, "wake"), RICK_CONTROLLER_WAKE_INBOX_EXCLUSIVE: "1", HERMES_HOME: path.join(root, "hermes"), RICK_WORKER_RESULTS_DIR: path.join(root, "results"), RICK_WORKER_RUN_LOG_DIR: path.join(root, "run-log"), RICK_WORKER_LAUNCH_RECORDS_DIR: path.join(root, "launches") });
  return {
    root,
    restore: () => {
      for (const k of keys) {
        if (before[k] === undefined) delete process.env[k];
        else process.env[k] = before[k];
      }
      fs.rmSync(root, { recursive: true, force: true });
    },
  };
}

/** Drill 1: a stuck job, and a job that backgrounds a child. */
export async function drillStuckJob(): Promise<DrillResult> {
  const checks: Checks = [];
  const sb = useSandboxLedger();
  try {
    const now = new Date("2026-10-17T12:00:00.000Z");
    const task = await createRoadmapTask({ roadmap_item: "drill-sleeper", title: "just sleeps", priority: 5, state: "READY" });
    await transitionTask(task.task_id, "RUNNING", {});
    const job = await createWorkerJob({ task_id: task.task_id, roadmap_item: "drill-sleeper", worker_adapter: "a", worker_provider: "p", idempotency_key: "drill-1" });
    const started = new Date(now.getTime() - 180 * MIN).toISOString();
    await updateWorkerJob(job.worker_job_id, { state: "RUNNING", started_at: started, worker_agent_id: "bc-drill", provider_run_id: "run-drill", deadline_at: new Date(now.getTime() - 60 * MIN).toISOString() });
    const view: DoctorJob = { id: job.worker_job_id, taskId: task.task_id, roadmapItem: "drill-sleeper", startedAt: started, createdAt: started, doctorRetries: 0, runStatus: "RUNNING", prNumber: null, prAlreadyGated: false, deadlineAt: new Date(now.getTime() - 60 * MIN).toISOString(), lastProgressAt: started };
    const plan = planDoctorPass({ ...baseOpts(now), jobs: [view] });
    const fail = plan[0];
    check(checks, fail?.kind === "fail_job" && fail.reason === "JOB_OVER_DEADLINE", "the reaper's fail_job is the FIRST action, reason JOB_OVER_DEADLINE");
    check(checks, liveReservations({ now, jobs: [view], gates: [] }).length === 0, "the stuck job holds no reservation (nothing it blocks stays blocked)");
    // the stop must be CONFIRMED before the retry (no double spend)
    check(checks, stopDecision({ runEnded: false, statusAfter: "RUNNING", attempts: 1 }).action === "wait", "a run still RUNNING after the stop request is not closed or retried");
    check(checks, stopDecision({ runEnded: false, statusAfter: "CANCELLED", attempts: 1 }).action === "close", "a run that reads CANCELLED is closed");
    await ingestWorkerObservation({ worker_job_id: job.worker_job_id, observe: { ok: true, worker_agent_id: "bc-drill", provider_run_id: "run-drill", provider_status: "JOB_OVER_DEADLINE", terminal: true, succeeded: false, error_type: "JOB_OVER_DEADLINE", error_message: "JOB_OVER_DEADLINE", metadata: {} } });
    const after = await loadWorkerJob(job.worker_job_id);
    const t = await getTask(task.task_id);
    check(checks, after?.state === "FAILED_RETRYABLE", "the job is closed (the worker slot is free)");
    check(checks, t?.state === "FAILED_RETRYABLE" || t?.state === "READY", "the task is retryable");
    const second = planDoctorPass({ ...baseOpts(now), jobs: [{ ...view, doctorRetries: 1 }] });
    check(checks, second.filter((a) => a.kind === "alert_skipped").length === 1, "the second failure alerts Michael exactly once (and is not retried)");
    // a job that backgrounds itself: the whole process group dies
    const child = spawn("sh", ["-c", "sleep 300 & sleep 300"], { detached: true, stdio: "ignore" });
    child.unref();
    await new Promise((r) => setTimeout(r, 300));
    const kids = (() => { try { return execFileSync("pgrep", ["-P", String(child.pid)], { encoding: "utf8" }).split("\n").filter(Boolean).map(Number); } catch { return []; } })();
    killGroup(child.pid!);
    await new Promise((r) => setTimeout(r, 300));
    const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
    check(checks, kids.length >= 1 && !alive(child.pid!) && kids.every((k) => !alive(k)), "a job that backgrounded a child: parent AND child are dead after the group kill");
  } finally {
    sb.restore();
  }
  return done(1, "stuck job reaped, slot freed, retried once, Michael told once", checks);
}

/** Drill 2: the Inspector login is lost, then restored. */
export async function drillInspectorLogin(): Promise<DrillResult> {
  const checks: Checks = [];
  const hermes = tmpDir("drill-hermes-");
  const repo = tmpDir("drill-repo-");
  try {
    const g = (...a: string[]) => execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...a], { cwd: repo, encoding: "utf8" }).trim();
    g("init", "-q", "-b", "main", ".");
    fs.writeFileSync(path.join(repo, "a.ts"), "x\n");
    g("add", "-A");
    g("commit", "-qm", "c");
    const head = g("rev-parse", "HEAD");
    const bad: ProbeResult = { ok: false, reason: "NOT_SIGNED_IN", detail: "OAuth session expired" };
    const t0 = Date.UTC(2026, 9, 17, 12, 0);
    const at = (m: number) => new Date(t0 + m * MIN);
    const transitions: string[] = [];
    for (let i = 0; i < 3; i++) transitions.push((await checkInspectorLogin({ hermesHome: hermes, probe: async () => bad, now: at(i * 5) })).transition);
    check(checks, transitions.join(",") === "none,none,lost", "the circuit opens after 3 failures with exactly ONE 'lost' alert");
    for (let i = 3; i < 12; i++) transitions.push((await checkInspectorLogin({ hermesHome: hermes, probe: async () => bad, now: at(i * 5) })).transition);
    check(checks, transitions.filter((x) => x === "lost").length === 1, "9 more failing passes raise no further alert (not 137)");
    check(checks, !loginGate(hermes, at(60)).ready, "the gate says the login is not ready (Health goes red)");
    let spawned = 0;
    const d = await inspectInBackground({ hermesHome: hermes, repoDir: repo, headSha: head, pr: 990, branch: "b", roadmapItem: "x", taskText: "t", prDescription: "d", changedFiles: ["a.ts"], redosSoFar: 0, now: at(60), loginGate: () => loginGate(hermes, at(60)), spawnJob: () => { spawned += 1; return 1; } });
    check(checks, d.kind === "queued" && spawned === 0, "nothing lands and no doomed job is started while the login is lost");
    const plan = planDoctorPass({ ...baseOpts(at(60)), jobs: [] });
    check(checks, plan.some((a) => a.kind === "launch_next"), "builds continue while the Inspector is blind");
    const capped = planDoctorPass({ ...baseOpts(at(60)), jobs: [], awaitingInspectionCount: AWAITING_INSPECTION_CAP });
    check(checks, !capped.some((a) => a.kind === "launch_next") && /inspection capacity/.test(JSON.stringify(capped)), `the backlog caps at ${AWAITING_INSPECTION_CAP}: launches pause with 'paused for inspection capacity'`);
    const back = await checkInspectorLogin({ hermesHome: hermes, probe: async () => ({ ok: true }), now: at(120) });
    check(checks, back.ready && back.transition === "recovered", "after re-login a real probe closes the circuit and says 'recovered' once");
    check(checks, loginGate(hermes, at(120)).ready, "inspections may start again (the waiting backlog drains)");
  } finally {
    fs.rmSync(hermes, { recursive: true, force: true });
    fs.rmSync(repo, { recursive: true, force: true });
  }
  return done(2, "Inspector login lost: one alert, breaker, builds continue, backlog capped, recovery", checks);
}

/** Drill 3: /tmp at 91%. */
export async function drillTmpFull(): Promise<DrillResult> {
  const checks: Checks = [];
  const tmp = tmpDir("drill-tmp-");
  try {
    const now = new Date();
    const stop = planDoctorPass({ ...baseOpts(now), jobs: [], tmpUsedPercent: 91 });
    check(checks, !stop.some((a) => a.kind === "launch_next"), `at 91% (limit ${TMP_STOP_PERCENT}%) new launches stop`);
    check(checks, /temporary space is 91% full/.test(JSON.stringify(stop)), "the reason is said in plain words");
    // finished artifacts, ledger and gate files are never touched by the cleanup; only a stale test-run folder goes
    fs.mkdirSync(path.join(tmp, "rick-gates"));
    fs.writeFileSync(path.join(tmp, "rick-gates", "dhg_1.json"), "{}");
    fs.writeFileSync(path.join(tmp, "ROADMAP_TASKS.json"), "{}");
    fs.mkdirSync(path.join(tmp, "my-finished-book"));
    fs.writeFileSync(path.join(tmp, "my-finished-book", "book.pdf"), "pdf");
    const stale = path.join(tmp, "rick-test-run-abc123");
    fs.mkdirSync(stale);
    fs.writeFileSync(path.join(stale, "junk.bin"), Buffer.alloc(1024 * 1024));
    const old = new Date(Date.now() - 7 * 3_600_000);
    fs.utimesSync(stale, old, old);
    const removed = removeStaleTestRuns(tmp, new Date());
    check(checks, removed.length === 1 && removed[0] === stale, "cleanup removes the stale test-run folder");
    check(checks, fs.existsSync(path.join(tmp, "rick-gates", "dhg_1.json")) && fs.existsSync(path.join(tmp, "ROADMAP_TASKS.json")) && fs.existsSync(path.join(tmp, "my-finished-book", "book.pdf")), "gate files, the ledger and finished artifacts are untouched");
    check(checks, planDoctorPass({ ...baseOpts(now), jobs: [], tmpUsedPercent: 60 }).some((a) => a.kind === "launch_next"), "once space is freed, launches resume");
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  return done(3, "/tmp at 91%: launches stop, artifacts untouched, cleanup frees space", checks);
}

const GUARD = path.join(path.dirname(new URL(import.meta.url).pathname), "..", "..", "..", "scripts", "outside-guard", "RickOutsideGuard.ps1");

function runGuard(args: string[], env: Record<string, string>): string | null {
  try {
    const win = (p: string) => execFileSync("wslpath", ["-w", p], { encoding: "utf8" }).trim();
    // WSLENV's /p flag converts these Linux paths to Windows paths itself: pass them as they are.
    return execFileSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", win(GUARD), "-SkipPinCheck", ...args], { encoding: "utf8", timeout: 120_000, env: { ...process.env, ...env, WSLENV: `${Object.keys(env).join("/p:")}/p:${process.env.WSLENV ?? ""}` } });
  } catch {
    return null;
  }
}
const sandboxHermes = (staleMinutes: number, readyTasks: number) => {
  const h = tmpDir("drill-guard-h-");
  fs.mkdirSync(path.join(h, "rick-loop-doctor"), { recursive: true });
  fs.mkdirSync(path.join(h, "rick-linux-mirror"), { recursive: true });
  const log = path.join(h, "rick-loop-doctor", "LOG.txt");
  fs.writeFileSync(log, `${new Date().toISOString()} Rick is doing something\n`);
  const t = new Date(Date.now() - staleMinutes * MIN);
  fs.utimesSync(log, t, t);
  fs.writeFileSync(path.join(h, "rick-linux-mirror", "SNAPSHOT.json"), JSON.stringify({ tasks: Array.from({ length: readyTasks }, (_, i) => ({ task_id: `t${i}`, state: "READY" })) }));
  return h;
};
const hasPowershell = () => { try { execFileSync("powershell.exe", ["-NoProfile", "-Command", "1"], { stdio: "ignore", timeout: 20_000 }); return true; } catch { return false; } };

/** Drill 4: the doctor's scheduled task dies. Covers every step of the ladder: gentle, hard (WSL), human, and the 3-per-6h budget. */
export async function drillDoctorDies(): Promise<DrillResult> {
  const checks: Checks = [];
  if (!hasPowershell()) return done(4, "Windows guard restarts a dead doctor", [{ ok: true, what: "skipped: powershell.exe is not reachable from here (run it on the PC)" }], true);
  const run = (state: Record<string, unknown> | null) => {
    const h = sandboxHermes(30, 2);
    const g = tmpDir("drill-guard-d-");
    try {
      if (state) fs.writeFileSync(path.join(g, "state.json"), JSON.stringify(state));
      const out = runGuard(["-DryRun"], { RICK_GUARD_HERMES: h, RICK_GUARD_DIR: g });
      const wrote = fs.existsSync(path.join(h, "rick-app-alerts")) || fs.readdirSync(g).length > 0;
      return { out: out ?? "", wrote };
    } finally {
      fs.rmSync(h, { recursive: true, force: true });
      fs.rmSync(g, { recursive: true, force: true });
    }
  };
  const first = run(null);
  check(checks, /would run: schtasks \/run \/tn RickPermanentWatchdog/.test(first.out), "step 1 (gentle): a 30-minute-old doctor log makes the guard start the doctor's scheduled task");
  check(checks, (first.out.match(/ALERT \[doctor-silent\]/g) ?? []).length === 1, "and alerts exactly once");
  check(checks, !first.wrote, "a dry run sends nothing and writes nothing (not even a temp file in the guard folder)");
  const second = run({ staleStreak: 1, restarts: [] });
  check(checks, /would run: wsl --terminate Ubuntu/.test(second.out) && /would run: schtasks/.test(second.out), "step 2 (hard): a second silent pass restarts WSL and starts the doctor");
  const third = run({ staleStreak: 2, restarts: [] });
  check(checks, /ALERT \[doctor-human\]/.test(third.out) && !/would run: wsl --terminate/.test(third.out), "step 3 (human): a third silent pass stops restarting and asks Michael");
  const spent = run({ staleStreak: 0, restarts: Array.from({ length: 3 }, () => new Date().toISOString()) });
  check(checks, /ALERT \[gave-up\]/.test(spent.out) && !/would run: schtasks/.test(spent.out), "budget: 3 restarts in 6 hours used up -> it stops restarting and says it gave up");
  return done(4, "doctor task killed: the Windows guard climbs gentle, hard, human, and respects its budget", checks);
}

/** Drill 5: the guard itself dies (dead man's switch). */
export async function drillGuardDies(): Promise<DrillResult> {
  const checks: Checks = [];
  if (!hasPowershell()) return done(5, "dead man's switch", [{ ok: true, what: "skipped: powershell.exe is not reachable from here (run it on the PC)" }], true);
  const h = sandboxHermes(1, 0);
  const g = tmpDir("drill-guard-s-");
  try {
    const inbox = path.join(h, "rick-app-alerts", "inbox.json");
    check(checks, !fs.existsSync(inbox), "with the guard not running there is no 8 AM message (that silence is the alarm)");
    runGuard(["-Now", "2026-10-18T08:05:00"], { RICK_GUARD_HERMES: h, RICK_GUARD_DIR: g });
    const rows = () => (fs.existsSync(inbox) ? (JSON.parse(fs.readFileSync(inbox, "utf8").replace(/^﻿/, "")).alerts as Array<{ id: string; body: string; revision: string }>) : []);
    const first = rows().filter((r) => /guard-alive/.test(r.id));
    check(checks, first.length === 1 && /Rick guard alive: \d+ task\(s\) landed/.test(first[0]?.body ?? ""), "the guard living sends ONE 'Rick guard alive' line at 8 AM");
    runGuard(["-Now", "2026-10-18T08:35:00"], { RICK_GUARD_HERMES: h, RICK_GUARD_DIR: g });
    const second = rows().filter((r) => /guard-alive/.test(r.id));
    check(checks, second.length === 1 && second[0].revision === first[0]?.revision, "a later pass the same day sends nothing more");
    runGuard(["-Now", "2026-10-19T08:05:00"], { RICK_GUARD_HERMES: h, RICK_GUARD_DIR: g });
    const third = rows().filter((r) => /guard-alive/.test(r.id));
    check(checks, third.length === 1 && third[0].revision !== first[0]?.revision, "the next morning it sends again");
  } finally {
    fs.rmSync(h, { recursive: true, force: true });
    fs.rmSync(g, { recursive: true, force: true });
  }
  return done(5, "guard killed: no 8 AM message; alive it sends one a day", checks);
}

/** Drill 6: a rebase conflict. The rebase really stops; a middle-commit stop is rescued by merging main, a real overlap is refused and leaves the tree clean. */
export async function drillRebaseConflict(): Promise<DrillResult> {
  const checks: Checks = [];
  const root = tmpDir("drill-rebase-");
  const env = { ...process.env, GIT_AUTHOR_NAME: "drill", GIT_AUTHOR_EMAIL: "drill@example.invalid", GIT_COMMITTER_NAME: "drill", GIT_COMMITTER_EMAIL: "drill@example.invalid" } as NodeJS.ProcessEnv;
  const run = (args: string[]) => execFileSync("git", args, { cwd: root, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 30_000, killSignal: "SIGKILL" }).trim();
  const write = (f: string, text: string) => fs.writeFileSync(path.join(root, f), text);
  const rebaseStops = (): boolean => {
    try {
      run(["rebase", "origin/main"]);
      return false;
    } catch {
      try { run(["rebase", "--abort"]); } catch { /* nothing to abort */ }
      return true;
    }
  };
  try {
    run(["init", "-q", "-b", "main"]);
    write("f.txt", "base\n");
    run(["add", "."]);
    run(["commit", "-q", "-m", "base"]);
    // PR 603's shape: the branch's FIRST commit conflicts with main, a LATER commit adopts main's text, so the finished branch has no real conflict
    run(["checkout", "-q", "-b", "pr-branch"]);
    write("f.txt", "first version\n");
    run(["commit", "-q", "-am", "branch first commit"]);
    run(["checkout", "-q", "main"]);
    write("f.txt", "main version\n");
    run(["commit", "-q", "-am", "main change"]);
    run(["update-ref", "refs/remotes/origin/main", "main"]);
    run(["checkout", "-q", "pr-branch"]);
    write("f.txt", "main version\n");
    run(["commit", "-q", "-am", "branch second commit adopts main's text"]);
    check(checks, rebaseStops(), "the rebase really stops in the branch's first commit (the PR 603 shape)");
    const rescued = mergeMainIntoWorktree(root, { pr: 901, env });
    check(checks, rescued.ok === true && run(["status", "--porcelain"]) === "", "merging main into the branch instead works, and the tree is clean");
    // a real conflict: the branch ends with text that differs from main's change to the same line
    run(["checkout", "-q", "main"]);
    write("g.txt", "base\n");
    run(["add", "."]);
    run(["commit", "-q", "-m", "g base"]);
    run(["checkout", "-q", "-b", "pr-real-branch"]);
    write("g.txt", "branch text\n");
    run(["commit", "-q", "-am", "branch edits g"]);
    run(["checkout", "-q", "main"]);
    write("g.txt", "main text\n");
    run(["commit", "-q", "-am", "main edits g"]);
    run(["update-ref", "refs/remotes/origin/main", "main"]);
    run(["checkout", "-q", "pr-real-branch"]);
    const before = run(["rev-parse", "HEAD"]);
    check(checks, rebaseStops(), "the rebase of a really overlapping branch stops too");
    const real = mergeMainIntoWorktree(root, { pr: 901, env });
    check(checks, real.ok === false && real.reason === "REBASE_CONFLICT" && real.unmerged.includes("g.txt"), "the merge fallback refuses a real overlap as REBASE_CONFLICT and names the file");
    check(checks, run(["rev-parse", "HEAD"]) === before && run(["status", "--porcelain"]) === "", "after the refusal the branch is untouched and the tree is clean (nothing half-merged)");
    // L-002: the real conflict is recorded under the pull request and its head; main moving does not make it a new change, a new commit does; a damaged record is not "nothing recorded"
    const conflictFile = path.join(`${root}-record`, "rebase-conflicts.json");
    fs.mkdirSync(path.dirname(conflictFile), { recursive: true });
    recordConflict(conflictFile, 901, before, real.ok ? [] : real.unmerged);
    check(checks, conflictKnown(readConflicts(conflictFile), 901, before), "the conflict is recorded under the pull request and its head, so the same change is not tried again");
    run(["checkout", "-q", "main"]);
    write("h.txt", "main moves\n");
    run(["add", "."]);
    run(["commit", "-q", "-m", "main moves on"]);
    run(["checkout", "-q", "pr-real-branch"]);
    check(checks, conflictKnown(readConflicts(conflictFile), 901, before), "a moved main does not make it a new change");
    write("g.txt", "branch text, second attempt\n");
    run(["commit", "-q", "-am", "branch edits g again"]);
    check(checks, !conflictKnown(readConflicts(conflictFile), 901, run(["rev-parse", "HEAD"])), "a new commit on the branch is a different change");
    fs.writeFileSync(conflictFile, "{ not json");
    check(checks, readConflictFile(conflictFile).unreadable === true, "a damaged record file is reported unreadable, never read as 'nothing recorded'");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(`${root}-record`, { recursive: true, force: true });
  }
  return done(6, "rebase conflict: a middle-commit stop is rescued by a merge, a real overlap is refused and the tree left clean", checks);
}

/** Drill 7: a second gate for the same change. */
export async function drillDuplicateGate(): Promise<DrillResult> {
  const checks: Checks = [];
  const open = [{ gate_id: "dhg_a", status: "PENDING", pr_number: 77, bound_head: "AAA111", bound_base_sha: "BBB222" }];
  check(checks, findDuplicateOpenGate(open, 77, "aaa111", "bbb222")?.gate_id === "dhg_a", "the same PR, head and main as an open gate is found (case does not matter), so no second gate is published");
  check(checks, findDuplicateOpenGate([{ ...open[0]!, status: "APPROVED" }], 77, "aaa111", "bbb222") !== undefined, "an APPROVED gate that has not landed also blocks a second one");
  check(checks, findDuplicateOpenGate(open, 77, "ccc333", "bbb222") === undefined, "a changed head is a different change and may be gated");
  check(checks, findDuplicateOpenGate(open, 77, "aaa111", "ddd444") === undefined, "a moved main is a different change and may be gated");
  check(checks, findDuplicateOpenGate(open, 78, "aaa111", "bbb222") === undefined, "another pull request is never blocked by this one");
  // the automatic doctor pass: a finished job whose pull request already has a gate never plans a second one
  const now = new Date("2026-10-19T12:00:00.000Z");
  const finishedJob = (gated: boolean): DoctorJob => ({ id: "j7", taskId: "t7", roadmapItem: "drill-7", startedAt: new Date(now.getTime() - 20 * MIN).toISOString(), createdAt: new Date(now.getTime() - 20 * MIN).toISOString(), doctorRetries: 0, runStatus: "FINISHED", prNumber: 77, prAlreadyGated: gated, deadlineAt: new Date(now.getTime() + 60 * MIN).toISOString(), lastProgressAt: now.toISOString() });
  check(checks, planDoctorPass({ ...baseOpts(now), jobs: [finishedJob(false)] }).some((a) => a.kind === "publish_gate"), "control: a finished job whose pull request has no gate is planned a gate");
  check(checks, !planDoctorPass({ ...baseOpts(now), jobs: [finishedJob(true)] }).some((a) => a.kind === "publish_gate"), "a finished job whose pull request already has a gate is never planned a second one");
  check(checks, findDuplicateOpenGate([{ ...open[0]!, status: "DENIED" }, { ...open[0]!, status: "SUPERSEDED" }], 77, "aaa111", "bbb222") === undefined, "a denied or superseded gate does not block a new one");
  return done(7, "duplicate gate: the same change is never gated twice", checks);
}

const planJob = (now: Date, o: Partial<DoctorJob>): DoctorJob => ({ id: "drill-j", taskId: "drill-t", roadmapItem: "drill-item", startedAt: new Date(now.getTime() - 30 * MIN).toISOString(), createdAt: new Date(now.getTime() - 30 * MIN).toISOString(), doctorRetries: 0, runStatus: "RUNNING", prNumber: null, prAlreadyGated: false, deadlineAt: new Date(now.getTime() + 60 * MIN).toISOString(), lastProgressAt: null, ...o });
const kinds = (plan: Array<{ kind: string; reason?: string }>) => plan.map((a) => `${a.kind}${a.reason ? `:${a.reason}` : ""}`);

/** Drill 8: Cursor never starts a worker, or starts one that produces nothing. */
export async function drillCursorTimeout(): Promise<DrillResult> {
  const checks: Checks = [];
  const now = new Date("2026-10-19T12:00:00.000Z");
  const ago = (m: number) => new Date(now.getTime() - m * MIN).toISOString();
  const plan = (job: DoctorJob) => planDoctorPass({ ...baseOpts(now), jobs: [job] });
  const fail = (job: DoctorJob) => plan(job).find((a) => a.kind === "fail_job");
  check(checks, fail(planJob(now, { neverBound: true, startedAt: null, createdAt: ago(5) })) === undefined, "a launch 5 minutes old with no worker yet is still given time");
  const unbound = fail(planJob(now, { neverBound: true, startedAt: null, createdAt: ago(20) }));
  check(checks, unbound?.kind === "fail_job" && unbound.reason === "LAUNCH_NEVER_BOUND" && unbound.retry === true, "a launch with no worker after 15 minutes is failed LAUNCH_NEVER_BOUND and retried");
  const idle = fail(planJob(now, { startedAt: ago(70), createdAt: ago(70) }));
  check(checks, idle?.kind === "fail_job" && idle.reason === "JOB_NO_PROGRESS" && idle.retry === true, "a worker with no branch or pull request after an hour is failed JOB_NO_PROGRESS and retried");
  check(checks, fail(planJob(now, { startedAt: ago(70), createdAt: ago(70), lastProgressAt: ago(40) })) === undefined, "a worker that showed a branch is not failed by the idle clock");
  const again = fail(planJob(now, { startedAt: ago(70), createdAt: ago(70), doctorRetries: 1 }));
  check(checks, again?.kind === "fail_job" && again.retry === false && plan(planJob(now, { startedAt: ago(70), createdAt: ago(70), doctorRetries: 1 })).some((a) => a.kind === "alert_skipped"), "the second timeout is not retried again: Michael is told once");
  return done(8, "Cursor timeout: a worker that never starts or shows nothing is failed and retried, then Michael is told", checks);
}

/** Drill 9: the PC sleeps for hours and wakes; the clock jumps ahead with every job apparently overdue. */
export async function drillSleepWake(): Promise<DrillResult> {
  const checks: Checks = [];
  const now = new Date("2026-10-19T12:00:00.000Z");
  const ago = (m: number) => new Date(now.getTime() - m * MIN).toISOString();
  const slept = { startedAt: ago(200), createdAt: ago(200), deadlineAt: ago(80), lastProgressAt: ago(150), prNumber: 9 };
  const finished = kinds(planDoctorPass({ ...baseOpts(now), jobs: [planJob(now, { ...slept, runStatus: "FINISHED" })] }));
  check(checks, finished.includes("publish_gate") && !finished.some((a) => a.startsWith("fail_job")), "a job that finished with a pull request while the PC slept is gated, not failed");
  const overdue = planDoctorPass({ ...baseOpts(now), jobs: [planJob(now, slept)] });
  check(checks, overdue.filter((a) => a.kind === "fail_job").length === 1 && kinds(overdue)[0] === "fail_job:JOB_OVER_DEADLINE", "a job still running past its deadline after the wake is failed exactly once");
  check(checks, stopDecision({ runEnded: false, statusAfter: "RUNNING", attempts: 1 }).action === "wait", "its run is only closed after the stop is confirmed (no retry on a run that is still alive)");
  const first = JSON.stringify(planDoctorPass({ ...baseOpts(now), jobs: [planJob(now, slept)] }));
  check(checks, first === JSON.stringify(planDoctorPass({ ...baseOpts(now), jobs: [planJob(now, slept)] })), "planning the same wake-up pass twice gives the same plan (nothing is decided twice)");
  const capped = kinds(planDoctorPass({ ...baseOpts(now), launchesToday: 10, jobs: [] }));
  check(checks, !capped.includes("launch_next") && capped.some((a) => a.startsWith("no_launch")), "waking up does not trigger a burst of launches past the daily cap");
  const burst = planDoctorPass({ ...baseOpts(now), jobs: [] }).filter((a) => a.kind === "launch_next");
  check(checks, burst.length <= 1, "at most one launch per pass after the wake");
  return done(9, "PC sleep and wake: finished work is gated, overdue work failed once, no launch burst", checks);
}

/** Drill 10: a Rick task registered so that it starts a visible window (Michael's games were interrupted by flashing windows). */
export async function drillVisibleTask(): Promise<DrillResult> {
  const checks: Checks = [];
  const root = process.cwd();
  const real = visibleTaskRegistrationsInRepo(root);
  check(checks, real.length === 0, `every task registration in this checkout starts through the hidden launcher${real.length ? ` (not: ${real.slice(0, 3).map((p) => `${p.file}:${p.line}`).join(", ")})` : ""}`);
  const direct = visibleTaskRegistrations("scripts/new-task.ps1", '$tr = "powershell.exe -NoProfile -WindowStyle Hidden -File x.ps1"\n& schtasks.exe /Create /TN RickNew /TR $tr /SC MINUTE /MO 5 /F\n');
  check(checks, direct.length === 1 && direct[0]!.line === 2, "a new task that starts powershell.exe directly is caught, with its file and line");
  check(checks, visibleTaskRegistrations("scripts/new-task.ps1", '& schtasks.exe /Create /TN RickNew /TR "wscript.exe //B a.vbs" /SC MINUTE /MO 1 /F').length === 1, "a task that starts wscript.exe directly is caught");
  const hidden = '$tr = New-RickHiddenTr -HermesHome $h -Program "cmd.exe" -Arguments @("/c", $c)\n& schtasks.exe /Create /TN RickNew /TR (ConvertTo-RickSchtasksArg $tr) /SC MINUTE /MO 5 /F\n';
  check(checks, visibleTaskRegistrations("scripts/new-task.ps1", hidden).length === 0, "a task built by the hidden launcher is accepted");
  check(checks, liveTasksNotHidden([{ name: "RickX", command: "powershell.exe", args: "-File x.ps1" }, { name: "RickY", command: "C:\\h\\bin\\RickHidden.exe", args: "-- cmd.exe /c y.cmd" }]).join() === "RickX", "a live task that still starts a visible program is named");
  const sample = JSON.stringify([{ name: "RickA", command: "powershell.exe", args: "-File a.ps1", onceOnly: false }, { name: "RickB", command: "RickHidden.exe", args: "-- cmd.exe", onceOnly: false }]);
  check(checks, liveTasksNotHidden(parseLiveTasks(sample, new Date())).join() === "RickA", "the doctor's live check reads Windows' answer and names the task that would flash");
  let launcher = "";
  try { launcher = fs.readFileSync(path.join(root, "scripts", "rick-hidden-launcher.ps1"), "utf8"); } catch { launcher = ""; }
  check(checks, /CreateNoWindow = true/.test(launcher) && /OutputType WindowsApplication/.test(launcher), "the launcher is a Windows-subsystem program that starts its child with no console window");
  // The two tasks an elevated sync created cannot be re-created by a normal sync: while one is still on the old wscript wrapper it must be KEPT, not replaced.
  const keepsLegacy = ["rick-survive-reboots.ps1", "rick-nightly-backup.ps1"].every((f) => {
    try { return /Test-RickLegacyWscriptExec[^\n]*return "LEGACY"/.test(fs.readFileSync(path.join(root, "scripts", f), "utf8")); } catch { return false; }
  });
  check(checks, keepsLegacy, "a task still on the old wscript wrapper is kept by a non-admin sync (the admin-only re-create is not tried)");
  return done(10, "A task registered without the hidden launcher (it would flash a window over a game)", checks);
}

/**
 * Drill 11 (L-023): the REAL watchdog pass, in a bare environment (PATH=/usr/bin:/bin), against a temporary repository and scheduled path. The pass cannot stop the live doctor: its orphan-stop only sees doctors in its own temporary folders, and the drill also sets the age far out of reach. A git that cannot add the
 * worktree means no complete copy of main can be built: the pass must say DOCTOR_TREE_INCOMPLETE=refused, write a FAIL heartbeat and never start the doctor. Control:
 * the same pass without the fault builds the tree and starts the doctor once.
 */
export async function drillScheduledTreeIncomplete(): Promise<DrillResult> {
  const checks: Checks = [];
  const script = path.join(path.dirname(new URL(import.meta.url).pathname), "..", "..", "..", "scripts", "rick-watchdog-pass.sh");
  const root = tmpDir("drill-tree-");
  try {
    const { repo } = makeRepoWithOrigin(root, { "control-center/lib/roadmap-order.js": "export const x = 1;\n" });
    const seen = path.join(root, "seen.txt");
    const bin = path.join(repo, "node_modules", ".bin");
    fs.mkdirSync(bin, { recursive: true });
    fs.writeFileSync(path.join(bin, "tsx"), `#!/bin/bash\necho "$RICK_REPO_ROOT" >> "${seen}"\n`, { mode: 0o755 });
    const realGit = execFileSync("which", ["git"], { encoding: "utf8" }).trim();
    const shim = path.join(root, "shim");
    fs.mkdirSync(shim);
    fs.writeFileSync(path.join(shim, "git"), `#!/bin/bash\ncase "$*" in *"worktree add"*) exit 1 ;; esac\nexec ${realGit} "$@"\n`, { mode: 0o755 });
    const envFor = (faulty: boolean, tag: string) =>
      ({ PATH: `${faulty ? `${shim}:` : ""}/usr/bin:/bin`, HOME: root, RICK_LOOP_DOCTOR_REPO: repo, RICK_SCHEDULED_TREE: path.join(root, `scheduled-${tag}`), RICK_WATCHDOG_LOCK: path.join(root, `lock-${tag}`, "wd.lock"), HERMES_HOME: path.join(root, `hermes-${tag}`), RICK_PASS_FETCH_TIMEOUT_SEC: "10", RICK_PASS_WORKTREE_TIMEOUT_SEC: "20", RICK_PASS_DOCTOR_TIMEOUT_SEC: "20", RICK_PASS_ORPHAN_DOCTOR_SEC: "999999999" }) as NodeJS.ProcessEnv;
    const runPass = (faulty: boolean, tag: string) => {
      const r = spawnSync("/bin/bash", [script], { env: envFor(faulty, tag), encoding: "utf8", timeout: 60_000 });
      return { code: r.status, out: `${r.stdout}${r.stderr}`, hermes: String(envFor(faulty, tag).HERMES_HOME) };
    };
    const starts = () => (fs.existsSync(seen) ? fs.readFileSync(seen, "utf8").trim().split("\n").filter(Boolean) : []);
    const heartbeat = (hermes: string) => {
      try {
        return JSON.parse(fs.readFileSync(path.join(hermes, "rick-linux-mirror", "HEARTBEAT.json"), "utf8")).result;
      } catch {
        return null;
      }
    };
    const bad = runPass(true, "bad");
    check(checks, /DOCTOR_TREE_INCOMPLETE=refused/.test(bad.out), "no complete copy can be built: the pass says DOCTOR_TREE_INCOMPLETE=refused");
    check(checks, starts().length === 0, "the doctor was never started (not from the repository checkout either)");
    check(checks, heartbeat(bad.hermes) === "FAIL" && bad.code === 1, "the pass ends as a FAIL heartbeat with a non-zero exit");
    const good = runPass(false, "good");
    check(checks, good.code === 0 && starts().length === 1 && starts()[0] !== repo, "control: without the fault the doctor starts once, from a per-pass copy that is not the repository checkout");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
  return done(11, "Scheduled tree incomplete: the pass refuses and the doctor does not start", checks);
}

/**
 * Drill 12 (L-002): the REAL doctor (`--gate-pr`) against a temporary repository whose pull request conflicts with main, with a stand-in forge tool: the first try says REBASE_CONFLICT, the second
 * is skipped (REBASE_CONFLICT_STOPPED) even after main moved, and the pull request is never closed. Nothing touches the live loop (temporary Hermes folder, ledger and repositories).
 */
export async function drillConflictHold(): Promise<DrillResult> {
  const checks: Checks = [];
  const repoRoot = path.join(path.dirname(new URL(import.meta.url).pathname), "..", "..", "..");
  const root = tmpDir("drill-conflict-");
  try {
    const env0 = { ...process.env, GIT_AUTHOR_NAME: "drill", GIT_AUTHOR_EMAIL: "drill@example.invalid", GIT_COMMITTER_NAME: "drill", GIT_COMMITTER_EMAIL: "drill@example.invalid" } as NodeJS.ProcessEnv;
    const g = (cwd: string, ...a: string[]) => execFileSync("git", a, { cwd, env: env0, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 30_000 }).trim();
    const origin = path.join(root, "origin");
    const repo = path.join(root, "repo");
    fs.mkdirSync(origin);
    g(origin, "init", "-q", "-b", "main");
    g(origin, "config", "receive.denyCurrentBranch", "ignore");
    fs.writeFileSync(path.join(origin, "a.txt"), "base\n");
    g(origin, "add", ".");
    g(origin, "commit", "-q", "-m", "base");
    g(origin, "checkout", "-q", "-b", "claude/conflicting", "main");
    fs.writeFileSync(path.join(origin, "a.txt"), "branch text\n");
    g(origin, "commit", "-q", "-am", "branch change");
    g(origin, "checkout", "-q", "main");
    fs.writeFileSync(path.join(origin, "a.txt"), "main text\n");
    g(origin, "commit", "-q", "-am", "main change");
    g(root, "clone", "-q", origin, repo);
    const calls = path.join(root, "forge-calls.txt");
    const forge = path.join(root, "forge.sh");
    fs.writeFileSync(forge, `#!/bin/sh\necho "$@" >> '${calls}'\nif [ "$1 $2" = "pr view" ]; then echo "A drill pull request #9059"; echo "m/r - open - claude/conflicting -> main"; fi\nexit 0\n`, { mode: 0o755 });
    const gate = () => {
      const r = spawnSync(process.execPath, [...process.execArgv, path.join(repoRoot, "scripts", "rick-loop-doctor.mts"), "--gate-pr", "9059", "claude/conflicting", "drill-conflict"], {
        cwd: repoRoot,
        encoding: "utf8",
        timeout: 120_000,
        env: { PATH: "/usr/bin:/bin", HOME: root, RICK_LOOP_DOCTOR_REPO: repo, HERMES_HOME: path.join(root, "hermes"), RICK_ORIGIN_CLI: forge, RICK_DISCORD_HUMAN_GATE_DIR: path.join(root, "gates"), RICK_DISCORD_HUMAN_GATE_DIR_EXCLUSIVE: "1", RICK_ROADMAP_TASKS_PATH: path.join(root, "tasks.json"), RICK_WORKER_JOBS_DIR: path.join(root, "jobs"), RICK_SCHEDULER_EVENTS_DIR: path.join(root, "events") } as unknown as NodeJS.ProcessEnv,
      });
      return `${r.stdout}${r.stderr}`;
    };
    check(checks, /Error: REBASE_CONFLICT: [0-9a-f]{8}:[0-9a-f]{6} /.test(gate()), "the first try of a really conflicting pull request says REBASE_CONFLICT");
    g(origin, "checkout", "-q", "main");
    fs.writeFileSync(path.join(origin, "b.txt"), "main moves\n");
    g(origin, "add", ".");
    g(origin, "commit", "-q", "-m", "main moves");
    const second = gate();
    check(checks, /Error: REBASE_CONFLICT_STOPPED: /.test(second) && !/Error: REBASE_CONFLICT: /.test(second), "the second try is skipped (REBASE_CONFLICT_STOPPED) even though main moved: it is the same change");
    check(checks, !(fs.existsSync(calls) && fs.readFileSync(calls, "utf8").split("\n").some((l) => /^pr close/.test(l))), "the pull request was never closed");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
  return done(12, "Conflict hold: a conflicting pull request is tried once, then skipped, never closed", checks);
}


/** Drill 13: the Inspector's API key is rejected: the grading still happens on the login, the key stays off, a new slot file is tried again. */
export async function drillKeyFallback(): Promise<DrillResult> {
  const checks: Checks = [];
  const hermes = tmpDir("drill-key-");
  const saved = process.env.HERMES_HOME;
  try {
    const key = ["sk", "ant", "drill0123456789abcdefghij"].join("-"); // built from parts: nothing key-shaped sits in this file
    fs.writeFileSync(path.join(hermes, API_SETTINGS_FILE), JSON.stringify({ enabled: true }));
    fs.writeFileSync(path.join(hermes, KEY_SLOT_FILE), `${key}\n`);
    const seen = path.join(hermes, "keys-seen.txt");
    const stub = path.join(hermes, "claude-stub.sh");
    // a stand-in for `claude -p`: refuses the key, answers on the login
    fs.writeFileSync(stub, `#!/bin/sh\nprintf '%s;' "$ANTHROPIC_API_KEY" >> '${seen}'\nif [ -n "$ANTHROPIC_API_KEY" ]; then echo '{"is_error":true,"result":"Invalid API key"}'; exit 1; fi\necho '{"result":"graded"}'\n`, { mode: 0o755 });
    process.env.HERMES_HOME = hermes;
    const runner = claudeHeadlessRunner({ bin: stub, home: hermes, label: "drill" });
    const r1 = await runner.run({ prompt: "p", cwd: hermes, timeoutMs: 20_000 });
    check(checks, r1.kind === "ok", "a rejected key does not lose the grading: it is repeated on the login");
    check(checks, readKeyState(hermes)?.state === "rejected", "the rejected key is remembered");
    await runner.run({ prompt: "p", cwd: hermes, timeoutMs: 20_000 });
    check(checks, fs.readFileSync(seen, "utf8").split(";").filter((x) => x === key).length === 1, "the next grading does not use the rejected key");
    const rows = fs.readFileSync(path.join(hermes, "rick-inspections", "signins.jsonl"), "utf8").split("\n").filter(Boolean);
    check(checks, rows.length === 2 && rows.every((l) => JSON.parse(l).with === "login"), "every grading left a row saying it used the login");
    const later = new Date(Date.now() + 5000);
    fs.writeFileSync(path.join(hermes, KEY_SLOT_FILE), `${key}\n`);
    fs.utimesSync(path.join(hermes, KEY_SLOT_FILE), later, later);
    await runner.run({ prompt: "p", cwd: hermes, timeoutMs: 20_000 });
    check(checks, fs.readFileSync(seen, "utf8").split(";").filter((x) => x === key).length === 2, "a replaced slot file is tried again");
  } finally {
    if (saved === undefined) delete process.env.HERMES_HOME;
    else process.env.HERMES_HOME = saved;
    fs.rmSync(hermes, { recursive: true, force: true });
  }
  return done(13, "Inspector API key rejected: grading falls back to the login, key stays off until replaced", checks);
}

/** Drill 14: somebody writes an override record by hand: the Inspector step is not passed. A record signed with Michael's password passes once. */
export async function drillForgedOverride(): Promise<DrillResult> {
  const checks: Checks = [];
  const hermes = tmpDir("drill-ovr-");
  const root = tmpDir("drill-ovr-repo-");
  try {
    const password = ["drill", "only", String(Date.now())].join("-");
    const set = setOverridePassword(hermes, { newPassword: password });
    const { repo } = makeRepoWithOrigin(root, { [OVERRIDE_PUBLIC_KEY_REL]: JSON.stringify({ publicKeyPem: set.ok ? set.publicKeyPem : "" }) });
    const git = (...a: string[]) => execFileSync("git", ["-C", repo, ...a], { encoding: "utf8" }).trim();
    git("checkout", "-q", "-b", "drill-feature");
    fs.writeFileSync(path.join(repo, "work.txt"), "work\n");
    git("add", ".");
    git("-c", "user.email=d@d", "-c", "user.name=d", "commit", "-q", "-m", "work");
    const head = git("rev-parse", "HEAD");
    const patchId = patchIdOf(repo, head);
    const args = { hermesHome: hermes, repoDir: repo, headSha: head, pr: 14, branch: "drill-feature", roadmapItem: "drill", taskText: "t", prDescription: "d", changedFiles: ["work.txt"], redosSoFar: 0, spawnJob: () => null };
    const file = path.join(hermes, "rick-inspections", "overrides", "pr-14.json");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const now = new Date();
    fs.writeFileSync(file, JSON.stringify({ pr: 14, patchId, headSha: head, reason: "written by hand", grantedAt: now.toISOString(), expiresAt: new Date(now.getTime() + 60 * MIN).toISOString(), signature: "AAAA" }));
    check(checks, (await inspectInBackground(args)).kind !== "pass", "a hand-written override record does not pass the Inspector step");
    const g = grantOverride({ hermesHome: hermes, pr: 14, patchId, headSha: head, reason: "drill: signed with the password", password });
    check(checks, g.ok, "the password signs a record");
    const first = await inspectInBackground(args);
    check(checks, first.kind === "pass" && first.verdict.model === "override" && !first.fromCache, "the signed record passes and is labelled an override");
    const line = passLogLine(14, first) ?? "";
    check(checks, /password override \(not an Inspector pass\)/.test(line), `the doctor's log line says so: "${line.slice(0, 110)}"`);
    const second = await inspectInBackground(args);
    check(checks, second.kind === "pass" && second.fromCache === true, "it is logged once, not on every doctor pass");
    const rec = JSON.parse(fs.readFileSync(file, "utf8"));
    fs.writeFileSync(file, JSON.stringify({ ...rec, reason: "edited after signing" }));
    check(checks, (await inspectInBackground(args)).kind !== "pass", "a signed record edited afterwards stops working");
  } finally {
    fs.rmSync(hermes, { recursive: true, force: true });
    fs.rmSync(root, { recursive: true, force: true });
  }
  return done(14, "Forged Inspector override refused, signed override passes once", checks);
}

export const DRILLS: Array<() => Promise<DrillResult>> = [drillStuckJob, drillInspectorLogin, drillTmpFull, drillDoctorDies, drillGuardDies, drillRebaseConflict, drillDuplicateGate, drillCursorTimeout, drillSleepWake, drillVisibleTask, drillScheduledTreeIncomplete, drillConflictHold, drillKeyFallback, drillForgedOverride];
// Drills that need only this repo (no Windows): safe for the weekly automatic drill inside the doctor.
export const PURE_DRILLS = [...DRILLS.slice(0, 3), ...DRILLS.slice(5)];

const WEEK_MS = 7 * 24 * 3_600_000;

/** Record a drill's result for the morning summary (rick-loop-doctor/drill-last.json). */
export function recordDrill(hermesHome: string, r: DrillResult, now: Date = new Date()): void {
  const file = path.join(hermesHome, "rick-loop-doctor", "drill-last.json");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify({ at: now.toISOString(), id: r.id, name: r.name, pass: r.pass, failed: r.checks.filter((c) => !c.ok).map((c) => c.what) }, null, 1)}\n`, "utf8");
}

/**
 * Once a week the doctor runs ONE random sandbox drill and records the result for the morning summary. The drill runs in a CHILD process with
 * its own environment and a hard time limit: it swaps ledger paths in process.env, which must never happen inside the live doctor.
 */
export function runWeeklyDrillIfDue(opts: { hermesHome: string; repoDir: string; now?: Date; timeoutMs?: number }): string | null {
  const now = opts.now ?? new Date();
  const file = path.join(opts.hermesHome, "rick-loop-doctor", "drill-last.json");
  try {
    const last = JSON.parse(fs.readFileSync(file, "utf8")) as { at: string };
    if (now.getTime() - Date.parse(last.at) < WEEK_MS) return null;
  } catch {
    /* never run */
  }
  try {
    const childEnv = { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "", HERMES_HOME: opts.hermesHome } as unknown as NodeJS.ProcessEnv;
    execFileSync(process.execPath, [...process.execArgv, path.join(opts.repoDir, "scripts", "rick-reliability-drills.mts"), "--random", "--record", opts.hermesHome], { cwd: opts.repoDir, timeout: opts.timeoutMs ?? 60_000, stdio: "ignore", env: childEnv });
  } catch {
    /* the result file below tells what happened */
  }
  try {
    const rec = JSON.parse(fs.readFileSync(file, "utf8")) as { at: string; id: number; name: string; pass: boolean; failed: string[] };
    if (Date.parse(rec.at) < now.getTime() - 5 * 60_000) return "Weekly drill did not finish in time; it is tried again on the next pass.";
    return `Weekly drill ${rec.id} (${rec.name}): ${rec.pass ? "passed" : `FAILED: ${rec.failed.join("; ")}`}.`;
  } catch {
    return "Weekly drill did not finish in time; it is tried again on the next pass.";
  }
}
