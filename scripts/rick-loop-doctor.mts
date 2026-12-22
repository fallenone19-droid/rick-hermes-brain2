/**
 * PC-side loop doctor. One pass. Scheduled every 5 minutes.
 * Prints plain-English lines only. Never prints keys.
 */
import "./rick-repo-root-env.mjs";
import { passLogLine } from "../src/lib/rick-inspector/gate";
import { landingVerifyStep } from "../src/lib/rick-landing-verifier/step";
import { realGit } from "../src/lib/rick-landing-verifier/verify";
import { takeUnseenSignInLines } from "../src/lib/rick-inspector/api-credits";
import { spawnSync } from "../src/lib/external-call";
import { appendFileSync, closeSync, copyFileSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, statfsSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { execFileSync as boundedExecFileSync, isExternalTimeout } from "../src/lib/external-call";
import { fileURLToPath } from "node:url";
import { firstProgressPatch, countWorkerGatesWaiting, approvedGatesAwaitingLand, gatesNeedingRefresh, planDoctorPass, trackLandFailures, unlandedFromLandLines, prNumberFromUrl, publishFailureKind, publishGiveUp, roadmapItemAlreadyLanded, type DoctorJob, type GateRow, DOCTOR_BLOCKED_STUCK_MS, DOCTOR_DAILY_LAUNCH_CAP, DOCTOR_WAITING_GATE_CAP, launchBlockedByArea, dropLandedWorkNote, explainBlockedTasks, filesAlreadyLanded, invariantHolds, loopEditAllowed, pushGuard } from "../src/lib/rick-loop-doctor/decide";
import { buildSnapshot, doctorLogSince, scrubText, tailLines, type MirrorAgent } from "../src/lib/rick-loop-doctor/mirror";
import { packageJsonChangedOutsideScripts, workerSharedFileRefusal } from "../src/lib/rick-worker-orchestrator/shared-files-rule";
import { rebaseBranchOntoMain } from "../src/lib/rick-loop-doctor/rebase-onto-main";
import { describeCarryOver, findDuplicateOpenGate, supervisorBlockStands, type CarryGateRow } from "../src/lib/rick-loop-doctor/carry-over";
import { getWorkerAdapter } from "../src/lib/rick-worker-orchestrator/worker-adapter";
import { createCursorApiTransport } from "../src/lib/rick-worker-orchestrator/adapters/cursor-cloud-worker-adapter";
import type { RoadmapTask } from "../src/lib/rick-worker-orchestrator/types";
import { localRouting } from "../src/lib/rick-worker-orchestrator/adapters/local-agent-worker-adapter";
import { isLocalAgentId, jobRunView, localJobPatch, runStatusAfterStop, stopRun } from "../src/lib/rick-loop-doctor/local-jobs";
import { runCursorWhoami } from "../src/lib/rick-loop-doctor/cursor-whoami";
import { closeJobsForLandedGates } from "../src/lib/rick-worker-orchestrator/landed-job-close";
import { effectiveWorkerConcurrencyLimit, readLauncherConcurrencyStateSync, recordFailedLand } from "../src/lib/rick-worker-orchestrator/income-manager-launcher";
import { ESTIMATED_SPEND_CAP_RETIRED, monthlySpendStatus, spendCapLine, type SpendPeriodConfig } from "../src/lib/rick-loop-doctor/spend-cap";
import { runSpendBucketsStep } from "../src/lib/rick-loop-doctor/spend-buckets";
import { runBudgetStep } from "../src/lib/rick-loop-doctor/budget-step";
import { LOOP_GIT_IDENTITY } from "../src/lib/rick-loop-doctor/git-identity";
import { ingestWorkerObservation } from "../src/lib/rick-worker-orchestrator/result-ingest";
import { ensureDefaultAdapters, tickWorkerOrchestratorScheduler } from "../src/lib/rick-worker-orchestrator/scheduler";
import { handoffDuplicateRepairAction } from "../src/lib/rick-freeze/handoff-repair";
import { gatesWaitingOnMichael, goalsToQueue, landsJournal, repairTaskFor, statusBanner, SUPERSEDED_PHONE_ITEMS } from "../src/lib/rick-freeze/queue";
import { cursorAttemptPlan } from "../src/lib/rick-freeze/sentinel";
import { createRoadmapTask, loadTaskLedger, saveTaskLedger, markSuperseded, refreshDependencyStates, transitionTask, markDeliverableAlreadyOnMain, placeTask, removeStaleForegroundPlaceholders, reopenFalselyClosedTask, sendBackAfterInspection } from "../src/lib/rick-worker-orchestrator/task-state";
import { waitingLine } from "../src/lib/rick-inspector/gate";
import { sendBackWithLimit } from "../src/lib/rick-inspector/send-back";
import { inspectInBackground } from "../src/lib/rick-inspector/background";
import { spawn as spawnDetached } from "node:child_process";
import { clearStaleWorktree } from "../src/lib/rick-loop-doctor/stale-worktree";
import { runWeeklyWatchIfDue } from "../src/lib/rick-platform-policy/weekly";
import { runWeeklyDrillIfDue } from "../src/lib/rick-loop-doctor/drills";
import { abuseRelevantFiles, clearLeftoverAbuseWorktree, runAbuseChecks } from "../src/lib/rick-security/abuse-gate";
import { conflictHold, conflictsFile } from "../src/lib/rick-loop-doctor/rebase-conflict";
import { shouldSayOnce } from "../src/lib/rick-loop-doctor/say-once";
import { launcherSelfTestIfDue, liveHiddenCheckIfDue } from "../src/lib/rick-loop-doctor/hidden-tasks";
import { checkChangedDependencies, knownDependencyNames } from "../src/lib/rick-security/supply-chain";
import { makeIo as makeSupplyChainIo } from "../src/lib/rick-security/supply-chain-io";
import { runWeeklySupplyChainScanIfDue } from "../src/lib/rick-security/supply-chain-weekly";
import { stopDecision } from "../src/lib/rick-loop-doctor/confirm-stop";
import { fetchAccountModels, MODEL_CHECK_EVERY_MS, planModelCheck } from "../src/lib/rick-worker-orchestrator/cursor-models";
import { blockedByOf, liveReservations, toOpenWork, trackBlockers, type BlockerState } from "../src/lib/rick-loop-doctor/reservations";
import { AWAITING_RETRIES_PER_PASS, awaitingEnds, type AwaitingEntry, markOverdueAlerted, parkForInspection, planAwaiting, prStateFromView, readAwaiting, removeAwaiting, retryActions, settleAwaitingGate } from "../src/lib/rick-loop-doctor/awaiting-inspection";
import { inspectorReadiness, writeReadiness } from "../src/lib/rick-inspector/claude-bin";
import { checkInspectorLogin, loginGate } from "../src/lib/rick-inspector/auth-breaker";
import { probeClaudeLogin } from "../src/lib/rick-inspector/runner";
import { readConfig as readInspectorConfig } from "../src/lib/rick-inspector/store";
import { tasksToCloseAfterLanding } from "../src/lib/rick-loop-doctor/held-task-close";
import { runReportCard } from "../src/lib/rick-report-card/run";
import { lessonFixTasks } from "../src/lib/rick-lessons/repeat-rule";
import { recordJobTrace } from "../src/lib/rick-toolkit/loop-hooks";
import { planStaleFailedJobs } from "../src/lib/rick-loop-doctor/stale-failed-jobs";
import { listWorkerJobs, loadWorkerJob, updateWorkerJob, WORKER_JOB_MAX_MINUTES } from "../src/lib/rick-worker-orchestrator/worker-job-store";
import { landApprovedGates } from "../src/lib/rick-loop-doctor/land-approved";
import { inspectorDecides } from "../src/lib/rick-security/gate-bind";
import { approveGateAsInspector } from "../src/lib/rick-discord-human-gate/inspector-approve";
import { pinLiveLedgerOrThrow, resolveLedgerEnv, retireStaleLedgers } from "../src/lib/rick-worker-orchestrator/live-ledger";
import { classifySupervisorResult, loadSupervisorKey, SUPERVISOR_BACKOFF_MS, supervisorBackoffActive } from "../src/lib/rick-loop-doctor/supervisor-access";
import { ALERT_SCRIPTS, alertFingerprint, inboxHasFreshTestAlert, missingAlertScripts, planAlertSelfTest } from "../src/lib/rick-loop-doctor/alert-selftest";
import { loadPackIndex, readPackConfig } from "../src/lib/rick-skill-packs/packs";
import { planNeedsPack, tasksMissingPack, writeNeedsPack } from "../src/lib/rick-skill-packs/no-pack";
import { ladderAfterLanding, readLadder, runLadderStep } from "../src/lib/rick-loop-doctor/trust-ladder";
import { closeLandedClaudeTasks, cursorMayTake, parkForFullBucket, parkLoopTasksForClaude, routedLaunchFilter, writeClaudeQueueFile } from "../src/lib/rick-loop-doctor/claude-routing";
import { askSupervisorProviders, readSupervisorProviderConfig } from "../src/lib/rick-development-supervisor/supervisor-providers";
import { runAutoRevertStep } from "../src/lib/rick-loop-doctor/auto-revert";
import { capsForTest, hermesHomeOf, plannerCaps, readTestMode, syncMaxBackstop, testModeLine } from "../src/lib/rick-test-mode/test-mode";
import { evaluateMax, parseMaxReading } from "../src/lib/rick-test-mode/claude-max";
import { appendSample, detectLeak, dirsBytes, leakMessage, measureTmp, readSamples, shouldAlertLeak, shouldSample } from "../src/lib/rick-loop-doctor/disk-watch";
import { CURSOR_CHEAP_MODEL_ID, CURSOR_PREMIUM_MODEL_ID } from "../src/lib/rick-worker-orchestrator/cursor-model";
import { requiredLadderModelIds } from "../src/lib/rick-worker-orchestrator/model-routing";
import { findStaleTestRuns, liveTestRuns, planTmpWarning, removeStaleTestRuns, tmpUsedPercent, trimTsxCache } from "../src/lib/rick-loop-doctor/tmp-guard";
import { assessLoop, cursorOutOfCredits, parseRenewalDate, whyNotStarting, type GateInfo, type JobRow, type LoopContext, type TaskRow } from "../src/lib/rick-loop-doctor/next-action";
import { lessonNote, loadLessons, scanLogLines, type LessonHits } from "../src/lib/rick-lessons/lessons";
import { backfillPlainCards } from "../src/lib/rick-loop-doctor/plain-card-backfill";
import { writePlainCard } from "../src/lib/rick-development-supervisor/plain-card-writer";
import { describeClash, effectiveCaps, nightLaunchFilter, nightModeNow, nightShiftCaps, type NightClash, type OpenWork } from "../src/lib/rick-loop-doctor/night-shift";
import { readNightShiftConfig } from "../control-center/lib/night-shift-config.js";
import { readPause } from "../control-center/lib/rick-pause.js";
import { readKillSwitch } from "../control-center/lib/kill-switch.js";
import { launchOutcomeStep } from "../src/lib/rick-loop-doctor/launch-outcome";
import { grokLaunchesToday, grokNoticeForLaunch, grokWaitLine, grokWaiting, readRoutingConfig } from "../src/lib/rick-worker-orchestrator/model-routing";
import { POST_LAND_SYNC_LIMIT_MIN, postLandSyncStep, type PostLandRequest } from "../src/lib/rick-loop-doctor/post-land-sync";
import { isNewEntry, pickUpInbox, progressFromGates, type InboxTask } from "../src/lib/rick-loop-doctor/roadmap-inbox";
import { createHash } from "node:crypto";
import { reportStep } from "../src/lib/rick-test-report/doctor-step";
import { noPassStep } from "../src/lib/rick-test-report/no-pass-notice";
import { healthStep } from "../src/lib/rick-core-health/health-step";
import { nightlyReport, nightlyStep } from "../src/lib/rick-core-health/nightly-step";
import { shadowReport } from "../src/lib/rick-development-supervisor/supervisor-shadow";
import { stopNoticeForLogin } from "../src/lib/rick-loop-doctor/rick-stopped";
import * as stopRows from "../src/lib/rick-loop-doctor/stop-rows";

const repo = process.env.RICK_LOOP_DOCTOR_REPO || "/home/omni/rick-dev";
const hermes = process.env.HERMES_HOME || "/mnt/c/Users/falle/AppData/Local/hermes";
const ORIGIN_CLI = process.env.RICK_ORIGIN_CLI || "/home/omni/.local/bin/origin";
// Every git process the loop starts (merger, merge queue, rebases) gets an explicit identity.
Object.assign(process.env, LOOP_GIT_IDENTITY);
const logDir = path.join(hermes, "rick-loop-doctor");
const statePath = path.join(logDir, "state.json");
const logPath = path.join(logDir, "LOG.txt");

type DoctorState = {
  lastProgressAt: string | null;
  idleAlertOpen: boolean;
  retries: Record<string, number>;
  skipAlerted: Record<string, boolean>;
  healSent: Record<string, boolean>;
  refreshAlerted: Record<string, boolean>;
  gatePublishFailures: Record<string, number>;
  handoffRepairAlerted: Record<string, boolean>;
  blockedSince: string | null;
  blockedAlerted: boolean;
  workerDropTold: Record<string, boolean>;
  rebaseStopped: Record<string, boolean>;
  rebaseAlerted: Record<string, boolean>;
  landFailures: Record<string, number>;
  infraAlerted: Record<string, boolean>;
  /** Why the last launch did not produce a running worker. Used in the idle alert. */
  launchProblem: string | null;
  /** While set and in the future, gate publishing is paused because the Supervisor is unavailable. */
  supervisorBackoffUntil: string | null;
  /** Which job has blocked ready tasks, since when, and whether Michael was told (one alert after 30 minutes). */
  blockers: BlockerState;
  /** Failed attempts to confirm that a reaped Cursor agent really stopped (so the retry cannot double-spend). */
  stopAttempts: Record<string, number>;
};

function loadState(): DoctorState {
  try {
    const parsed = JSON.parse(readFileSync(statePath, "utf8"));
    return {
      lastProgressAt: parsed.lastProgressAt || null,
      launchProblem: parsed.launchProblem || null,
      supervisorBackoffUntil: parsed.supervisorBackoffUntil || null,
      blockers: parsed.blockers || {},
      stopAttempts: parsed.stopAttempts || {},
      idleAlertOpen: Boolean(parsed.idleAlertOpen),
      retries: parsed.retries || {},
      skipAlerted: parsed.skipAlerted || {},
      healSent: parsed.healSent || {},
      refreshAlerted: parsed.refreshAlerted || {},
      gatePublishFailures: parsed.gatePublishFailures || {},
      handoffRepairAlerted: parsed.handoffRepairAlerted || {},
      blockedSince: parsed.blockedSince || null,
      blockedAlerted: Boolean(parsed.blockedAlerted),
      workerDropTold: parsed.workerDropTold || {},
      rebaseStopped: parsed.rebaseStopped || {},
      rebaseAlerted: parsed.rebaseAlerted || {},
      landFailures: parsed.landFailures || {},
      infraAlerted: parsed.infraAlerted || {},
    };
  } catch {
    return { lastProgressAt: null, idleAlertOpen: false, retries: {}, skipAlerted: {}, healSent: {}, refreshAlerted: {}, gatePublishFailures: {}, handoffRepairAlerted: {}, blockedSince: null, blockedAlerted: false, workerDropTold: {}, rebaseStopped: {}, rebaseAlerted: {}, landFailures: {}, infraAlerted: {}, launchProblem: null, supervisorBackoffUntil: null, blockers: {}, stopAttempts: {} };
  }
}

function saveState(state: DoctorState) {
  mkdirSync(logDir, { recursive: true });
  writeFileSync(statePath, JSON.stringify(state, null, 2));
}

function blockedStreakStart(now: Date): string | null {
  if (!existsSync(logPath)) return null;
  const stamps = readFileSync(logPath, "utf8")
    .split("\n")
    .filter((line) => line.includes("No ready task"))
    .map((line) => Date.parse(line.slice(0, 24)))
    .filter((stamp) => Number.isFinite(stamp) && now.getTime() - stamp < 6 * 60 * 60 * 1000);
  if (!stamps.length) return null;
  let start = stamps[stamps.length - 1];
  for (let i = stamps.length - 1; i > 0; i--) {
    if (stamps[i] - stamps[i - 1] > 20 * 60 * 1000) break;
    start = stamps[i - 1];
  }
  return new Date(start).toISOString();
}

function say(line: string) {
  const stamped = `${new Date().toISOString()} ${line}`;
  mkdirSync(logDir, { recursive: true });
  appendFileSync(logPath, stamped + "\n");
  console.log(stamped);
}

/** A slow outside call (git, Origin, Cursor, ntfy) is cut off at its limit; the pass logs why, skips that step and goes on. */
const PASS_STARTED_AT = Date.now();
const PASS_BUDGET_MS = Number(process.env.RICK_DOCTOR_PASS_BUDGET_MS) || 120_000;
const timeoutNotes: string[] = [];

function noteTimeout(message: string) {
  timeoutNotes.push(message);
}

function passBudgetUsed(): boolean {
  return Date.now() - PASS_STARTED_AT > PASS_BUDGET_MS;
}

/** After the pass: count passes in a row that hit a timeout, and tell Michael once when it reaches 3. */
async function recordTimeoutStreak(env: Record<string, string>) {
  const file = path.join(logDir, "timeout-streak.json");
  let streak = 0;
  try {
    streak = Number(JSON.parse(readFileSync(file, "utf8")).streak) || 0;
  } catch {
    streak = 0;
  }
  streak = timeoutNotes.length ? streak + 1 : 0;
  try {
    mkdirSync(logDir, { recursive: true });
    writeFileSync(file, JSON.stringify({ streak, last: timeoutNotes.slice(-3) }));
  } catch {
    /* the streak is a convenience */
  }
  if (streak === 3) {
    await phone(env, "Rick alert", `Rick alert: outside calls timed out on 3 passes in a row (${timeoutNotes.slice(-2).join("; ").slice(0, 120)}). Rick keeps trying; check Origin and the network.`, "urgent");
  }
}

function envFile(): Record<string, string> {
  const out: Record<string, string> = {};
  const file = path.join(hermes, ".env");
  if (!existsSync(file)) return out;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    out[match[1]] = match[2].replace(/^["']|["']$/g, "");
  }
  if (out.CURSOR_API_KEY && !process.env.CURSOR_API_KEY) process.env.CURSOR_API_KEY = out.CURSOR_API_KEY;
  // The Supervisor's Ollama provider (RICK_SUPERVISOR_PROVIDER.json) uses the key Hermes already has in this same file (Michael, 10-20). Only this one name is passed on, only when the environment has none, and it is never printed.
  if (out.OLLAMA_API_KEY && !process.env.OLLAMA_API_KEY) process.env.OLLAMA_API_KEY = out.OLLAMA_API_KEY;
  return out;
}

function gates(): Array<Record<string, unknown>> {
  const dir = process.env.RICK_DISCORD_HUMAN_GATE_DIR || path.join(hermes, "rick-discord-human-gates");
  if (!existsSync(dir)) return [];
  const rows = [];
  for (const name of readdirSync(dir)) {
    if (!name.endsWith(".json")) continue;
    try {
      rows.push(JSON.parse(readFileSync(path.join(dir, name), "utf8").replace(/^\uFEFF/, "")));
    } catch {
      /* skip */
    }
  }
  return rows;
}

function prGated(pr: number, rows: Array<Record<string, unknown>>): boolean {
  return rows.some((g) => Number(g.pr_number) === pr && ["PENDING", "APPROVED", "CONSUMED"].includes(String(g.status)));
}

/**
 * Every doctor "phone" message is now a SILENT row in the Rick app's Alerts list (one row per message, so a repeat updates it). Nothing here
 * can buzz the phone and nothing goes to ntfy: only Rick stopped, needs you, gave up and the morning summary push, and those are written by
 * their own code (control-center/lib/phone-push.js decides). Plain words only: the old "Rick alert:" label is dropped.
 */
async function phone(_env: Record<string, string>, _title: string, message: string, priority: string) {
  const text = scrubText(message.replace(/^Rick( alert| loop)?:\s*/i, "")).trim();
  const failed = stopRows.writeRows(hermes, [{ kind: "alert", key: `doctor-${createHash("sha1").update(text.slice(0, 80)).digest("hex").slice(0, 10)}`, title: "Rick", message: text }]);
  say(failed ? `App alert not written (${scrubText(failed).slice(0, 80)}).` : `App alert (${priority}): ${text}`);
}

const sayAll = (lines: string[]) => lines.forEach((line) => say(line));

function copyMissingTools(): { key: string; line: string } | null {
  const names = ["set-youtube-key.ps1", "set-etsy-key.ps1", "rick-close-landed-jobs.mts", "rick-loop-doctor.ps1", "rick-loop-doctor.mts", ...ALERT_SCRIPTS];
  const destDir = path.join(hermes, "scripts");
  mkdirSync(destDir, { recursive: true });
  const copied: string[] = [];
  // The doctor's own tree is rebuilt from origin/main every pass, so it is the fresh source. The repo
  // checkout (rick-dev) can be old and is only the fallback.
  const sources = [path.dirname(fileURLToPath(import.meta.url)), path.join(repo, "scripts")];
  for (const name of names) {
    const src = sources.map((dir) => path.join(dir, name)).find((file) => existsSync(file)) || "";
    const dest = path.join(destDir, name);
    if (!src || existsSync(dest)) continue;
    copyFileSync(src, dest);
    copied.push(name);
  }
  if (!copied.length) return null;
  return { key: "tools:" + copied.join(","), line: `Installed missing tools: ${copied.join(", ")}.` };
}

/** After the alert code is installed or changed, send one test alert and check it reached the app inbox. */
async function runAlertSelfTest(env: Record<string, string>, state: DoctorState): Promise<void> {
  try {
    const dir = path.join(hermes, "scripts");
    const missing = missingAlertScripts((name) => existsSync(path.join(dir, name)));
    if (missing.length) {
      const key = `alert-scripts-missing:${missing.join(",")}`;
      if (!state.infraAlerted[key]) {
        state.infraAlerted[key] = true;
        say(`The alert scripts are missing from the Hermes scripts folder: ${missing.join(", ")}.`);
        await phone(env, "Rick alert", `Rick alert: app alerts cannot run, these scripts are not installed: ${missing.join(", ")}.`, "urgent");
      }
      return;
    }
    const read = (name: string) => {
      try {
        return readFileSync(path.join(dir, name), "utf8");
      } catch {
        return null;
      }
    };
    const step = planAlertSelfTest(alertFingerprint(read), state.healSent);
    if (step.kind !== "run") return;
    const started = new Date();
    const run = spawnSync(process.execPath, [path.join(dir, "rick-ntfy-watch.mjs"), "--test-push"], {
      encoding: "utf8",
      timeout: 30_000,
      env: { ...process.env, HERMES_HOME: hermes },
    });
    const inboxFile = process.env.RICK_APP_ALERTS_FILE || path.join(hermes, "rick-app-alerts", "inbox.json");
    let inbox: string | null = null;
    try {
      inbox = readFileSync(inboxFile, "utf8");
    } catch {
      inbox = null;
    }
    state.healSent[step.key] = true;
    if (run.status === 0 && inboxHasFreshTestAlert(inbox, started)) {
      say("Alert self-test passed: a test alert reached the Rick app inbox.");
      return;
    }
    const why = scrubText(String(run.stderr || run.stdout || `exit ${run.status}`).split("\n").filter(Boolean).slice(-1)[0] || `exit ${run.status}`).slice(0, 100);
    say(`Alert self-test FAILED: ${why}`);
    await phone(env, "Rick alert", `Rick alert: the app alert self-test failed (${why}). App notifications may not be working.`, "urgent");
  } catch (error) {
    say(`Alert self-test did not run: ${scrubText(error instanceof Error ? error.message : String(error)).slice(0, 100)}`);
  }
}

function toWindowsPath(filePath: string): string {
  const normalized = filePath.replace(/\\/g, "/");
  const mnt = normalized.match(/^\/mnt\/([a-z])\/(.*)$/i);
  if (!mnt) return filePath;
  return `${mnt[1].toUpperCase()}:\\${mnt[2].replace(/\//g, "\\")}`;
}

function installBackupSchedule(already: Record<string, boolean>): { key: string; line: string } | null {
  const schedule = path.join(hermes, "rick-nightly-backup", "SCHEDULE.json");
  if (existsSync(schedule)) return null;
  const dest = path.join(hermes, "scripts", "rick-nightly-backup.ps1");
  const src = path.join(repo, "scripts", "rick-nightly-backup.ps1");
  if (!existsSync(dest) && existsSync(src)) {
    mkdirSync(path.dirname(dest), { recursive: true });
    copyFileSync(src, dest);
  }
  if (!existsSync(dest)) return null;
  try {
    boundedExecFileSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", toWindowsPath(dest), "-InstallSchedule"], {
      encoding: "utf8",
      timeout: 60_000,
    });
  } catch {
    if (already["backup-schedule-failed"]) return null;
    return { key: "backup-schedule-failed", line: "Could not install the nightly backup schedule." };
  }
  if (!existsSync(schedule)) {
    if (already["backup-schedule-failed"]) return null;
    return { key: "backup-schedule-failed", line: "Could not install the nightly backup schedule." };
  }
  return { key: "backup-schedule", line: "Installed the nightly backup schedule for 02:30." };
}

function backfillLands(_rows: Array<Record<string, unknown>>): { key: string; line: string } | null {
  const lands = "/mnt/c/Users/falle/OneDrive/Desktop/RickVault/09 History/Lands.md";
  let log = "";
  try {
    log = boundedExecFileSync("git", ["log", "origin/main", "--first-parent", "--pretty=format:%cI%x09%H%x09%s"], { cwd: repo, encoding: "utf8" });
  } catch {
    return null;
  }
  const commits = log.split("\n").filter(Boolean).map((line) => {
    const [committedAt, sha, subject] = line.split("\t");
    return { committedAt, sha, subject };
  });
  const next = landsJournal(commits);
  const prev = existsSync(lands) ? readFileSync(lands, "utf8") : "";
  if (prev === next) return null;
  writeFileSync(lands, next);
  return { key: "lands:rebuild", line: "Rebuilt Lands.md in date order from origin/main." };
}

/**
 * A land only queues the PC sync. Start it here, hidden and non-admin (the
 * watchdog task runs LIMITED), so the PC installs the merge with no human step.
 */
const ROADMAP_ORDER = "../control-center/lib/roadmap-order.js";

/** Michael's roadmap additions become READY ledger tasks at the asked position. Never throws. */
async function pickUpRoadmapInbox(state: DoctorState, now: Date) {
  try {
    const order = await import(ROADMAP_ORDER);
    const entries = order.readInbox(process.env);
    if (!entries.some(isNewEntry)) return;
    const result = await pickUpInbox({
      entries,
      now,
      loadTasks: async () => (await loadTaskLedger()).tasks as unknown as InboxTask[],
      createTask: async (opts) => (await createRoadmapTask(opts)) as unknown as InboxTask,
      setDependencies: async (taskId, dependsOn) => {
        const t = (await loadTaskLedger()).tasks.find((x) => x.task_id === taskId);
        if (t) await placeTask(taskId, { priority: Number(t.priority), dependsOn, block: true });
      },
    });
    if (Object.keys(result.patches).length) order.updateInboxEntries(result.patches, process.env);
    for (const line of result.lines) say(line);
    if (result.pickedUp) {
      state.lastProgressAt = now.toISOString();
      state.idleAlertOpen = false;
    }
  } catch (error) {
    say(`Roadmap inbox was not read: ${scrubText(error instanceof Error ? error.message : String(error)).slice(0, 160)}`);
  }
}

/** Rewrites RickVault ROADMAP.md when the order changed (pickup, land, status change). Writes nothing when unchanged. */
async function refreshRoadmapMd(now: Date) {
  try {
    const order = await import(ROADMAP_ORDER);
    const list = order.buildRoadmapList({
      tasks: (await loadTaskLedger()).tasks,
      jobs: await listWorkerJobs(),
      gates: gates(),
      inbox: order.readInbox(process.env),
    });
    const result = order.syncRoadmapMd(list, process.env, now);
    if (result.written) say("Updated ROADMAP.md because the roadmap order changed.");
  } catch (error) {
    say(`ROADMAP.md was not updated: ${scrubText(error instanceof Error ? error.message : String(error)).slice(0, 160)}`);
  }
}

async function runPostLandSync(env: Record<string, string>, state: DoctorState) {
  const latest = path.join(hermes, "rick-post-approve-auto-sync", "LATEST_QUEUED.json");
  let req: PostLandRequest | null = null;
  try {
    if (existsSync(latest)) req = JSON.parse(readFileSync(latest, "utf8").replace(/^\uFEFF/, ""));
  } catch {
    req = null;
  }
  let installed = "";
  try {
    installed = readFileSync(path.join(hermes, "RICK_INSTALLED_COMMIT.txt"), "utf8").replace(/^\uFEFF/, "").trim();
  } catch {
    installed = "";
  }
  const step = postLandSyncStep(req, new Date(), state.healSent, installed);
  if (step.kind === "note") {
    say(step.message);
    state.healSent[step.alertKey] = true;
    return;
  }
  if (step.kind === "alert") {
    say(step.message);
    state.healSent[step.alertKey] = true;
    try {
      await recordFailedLand();
    } catch {
      /* never fail a pass over the streak */
    }
    await phone(env, "Rick alert", step.message, "urgent");
    return;
  }
  if (step.kind !== "start") return;
  // This file runs from the origin/main tree, so the drain is always the current one.
  const src = path.join(path.dirname(fileURLToPath(import.meta.url)), "rick-post-land-drain.ps1");
  const dest = path.join(hermes, "scripts", "rick-post-land-drain.ps1");
  try {
    mkdirSync(path.dirname(dest), { recursive: true });
    copyFileSync(src, dest);
    const args = `'-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File','"${toWindowsPath(dest)}"','-LimitMinutes','${POST_LAND_SYNC_LIMIT_MIN}'`;
    boundedExecFileSync(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", `Start-Process -FilePath powershell.exe -WindowStyle Hidden -ArgumentList ${args}`],
      { encoding: "utf8", timeout: 60_000, cwd: "/mnt/c" },
    );
    say(`Started the PC sync for pull request ${req?.pr_number ?? step.requestId}.`);
  } catch (error) {
    const message = scrubText(error instanceof Error ? error.message : String(error)).slice(0, 160);
    say(`Could not start the PC sync: ${message}`);
  }
}

function windowsPidAlive(pid: number): boolean {
  if (!Number.isFinite(pid) || pid <= 0) return false;
  try {
    const out = boundedExecFileSync(
      "powershell.exe",
      ["-NoProfile", "-Command", `if (Get-Process -Id ${pid} -ErrorAction SilentlyContinue) { 'YES' } else { 'NO' }`],
      { encoding: "utf8", timeout: 20_000 },
    );
    return out.includes("YES");
  } catch {
    return false;
  }
}

function clearStaleLock(): { key: string; line: string } | null {
  const dir = path.join(hermes, "rick-post-approve-auto-sync");
  const candidates = ["LOCK.json", "RUNNING.json"].map((name) => path.join(dir, name));
  let cleared = false;
  for (const lock of candidates) {
    if (!existsSync(lock)) continue;
    try {
      const parsed = JSON.parse(readFileSync(lock, "utf8").replace(/^\uFEFF/, ""));
      const started = Date.parse(parsed.started || "");
      const pid = Number(parsed.pid);
      const young = Number.isFinite(started) && Date.now() - started < 30 * 60 * 1000;
      if (young && (!Number.isFinite(pid) || windowsPidAlive(pid))) continue;
    } catch {
      /* unreadable lock is stale */
    }
    unlinkSync(lock);
    cleared = true;
  }
  if (!cleared) return null;
  return { key: `stale-lock:${Date.now()}`, line: "Cleared a stale post-land lock." };
}

async function stopAgent(agentId: string, runId: string | null): Promise<boolean> {
  return stopRun(agentId, runId, async () => {
    const transport = createCursorApiTransport();
    const paths = [
      runId ? `/agents/${encodeURIComponent(agentId)}/runs/${encodeURIComponent(runId)}/cancel` : "",
      `/agents/${encodeURIComponent(agentId)}/stop`,
    ].filter(Boolean);
    for (const p of paths) {
      const res = await transport.request({ method: "POST", path: p });
      if (res.status >= 200 && res.status < 300) return true;
    }
    return false;
  });
}

/** The run's status as Cursor reports it right now, or null when it cannot be read. */
async function fetchRunStatus(agentId: string, runId: string | null): Promise<string | null> {
  if (!runId) return null;
  return runStatusAfterStop(agentId, runId, async () => {
    try {
      const res = await createCursorApiTransport().request({ method: "GET", path: `/agents/${encodeURIComponent(agentId)}/runs/${encodeURIComponent(runId)}` });
      if (res.status === 200 && res.json && typeof res.json === "object") return String((res.json as Record<string, unknown>).status || "") || null;
    } catch {
      /* unreadable: treated as not confirmed */
    }
    return null;
  });
}

function runJsonPr(json: Record<string, unknown>): { status: string; prNumber: number | null; branch: string } {
  const branches = (json.git as { branches?: Array<{ prUrl?: string; branch?: string }> } | undefined)?.branches || [];
  const first = branches[0];
  return {
    status: String(json.status || "UNKNOWN"),
    prNumber: prNumberFromUrl(first?.prUrl),
    branch: String(first?.branch || ""),
  };
}

function closePullRequest(pr: number, reason: string, comment = `Closed after two failed gate publishes: ${reason.slice(0, 240)}`) {
  boundedExecFileSync(ORIGIN_CLI, ["pr", "close", String(pr), "--comment", comment], {
    cwd: repo,
    encoding: "utf8",
  });
}

async function giveUpOnPublish(opts: {
  action: { kind: string; jobId?: string; taskId: string; roadmapItem: string; prNumber: number };
  reason: string;
  jobs: Array<{ worker_job_id: string; worker_agent_id?: string | null; provider_run_id?: string | null }>;
  state: DoctorState;
  env: Record<string, string>;
}) {
  const key = String(opts.action.prNumber);
  opts.state.gatePublishFailures[key] = (opts.state.gatePublishFailures[key] || 0) + 1;
  if (!publishGiveUp(opts.state.gatePublishFailures[key])) return;
  try {
    closePullRequest(opts.action.prNumber, opts.reason);
  } catch {
    say(`Could not close pull request ${opts.action.prNumber}.`);
  }
  if (opts.action.kind === "publish_gate" && opts.action.jobId) {
    const job = opts.jobs.find((item) => item.worker_job_id === opts.action.jobId);
    await ingestWorkerObservation({
      worker_job_id: opts.action.jobId,
      observe: {
        ok: true,
        worker_agent_id: job?.worker_agent_id || null,
        provider_run_id: job?.provider_run_id || null,
        provider_status: "FINISHED",
        terminal: true,
        succeeded: false,
        error_type: opts.reason.slice(0, 80),
        error_message: opts.reason.slice(0, 240),
        metadata: { source: "loop_doctor", pr_number: opts.action.prNumber },
      },
    });
  }
  const tries = opts.state.retries[opts.action.taskId] || 0;
  opts.state.gatePublishFailures[key] = 0;
  if (tries >= 1) {
    try {
      await transitionTask(opts.action.taskId, "ESCALATED", { last_error: opts.reason.slice(0, 240), active_worker_job_id: null });
    } catch {
      /* already escalated */
    }
    if (!opts.state.skipAlerted[opts.action.taskId]) {
      opts.state.skipAlerted[opts.action.taskId] = true;
      await phone(opts.env, "Rick alert", `Rick alert: ${opts.action.roadmapItem} failed twice (${opts.reason.slice(0, 80)}) and will not be tried again.`, "urgent");
    }
    say(`${opts.action.roadmapItem} failed twice and was escalated.`);
    return;
  }
  opts.state.retries[opts.action.taskId] = tries + 1;
  try {
    await transitionTask(opts.action.taskId, "FAILED_RETRYABLE", { last_error: opts.reason.slice(0, 240), active_worker_job_id: null });
  } catch {
    /* illegal transition; the closed pull request still frees the slot */
  }
  say(`${opts.action.roadmapItem} failed once. The next try starts a fresh worker from origin/main.`);
}

function git(args: string[], cwd = repo): string {
  return boundedExecFileSync("git", args, {
    cwd,
    encoding: "utf8",
    env: { ...process.env, ...LOOP_GIT_IDENTITY, GIT_EDITOR: "true" },
  });
}

/** The files a waiting gate's pull request changes, or undefined when git cannot say (the item's listed files are used then). */
function nightGateFiles(g: GateRow): string[] | undefined {
  const ref = String((g as { bound_head?: string }).bound_head || g.branch || "");
  if (!/^[A-Za-z0-9._\/-]+$/.test(ref)) return undefined;
  try {
    return git(["diff", "--name-only", `origin/main...${ref}`]).split("\n").map((l) => l.trim()).filter(Boolean);
  } catch {
    return undefined;
  }
}

function clearStaleHandoffOnBranch(branch: string, markdown: string): boolean {
  const wt = `/tmp/rick-handoff-repair-${branch.replace(/[^a-z0-9]+/gi, "-")}`;
  git(["fetch", "origin", branch]);
  if (existsSync(wt)) git(["worktree", "remove", "--force", wt]);
  git(["worktree", "add", "--detach", wt, `origin/${branch}`]);
  try {
    const file = path.join(wt, "rick/reviews/control-center/RICK_HANDOFF__CURRENT.md");
    if (!existsSync(file) || readFileSync(file, "utf8") !== markdown) return false;
    const cleared = handoffDuplicateRepairAction({ failures: 2, markdown });
    if (cleared.action !== "CLEAR") return false;
    writeFileSync(file, cleared.markdown);
    git(["add", "rick/reviews/control-center/RICK_HANDOFF__CURRENT.md"], wt);
    git(["commit", "-m", "Mark the stale handoff block superseded so the gate can publish."], wt);
    git(["push", "--force-with-lease", "origin", `HEAD:${branch}`], wt);
    return true;
  } finally {
    git(["worktree", "remove", "--force", wt]);
  }
}

/** True while Michael's STOP is on (the same file the Command Center and the phone write). */
function stoppedByMichael(): boolean {
  try {
    return readKillSwitch({ ...process.env, HERMES_HOME: hermes } as NodeJS.ProcessEnv);
  } catch {
    return false;
  }
}

/** When the STOP was pressed (the switch file's own time), so one log line is said per press. */
function killSwitchSince(): string {
  try {
    return String((JSON.parse(readFileSync(path.join(hermes, "RICK_KILL_SWITCH.json"), "utf8").replace(/^\uFEFF/, "")) as { updatedAt?: string }).updatedAt ?? "");
  } catch {
    return "";
  }
}

function rebaseInProgress(cwd: string): boolean {
  try {
    const rel = git(["rev-parse", "--git-path", "rebase-merge"], cwd).trim();
    return existsSync(path.isAbsolute(rel) ? rel : path.join(cwd, rel));
  } catch {
    return false;
  }
}

function preparePr(pr: number, branch: string): { head: string; base: string } {
  git(["fetch", "origin", branch, "main"]);
  const main = git(["rev-parse", "origin/main"]).trim();
  let head = git(["rev-parse", `origin/${branch}`]).trim();
  const mergeBase = git(["merge-base", "origin/main", `origin/${branch}`]).trim();
  try {
    git(["merge-base", "--is-ancestor", head, "origin/main"]);
    throw new Error("ALREADY_ON_MAIN");
  } catch (error) {
    if (error instanceof Error && error.message === "ALREADY_ON_MAIN") throw error;
  }
  const viewBefore = boundedExecFileSync(ORIGIN_CLI, ["pr", "view", String(pr)], { cwd: repo, encoding: "utf8" });
  const guard = pushGuard(branch, viewBefore.split("\n")[1] || "");
  if (guard !== "allow") {
    if (shouldSayOnce(hermes, `force-push:${pr}:${branch}:${guard}`)) say(`Security alert: refused to force-push ${branch} (${guard}).`);
    throw new Error(guard);
  }
  if (mergeBase !== main) {
    head = rebaseBranchOntoMain({ repo, wt: `/tmp/rick-doctor-rebase-${pr}`, branch, pr, main, say, conflictFile: conflictsFile(hermes) });
  }
  const view = boundedExecFileSync(ORIGIN_CLI, ["pr", "view", String(pr)], { cwd: repo, encoding: "utf8" });
  if (/\bdraft\b/i.test(view)) {
    boundedExecFileSync(ORIGIN_CLI, ["pr", "ready", String(pr)], { cwd: repo, encoding: "utf8" });
  }
  return { head, base: main };
}

async function publishGate(opts: { pr: number; branch: string; roadmapItem: string; manual?: boolean }) {
  git(["fetch", "origin", opts.branch, "main"]);
  // Hand-run `--gate-pr` only (the automatic pass already plans a gate only when none is open): first, cheaply, before any
  // Inspector or Supervisor work, one open gate per exact change (same head, same main).
  const duplicate = !opts.manual ? undefined : findDuplicateOpenGate(gates() as unknown as Parameters<typeof findDuplicateOpenGate>[0], opts.pr, git(["rev-parse", `origin/${opts.branch}`]).trim(), git(["rev-parse", "origin/main"]).trim());
  if (duplicate) {
    say(`Pull request ${opts.pr} already has an open gate (${duplicate.gate_id}) for this exact change; not publishing a second one.`);
    throw new Error(`ALREADY_GATED: ${duplicate.gate_id} is open for this head and this main`);
  }
  const names = git(["diff", "--name-only", `origin/main...origin/${opts.branch}`]).split("\n").filter(Boolean);
  // L-031: a worker pull request must leave the shared files alone (the handoff, the lessons files, package.json outside its scripts). Refused here, before any rebase, Inspector, Supervisor or gate.
  const packageOutsideScripts = names.includes("package.json")
    ? packageJsonChangedOutsideScripts(
        (() => { try { return git(["show", `${git(["merge-base", "origin/main", `origin/${opts.branch}`]).trim()}:package.json`]); } catch { return null; } })(),
        (() => { try { return git(["show", `origin/${opts.branch}:package.json`]); } catch { return null; } })(),
      )
    : false;
  const sharedRefusal = workerSharedFileRefusal(opts.branch, names, { manual: Boolean(opts.manual), packageOutsideScripts });
  if (sharedRefusal) {
    say(`Pull request ${opts.pr} was not gated: a worker changed a shared file (${sharedRefusal}).`);
    throw new Error(sharedRefusal);
  }
  const ladderLevel = readLadder(hermes).level;
  if (!loopEditAllowed(opts.roadmapItem, names, { branch: opts.branch, manual: Boolean(opts.manual), level: ladderLevel })) {
    // Said once per pull request and head (a retry every few minutes must not fill the log); how to route it is in the line. Log only: no phone message.
    if (shouldSayOnce(hermes, `loop-freeze:${opts.pr}:${opts.roadmapItem}:${git(["rev-parse", `origin/${opts.branch}`]).trim()}`)) {
      say(`Security alert: ${opts.roadmapItem} edited loop files. Pull request ${opts.pr} was not gated. Loop files go through the loop path: gate it under a roadmap item that starts with "loop-", and only Claude Code's branches may edit them until the trust ladder is at Level 2 (it is at Level ${ladderLevel}; the task name alone never opens it).`);
    }
    throw new Error("LOOP_FREEZE");
  }
  // Supply chain: a pull request that adds or changes a dependency is checked BEFORE anything else happens to it (a malicious record, a typo-squat, a severe known vulnerability, a license that is not allowed).
  {
    const manifestFiles = names.filter((f) => /(^|\/)(package\.json|requirements[^/]*\.txt)$/.test(f) && !/(^|\/)node_modules\//.test(f));
    if (manifestFiles.length) {
      const base = git(["merge-base", "origin/main", `origin/${opts.branch}`]).trim();
      const show = (ref: string, file: string): string | null => {
        try {
          return git(["show", `${ref}:${file}`]);
        } catch {
          return null;
        }
      };
      const changes = manifestFiles.map((file) => ({ file, before: show(base, file), after: show(`origin/${opts.branch}`, file) }));
      const verdict = await checkChangedDependencies(changes, knownDependencyNames(changes), makeSupplyChainIo({ timeoutMs: 8_000 }));
      if (verdict.refusals.length) {
        const r = verdict.refusals[0]!;
        if (inspectorDecides()) {
          // Michael, 2026-12-22: only the Inspector's grade decides. The finding is said, kept in the log, and does not stop the gate.
          say(`Warning for pull request ${opts.pr}: ${r.name} ${r.version} failed the supply-chain check (${r.problems.join("; ")}). Noted, not refused: the Inspector's grade decides.`);
        } else {
          say(`Pull request ${opts.pr} was not gated: ${r.name} ${r.version} failed the supply-chain check: ${r.problems.join("; ")}`);
          throw new Error(`SUPPLY_CHAIN_REFUSED: ${r.name} ${r.version}: ${r.problems[0]}`.slice(0, 240));
        }
      }
      if (verdict.unavailable.length) {
        if (inspectorDecides()) say(`Warning for pull request ${opts.pr}: the supply-chain check was unavailable (${verdict.unavailable[0]}). Noted, not refused: the Inspector's grade decides.`);
        else throw new Error(`SUPPLY_CHAIN_UNAVAILABLE: ${verdict.unavailable[0]}`.slice(0, 240));
      }
    }
  }
  const prepared = preparePr(opts.pr, opts.branch);
  // Abuse tests (rick-sec-abuse-tests): a pull request that touches code handling untrusted text, approvals, secrets or worker powers is tested against the abuse cases, in a copy of its own head, BEFORE the Inspector and
  // before any gate. A failing case means no gate (ABUSE_TESTS_FAILED, a content failure).
  {
    const relevant = abuseRelevantFiles(names);
    if (relevant.length) {
      const abuseWt = `/tmp/rick-abuse-gate-${opts.pr}`;
      clearLeftoverAbuseWorktree(repo, abuseWt);
      git(["worktree", "add", "--detach", abuseWt, prepared.head]);
      try {
        try {
          if (!existsSync(path.join(abuseWt, "node_modules"))) symlinkSync(path.join(repo, "node_modules"), path.join(abuseWt, "node_modules"));
        } catch { /* a missing link makes the checks fail, which refuses: fail closed */ }
        const abuse = runAbuseChecks({ cwd: abuseWt });
        if (!abuse.ok) {
          say(`Pull request ${opts.pr} was not gated: the abuse tests failed (${scrubText(abuse.details.join("; ")).slice(0, 220)}).`);
          throw new Error(`ABUSE_TESTS_FAILED: ${scrubText(abuse.details.join("; ")).slice(0, 200)}`);
        }
        say(`Abuse tests passed for pull request ${opts.pr} (${relevant.length} security-relevant file(s) changed).`);
      } finally {
        git(["worktree", "remove", "--force", abuseWt]);
      }
    }
  }
  // The Inspector comes BEFORE the Supervisor gate and before Michael sees anything. Ships OFF (RICK_INSPECTOR.json): when off this
  // returns "off" and nothing here changes. When on, a worker PR that fails inspection never reaches a gate.
  let inspectorGrade: string | null = null;
  {
    const task = (await loadTaskLedger()).tasks.find((t) => t.roadmap_item === opts.roadmapItem);
    // The inspection runs as a detached background process (a pass is limited to 150 s; an inspection of a larger pull request is not).
    // This pass starts it or picks up its answer; until there is an answer nothing is gated.
    const decision = await inspectInBackground({
      hermesHome: hermes,
      repoDir: repo,
      headSha: prepared.head,
      pr: opts.pr,
      branch: opts.branch,
      roadmapItem: opts.roadmapItem,
      taskText: task?.title ?? opts.roadmapItem,
      prDescription: readPrDescription(opts.pr),
      changedFiles: names,
      redosSoFar: task?.quality_redos ?? 0,
      loginGate: () => (readInspectorConfig(hermes).enabled ? loginGate(hermes) : { ready: true, detail: "ok" }),
      spawnJob: (jobFile) => {
        const jobScript = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "src", "lib", "rick-inspector", "job-main.ts");
        // The job's own output goes to a log file (it used to go nowhere, so a failing background inspection left no trace).
        const logFd = openSync(path.join(hermes, "rick-inspections", "jobs", `pr-${opts.pr}.log`), "a");
        const child = spawnDetached(process.execPath, [...process.execArgv, jobScript, hermes, String(opts.pr)], { detached: true, stdio: ["ignore", logFd, logFd], env: process.env, cwd: process.cwd() });
        closeSync(logFd);
        child.unref();
        void jobFile;
        return child.pid ?? null;
      },
    });
    if (decision.kind === "queued") throw new Error(`INSPECTOR_QUEUED:${decision.reason}: ${waitingLine(decision.reason)} ${decision.detail}`.slice(0, 400));
    if (decision.kind === "send_back") throw new Error(`INSPECTOR_FAIL: ${decision.notes}`);
    if (decision.kind === "escalate") throw new Error(`INSPECTOR_ESCALATE: ${decision.notes}`);
    // A saved pass (same patch, no new inspection, nothing spent) is not news: the log said it when the inspection ran (passLogLine).
    const passLine = passLogLine(opts.pr, decision);
    if (passLine) say(passLine);
    if (decision.kind === "pass") inspectorGrade = decision.verdict.grade;
  }
  const wt = `/tmp/rick-doctor-pr-${opts.pr}`;
  // A run killed earlier leaves this folder behind and every later gate for the PR then fails: clear it first.
  if (clearStaleWorktree(repo, wt)) say(`Cleared a leftover gate worktree for pull request ${opts.pr}.`);
  git(["worktree", "add", "--detach", wt, prepared.head]);
  try {
    const { LiveDiscordHumanGateAdapter } = await import("../src/lib/rick-discord-human-gate/live-discord-adapter");
    const { resolveVerifiedApprovalsChannelBinding } = await import("../src/lib/rick-discord-human-gate/verified-channel");
    const { runCompleteToSupervisorPath } = await import("../src/lib/rick-discord-human-gate/workflow");
    const gateDir = process.env.RICK_DISCORD_HUMAN_GATE_DIR || path.join(hermes, "rick-discord-human-gates");
    process.env.RICK_DISCORD_HUMAN_GATE_DIR = gateDir;
    delete process.env.RICK_DISCORD_HUMAN_GATE_DIR_EXCLUSIVE;
    const adapter = new LiveDiscordHumanGateAdapter(resolveVerifiedApprovalsChannelBinding(), null);
    const result = await runCompleteToSupervisorPath({
      adapter,
      repoDir: wt,
      baseCommit: prepared.base,
      headCommit: prepared.head,
      outDir: `/tmp/rick-doctor-complete-${opts.pr}`,
      expectedRemoteHead: prepared.head,
      stageId: opts.roadmapItem,
      runId: `loop-doctor-${opts.pr}`,
      prNumber: opts.pr,
      branch: opts.branch,
      callerClaimedPrBaseRef: "main",
      scope: "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD",
      roadmap_item: opts.roadmapItem,
      canonicalStageGoal: `Worker finished pull request ${opts.pr}. Publish the Discord gate.`,
      prDescription: readPrDescription(opts.pr),
      acceptanceCriteria: ["Scope is ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD"],
      inspectorDecides: inspectorDecides(),
    });
    const gate = result.dispatch?.gate;
    if (!gate?.gate_id) {
      const kind = result.submit?.next?.kind || "NO_GATE";
      if (kind === "REQUEST_CHANGES_REPAIR") throw new Error("SUPERVISOR_REJECT");
      // Something in the changes is unrelated to the task: the Supervisor escalates. A real verdict, never retried.
      if (kind === "ESCALATE_OUT_OF_SCOPE") {
        const what = (result.submit?.next as { what?: string } | undefined)?.what || "an unrelated change";
        throw new Error(`SUPERVISOR_BLOCKED: ESCALATE: This PR contains something unrelated to its task: ${what}`);
      }
      // Approved, but no plain-English card Michael could understand. No card, no gate.
      if (kind === "PLAIN_CARD_FAILED") {
        const problems = (result.submit?.next as { problems?: string[] } | undefined)?.problems || [];
        throw new Error(`PLAIN_CARD_FAILED: ${problems.join("; ").slice(0, 200) || "no valid card"}`);
      }
      const outcome = classifySupervisorResult(result.submit?.review as never);
      // "Unavailable" is not a verdict: never report it as BLOCK.
      if (outcome.kind === "unavailable") throw new Error(`SUPERVISOR_UNAVAILABLE: ${outcome.reason}`);
      if (outcome.kind === "verdict") throw new Error(`SUPERVISOR_BLOCKED: ${outcome.decision}: ${outcome.summary}`);
      throw new Error(`NO_GATE:${kind}`);
    }
    if (inspectorDecides()) {
      // Michael, 2026-12-22: the PR gate is the Inspector. It passed, so the gate is approved here and the merger lands it.
      const supervisorOutcome = (gate as { supervisor_outcome?: string | null }).supervisor_outcome ?? null;
      const approved = approveGateAsInspector(gateDir, String(gate.gate_id), { grade: inspectorGrade, supervisorOutcome });
      if (approved.ok) {
        say(`The Inspector passed pull request ${opts.pr}${inspectorGrade ? ` (grade ${inspectorGrade})` : ""}: gate ${gate.gate_id} approved automatically${supervisorOutcome ? ` (the Supervisor said: ${supervisorOutcome.slice(0, 120)})` : ""}; the merger lands it next.`);
      } else {
        say(`Gate ${gate.gate_id} for pull request ${opts.pr} could not be approved automatically (${approved.reason}); it waits in the Rick app.`);
      }
    } else {
      say(`Published an approval gate (approve in the Rick app) for pull request ${opts.pr} (${gate.gate_id}) after supervisor approval.`);
    }
    return gate;
  } finally {
    git(["worktree", "remove", "--force", wt]);
  }
}

/** The PR's title and body, bounded. The card writer needs it: the diff alone cannot say what ships switched off. */
function readPrDescription(pr: number): string {
  try {
    return boundedExecFileSync(ORIGIN_CLI, ["pr", "view", String(pr)], { cwd: repo, encoding: "utf8", maxBuffer: 4 * 1024 * 1024, timeout: 30_000 }).slice(0, 6000);
  } catch {
    return "";
  }
}

/** /tmp is small. Remove folders a killed test run left (our own prefix only), and warn Michael above 80%. */
let tmpFreedSinceSample = 0;

async function runTmpGuard(env: Record<string, string>, now: Date) {
  try {
    // Bytes freed are counted BEFORE the folders go, so the sampler can tell cleanups from writes.
    const freedBytes = dirsBytes(findStaleTestRuns("/tmp", now));
    const removed = removeStaleTestRuns("/tmp", now);
    const trimmed = trimTsxCache("/tmp", now);
    if (trimmed.files) say(`Trimmed ${trimmed.files} old compiled-file cache entries from the temporary space (${Math.round(trimmed.bytes / 1024 / 1024)} MB).`);
    if (removed.length) say(`Removed ${removed.length} old test-run folder(s) from the temporary space (${Math.round(freedBytes / 1024 / 1024)} MB).`);
    tmpFreedSinceSample += freedBytes;
    // Measure: what fills /tmp, every 15 minutes, kept 7 days (rick-loop-doctor/tmp-usage.jsonl). Leak = writes ahead of cleanups twice running.
    const usageFile = path.join(logDir, "tmp-usage.jsonl");
    const samples = readSamples(usageFile);
    if (shouldSample(samples, now)) {
      const st = statfsSync("/tmp");
      const total = Number(st.blocks) * Number(st.bsize);
      const avail = Number(st.bavail) * Number(st.bsize);
      const sample = measureTmp({ now, freedBytes: tmpFreedSinceSample, usedPercent: tmpUsedPercent("/tmp"), usedBytes: total - avail, totalBytes: total, liveRunBytes: dirsBytes(liveTestRuns("/tmp", now)) });
      appendSample(usageFile, sample, now);
      tmpFreedSinceSample = 0;
      const leak = detectLeak([...samples, sample]);
      const leakPath = path.join(logDir, "tmp-leak-alerted.json");
      let lastLeak: string | null = null;
      try { lastLeak = JSON.parse(readFileSync(leakPath, "utf8")).at || null; } catch { lastLeak = null; }
      if (leak.leaking && shouldAlertLeak(lastLeak, now)) {
        say(leakMessage(leak));
        writeFileSync(leakPath, JSON.stringify({ at: now.toISOString() }));
        await phone(env, "Rick alert", leakMessage(leak), "high");
      }
    }
    const warnedPath = path.join(logDir, "tmp-warned.json");
    let lastWarnedAt: string | null = null;
    try {
      lastWarnedAt = JSON.parse(readFileSync(warnedPath, "utf8")).at || null;
    } catch {
      lastWarnedAt = null;
    }
    const plan = planTmpWarning({ usedPercent: tmpUsedPercent("/tmp"), now, lastWarnedAt });
    if (!plan.warn) return;
    say(plan.message);
    writeFileSync(warnedPath, JSON.stringify({ at: now.toISOString() }));
    await phone(env, "Rick alert", plan.message, "high");
  } catch (error) {
    say(`The temporary-space check did not run: ${scrubText(error instanceof Error ? error.message : String(error)).slice(0, 100)}`);
  }
}

/** When the Cursor credits renew: RICK_CURSOR_RENEWS_ON, or "renewsOn" in CURSOR_CREDITS.json in the Hermes folder. */
function cursorRenewalDate(): string | null {
  const fromEnv = parseRenewalDate(process.env.RICK_CURSOR_RENEWS_ON);
  if (fromEnv) return fromEnv;
  try {
    return parseRenewalDate(JSON.parse(readFileSync(path.join(hermes, "CURSOR_CREDITS.json"), "utf8").replace(/^\uFEFF/, "")).renewsOn);
  } catch {
    return null;
  }
}

/** A one-off credit period with its own cap ("specialPeriod" in CURSOR_CREDITS.json), or null. */
function cursorSpecialPeriod(): SpendPeriodConfig["specialPeriod"] {
  try {
    const sp = JSON.parse(readFileSync(path.join(hermes, "CURSOR_CREDITS.json"), "utf8").replace(/^\uFEFF/, "")).specialPeriod;
    return sp && sp.start && sp.end && Number(sp.capUsd) > 0 ? { start: String(sp.start), end: String(sp.end), capUsd: Number(sp.capUsd) } : null;
  } catch {
    return null;
  }
}

/** Health reads this file: estimated spend against the cap for the current credit period. */
function writeSpendStatus(spend: ReturnType<typeof monthlySpendStatus>, costPerLaunchUsd?: number) {
  try {
    const dir = path.join(hermes, "rick-spend");
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, "STATUS.json"), `${JSON.stringify({ ...spend, estimated_cost_per_launch_usd: costPerLaunchUsd || 0.5, updated_at: new Date().toISOString() })}\n`, "utf8");
  } catch {
    /* Health just shows "not reported yet" */
  }
}

/** Old FAILED_RETRYABLE jobs: relaunch the task or close the record (see stale-failed-jobs.ts). Never deletes anything. */
async function relaunchOrCloseStaleFailedJobs(rows: GateRow[], now: Date) {
  try {
    const ledger = await loadTaskLedger();
    const landedItems = new Set(rows.filter((g) => g.status === "CONSUMED").map((g) => String(g.roadmap_item || "")).filter(Boolean));
    const actions = planStaleFailedJobs({
      jobs: (await listWorkerJobs()).map((j) => ({ worker_job_id: j.worker_job_id, task_id: j.task_id, roadmap_item: j.roadmap_item, state: j.state, created_at: j.created_at, updated_at: j.updated_at })),
      tasks: ledger.tasks.map((t) => ({ task_id: t.task_id, roadmap_item: t.roadmap_item, state: t.state, localPractice: localRouting(t, hermes) === "local" })),
      landedItems,
      now,
    });
    for (const action of actions) {
      try {
        if (action.kind === "close_job") {
          await updateWorkerJob(action.jobId, { state: action.closeAs, failure_metadata: { closed_reason: `Closed by the doctor: ${action.reason}.` } });
          say(`Closed old failed job for ${action.roadmapItem}: ${action.reason}.`);
        } else if (action.kind === "mark_task_landed") {
          await markSuperseded(action.taskId);
          say(`Marked ${action.roadmapItem} done: its work already landed on main.`);
        } else if (action.kind === "relaunch_task") {
          await transitionTask(action.taskId, "READY", { last_error: `RELAUNCH: ${action.reason}`, active_worker_job_id: null });
          say(`Relaunching ${action.roadmapItem}: ${action.reason}.`);
        } else if (action.kind === "escalate_task") {
          await transitionTask(action.taskId, "ESCALATED", { last_error: action.reason, active_worker_job_id: null });
          say(`Escalated ${action.roadmapItem}: ${action.reason}.`);
        }
      } catch (error) {
        say(`Could not act on old failed job for ${action.roadmapItem}: ${scrubText(error instanceof Error ? error.message : String(error)).slice(0, 120)}`);
      }
    }
  } catch (error) {
    say(`Old failed jobs were not checked: ${scrubText(error instanceof Error ? error.message : String(error)).slice(0, 120)}`);
  }
}

/**
 * Rick's report card, every pass: grade newly landed work, save its training example (outside the repo), put the card on its task,
 * and apply the quality rule: a task whose landed work graded below a C is not done, it goes back to READY with notes (twice, then a
 * person). The first run only backfills and never reopens anything.
 */
async function gradeNewLandings(now: Date) {
  try {
    const summary = await runReportCard({
      hermesHome: hermes,
      vaultDir: process.env.RICK_VAULT_REPORT_CARDS || "/mnt/c/Users/falle/OneDrive/Desktop/RickVault/03 Lessons/report-cards",
      gateDir: process.env.RICK_DISCORD_HUMAN_GATE_DIR || path.join(hermes, "rick-discord-human-gates"),
      describe: (pr) => readPrDescription(pr),
      allowReopen: true,
      maxNew: 10,
      cwd: repo,
      now,
    });
    if (summary.graded) say(`Report card: graded ${summary.graded} newly landed pull request(s), saved ${summary.examples} training example(s)${summary.refusals ? ` (${summary.refusals} not saved: the scrub was not sure)` : ""}.`);
    for (const item of summary.reopened) say(`Quality check failed for ${item}: its landed work graded below a C, so it goes back to READY with notes.`);
    for (const item of summary.escalated) say(`Quality check failed again for ${item}: escalated to a person.`);
  } catch (error) {
    say(`Report card was not updated: ${scrubText(error instanceof Error ? error.message : String(error)).slice(0, 100)}`);
  }
}

/** A lesson that repeated 5+ times becomes a code-fix task (a check or test), once. A note alone did not stop it. */
async function queueLessonFixTasks() {
  try {
    const hitsFile = path.join(logDir, "lessons-hits.json");
    if (!existsSync(hitsFile)) return;
    const hits = (JSON.parse(readFileSync(hitsFile, "utf8").replace(/^\uFEFF/, "")).hits || {}) as Record<string, { count: number; lastSeen: string; repeats: number }>;
    const lessons = loadLessons();
    const ledger = await loadTaskLedger();
    const existingKeys = new Set(ledger.tasks.map((t) => String(t.idempotency_key || "")).filter(Boolean));
    for (const t of lessonFixTasks({ lessons, hits, existingKeys })) {
      await createRoadmapTask({ roadmap_item: t.roadmap_item, title: t.title, priority: 60, idempotency_key: t.idempotency_key, added_by: "report-card" });
      say(`Lesson ${t.lessonId} repeated ${t.repeats} times, so it now has a fix task (${t.roadmap_item}): a check in code, not just a note.`);
    }
  } catch (error) {
    say(`Lesson fix tasks were not checked: ${scrubText(error instanceof Error ? error.message : String(error)).slice(0, 100)}`);
  }
}

/** The facts the next-action report and the 60-minute idle alert both judge by. */
function buildLoopContext(jobs: JobRow[], jobList: unknown[], state: DoctorState, rows: GateRow[], facts: { launchesToday: number; quiet: boolean; nextReadyItem: string | null }): LoopContext {
  const running = jobs.filter((j) => ["QUEUED", "LAUNCHING", "RUNNING"].includes(j.state)).map((j) => j.roadmap_item);
  // The same caps the planner uses (night-shift settings when the switch is on), so the report never names a stale built-in number.
  const caps = capsForTest(effectiveCaps(readNightShiftConfig(process.env), new Date()), readTestMode());
  const pause = readPause(process.env);
  return {
    pausedReason: stoppedByMichael() ? "Stopped by Michael" : pause.paused ? pause.reason : null,
    nightShiftNow: facts.quiet,
    cursorOutOfCredits: cursorOutOfCredits(jobList as never),
    cursorRenewsOn: cursorRenewalDate(),
    launchesToday: facts.launchesToday,
    dailyLaunchCap: caps.dailyLaunch,
    waitingGates: countWorkerGatesWaiting(rows as GateRow[]),
    waitingGateCap: caps.waitingGate,
    areaClash: Boolean(facts.nextReadyItem && launchBlockedByArea(running, facts.nextReadyItem)),
    launchProblem: state.launchProblem,
  };
}

/** A calm, known reason the loop is idle (credits, daily limit, approvals, night shift), or "" when nothing explains it. */
async function knownIdleCause(state: DoctorState, rows: GateRow[], facts: { launchesToday: number; quiet: boolean; nextReadyItem: string | null }): Promise<string> {
  try {
    const itemOf = new Map((await loadTaskLedger()).tasks.map((t) => [t.task_id, t.roadmap_item]));
    const jobList = await listWorkerJobs();
    const jobs: JobRow[] = jobList.map((j) => ({ id: j.worker_job_id, roadmap_item: itemOf.get(j.task_id) || j.task_id, state: j.state }));
    return whyNotStarting(buildLoopContext(jobs, jobList, state, rows, facts));
  } catch {
    return "";
  }
}

/**
 * One line for Health ("Rick is doing X / waiting on Y because Z"), anything past its time limit, and the
 * self-check: READY work, nothing running, 30+ minutes without progress. Reads and explains; it changes nothing.
 */
async function runNextActionReport(env: Record<string, string>, state: DoctorState, rows: GateRow[], now: Date, facts: { launchesToday: number; quiet: boolean; nextReadyItem: string | null }) {
  try {
    const ledger = await loadTaskLedger();
    const jobList = await listWorkerJobs();
    const itemOf = new Map(ledger.tasks.map((t) => [t.task_id, t.roadmap_item]));
    const tasks: TaskRow[] = ledger.tasks.map((t) => ({ task_id: t.task_id, roadmap_item: t.roadmap_item, state: t.state, updated_at: t.updated_at, blocked_reason: t.blocked_reason, depends_on: t.depends_on, priority: t.priority }));
    const jobs: JobRow[] = jobList.map((j) => ({ id: j.worker_job_id, roadmap_item: itemOf.get(j.task_id) || j.task_id, state: j.state, updated_at: j.updated_at || null, started_at: j.started_at || null }));
    const gates: GateInfo[] = rows.map((g) => ({ gate_id: g.gate_id, status: g.status, roadmap_item: g.roadmap_item, pr_number: g.pr_number, created_at: g.created_at, stale_at: g.stale_at }));
    const ctx = buildLoopContext(jobs, jobList, state, rows, facts);
    const a = assessLoop({ tasks, jobs, gates, now, lastProgressAt: state.lastProgressAt, ctx });
    const file = path.join(logDir, "next-action.json");
    let memo: { headline?: string; idleKey?: string; alertedKey?: string; overdueKey?: string } = {};
    try {
      memo = JSON.parse(readFileSync(file, "utf8")).memo || {};
    } catch {
      memo = {};
    }
    if (a.headline !== memo.headline) say(a.headline);
    const overdueKey = a.overdue.slice(0, 5).map((o) => `${o.id}:${o.state}`).join(",");
    if (overdueKey && overdueKey !== memo.overdueKey) {
      for (const o of a.overdue.slice(0, 3)) say(`Past its time limit: ${o.item} has been ${o.state} for ${o.minutes} min (limit ${o.limitMinutes}). Next: ${o.next} (${o.owner}).`);
    }
    let idleKey = "";
    if (a.idle.idle) {
      idleKey = `${a.idle.explained ? "known" : "unknown"}:${a.idle.reason}`;
      if (idleKey !== memo.idleKey) {
        say(`Self-check: ${a.idle.readyCount} task(s) are ready and nothing has moved for ${a.idle.minutes} minutes. Cause: ${a.idle.reason}.`);
      }
      if (!a.idle.explained && memo.alertedKey !== idleKey) {
        await phone(env, "Rick alert", `Rick alert: ${a.idle.readyCount} task(s) are ready, nothing is running and nothing has moved for ${a.idle.minutes} minutes, and Rick cannot explain why. ${a.idle.reason}.`, "urgent");
        memo.alertedKey = idleKey;
      }
    } else {
      memo.alertedKey = "";
    }
    writeFileSync(file, JSON.stringify({ assessment: a, memo: { headline: a.headline, idleKey, alertedKey: memo.alertedKey || "", overdueKey } }));
  } catch (error) {
    say(`The next-action check did not run: ${scrubText(error instanceof Error ? error.message : String(error)).slice(0, 100)}`);
  }
}

/**
 * Lessons learned. Reads the log lines written since the last pass, counts the ones that match a known failure,
 * and says so once when a failure comes back after its fix landed. Health shows the totals.
 */
function runLessonScan() {
  try {
    const lessons = loadLessons();
    if (!lessons.length) return;
    const file = path.join(logDir, "lessons-hits.json");
    const first = !existsSync(file);
    let saved: { offset: number; hits: LessonHits } = { offset: 0, hits: {} };
    try {
      saved = JSON.parse(readFileSync(file, "utf8"));
    } catch {
      saved = { offset: 0, hits: {} };
    }
    const text = existsSync(logPath) ? readFileSync(logPath, "utf8") : "";
    // First run starts at the end of the log: old history was fixed long ago and would all look like repeats.
    // A log that got shorter was rotated: read it from the top.
    const start = first ? text.length : saved.offset > text.length ? 0 : saved.offset;
    const scan = scanLogLines(text.slice(start).split("\n").filter(Boolean), lessons, saved.hits || {});
    for (const l of scan.newRepeats) say(`Repeat of a known problem ${l.id} (${l.title}) after its fix (${l.fixed_in}). Rule: ${l.rule}`);
    writeFileSync(file, JSON.stringify({ offset: existsSync(logPath) ? readFileSync(logPath, "utf8").length : 0, hits: scan.hits }));
    const repeats = lessons.filter((l) => (scan.hits[l.id]?.repeats || 0) > 0).map((l) => ({ id: l.id, title: l.title, repeats: scan.hits[l.id].repeats, lastSeen: scan.hits[l.id].lastSeen }));
    writeFileSync(path.join(logDir, "lessons-status.json"), JSON.stringify({ count: lessons.length, repeats, updatedAt: new Date().toISOString() }));
  } catch (error) {
    say(`The lessons check did not run: ${scrubText(error instanceof Error ? error.message : String(error)).slice(0, 100)}`);
  }
}

/** Gates made before the plain-English card existed get their card while they still wait for Michael. */
async function runPlainCardBackfill(rows: GateRow[], openPrs: Set<number>, now: Date) {
  try {
    const dir = process.env.RICK_DISCORD_HUMAN_GATE_DIR || path.join(hermes, "rick-discord-human-gates");
    const results = await backfillPlainCards({
      gates: rows as never,
      now,
      openPrs,
      readDiff: (pr) =>
        boundedExecFileSync(ORIGIN_CLI, ["pr", "diff", String(pr)], { cwd: repo, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, timeout: 60_000 }),
      readDescription: (pr) => readPrDescription(pr),
      write: (id, fields) => {
        const file = path.join(dir, `${id}.json`);
        const current = JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
        // Re-check right before writing: Michael may have decided in the meantime.
        if (String(current.status).toUpperCase() !== "PENDING" || current.plain_summary) return;
        const tmp = `${file}.${process.pid}.tmp`;
        writeFileSync(tmp, JSON.stringify({ ...current, ...fields }, null, 2));
        renameSync(tmp, file);
      },
      writer: (input) => writePlainCard(input),
    });
    for (const r of results) {
      say(r.ok ? `Added the plain-English card to gate ${r.gateId} (${r.detail}).` : `Could not add a plain-English card to gate ${r.gateId}: ${scrubText(r.detail)}`);
    }
  } catch (error) {
    say(`Plain-English cards were not added: ${scrubText(error instanceof Error ? error.message : String(error)).slice(0, 120)}`);
  }
}

async function writeLinuxMirror(opts: { originMain: string; agents: MirrorAgent[] }) {
  const mirror = path.join(hermes, "rick-linux-mirror");
  mkdirSync(mirror, { recursive: true });
  const jobs = await listWorkerJobs();
  const ledger = await loadTaskLedger();
  const logText = existsSync(logPath) ? readFileSync(logPath, "utf8") : "";
  const handoffPath = path.join(repo, "rick/reviews/control-center/RICK_HANDOFF__CURRENT.md");
  const handoffText = existsSync(handoffPath) ? readFileSync(handoffPath, "utf8") : "";
  let controller = { phase: "", active_stage: null as string | null, active_pr: null as string | number | null, updated_at: "" };
  const controllerPath = path.join(hermes, "AUTONOMOUS_CONTROLLER.json");
  if (existsSync(controllerPath)) {
    try {
      const parsed = JSON.parse(readFileSync(controllerPath, "utf8").replace(/^\uFEFF/, ""));
      controller = {
        phase: String(parsed.phase || ""),
        active_stage: parsed.activeStageId || null,
        active_pr: parsed.activePr || null,
        updated_at: String(parsed.updatedAt || ""),
      };
    } catch {
      controller.phase = "UNREADABLE";
    }
  }
  const snapshot = buildSnapshot({
    writtenAt: new Date().toISOString(),
    originMain: opts.originMain,
    handoffText,
    controller,
    jobs: jobs.map((job) => ({
      worker_job_id: job.worker_job_id,
      task_id: job.task_id,
      roadmap_item: job.roadmap_item,
      state: job.state,
      started_at: job.started_at,
      finished_at: job.finished_at,
      worker_agent_id: job.worker_agent_id,
      provider_run_id: job.provider_run_id,
      attempt: job.attempt,
      created_at: job.created_at || null,
      adapter: job.worker_adapter || null,
      model: (job.result_metadata?.cursor_model as string | undefined) || (job.result_metadata?.local_model as string | undefined) || null,
      error: job.failure_metadata ? scrubText(JSON.stringify(job.failure_metadata)).slice(0, 240) : null,
    })),
    tasks: ledger.tasks.map((task) => ({
      task_id: task.task_id,
      roadmap_item: task.roadmap_item,
      title: task.title,
      state: task.state,
      priority: task.priority,
      depends_on: task.depends_on,
      blocked_reason: task.blocked_reason,
      gate_id: task.gate_id,
      last_error: task.last_error,
    })),
    agents: opts.agents,
    doctorLogTail: logText,
  });
  writeFileSync(path.join(mirror, "SNAPSHOT.json"), snapshot);
  writeFileSync(path.join(mirror, "loop-doctor-log.txt"), doctorLogSince(logText, new Date()) + "\n");
  const errorLogs = [
    "rick-permanent-watchdog-logs/LATEST.log",
    "rick-gates-ref-poll-logs/LATEST.log",
    "rick-nightly-backup-logs/LATEST.log",
  ];
  const tails: string[] = [];
  for (const rel of errorLogs) {
    const file = path.join(hermes, rel);
    if (!existsSync(file)) continue;
    tails.push(`# ${rel}`, tailLines(readFileSync(file, "utf8"), 50), "");
  }
  writeFileSync(path.join(mirror, "error-tails.txt"), tails.join("\n"));
  const stage = JSON.parse(snapshot).handoff?.stage || "UNKNOWN";
  writeFileSync(
    path.join(mirror, "LOOP_STATUS.txt"),
    [
      `Written ${new Date().toISOString()}`,
      `origin/main ${opts.originMain.slice(0, 12) || "UNKNOWN"}`,
      `Handoff stage ${stage}`,
      `Running agents ${opts.agents.length}`,
      "Secrets are scrubbed. This folder is overwritten every loop-doctor pass.",
      "Queue order: autonomy, command center, phone, income.",
      "",
    ].join("\n"),
  );
  const ordered = [...ledger.tasks].sort((a, b) => a.priority - b.priority || a.roadmap_item.localeCompare(b.roadmap_item));
  writeFileSync(
    path.join(mirror, "QUEUE.txt"),
    scrubText(["ORDER: autonomy, command center, phone, income", ...ordered.map((task) => `${task.priority}\t${task.state}\t${task.roadmap_item}\t${task.task_id}\t${task.last_error || ""}`)].join("\n") + "\n"),
  );
}

/** One line for each grading since the last pass: which sign-in it used (the API key or the Max plan login) and why. */
/** One line for each recently landed gate that has not been checked yet: does what landed match what Michael approved (read only, no model). */
function sayLandingChecks(): void {
  for (const line of landingVerifyStep({ hermesHome: hermes, git: realGit(repo), now: new Date() })) say(line);
}

function saySignIns(): void {
  for (const line of takeUnseenSignInLines(hermes)) say(line);
}

async function main() {
  // Prints the lines the next pass would say and exits: no ledger, no launches, nothing else touched.
  if (process.argv.includes("--landing-verify")) {
    sayLandingChecks();
    process.exit(0);
  }
  if (process.argv.includes("--signin-lines")) {
    saySignIns();
    process.exit(0);
  }
  // One live ledger only. A run with no ledger env uses the live one; a run pointed at an old copy refuses.
  if (process.argv.includes("--ledger-check")) {
    const plan = resolveLedgerEnv(process.env);
    console.log(plan.message);
    process.exit(plan.action === "refuse" ? 2 : 0);
  }
  try {
    const plan = pinLiveLedgerOrThrow(process.env);
    if (plan.action === "redirect") say(plan.message);
  } catch (error) {
    const message = scrubText(error instanceof Error ? error.message : String(error));
    say(message);
    console.error(message);
    process.exit(2);
  }
  // The Supervisor needs OPENAI_API_KEY; scheduled passes have no interactive shell to export it.
  loadSupervisorKey(process.env, hermes);
  const whoFlag = process.argv.indexOf("--cursor-whoami");
  if (whoFlag >= 0) {
    // Read-only: which Cursor account owns Rick's key, and can it see these runs? Loads the key the way the doctor
    // always does (envFile) and prints only the key name, the account email and per-agent visibility. Never the key.
    envFile();
    const lines = await runCursorWhoami(createCursorApiTransport(), process.argv.slice(whoFlag + 1).filter((a) => !a.startsWith("--")));
    for (const line of lines) console.log(scrubText(line));
    return;
  }
  if (process.argv.includes("--cursor-models")) {
    // Read-only: ask Cursor which models this account may use for cloud agents. Prints ids only, never the key. Spends nothing.
    envFile();
    const listed = await fetchAccountModels(createCursorApiTransport());
    if (!listed.ok) {
      console.log(`CURSOR_MODELS=FAILED status=${listed.status} ${listed.detail}`);
      return;
    }
    console.log(`CURSOR_MODELS=OK count=${listed.models.length}`);
    for (const m of listed.models) console.log(`${m.id}${m.name ? `  (${m.name})` : ""}`);
    return;
  }
  if (process.argv.includes("--supervisor-provider-check")) {
    // Read-only: asks each Supervisor provider (RICK_SUPERVISOR_PROVIDER.json order, plus the other one) for a tiny JSON answer and prints whether it works and how long it took.
    // Spends a few tokens. Never prints a key.
    envFile();
    const cfg = readSupervisorProviderConfig(hermesHomeOf());
    console.log(`SUPERVISOR_PROVIDER_ORDER=${cfg.order.join(",")} ollama_model=${cfg.ollamaModel}`);
    for (const provider of ["ollama", "openai"] as const) {
      const t0 = Date.now();
      const r = await askSupervisorProviders({ messages: [{ role: "system", content: "Return JSON only." }, { role: "user", content: '{"reply":"Return the JSON object {\\"ok\\": true}."}' }], config: { order: [provider], ollamaModel: cfg.ollamaModel }, timeoutMs: 30_000 });
      console.log(`${provider}: ${r.answer.ok ? "WORKS" : `FAILED ${r.answer.status}${r.answer.error ? ` (${r.answer.error})` : ""}`} in ${Date.now() - t0} ms${r.answer.model ? ` model=${r.answer.model}` : ""}`);
    }
    return;
  }
  const detailsFlag = process.argv.indexOf("--cursor-model-details");
  if (detailsFlag >= 0) {
    // Read-only: the raw list entries (id, name, parameters such as effort) for the named models. Never the key. Spends nothing.
    envFile();
    const want = new Set((process.argv[detailsFlag + 1] || "").split(",").filter(Boolean));
    const res = await createCursorApiTransport().request({ method: "GET", path: "/models" });
    const root = res.json as Record<string, unknown> | unknown[];
    const arr = (Array.isArray(root) ? root : ((root as Record<string, unknown>)?.models ?? (root as Record<string, unknown>)?.items ?? (root as Record<string, unknown>)?.data ?? [])) as Array<Record<string, unknown>>;
    for (const m of arr) if (want.has(String(m.id ?? m.name))) console.log(scrubText(JSON.stringify(m)));
    return;
  }
  if (process.argv.includes("--cursor-probe")) {
    // Read-only: does Cursor's API expose usage or billing? GETs only; prints the HTTP status and the top-level field names, never values.
    envFile();
    for (const p of ["/me", "/usage", "/me/usage", "/billing", "/account/usage", "/teams/usage"]) {
      try {
        const res = await createCursorApiTransport().request({ method: "GET", path: p });
        const j = res.json as Record<string, unknown> | unknown[] | null;
        console.log(`${p} -> ${res.status} ${j && typeof j === "object" ? (Array.isArray(j) ? `array(${j.length})` : `fields: ${Object.keys(j).join(",")}`) : ""}`);
      } catch (e) {
        console.log(`${p} -> error ${e instanceof Error ? e.message.slice(0, 80) : ""}`);
      }
    }
    return;
  }
  const gateFlag = process.argv.indexOf("--gate-pr");
  if (gateFlag >= 0) {
    const pr = Number(process.argv[gateFlag + 1]);
    const branch = process.argv[gateFlag + 2] || "cursor/cc-pages-from-reconciler";
    const roadmapItem = process.argv[gateFlag + 3] || "cc-page-audit-polish";
    await publishGate({ pr, branch, roadmapItem, manual: true });
    // The PR gate is the Inspector: a hand-run gate that passed lands in the same run instead of waiting for the next pass.
    if (inspectorDecides()) for (const line of await landApprovedGates({ repoDir: repo, gates: gates() as GateRow[] })) say(line);
    return;
  }
  if (process.argv.includes("--land-approved")) {
    for (const line of await landApprovedGates({ repoDir: repo, gates: gates() as GateRow[] })) say(line);
    return;
  }
  const lockPath = path.join(logDir, "PASS.lock");
  mkdirSync(logDir, { recursive: true });
  if (existsSync(lockPath)) {
    const age = Date.now() - Number(readFileSync(lockPath, "utf8"));
    if (Number.isFinite(age) && age < 4 * 60 * 1000) {
      say("Another doctor pass is already running.");
      return;
    }
  }
  writeFileSync(lockPath, String(Date.now()));
  try {
    await doctorPass();
  } catch (error) {
    if (!isExternalTimeout(error)) throw error;
    // A step outside the action loop timed out. End the pass cleanly instead of failing it.
    const message = scrubText((error as Error).message).slice(0, 160);
    noteTimeout(message);
    say(`A step timed out (${message}); this pass ended early and the next pass retries it.`);
  } finally {
    if (existsSync(lockPath)) unlinkSync(lockPath);
  }
  try {
    await recordTimeoutStreak(envFile());
  } catch {
    /* never fail a pass over the streak note */
  }
}

function openPullRequests(): Set<number> {
  const set = new Set<number>();
  try {
    const text = boundedExecFileSync(ORIGIN_CLI, ["pr", "list", "--state", "open"], { cwd: repo, encoding: "utf8" });
    for (const line of text.split("\n")) {
      const match = line.match(/^#(\d+)\s+open\b/);
      if (match) set.add(Number(match[1]));
    }
  } catch {
    /* no open list means no refresh */
  }
  return set;
}

const ALREADY_ON_MAIN: Record<string, number> = {
  "rick-healthchecks-deadman": 491,
  "rick-permanent-watchdog": 491,
  "worker-status": 485,
  "cc-nav-coming-soon": 479,
};

async function stopDuplicateWork() {
  const ledger = await loadTaskLedger();
  for (const task of ledger.tasks) {
    const pr = ALREADY_ON_MAIN[task.roadmap_item];
    if (!pr || task.state === "DONE") continue;
    await markDeliverableAlreadyOnMain(task.task_id, pr);
    say(`Marked ${task.roadmap_item} done. It is already on main as pull request ${pr}.`);
  }
  const jobs = await listWorkerJobs();
  for (const job of jobs) {
    if (!["QUEUED", "LAUNCHING", "RUNNING"].includes(job.state)) continue;
    const pr = ALREADY_ON_MAIN[job.roadmap_item];
    if (!pr) continue;
    if (job.worker_agent_id) await stopAgent(job.worker_agent_id, job.provider_run_id);
    await updateWorkerJob(job.worker_job_id, {
      state: "CANCELLED",
      failure_metadata: { error_type: "ALREADY_ON_MAIN", error_message: `Deliverable already landed as pull request ${pr}.` },
      result_metadata: { source: "already_on_main", pr_number: pr },
    });
    say(`Stopped ${job.roadmap_item}. Pull request ${pr} already landed.`);
  }
}

async function auditFalseCloses(transport: ReturnType<typeof createCursorApiTransport>, env: Record<string, string>) {
  if (!env.CURSOR_API_KEY) return;
  const jobs = await listWorkerJobs();
  for (const job of jobs) {
    const meta = job.result_metadata;
    if (!meta || meta.source !== "landed_gate") continue;
    if (!String(job.updated_at || "").startsWith("2026-10-11")) continue;
    if (!job.worker_agent_id || !job.provider_run_id) continue;
    const res = await transport.request({
      method: "GET",
      path: `/agents/${encodeURIComponent(job.worker_agent_id)}/runs/${encodeURIComponent(job.provider_run_id)}`,
    });
    if (res.status !== 200 || !res.json || typeof res.json !== "object") continue;
    const parsed = runJsonPr(res.json as Record<string, unknown>);
    const recorded = Number(meta.pr_number);
    if (parsed.prNumber && parsed.prNumber === recorded) continue;
    await updateWorkerJob(job.worker_job_id, {
      state: "RUNNING",
      finished_at: null,
      failure_metadata: null,
      result_metadata: parsed.prNumber
        ? { source: "cursor_api", pr_number: parsed.prNumber, branch: parsed.branch }
        : null,
    });
    await reopenFalselyClosedTask(job.task_id);
    say(`Reopened ${job.roadmap_item}. It was closed against pull request ${recorded}, which is not this job's own pull request.`);
    if (parsed.status === "FINISHED" && parsed.prNumber && parsed.branch) {
      await publishGate({ pr: parsed.prNumber, branch: parsed.branch, roadmapItem: job.roadmap_item });
    } else if (parsed.status === "FINISHED" || parsed.status === "ERROR" || parsed.status === "FAILED" || parsed.status === "CANCELLED" || parsed.status === "CANCELED") {
      await updateWorkerJob(job.worker_job_id, {
        state: "FAILED_TERMINAL",
        failure_metadata: { error_type: "FINISHED_NO_OWN_PR", error_message: "Cursor finished without this job's own pull request." },
        result_metadata: { source: "cursor_api", pr_number: parsed.prNumber, branch: parsed.branch },
      });
      await transitionTask(job.task_id, "BLOCKED_DEPENDENCY", { blocked_reason: "dependency", active_worker_job_id: null });
      say(`${job.roadmap_item} finished without its own pull request. It waits until the phone work is done.`);
    }
  }
}

export async function orderQueue() {
  const health = await createRoadmapTask({
    roadmap_item: "cc-health-fix-button",
    title: "Health Fix buttons for Discord identity, gate poll, sync, workers, and keepalive, plus poll status, log tail, and loop-doctor status.",
    priority: 2,
    idempotency_key: "queue-cc-health-fix-button",
  });
  const audit = await createRoadmapTask({
    roadmap_item: "cc-page-audit-polish",
    title: "Audit every Command Center nav page and fix anything broken or empty. Show Loop v2 from the reconciler, in plain English.",
    priority: 3,
    depends_on: ["rt_a4fb8af869ce"],
    idempotency_key: "queue-cc-page-audit-polish",
  });
  const mobile = await createRoadmapTask({
    roadmap_item: "phone-mobile-layout",
    title: "Make Command Center usable on a phone, with home-screen install, and write Tailscale steps for Android, Windows, and Ubuntu.",
    priority: 8,
    depends_on: [audit.task_id],
    idempotency_key: "queue-phone-mobile-layout",
  });
  const ntfy = await createRoadmapTask({
    roadmap_item: "phone-ntfy-open-approvals",
    title: "Point the phone Open button at the approvals page once that page is proven.",
    priority: 16,
    depends_on: ["rt_abaf4355f5c7"],
    idempotency_key: "queue-phone-ntfy-open-approvals",
  });
  const phoneKill = await createRoadmapTask({
    roadmap_item: "phone-kill-switch",
    title: "Prove the phone kill switch, including the Command Center password reset path.",
    priority: 17,
    depends_on: [ntfy.task_id],
    idempotency_key: "queue-phone-kill-switch",
  });
  const ledger = await loadTaskLedger();
  const idOf = (item: string) => ledger.tasks.find((t) => t.roadmap_item === item && String(t.task_id).startsWith("rt_"))?.task_id;
  const place = async (item: string, priority: number, dependsOn: string[]) => {
    const id = idOf(item);
    if (id) await placeTask(id, { priority, dependsOn, block: true });
  };
  await place("cc-roadmap-view", 3, [health.task_id]);
  await place("cc-bak-cleanup", 4, []);
  await place("cc-poll-status-log-tail", 5, []);
  await placeTask(audit.task_id, { priority: 3, dependsOn: [health.task_id], block: true });
  await placeTask(mobile.task_id, { priority: 7, dependsOn: [audit.task_id], block: true });
  const phoneOnAudit = ["rick-phone-auth", "rick-phone-pwa", "rick-phone-push", "rick-phone-approve", "rick-phone-chat"];
  for (const [index, item] of phoneOnAudit.entries()) {
    const id = idOf(item);
    if (id) await placeTask(id, { priority: 10 + index, dependsOn: [audit.task_id], block: true });
  }
  const tailscaleId = idOf("rick-phone-tailscale");
  if (tailscaleId) await placeTask(tailscaleId, { priority: 9, dependsOn: [mobile.task_id], block: true });
  const proofId = idOf("rick-phone-proof");
  const proofDeps = ["rick-phone-tailscale", "rick-phone-auth", "rick-phone-pwa", "rick-phone-push", "rick-phone-approve", "rick-phone-chat"]
    .map((item) => idOf(item))
    .filter((id): id is string => Boolean(id));
  if (proofId) await placeTask(proofId, { priority: 15, dependsOn: proofDeps.length ? proofDeps : [audit.task_id], block: true });
  await placeTask(ntfy.task_id, { priority: 16, dependsOn: [proofId || audit.task_id], block: true });
  const authId = idOf("rick-phone-auth");
  await placeTask(phoneKill.task_id, { priority: 17, dependsOn: [authId || audit.task_id], block: true });
  const superseded = [
    "phone-mobile-layout",
    "rick-phone-auth",
    "rick-phone-pwa",
    "rick-phone-push",
    "rick-phone-approve",
    "rick-phone-chat",
    "phone-ntfy-open-approvals",
    "rick-phone-tailscale",
    "rick-phone-proof",
    "phone-kill-switch",
  ];
  for (const item of superseded) {
    const id = idOf(item);
    if (id) await markSuperseded(id);
  }
  const ccDeps = ["cc-bak-cleanup", "cc-poll-status-log-tail"].map((item) => idOf(item)).filter((id): id is string => Boolean(id));
  const alerts = await createRoadmapTask({
    roadmap_item: "app-in-app-alerts",
    title: "app: in-app alerts replace ntfy",
    priority: 18,
    depends_on: ccDeps,
    idempotency_key: "queue-app-in-app-alerts",
  });
  const updateProof = await createRoadmapTask({
    roadmap_item: "app-update-check-proof",
    title: "app: update check + install prompt proof",
    priority: 19,
    depends_on: [alerts.task_id],
    idempotency_key: "queue-app-update-check-proof",
  });
  const polish = await createRoadmapTask({
    roadmap_item: "app-polish-feedback",
    title: "app: polish from Michael's feedback",
    priority: 20,
    depends_on: [updateProof.task_id],
    idempotency_key: "queue-app-polish-feedback",
  });
  await placeTask(alerts.task_id, { priority: 18, dependsOn: ccDeps, block: true });
  await placeTask(updateProof.task_id, { priority: 19, dependsOn: [alerts.task_id], block: true });
  await placeTask(polish.task_id, { priority: 20, dependsOn: [updateProof.task_id], block: true });
  const moneyId = idOf("income-money-ledger");
  if (moneyId) await placeTask(moneyId, { priority: 40, dependsOn: [], block: false });
  await place("real-market-data", 41, [polish.task_id]);
  await place("rick-morning-summary", 50, [polish.task_id]);
  await place("rick-sec-prompt-injection", 60, [polish.task_id]);
}

async function rebasePageAuditAfterLand(
  env: Record<string, string>,
  transport: ReturnType<typeof createCursorApiTransport>,
  state: DoctorState,
) {
  let merged = "";
  try {
    merged = git(["log", "origin/main", "--grep", "(#504)", "-1", "--format=%H"]).trim();
  } catch {
    return;
  }
  if (!merged) return;
  const landedFiles = git(["diff", "--name-only", `${merged}^`, merged]).split("\n").filter(Boolean);
  const jobs = await listWorkerJobs();
  const job = jobs.find((item) => item.roadmap_item === "cc-page-audit-polish" && item.task_id === "rt_774bca118e8c");
  const branch = String(job?.result_metadata?.branch || "cursor/rick-cc-page-audit-polish-cb9e");
  const running = Boolean(job && ["QUEUED", "LAUNCHING", "RUNNING"].includes(job.state));
  if (running && job?.worker_agent_id && !state.workerDropTold[job.worker_agent_id] && env.CURSOR_API_KEY) {
    const note = dropLandedWorkNote(504, landedFiles.filter((file) => file.startsWith("control-center/")));
    const follow = await transport.request({
      method: "POST",
      path: `/agents/${encodeURIComponent(job.worker_agent_id)}/runs`,
      body: { prompt: { text: note } },
    });
    if (follow.status === 200 || follow.status === 201) {
      state.workerDropTold[job.worker_agent_id] = true;
      say("Told the page-audit worker to drop the work pull request 504 already did.");
    } else {
      say(`Page-audit worker was not told yet (HTTP ${follow.status}).`);
    }
  }
  let remote = "";
  try {
    git(["fetch", "origin", branch]);
    remote = git(["rev-parse", `origin/${branch}`]).trim();
  } catch {
    return;
  }
  try {
    git(["merge-base", "--is-ancestor", remote, "origin/main"]);
    return;
  } catch (error) {
    if (error instanceof Error && error.message === "ALREADY_ON_MAIN") return;
  }
  const guard = pushGuard(branch, "open");
  if (guard !== "allow") {
    if (shouldSayOnce(hermes, `rebase:${branch}:${guard}`)) say(`Security alert: refused to rebase ${branch} (${guard}).`);
    return;
  }
  if (state.rebaseStopped[branch]) return;
  const workerFiles = git(["diff", "--name-only", `origin/main...origin/${branch}`]).split("\n").filter(Boolean);
  const drop = new Set(filesAlreadyLanded(landedFiles, workerFiles));
  const wt = "/tmp/rick-doctor-rebase-page-audit";
  git(["worktree", "add", "--detach", wt, `origin/${branch}`]);
  try {
    try {
      git(["rebase", "origin/main"], wt);
    } catch {
      /* conflicts are resolved below */
    }
    for (let step = 0; step < 20 && rebaseInProgress(wt); step++) {
      const conflicts = git(["diff", "--name-only", "--diff-filter=U"], wt).split(/\n/).filter(Boolean);
      const onlyLanded = conflicts.length > 0 && conflicts.every((file) => drop.has(file) || file.endsWith("RICK_HANDOFF__CURRENT.md"));
      if (!onlyLanded) {
        git(["rebase", "--abort"], wt);
        say("Page-audit rebase stopped. The conflict is not work pull request 504 already did.");
        state.rebaseStopped[branch] = true;
        if (!state.rebaseAlerted[branch]) {
          state.rebaseAlerted[branch] = true;
          await phone(env, "Rick alert", `Rick alert: pull request 505 could not rebase onto main. It will not be retried every pass.`, "urgent");
        }
        return;
      }
      for (const file of conflicts) git(["checkout", "--ours", "--", file], wt);
      git(["add", ...conflicts], wt);
      try {
        git(["-c", "core.editor=true", "rebase", "--continue"], wt);
      } catch (error) {
        if (!rebaseInProgress(wt)) throw error;
      }
    }
    if (rebaseInProgress(wt)) {
      git(["rebase", "--abort"], wt);
      say("Page-audit rebase did not finish.");
      return;
    }
    const head = git(["rev-parse", "HEAD"], wt).trim();
    const main = git(["rev-parse", "origin/main"]).trim();
    if (head !== main && head !== remote) {
      git(["push", "--force-with-lease", "origin", `HEAD:${branch}`], wt);
      say(`Rebased ${branch} onto main and dropped the files pull request 504 already changed.`);
    }
  } finally {
    git(["worktree", "remove", "--force", wt]);
  }
}

async function doctorPass() {
  const env = envFile();
  const state = loadState();
  const now = new Date();
  // Michael's STOP button (RICK_KILL_SWITCH.json): running jobs are ended and nothing new starts, is gated, inspected, planned or landed until he presses Start.
  const stopped = stoppedByMichael();
  if (stopped) {
    const key = `stopped:${killSwitchSince()}`;
    if (!state.infraAlerted[key]) {
      state.infraAlerted[key] = true;
      say("Rick is stopped (Michael pressed Stop): running workers are ended and nothing new starts, is gated, inspected or landed until he presses Start.");
    }
  }
  ensureDefaultAdapters();
  const removed = await removeStaleForegroundPlaceholders();
  if (removed.length) say(`Removed stale waiting rows: ${removed.join("; ")}.`);
  await stopDuplicateWork();
  const transport = createCursorApiTransport();
  await auditFalseCloses(transport, env);
  // Every pass: when the Inspector is on, say plainly whether it can start Claude Code from THIS (scheduled) environment.
  if (readInspectorConfig(hermes).enabled) {
    try {
      saySignIns();
      const readiness = inspectorReadiness();
      if (readiness.ready) {
        // "Ready" needs one real authenticated Claude call within the last 5 minutes, not a login file that may be long expired.
        const login = await checkInspectorLogin({ hermesHome: hermes, probe: () => probeClaudeLogin() });
        readiness.ready = login.ready;
        readiness.line = login.line;
        if (login.transition === "lost" && !state.infraAlerted["inspector_auth_lost"]) {
          state.infraAlerted["inspector_auth_lost"] = true;
          sayAll(stopRows.markStopped(hermes, stopNoticeForLogin()));
        } else if (login.transition === "recovered") {
          delete state.infraAlerted["inspector_auth_lost"];
          sayAll(stopRows.markCleared(hermes, "login"));
        }
      }
      writeReadiness(hermes, readiness);
      say(readiness.line);
    } catch (error) {
      say(`Inspector readiness could not be checked: ${scrubText(error instanceof Error ? error.message : String(error)).slice(0, 120)}`);
    }
  }
  // Every model name Rick uses is checked against the account's own Cursor list (every 6 hours; read-only, spends nothing). One alert per invalid name.
  try {
    const stampPath = path.join(logDir, "cursor-models.json");
    let last: { at?: string } = {};
    try { last = JSON.parse(readFileSync(stampPath, "utf8")); } catch { last = {}; }
    if (!last.at || now.getTime() - Date.parse(last.at) >= MODEL_CHECK_EVERY_MS) {
      const result = await fetchAccountModels(createCursorApiTransport());
      const alertedNames: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(state.infraAlerted)) if (k.startsWith("cursor-model-invalid:") && v) alertedNames[k.slice("cursor-model-invalid:".length)] = true;
      const plan = planModelCheck({ used: [...new Set([CURSOR_CHEAP_MODEL_ID, CURSOR_PREMIUM_MODEL_ID, ...requiredLadderModelIds()])], result, alerted: alertedNames });
      for (const l of plan.lines) say(l);
      for (const m of plan.recovered) delete state.infraAlerted[`cursor-model-invalid:${m}`];
      for (const m of plan.invalid) state.infraAlerted[`cursor-model-invalid:${m}`] = true;
      if (plan.alert) await phone(env, "Rick alert", plan.alert, "urgent");
      writeFileSync(stampPath, JSON.stringify({ at: now.toISOString(), ok: result.ok, count: result.ok ? result.models.length : 0, invalid: plan.invalid, ids: result.ok ? result.models.map((m) => m.id) : [] }, null, 1));
    }
  } catch (error) {
    say(`Cursor model check did not run: ${scrubText(error instanceof Error ? error.message : String(error)).slice(0, 100)}`);
  }
  // Once a week the doctor reads the official platform rule pages (read-only; RICK_POLICY_WATCH.json {"enabled": false} stops it).
  try {
    const weekly = await Promise.race([runWeeklyWatchIfDue({ hermesHome: hermes }), new Promise<string>((resolve) => setTimeout(() => resolve("Weekly platform policy check did not finish in 60 seconds; it stops with this pass and is tried again on the next one."), 60_000).unref())]);
    if (weekly) say(weekly);
  } catch (error) {
    say(`Weekly platform policy check failed: ${scrubText(error instanceof Error ? error.message : String(error)).slice(0, 120)}`);
  }
  // Once a week OSV is asked about every pinned dependency; a malicious or severe one becomes a roadmap task.
  try {
    const scanned = await runWeeklySupplyChainScanIfDue({ hermesHome: hermes, repoDir: process.cwd() });
    if (scanned) say(scanned);
  } catch (error) {
    say(`Weekly supply-chain scan failed: ${scrubText(error instanceof Error ? error.message : String(error)).slice(0, 120)}`);
  }
  // Once a week ONE random sandbox drill proves the reaper, the Inspector breaker or the temp stop still work; the result goes into the morning summary.
  try {
    const drilled = runWeeklyDrillIfDue({ hermesHome: hermes, repoDir: process.cwd() });
    if (drilled) say(drilled);
  } catch (error) {
    say(`Weekly drill could not run: ${scrubText(error instanceof Error ? error.message : String(error)).slice(0, 120)}`);
  }
  // Every six hours: which Rick Windows tasks would still flash a window over a game (read-only question to Task Scheduler; a line in the log, no alert).
  try {
    const flashing = liveHiddenCheckIfDue({ hermesHome: hermes });
    if (flashing) say(flashing);
    const selfTest = launcherSelfTestIfDue({ hermesHome: hermes, repoDir: process.cwd() });
    if (selfTest) say(selfTest);
  } catch (error) {
    say(`Hidden-task check could not run: ${scrubText(error instanceof Error ? error.message : String(error)).slice(0, 120)}`);
  }
  const rows = gates();
  const unlanded: Array<{ key: string; reason: string }> = [];
  try {
    const lines = stopped ? [] : await landApprovedGates({ repoDir: repo, gates: rows as GateRow[] });
    for (const line of lines) say(line);
    unlanded.push(...unlandedFromLandLines(lines));
  } catch (error) {
    const message = scrubText(error instanceof Error ? error.message : String(error)).slice(0, 160);
    say(`Approved gates were not landed: ${message}`);
    for (const gate of approvedGatesAwaitingLand(rows as GateRow[])) {
      unlanded.push({ key: String(gate.pr_number ?? gate.gate_id), reason: message });
    }
  }
  // A real land failure restarts the clean-land count. A gate still waiting for Michael (GATE_STATUS_PENDING) is not one.
  if (unlanded.some((u) => !/^GATE_STATUS_PENDING/.test(u.reason))) {
    try {
      await recordFailedLand();
    } catch {
      /* never fail a pass over the streak */
    }
  }
  const landTrack = trackLandFailures(state.landFailures, unlanded);
  state.landFailures = landTrack.counts;
  for (const alert of landTrack.alerts) {
    await phone(env, "Rick alert", `Approved gate ${alert.key} could not land: ${alert.reason}`, "urgent");
  }
  // A gate approval or a land is progress. Without this the stall alert fires after every land.
  state.lastProgressAt = progressFromGates(gates(), state.lastProgressAt);
  await runPostLandSync(env, state);
  let originMain = "";
  try {
    git(["fetch", "origin", "main"]);
    originMain = git(["rev-parse", "origin/main"]).trim();
  } catch {
    originMain = "";
  }
  const openPrs = openPullRequests();
  const refresh = gatesNeedingRefresh(rows as GateRow[], openPrs, now);
  if (!stopped) await runPlainCardBackfill(rows as GateRow[], openPrs, now);
  await runTmpGuard(env, now);
  runLessonScan();
  const heals = [copyMissingTools(), installBackupSchedule(state.healSent), backfillLands(rows), clearStaleLock()].filter(Boolean) as Array<{ key: string; line: string }>;
  const freshHeals = heals.filter((h) => !state.healSent[h.key]);
  await runAlertSelfTest(env, state);

  const rawRequest = transport.request.bind(transport);
  transport.request = async (req) => {
    let attempt = 0;
    for (;;) {
      try {
        const res = await rawRequest(req);
        const plan = cursorAttemptPlan(attempt, Number(res.status || 0));
        if (!plan.retry) return res;
        await new Promise((resolve) => setTimeout(resolve, plan.waitMs));
        attempt += 1;
      } catch (error) {
        const plan = cursorAttemptPlan(attempt, "TIMEOUT");
        if (!plan.retry) throw error;
        await new Promise((resolve) => setTimeout(resolve, plan.waitMs));
        attempt += 1;
      }
    }
  };
  const jobs = (await listWorkerJobs()).filter((j) => ["QUEUED", "LAUNCHING", "RUNNING"].includes(j.state));
  const views: DoctorJob[] = [];
  const agents: MirrorAgent[] = [];
  const runMeta = new Map<string, { branch: string }>();
  for (const job of jobs) {
    // No job without a deadline on its record (Reliability plan Fix 1). Older records get one now, counted from their start.
    if (!job.deadline_at) {
      job.deadline_at = new Date(Date.parse(job.started_at || job.created_at) + WORKER_JOB_MAX_MINUTES * 60_000).toISOString();
      await updateWorkerJob(job.worker_job_id, { deadline_at: job.deadline_at });
    }
    let status = "UNKNOWN";
    let prNumber: number | null = null;
    let branch = "";
    if (isLocalAgentId(job.worker_agent_id)) {
      // A local worker has no Cursor run: its runner leaves a result file; the pull request it opened is read from there.
      const run = await jobRunView(job, getWorkerAdapter("local-agent"), async () => null);
      if (run) {
        status = run.status;
        prNumber = run.prNumber;
        branch = run.branch;
        const patch = localJobPatch(run, job.last_progress_at, new Date().toISOString());
        if (patch) {
          await updateWorkerJob(job.worker_job_id, patch);
          if (!job.last_progress_at) job.last_progress_at = patch.last_progress_at ?? null;
        }
      }
    } else if (job.worker_agent_id && job.provider_run_id && env.CURSOR_API_KEY) {
      const res = await transport.request({
        method: "GET",
        path: `/agents/${encodeURIComponent(job.worker_agent_id)}/runs/${encodeURIComponent(job.provider_run_id)}`,
      });
      if (res.status === 200 && res.json && typeof res.json === "object") {
        const parsed = runJsonPr(res.json as Record<string, unknown>);
        status = parsed.status;
        prNumber = parsed.prNumber;
        branch = parsed.branch;
        if (prNumber || branch) {
          await updateWorkerJob(job.worker_job_id, {
            result_metadata: { source: "cursor_api", pr_number: prNumber, branch },
            // A branch or a pull request is a real progress event (the only thing that resets the idle clock).
            ...firstProgressPatch(job.last_progress_at, new Date().toISOString()),
          });
          if (!job.last_progress_at) job.last_progress_at = new Date().toISOString();
        }
      }
    }
    runMeta.set(job.worker_job_id, { branch });
    agents.push({
      job_id: job.worker_job_id,
      roadmap_item: job.roadmap_item,
      agent_id: job.worker_agent_id,
      run_id: job.provider_run_id,
      status,
      pr_number: prNumber,
    });
    views.push({
      id: job.worker_job_id,
      taskId: job.task_id,
      roadmapItem: job.roadmap_item,
      startedAt: job.started_at,
      createdAt: job.created_at,
      neverBound: !job.worker_agent_id && !job.started_at,
      deadlineAt: job.deadline_at,
      lastProgressAt: job.last_progress_at ?? null,
      doctorRetries: state.retries[job.task_id] || 0,
      localPractice: job.worker_adapter === "local-agent",
      runStatus: status,
      prNumber,
      prAlreadyGated: prNumber != null && prGated(prNumber, rows),
      prBlocked: prNumber != null && Boolean(state.infraAlerted[`supervisor-blocked:${prNumber}`]),
    });
  }

  const supersedeLedger = await loadTaskLedger();
  for (const task of supersedeLedger.tasks) {
    if ((SUPERSEDED_PHONE_ITEMS as readonly string[]).includes(task.roadmap_item) && task.state !== "DONE" && task.state !== "RUNNING") {
      await markSuperseded(task.task_id);
    }
  }
  // A parked task (its PR was held for Michael) is done once that PR has landed, so what waited on it can start.
  {
    const ledger = await loadTaskLedger();
    const toClose = tasksToCloseAfterLanding(ledger.tasks, gates() as Array<{ pr_number?: number | null; status?: string | null }>);
    if (toClose.length) {
      const stamp = new Date().toISOString();
      for (const item of toClose) {
        const task = ledger.tasks.find((t) => t.task_id === item.task_id);
        if (!task) continue;
        task.state = "DONE";
        task.finished_at = stamp;
        task.updated_at = stamp;
        task.active_worker_job_id = null;
        task.last_error = null;
        say(`Marked ${item.roadmap_item} done because its held pull request ${item.pr} landed.`);
      }
      ledger.updated_at = stamp;
      await saveTaskLedger(ledger);
    }
  }
  const closed = await closeJobsForLandedGates();
  if (closed.length) say(`Closed ${closed.join(", ")} because that job's own pull request already landed.`);
  await relaunchOrCloseStaleFailedJobs(rows as GateRow[], now);
  await recordJobTrace({ jobs: (await listWorkerJobs()) as never, hermesHome: hermes, repoRoot: repo, now, say });

  try {
    const moved = retireStaleLedgers(process.env, now);
    if (moved.length) say(`Moved the old ledger files (${moved.map((p) => path.basename(p)).join(", ")}) from ${path.dirname(moved[0]!)} into _stale_do_not_use/. Nothing was deleted.`);
  } catch (error) {
    say(`Old ledger files were not moved: ${scrubText(error instanceof Error ? error.message : String(error)).slice(0, 160)}`);
  }
  await orderQueue();
  await pickUpRoadmapInbox(state, now);
  await queueLessonFixTasks();
  await gradeNewLandings(now);
  // Loop and security tasks are parked for Claude Code (never launched on Cursor) and listed in for-claude-code.json. This runs BEFORE the
  // ready count, so a parked task is not counted as work a Cursor worker can take.
  try {
    for (const done of await closeLandedClaudeTasks(gates() as Array<{ roadmap_item?: string | null; status?: string | null; pr_number?: number | null; consumed_at?: string | null; created_at?: string | null }>)) {
      say(`${done.roadmap_item} is done: Claude Code's pull request ${done.pr ?? ""} landed.`);
      const note = ladderAfterLanding(hermes, done, now);
      if (note) {
        say(note);
        await phone(env, "Rick loop", `Rick: ${note}`, "default");
      }
    }
    for (const item of await parkLoopTasksForClaude(now)) say(`${item} is loop or security work, so it is parked for Claude Code instead of a Cursor worker.`);
    const q = await writeClaudeQueueFile(hermes, now, repo);
    // Trust ladder (Level 1: Rick plans, Claude Code builds): ask for plan tasks, record outcomes, show the level on Health.
    try {
      const step = stopped ? { lines: [] as string[], alerts: [] as string[] } : await runLadderStep({ hermesHome: hermes, logDir, repoRoot: repo, queue: q, now });
      for (const l of step.lines) say(l);
      for (const note of step.alerts) await phone(env, "Rick loop", `Rick: ${note}`, "default");
    } catch (ladderError) {
      say(`Trust ladder step did not run: ${scrubText(ladderError instanceof Error ? ladderError.message : String(ladderError)).slice(0, 100)}`);
    }
    if (q.length) say(`${q.length} task(s) wait for Claude Code (rick-loop-doctor/for-claude-code.json): ${q.slice(0, 4).map((e) => e.roadmap_item).join(", ")}${q.length > 4 ? ", ..." : ""}.`);
  } catch (error) {
    say(`Could not route loop tasks to Claude Code: ${scrubText(error instanceof Error ? error.message : String(error)).slice(0, 100)}`);
  }
  // NO PACK, NO JOB: with skill packs switched on, ready tasks whose type has no pack are listed and Michael is told ONCE per task.
  try {
    if (readPackConfig(hermes).enabled && loadPackIndex(repo)) {
      const missing = tasksMissingPack((await loadTaskLedger()).tasks, loadPackIndex(repo), (t) => !cursorMayTake({ roadmap_item: t.roadmap_item, title: t.title }));
      const plan = planNeedsPack(missing, state.infraAlerted);
      writeNeedsPack(logDir, plan.items, now);
      if (plan.line) say(plan.line);
      for (const i of plan.fresh) state.infraAlerted[`needs-pack:${i}`] = true;
      if (plan.alert) await phone(env, "Rick loop", plan.alert, "default");
    }
  } catch (error) {
    say(`Skill pack check did not run: ${scrubText(error instanceof Error ? error.message : String(error)).slice(0, 100)}`);
  }
  const beforeRefresh = await loadTaskLedger();
  const refreshed = await refreshDependencyStates();
  const unblocked = refreshed.filter((task) => {
    const prior = beforeRefresh.tasks.find((item) => item.task_id === task.task_id);
    return prior?.state === "BLOCKED_DEPENDENCY" && task.state === "READY";
  });
  if (unblocked.length) say(`Unblocked ${unblocked.map((task) => task.roadmap_item).join(", ")} because their dependencies are done.`);
  const ledger = { ...beforeRefresh, tasks: refreshed };
  const runnable = ledger.tasks.filter((t) => ["READY", "FAILED_RETRYABLE", "APPROVED_PENDING_RESUME"].includes(t.state)).length;
  const waiting = countWorkerGatesWaiting(rows as GateRow[]);
  if (runnable < 3) {
    const goalsPath = "/mnt/c/Users/falle/OneDrive/Desktop/RickVault/01 Human/Goals.md";
    if (existsSync(goalsPath)) {
      const have = new Set(ledger.tasks.map((task) => task.roadmap_item));
      for (const goal of goalsToQueue({ readyCount: runnable, existingItems: have, goalsMarkdown: readFileSync(goalsPath, "utf8") })) {
        await createRoadmapTask({ roadmap_item: goal.item, title: goal.title, priority: 70, idempotency_key: `goal:${goal.item}` });
      }
    }
  }
  const day = now.toISOString().slice(0, 10);
  const launchesToday = (await listWorkerJobs()).filter((j) => String(j.created_at || "").startsWith(day) && j.worker_adapter === "cursor-cloud" && (j.started_at || j.provider_run_id)).length;
  const nextReady = ledger.tasks
    .filter((task) => task.state === "READY" || task.state === "FAILED_RETRYABLE")
    .sort((a, b) => a.priority - b.priority)[0];
  const nsCfg = readNightShiftConfig(process.env);
  const launcherState = readLauncherConcurrencyStateSync();
  const spend = monthlySpendStatus({
    jobs: await listWorkerJobs(),
    now,
    renewsOn: cursorRenewalDate(),
    capUsd: launcherState.spend_cap_usd,
    costPerLaunchUsd: launcherState.estimated_cost_per_launch_usd,
    specialPeriod: cursorSpecialPeriod(),
  });
  say(spendCapLine(spend));
  writeSpendStatus(spend, launcherState.estimated_cost_per_launch_usd);
  // Michael's dashboard reading (RICK_CURSOR_SPEND.json): credit, the three Pro+ buckets, on-demand. Cursor's API shows Rick none of it.
  // Stop at 90% of ANY bucket, on any on-demand use, or when the credit is gone and the reading is a day old. ONE alert per reason.
  const spendStep = runSpendBucketsStep({ hermesHome: hermes, now, jobs: await listWorkerJobs(), infraAlerted: state.infraAlerted });
  for (const line of spendStep.lines) say(line);
  state.infraAlerted = spendStep.infraAlerted;
  const spendBucketsBlocked = spendStep.blocked;
  if (spendStep.alert) await phone(env, "Rick alert", spendStep.alert, "urgent");
  if (spendStep.notice) await phone(env, "Rick", spendStep.notice, "default");
  // The budget view (Michael, 2026-10-20), display only: one quiet Alerts row per service that is nearly out or out. Nothing here stops or limits a launch.
  const budgetStep = runBudgetStep({ hermes, now, infraAlerted: state.infraAlerted });
  for (const line of budgetStep.lines) say(line);
  state.infraAlerted = budgetStep.infraAlerted;
  // The no-limit test report: one each morning from 8 AM ET while the test runs, and one right after its 24 hours (a detached script; tested in doctor-step.ts).
  try {
    const result = reportStep({
      hermesHome: hermes,
      now,
      spawn: (kind) => {
        const script = path.join(path.dirname(fileURLToPath(import.meta.url)), "rick-test-report.mts");
        mkdirSync(path.join(hermes, "rick-test"), { recursive: true });
        const logFd = openSync(path.join(hermes, "rick-test", "report.log"), "a");
        const child = spawnDetached(process.execPath, [...process.execArgv, script, "--mark", kind], { detached: true, stdio: ["ignore", logFd, logFd], env: process.env, cwd: process.cwd() });
        closeSync(logFd);
        child.unref();
      },
    });
    const noPass = noPassStep(hermes, now);
    if (noPass) say(noPass);
    if (result === "started") say("The no-limit test report is being written (Claude Handoff/TEST-REPORT.md); it counts as done only when the script finishes.");
  } catch (error) {
    say(`Test report skipped: ${scrubText(error instanceof Error ? error.message : String(error)).slice(0, 100)}`);
  }
  // Core Health: measure again after a pull request landed (a detached run, marked done by the script itself after it wrote the page).
  // Its own try block: a failure here is never reported as a test-report failure, and the reverse.
  try {
    const health = healthStep({
      hermesHome: hermes,
      now,
      consumedPrs: (rows as GateRow[]).filter((g) => g.status === "CONSUMED").map((g) => Number(g.pr_number)),
      spawn: (prs, refreshSuite) => {
        const script = path.join(path.dirname(fileURLToPath(import.meta.url)), "rick-core-health.mts");
        mkdirSync(path.join(hermes, "rick-health"), { recursive: true });
        const logFd = openSync(path.join(hermes, "rick-health", "run.log"), "a");
        const child = spawnDetached(process.execPath, [...process.execArgv, script, "--write", "--note", `after pull request ${prs.join(", ")} landed`, "--mark-pr", prs.join(","), ...(refreshSuite ? ["--refresh-suite"] : [])], { detached: true, stdio: ["ignore", logFd, logFd], env: process.env, cwd: process.cwd() });
        closeSync(logFd);
        child.unref();
      },
    });
    if (health === "started") say("Core Health is being measured again after a landing (CORE HEALTH.md).");
  } catch (error) {
    say(`Core Health step skipped: ${scrubText(error instanceof Error ? error.message : String(error)).slice(0, 100)}`);
  }
  // Landing check: after a gate is consumed, an independent read-only check that what landed is what Michael approved. Its own try block; the lines go to the doctor log only.
  try {
    sayLandingChecks();
  } catch (error) {
    say(`Landing check step skipped: ${scrubText(error instanceof Error ? error.message : String(error)).slice(0, 100)}`);
  }
  // The daily hardening test (Michael, 2026-10-19): once a night after 3 AM New York time a detached run does one drill, the full tests with Core Health, a secret scan, a license check
  // (Sundays: the abuse tests). The pass only starts it and reports a finished one once; a WORSE result is one silent row in the Alerts list (never a phone push).
  try {
    const night = nightlyStep({
      hermesHome: hermes,
      now,
      spawn: (nightDate) => {
        const script = path.join(path.dirname(fileURLToPath(import.meta.url)), "rick-nightly-hardening.mts");
        mkdirSync(path.join(hermes, "rick-health"), { recursive: true });
        const logFd = openSync(path.join(hermes, "rick-health", "nightly.log"), "a");
        const child = spawnDetached(process.execPath, [...process.execArgv, script, "--date", nightDate], { detached: true, stdio: ["ignore", logFd, logFd], env: { ...process.env, HERMES_HOME: hermes }, cwd: process.cwd() });
        closeSync(logFd);
        child.unref();
      },
    });
    if (night === "started") say("The nightly hardening test started (one drill, the full tests with Core Health, a secret scan and a license check; Sundays also the abuse tests).");
    const report = nightlyReport({ hermesHome: hermes });
    if (report) {
      say(report.line);
      if (report.alert) {
        const failed = stopRows.writeRows(hermes, [{ kind: "alert", key: report.alert.key, title: "Rick", message: report.alert.message }]);
        if (failed) say(`App alert not written (${scrubText(failed).slice(0, 80)}).`);
      }
    }
  } catch (error) {
    say(`Nightly hardening step skipped: ${scrubText(error instanceof Error ? error.message : String(error)).slice(0, 100)}`);
  }
  // Shadow check of the Supervisor (Michael, 2026-10-20): OpenAI is asked in parallel for the first reviews after Ollama became the first reviewer; each disagreement is said once here.
  try {
    for (const line of shadowReport({ hermesHome: hermes })) say(line);
  } catch (error) {
    say(`Supervisor shadow report skipped: ${scrubText(error instanceof Error ? error.message : String(error)).slice(0, 100)}`);
  }
  // A Cursor bucket is full: Cursor launches stop (above) and the next few ready tasks go to the Claude queue, so on-demand is never used.
  if (spendStep.blockedCode === "BUCKET_AT_STOP") {
    try {
      const parked = await parkForFullBucket();
      if (parked.length) say(`A Cursor bucket is full: ${parked.join(", ")} went to the Claude Code queue.`);
    } catch (error) {
      say(`Could not hand work to the Claude queue: ${scrubText(error instanceof Error ? error.message : String(error)).slice(0, 100)}`);
    }
  }
  // The no-limit test: say where it stands, and cut it to one worker when Claude Max is on track to run out before Friday 8 PM ET.
  try {
    const mode = readTestMode(now);
    say(testModeLine(mode));
    if (mode.active) {
      let reading = null;
      try { reading = parseMaxReading(JSON.parse(readFileSync(path.join(hermesHomeOf(), "RICK_CLAUDE_MAX.json"), "utf8").replace(/^\uFEFF/, ""))); } catch { reading = null; }
      const max = evaluateMax(reading, now);
      say(max.line);
      const did = syncMaxBackstop({ hermesHome: hermesHomeOf(), now, mode, evaluation: max });
      if (did === "cut") await phone(env, "Rick", "Claude Max is on track to run out before Friday 8 PM ET, so the test dropped to one worker.", "default");
      if (did === "lift") say("Claude Max is back on pace: the test is on two workers again.");
    }
  } catch (error) {
    say(`No-limit test check skipped: ${scrubText(error instanceof Error ? error.message : String(error)).slice(0, 100)}`);
  }
  // Auto-revert, prepare only: a breakage note from the watchdog (or Michael's RICK_REVERT_REQUEST.json) makes Rick PREPARE the revert pull request and send it
  // through the normal gate for Michael's approval. Nothing is merged or reverted here. Its own try block.
  try {
    if (!stopped) await runAutoRevertStep({
      hermes,
      logDir,
      repo,
      now,
      workDir: "/tmp/rick-revert-work",
      run: (cmd, args, o) => {
        try { return { ok: true, out: String(boundedExecFileSync(cmd, args, { cwd: o?.cwd ?? repo, encoding: "utf8", timeout: 60_000, env: { ...process.env, ...LOOP_GIT_IDENTITY, GIT_EDITOR: "true" } })) }; } catch (error) { const e = error as { stderr?: unknown; stdout?: unknown; message?: string }; return { ok: false, out: String(e.stderr || e.stdout || e.message || "") }; }
      },
      createPr: (branch, title, body) => {
        try {
          const bodyFile = path.join(logDir, `revert-body-${Date.now()}.md`);
          writeFileSync(bodyFile, body, "utf8");
          boundedExecFileSync(ORIGIN_CLI, ["pr", "create", "--title", title, "--body-file", bodyFile, "--base", "main", "--head", branch], { cwd: repo, encoding: "utf8", timeout: 60_000 });
          const listed = String(boundedExecFileSync(ORIGIN_CLI, ["pr", "list", "--state", "all"], { cwd: repo, encoding: "utf8", timeout: 60_000 }));
          const m = new RegExp(`^#(\\d+)\\s+\\S+\\s+.*${branch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`, "m").exec(listed);
          return m ? Number(m[1]) : null;
        } catch { return null; }
      },
      gate: async (pr, branch, item) => {
        try {
          await publishGate({ pr, branch, roadmapItem: item, manual: true });
          return { state: "gated" as const, detail: "" };
        } catch (error) {
          const msg = scrubText(error instanceof Error ? error.message : String(error)).slice(0, 160);
          // Still checking (the Inspector runs in the background, or the Supervisor is busy): try again next pass. Anything else will not be gated.
          return /INSPECTOR_QUEUED|SUPERVISOR_UNAVAILABLE|ALREADY_GATED/.test(msg) ? (/ALREADY_GATED/.test(msg) ? { state: "gated" as const, detail: msg } : { state: "queued" as const, detail: msg }) : { state: "failed" as const, detail: msg };
        }
      },
      tell: async (message) => { await phone(env, "Rick alert", `Rick alert: ${message}`, "urgent"); },
      say,
    });
  } catch (error) {
    say(`Auto-revert check skipped: ${scrubText(error instanceof Error ? error.message : String(error)).slice(0, 100)}`);
  }
  // Finished pull requests waiting for the Inspector: they hold no worker slot, but too many pause launches (inspection capacity).
  const awaitingPlan = planAwaiting(readAwaiting(hermes), new Set((rows as GateRow[]).map((g) => Number(g.pr_number))), now);
  for (const gone of awaitingPlan.drop) {
    await settleAwaitingGate(hermes, gone.pr, gone.taskId);
    say(`Pull request ${gone.pr} now has a gate, so it no longer waits for the Inspector.`);
  }
  for (const late of awaitingPlan.overdue) {
    markOverdueAlerted(hermes, late.pr);
    await phone(env, "Rick alert", `Rick alert: pull request ${late.pr} (${late.roadmapItem}) has waited more than 24 hours for the Inspector. It is not failed or retried; it needs the Inspector (or you).`, "urgent");
  }
  // Clean the list first: entries with no branch cannot be retried, and a pull request closed or merged by hand is no longer waiting.
  const stillWaiting: AwaitingEntry[] = [];
  for (const e of awaitingPlan.noBranch) {
    removeAwaiting(hermes, e.pr);
    try { await transitionTask(e.taskId, "ESCALATED", { active_worker_job_id: null, last_error: `pull request ${e.pr} was waiting for the Inspector but has no branch recorded` }); } catch { /* not parked */ }
    say(`Pull request ${e.pr} waited for the Inspector with no branch recorded; it was dropped and its task goes to Michael.`);
  }
  for (const e of awaitingPlan.retry) {
    let st: "open" | "merged" | "closed" | "unknown" = "unknown";
    try { st = prStateFromView(boundedExecFileSync(ORIGIN_CLI, ["pr", "view", String(e.pr)], { cwd: repo, encoding: "utf8" })); } catch { /* keep it: a failed look is not a closed PR */ }
    if (st === "closed" || st === "merged") {
      removeAwaiting(hermes, e.pr);
      try { await transitionTask(e.taskId, st === "merged" ? "DONE" : "ESCALATED", { active_worker_job_id: null, last_error: st === "merged" ? null : `pull request ${e.pr} was closed while waiting for the Inspector` }); } catch { /* not parked */ }
      say(`Pull request ${e.pr} is ${st}, so it no longer waits for the Inspector.`);
    } else stillWaiting.push(e);
  }
  const actions = planDoctorPass({
    awaitingInspectionCount: stillWaiting.length,
    tmpUsedPercent: (() => { try { return tmpUsedPercent("/tmp"); } catch { return 0; } })(),
    pausedReason: stopped ? "Stopped by Michael" : readPause(process.env).paused ? readPause(process.env).reason : null,
    // the Pause may still let the local lane start (RICK_PAUSE.json "allow"); Cursor and Claude Code are never let through
    pauseAllows: stopped ? [] : (readPause(process.env).allow as string[]).filter((id) => id === "local-agent"),
    stopped,
    spendCapReached: spend.reached && !ESTIMATED_SPEND_CAP_RETIRED,
    spendBucketsBlocked,
    maxWorkers: effectiveWorkerConcurrencyLimit(launcherState),
    caps: plannerCaps(nightShiftCaps(nsCfg, now), readTestMode(now), { dailyLaunch: DOCTOR_DAILY_LAUNCH_CAP, waitingGate: DOCTOR_WAITING_GATE_CAP }),
    now,
    jobs: views,
    runnableTaskCount: runnable,
    waitingGateCount: waiting,
    launchesToday,
    lastProgressAt: state.lastProgressAt,
    runningAreas: views.filter((job) => job.runStatus !== "FINISHED").map((job) => job.roadmapItem),
    nextRoadmapItem: nextReady?.roadmap_item || null,
    idleAlertOpen: state.idleAlertOpen,
    heals: freshHeals,
    refresh,
  });

  // Tell Michael once when Rick cannot launch (cap, limit, pause, disk) and once when it can again. A busy slot or a waiting approval is not a stop.
  sayAll(stopRows.launchPass(hermes, actions));

  // Retry the waiting pull requests (two per pass at most). They are added AFTER the plan so that an inspection in progress never blocks a
  // launch: only a pull request fresh from a worker does that ("a pull request is being gated this pass").
  // STOP: nothing is sent for checking or approval while Michael's Stop is on; the waiting list is kept and retried after Start.
  if (!stopped) {
    for (const wait of stillWaiting.filter((e) => e.branch).slice(0, AWAITING_RETRIES_PER_PASS)) runMeta.set(wait.jobId, { branch: wait.branch });
    actions.push(...retryActions(stillWaiting));
  }

  if (!actions.length) {
    const holding = gatesWaitingOnMichael(rows).length > 0;
    say(holding ? `No change. ${views.length} worker(s) running; ${gatesWaitingOnMichael(rows).length} approval(s) waiting on Michael (they only block tasks that touch the same files).` : "No change. No pending approval is waiting on Michael.");
  }

  for (const action of actions) {
    if (passBudgetUsed()) {
      say("This pass used its time budget; the remaining steps run on the next pass.");
      noteTimeout("pass time budget used");
      break;
    }
    try {
    if (action.kind === "heal") {
      say(action.line);
      state.healSent[action.key] = true;
      if (!action.key.endsWith("-failed")) await phone(env, "Rick loop", `Loop doctor fixed: ${action.line}`, "low");
    } else if (action.kind === "publish_gate" || action.kind === "refresh_gate") {
      // Paused: the Supervisor was unavailable a moment ago, or it already gave a verdict that needs Michael.
      const blockedKey = `supervisor-blocked:${action.prNumber}`;
      if (state.infraAlerted[blockedKey] && !supervisorBlockStands(state.infraAlerted[blockedKey], (rows as GateRow[]).some((g) => Number(g.pr_number) === action.prNumber))) {
        // A gate exists now (the verdict was overridden), so the old "blocked" note no longer applies.
        delete state.infraAlerted[blockedKey];
        say(`The earlier Supervisor block on pull request ${action.prNumber} no longer applies (a gate exists), so its refreshes resume.`);
      }
      if (stopped || supervisorBackoffActive(state.supervisorBackoffUntil, now) || state.infraAlerted[blockedKey]) continue;
      const branch = action.kind === "publish_gate" ? runMeta.get(action.jobId)?.branch : action.branch;
      try {
        if (!branch) throw new Error("NO_BRANCH");
        const staleBefore = action.kind === "refresh_gate" ? (rows as unknown as CarryGateRow[]).find((g) => g.gate_id === action.gateId) : undefined;
        const published = await publishGate({ pr: action.prNumber, branch, roadmapItem: action.roadmapItem });
        delete state.infraAlerted[String(action.prNumber)];
        if (action.kind === "publish_gate") {
          await ingestWorkerObservation({
            worker_job_id: action.jobId,
            observe: {
              ok: true,
              worker_agent_id: jobs.find((j) => j.worker_job_id === action.jobId)?.worker_agent_id || null,
              provider_run_id: jobs.find((j) => j.worker_job_id === action.jobId)?.provider_run_id || null,
              provider_status: "FINISHED",
              terminal: true,
              succeeded: true,
              error_type: null,
              error_message: null,
              metadata: { source: "loop_doctor", pr_number: action.prNumber },
            },
          });
          // A parked pull request that now has its gate: it is done waiting, and only now is its task DONE.
          await settleAwaitingGate(hermes, action.prNumber, action.taskId);
          state.lastProgressAt = now.toISOString();
          state.idleAlertOpen = false;
        } else {
          say(describeCarryOver(action.prNumber, staleBefore, published as unknown as CarryGateRow));
          state.lastProgressAt = now.toISOString();
          state.idleAlertOpen = false;
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        say(`Could not publish a gate for pull request ${action.prNumber}: ${message.slice(0, 180).replace(/sk-[A-Za-z0-9]+/g, "sk-redacted")}${lessonNote(message, loadLessons())}`);
        // A real answer ends the waiting: leave the list now, so the entry is not retried forever, a FAIL is not handed over twice and
        // stale entries cannot pile up to the cap. Failing it is handled below; the others cannot be gated and Michael decides.
        if (action.kind === "publish_gate") {
          const ends = readAwaiting(hermes).some((e) => e.pr === action.prNumber) ? awaitingEnds(message) : null;
          if (ends) {
            removeAwaiting(hermes, action.prNumber);
            if (ends === "escalate") {
              try {
                await transitionTask(action.taskId, "ESCALATED", { active_worker_job_id: null, last_error: `${message.slice(0, 160)} (pull request ${action.prNumber}; Michael decides)` });
              } catch {
                /* not parked */
              }
            }
          }
        }
        if (isExternalTimeout(error)) {
          // Slow, not wrong. Never counts toward closing the PR, no alert; the next pass retries.
          noteTimeout(message);
          continue;
        }
        const closedKey = `already-on-main-${action.prNumber}`;
        if (message === "ALREADY_ON_MAIN" && !state.healSent[closedKey]) {
          // The change is already on main, so the PR can only be retried forever. Close it once.
          state.healSent[closedKey] = true;
          try {
            closePullRequest(action.prNumber, message, "Closed by the loop doctor: this change is already on main.");
            say(`Closed pull request ${action.prNumber} because its change is already on main.`);
          } catch {
            say(`Could not close pull request ${action.prNumber}.`);
          }
        }
        if (message.startsWith("INSPECTOR_QUEUED")) {
          // The worker is DONE: park the pull request in the durable awaiting-inspection list and close the job so it holds no worker
          // slot (a finished job used to stay RUNNING for hours while the Inspector was down). Later passes retry the pull request.
          if (action.kind === "publish_gate" && action.jobId) {
            try {
              const jobNow = jobs.find((j) => j.worker_job_id === action.jobId);
              const added = await parkForInspection({ hermesHome: hermes, jobId: action.jobId, taskId: action.taskId, pr: action.prNumber, branch: branch || "", roadmapItem: action.roadmapItem, now });
              if (added) say(`${action.roadmapItem} is finished (pull request ${action.prNumber}) and waits for the Inspector; its worker slot is free.`);
            } catch (parkError) {
              say(`Could not park pull request ${action.prNumber} for inspection: ${scrubText(parkError instanceof Error ? parkError.message : String(parkError)).slice(0, 100)}`);
            }
          }
          // Claude cannot be used right now (limit, not signed in, or an unreadable answer). Nothing passes uninspected: the PR waits
          // and the next pass tries again. One plain alert per reason.
          const reason = message.replace(/^INSPECTOR_QUEUED:\s*/, "").slice(0, 300);
          say(`Pull request ${action.prNumber} is waiting for the Inspector. ${reason}`);
          const qKey = `inspector-queued:${/^[A-Z_]+/.exec(reason)?.[0] ?? "x"}`;
          if (!state.infraAlerted[qKey] && qKey !== "inspector-queued:NOT_SIGNED_IN") {
            state.infraAlerted[qKey] = true;
            await phone(env, "Rick alert", `Rick alert: ${scrubText(reason).slice(0, 220)}`, "urgent");
          }
          continue;
        }
        if (message.startsWith("INSPECTOR_FAIL") || message.startsWith("INSPECTOR_ESCALATE")) {
          // A real verdict: the work was inspected and is below a B. Send it back to a worker with the exact fix notes (twice), then Michael.
          const notes = message.replace(/^INSPECTOR_(FAIL|ESCALATE):\s*/, "");
          const inspectedTask = (await loadTaskLedger()).tasks.find((t) => t.roadmap_item === action.roadmapItem);
          const sent = inspectedTask ? await sendBackWithLimit(inspectedTask.task_id, notes, hermes, { localPractice: localRouting(inspectedTask, hermes) === "local" }) : { task: null, escalated: true };
          try {
            closePullRequest(action.prNumber, "INSPECTOR_FAIL", `Closed by the Inspector gate (the branch is kept; \`origin pr reopen ${action.prNumber}\` brings it back):\n\n${notes}`.slice(0, 3000));
          } catch {
            say(`Could not close pull request ${action.prNumber}.`);
          }
          if (action.kind === "publish_gate" && action.jobId) {
            const job = jobs.find((j) => j.worker_job_id === action.jobId);
            await ingestWorkerObservation({
              worker_job_id: action.jobId,
              observe: { ok: true, worker_agent_id: job?.worker_agent_id || null, provider_run_id: job?.provider_run_id || null, provider_status: "FINISHED", terminal: true, succeeded: false, error_type: "INSPECTOR_FAIL", error_message: notes.slice(0, 240), metadata: { source: "loop_doctor", pr_number: action.prNumber } },
            });
          }
          if (sent.escalated || message.startsWith("INSPECTOR_ESCALATE")) {
            say(`Pull request ${action.prNumber} failed inspection too many times. It needs Michael.`);
            sayAll(stopRows.gaveUp(hermes, String(action.roadmapItem || ""), (sent.task?.quality_redos ?? 2) + 1));
          } else {
            say(`The Inspector failed pull request ${action.prNumber}; the task goes back to a worker with exact fix notes (try ${sent.task?.quality_redos ?? 1} of 2).`);
          }
          continue;
        }
        if (message.startsWith("SUPERVISOR_UNAVAILABLE") || message.startsWith("PLAIN_CARD_FAILED")) {
          // Not a verdict. Pause gate publishing for 30 minutes and say the real reason once.
          const plainCardFailed = message.startsWith("PLAIN_CARD_FAILED");
          const reason = plainCardFailed
            ? `the Supervisor could not explain it in plain English: ${message.replace(/^PLAIN_CARD_FAILED:\s*/, "")}`
            : message.replace(/^SUPERVISOR_UNAVAILABLE:\s*/, "");
          state.supervisorBackoffUntil = new Date(now.getTime() + SUPERVISOR_BACKOFF_MS).toISOString();
          say(`${plainCardFailed ? "No plain-English card yet" : "The Supervisor is unavailable"} (${reason}), so pull request ${action.prNumber} cannot be gated yet. Gate publishing pauses for 30 minutes.`);
          const unavailKey = `supervisor-unavailable:${reason}`;
          if (!state.infraAlerted[unavailKey]) {
            state.infraAlerted[unavailKey] = true;
            await phone(env, "Rick alert", plainCardFailed ? `Rick alert: pull request ${action.prNumber} cannot be gated yet, because ${reason}. Rick will not ask you to approve something you cannot understand; he retries in 30 minutes.` : `Rick alert: the Supervisor is unavailable (${reason}). Pull request ${action.prNumber} cannot be gated until it is back.`, "urgent");
          }
          continue;
        }
        if (message.startsWith("SUPERVISOR_BLOCKED")) {
          // A real verdict. Do not retry, do not close: Michael decides.
          const blockedKey = `supervisor-blocked:${action.prNumber}`;
          state.infraAlerted[blockedKey] = true;
          say(`The Supervisor did not approve pull request ${action.prNumber} (${message.replace(/^SUPERVISOR_BLOCKED:\s*/, "").slice(0, 200)}). Not retrying; it needs Michael.`);
          await phone(env, "Rick alert", `Rick alert: the Supervisor did not approve pull request ${action.prNumber}: ${scrubText(message.replace(/^SUPERVISOR_BLOCKED:\s*/, "")).slice(0, 160)}. It needs your decision.`, "urgent");
          continue;
        }
        const conflict = conflictHold(message, action.prNumber, state.infraAlerted);
        if (conflict.hold) {
          // L-002 (Michael, 10-19, choice (a)): a real merge conflict is not retried and does not close the pull request. Michael is told once; it waits for a new commit.
          // A damaged record file is held the same way (nothing closed or counted) but is told as what it is.
          if (conflict.alert) {
            state.infraAlerted[conflict.key] = true;
            if (conflict.kind === "record-unreadable") {
              say(`The record of known merge conflicts could not be read (${message.slice(0, 120)}). It was moved aside; pull request ${action.prNumber} is tried again on the next pass and nothing was closed.`);
              await phone(env, "Rick alert", `Rick alert: Rick's list of known merge conflicts was damaged. It was moved aside and rebuilt; nothing was closed.`, "urgent");
            } else {
              say(`Pull request ${action.prNumber} conflicts with main and will not merge by itself (${message.slice(0, 120)}). Not retrying it; it stays open.`);
              await phone(env, "Rick alert", `Rick alert: pull request ${action.prNumber} conflicts with main and cannot be merged by itself. Rick will not retry it and has left it open. It needs Claude Code or you to rebuild it.`, "urgent");
            }
          }
          continue;
        }
        const infra = publishFailureKind(message) === "INFRA";
        if (infra) {
          // Our side failed (permissions, identity, tool, network). Never close the PR for it. One alert, keep retrying.
          const infraKey = String(action.prNumber);
          say(`Kept pull request ${action.prNumber} open: the failure is on our side and the next pass retries.`);
          if (!state.infraAlerted[infraKey]) {
            state.infraAlerted[infraKey] = true;
            await phone(env, "Rick alert", `Rick alert: could not publish the gate for pull request ${action.prNumber} (${scrubText(message).slice(0, 80)}). This is a problem on our side; the loop keeps retrying.`, "urgent");
          }
        } else if (roadmapItemAlreadyLanded(action.roadmapItem, gates() as GateRow[])) {
          try {
            await markSuperseded(action.taskId);
          } catch {
            /* already finished */
          }
          if (action.kind === "publish_gate") {
            await ingestWorkerObservation({
              worker_job_id: action.jobId,
              observe: {
                ok: true,
                worker_agent_id: jobs.find((j) => j.worker_job_id === action.jobId)?.worker_agent_id || null,
                provider_run_id: jobs.find((j) => j.worker_job_id === action.jobId)?.provider_run_id || null,
                provider_status: "FINISHED",
                terminal: true,
                succeeded: false,
                error_type: "SUPERSEDED",
                error_message: "roadmap item already landed",
                metadata: { source: "loop_doctor", pr_number: action.prNumber },
              },
            });
          }
          say(`Marked ${action.roadmapItem} superseded because that work already landed.`);
        } else {
          await giveUpOnPublish({
            action,
            reason: message,
            jobs,
            state,
            env,
          });
        }
        if (message.includes("HANDOFF_DUPLICATE_ACTIVE_KEY") && branch) {
          const key = String(action.prNumber);
          state.gatePublishFailures[key] = (state.gatePublishFailures[key] || 0) + 1;
          let markdown = "";
          try {
            markdown = git(["show", `origin/${branch}:rick/reviews/control-center/RICK_HANDOFF__CURRENT.md`]);
          } catch {
            markdown = "";
          }
          const decision = handoffDuplicateRepairAction({ failures: state.gatePublishFailures[key], markdown });
          if (decision.action === "CLEAR") {
            const applied = clearStaleHandoffOnBranch(branch, markdown);
            if (applied) {
              state.gatePublishFailures[key] = 0;
              say(`Cleared a stale duplicate handoff key on pull request ${action.prNumber}.`);
              try {
                await publishGate({ pr: action.prNumber, branch, roadmapItem: action.roadmapItem });
                say(`Published a gate for pull request ${action.prNumber} after clearing the stale handoff key.`);
                state.lastProgressAt = now.toISOString();
                state.idleAlertOpen = false;
              } catch (retryError) {
                const retryMessage = retryError instanceof Error ? retryError.message : String(retryError);
                say(`Could not publish a gate for pull request ${action.prNumber}: ${retryMessage.slice(0, 180)}`);
              }
            }
          } else if (decision.action === "REPAIR") {
            const repair = repairTaskFor("handoff-duplicate", decision.reason);
            await createRoadmapTask({
              roadmap_item: repair.roadmap_item,
              title: repair.title,
              priority: 15,
              idempotency_key: repair.idempotency_key,
            });
            if (!state.handoffRepairAlerted[key]) {
              state.handoffRepairAlerted[key] = true;
              await phone(env, "Rick alert", `Rick alert: pull request ${action.prNumber} has a duplicate handoff key that is not a stale block. A repair task is queued.`, "urgent");
            }
          }
        }
        const quiet = /ALREADY_ON_MAIN|ALREADY_MERGED|REFUSE_PUSH_MAIN|REFUSE_FORCE_PUSH_MERGED/.test(message);
        const alertKey = `${action.prNumber}:${now.toISOString().slice(0, 10)}`;
        if (action.kind === "refresh_gate" && !quiet && !infra && !state.refreshAlerted[alertKey]) {
          state.refreshAlerted[alertKey] = true;
          await phone(env, "Rick alert", `Rick alert: could not re-post the stale gate for pull request ${action.prNumber}.`, "urgent");
        }
        if (message.includes("SUPERVISOR_REJECT")) {
          say(`Supervisor rejected pull request ${action.prNumber}. The notes go back to a worker.`);
        }
      }
    } else if (action.kind === "close_done") {
      await ingestWorkerObservation({
        worker_job_id: action.jobId,
        observe: {
          ok: true,
          worker_agent_id: jobs.find((j) => j.worker_job_id === action.jobId)?.worker_agent_id || null,
          provider_run_id: jobs.find((j) => j.worker_job_id === action.jobId)?.provider_run_id || null,
          provider_status: "FINISHED",
          terminal: true,
          succeeded: true,
          error_type: null,
          error_message: null,
          metadata: { source: "loop_doctor", pr_number: action.prNumber },
        },
      });
      say(`Closed ${action.roadmapItem} because pull request ${action.prNumber} already has a gate.`);
      state.lastProgressAt = now.toISOString();
      state.idleAlertOpen = false;
    } else if (action.kind === "hold_for_michael") {
      // The agent finished and opened the pull request, but the Supervisor did not approve it. The work is done,
      // so do not fail or retry it (a retry would burn a daily launch). Settle the job and park the task for Michael.
      const held = jobs.find((j) => j.worker_job_id === action.jobId);
      await ingestWorkerObservation({
        worker_job_id: action.jobId,
        observe: {
          ok: true,
          worker_agent_id: held?.worker_agent_id || null,
          provider_run_id: held?.provider_run_id || null,
          provider_status: "FINISHED",
          terminal: true,
          succeeded: false,
          error_type: "SUPERVISOR_BLOCKED",
          error_message: `Pull request ${action.prNumber} is waiting for Michael's decision`,
          metadata: { source: "loop_doctor", pr_number: action.prNumber, held_for_michael: true },
        },
      });
      try {
        await transitionTask(action.taskId, "ESCALATED", {
          last_error: `Pull request ${action.prNumber} finished but the Supervisor did not approve it; Michael decides.`,
          active_worker_job_id: null,
        });
      } catch {
        /* already escalated or illegal; the job is settled */
      }
      say(`${action.roadmapItem} finished with pull request ${action.prNumber}; the Supervisor did not approve it, so it waits for Michael and is not retried.`);
    } else if (action.kind === "fail_job") {
      const job = jobs.find((j) => j.worker_job_id === action.jobId);
      // Stop the agent, then READ the run again: the job is closed (and the task retried) only when the run is really over, so a retry can
      // never start a second agent while the first still runs and spends.
      let stopped = false;
      let confirm = stopDecision({ runEnded: true, statusAfter: null, attempts: 0 });
      // A local job is stopped and confirmed like any other (stopRun ends the local runner too); only the urgent phone alert is skipped for it.
      const isLocalJob = job?.worker_adapter === "local-agent";
      if (!action.runEnded && job?.worker_agent_id) {
        stopped = await stopAgent(job.worker_agent_id, job.provider_run_id);
        const after = await fetchRunStatus(job.worker_agent_id, job.provider_run_id);
        state.stopAttempts[action.jobId] = (state.stopAttempts[action.jobId] || 0) + 1;
        confirm = stopDecision({ runEnded: false, statusAfter: after, attempts: state.stopAttempts[action.jobId] });
      }
      if (confirm.action === "wait") {
        say(`${action.roadmapItem} is past its limit (${action.reason}) but its Cursor agent is not confirmed stopped (${confirm.why}). Not retried yet, so no second agent can start.`);
        continue;
      }
      if (confirm.action === "give_up") {
        action.retry = false;
        say(`${action.roadmapItem}: ${confirm.why}. Closed without a retry; it needs Michael.`);
        if (!isLocalJob) await phone(env, "Rick alert", `Rick alert: the Cursor agent for ${action.roadmapItem} could not be confirmed stopped after ${state.stopAttempts[action.jobId]} tries. It was not retried (no double spend). Check it in Cursor.`, "urgent");
      }
      await ingestWorkerObservation({
        worker_job_id: action.jobId,
        observe: {
          ok: true,
          worker_agent_id: job?.worker_agent_id || null,
          provider_run_id: job?.provider_run_id || null,
          provider_status: action.reason,
          terminal: true,
          succeeded: false,
          error_type: action.reason,
          error_message: action.reason,
          metadata: { source: "loop_doctor", stopped, run_ended: action.runEnded },
        },
      });
      state.retries[action.taskId] = (state.retries[action.taskId] || 0) + 1;
      if (!action.retry) {
        const repair = repairTaskFor(action.roadmapItem, action.reason);
        await createRoadmapTask({
          roadmap_item: repair.roadmap_item,
          title: repair.title,
          priority: 30,
          idempotency_key: repair.idempotency_key,
        });
        try {
          await transitionTask(action.taskId, "ESCALATED", { last_error: action.reason, active_worker_job_id: null });
        } catch {
          /* already escalated or illegal; the fail is recorded */
        }
      }
      say(`${action.roadmapItem} ${action.retry ? "failed and will be tried once more" : "failed twice and was skipped"} (${action.reason}). Agent ${action.runEnded ? "had already finished" : stopped ? "stopped" : "stop was refused"}.`);
    } else if (action.kind === "stop_job") {
      // STOP: end the agent and READ the run again; only when it is really over the job is cancelled and the task put back to READY (nothing counted as a failure, nothing lost: the branch stays).
      const job = jobs.find((j) => j.worker_job_id === action.jobId);
      let confirm = stopDecision({ runEnded: true, statusAfter: null, attempts: 0 });
      if (!action.runEnded && job?.worker_agent_id) {
        await stopAgent(job.worker_agent_id, job.provider_run_id);
        const after = await fetchRunStatus(job.worker_agent_id, job.provider_run_id);
        state.stopAttempts[action.jobId] = (state.stopAttempts[action.jobId] || 0) + 1;
        confirm = stopDecision({ runEnded: false, statusAfter: after, attempts: state.stopAttempts[action.jobId] });
      }
      if (confirm.action === "wait") {
        say(`${action.roadmapItem}: Stop was pressed but its Cursor agent is not confirmed stopped yet (${confirm.why}); trying again next pass.`);
        continue;
      }
      await updateWorkerJob(action.jobId, { state: "CANCELLED", finished_at: new Date().toISOString(), failure_metadata: { source: "stop_button", reason: "Michael pressed Stop", agent_confirmed_stopped: confirm.action !== "give_up" } });
      if (confirm.action === "give_up") {
        // The agent could not be shown to stop: the task is NOT put back in the queue (a second agent could double-spend). Michael decides.
        try {
          await transitionTask(action.taskId, "ESCALATED", { active_worker_job_id: null, last_error: `Stop was pressed but the Cursor agent could not be confirmed stopped (${confirm.why}); check Cursor, then re-queue it` });
        } catch {
          /* already moved */
        }
        say(`${action.roadmapItem}: ${confirm.why}. The job is closed and its task was NOT put back in the queue; it needs Michael.`);
        await phone(env, "Rick alert", `Rick alert: Stop was pressed but the Cursor agent for ${action.roadmapItem} could not be confirmed stopped. Its task was not re-queued (no double spend). Check Cursor.`, "urgent");
        continue;
      }
      try {
        await transitionTask(action.taskId, "READY", { active_worker_job_id: null, last_error: "stopped by Michael (Stop button); starts again after Start" });
      } catch {
        /* already moved */
      }
      say(`${action.roadmapItem} was ended by the Stop button; its task is back in the queue and nothing was counted as a failure.`);
    } else if (action.kind === "alert_skipped") {
      if (!state.skipAlerted[action.taskId]) {
        state.skipAlerted[action.taskId] = true;
        await phone(env, "Rick alert", `Rick alert: ${action.roadmapItem} failed twice (${action.reason}) and the loop moved on.`, "urgent");
      }
    } else if (action.kind === "launch_next") {
      const only = action.only;
      if (!only) process.env.RICK_CURSOR_CLOUD_WORKER_LAUNCH_ENABLED = "1";
      await refreshDependencyStates();
      // Night shift ON, during the quiet hours: start only work that cannot clash with what is running or waiting.
      // A Supervisor-blocked PR waits for Michael and must not hold back unrelated work. A waiting gate counts by the files its PR really changes.
      // Reservations, not one broad rule: each open job or waiting gate reserves its item and the files its pull request changes, with an
      // owner and an expiry. A job past its deadline holds nothing; a waiting gate holds its files for 24 hours. (Reliability plan Fix 4.)
      const openWork = toOpenWork(
        liveReservations({
          now,
          jobs: views,
          gates: (rows as GateRow[]).map((g) => ({ gateId: String(g.gate_id), roadmapItem: String(g.roadmap_item || ""), pr: g.pr_number ?? null, status: String(g.status), since: String((g as { created_at?: string }).created_at || now.toISOString()), files: nightGateFiles(g) })),
          waiting: readAwaiting(hermes).map((e) => ({ jobId: e.jobId, roadmapItem: e.roadmapItem, pr: e.pr, since: e.since, files: e.branch ? nightGateFiles({ branch: e.branch } as GateRow) : undefined })),
        }),
      );
      const nightClashes: NightClash[] = [];
      const outcome = await tickWorkerOrchestratorScheduler({
        allowMockFallback: false,
        allowLocalProcess: false,
        // Paused with an allow-list: only the named lane, and only tasks that go to it (anything else would be picked first and block the queue).
        ...(only ? { onlyAdapters: only } : {}),
        // Day and night alike: a waiting approval or a running job only blocks a task that touches the same files.
        // Loop, loop-repair and security tasks never go to a Cursor worker: they are Claude Code's (hybrid rule #22, REVIEW 12:05).
        taskFilter: (() => {
          const base = routedLaunchFilter(nightLaunchFilter(openWork, (c) => nightClashes.push(c)));
          return only ? (task: RoadmapTask) => localRouting(task, hermes) === "local" && base(task) : base;
        })(),
      });
      for (const c of nightClashes.slice(0, 6)) say(`Skipped a task: ${describeClash(c)}`);
      // blocked_by on every waiter, and ONE alert when a single job has blocked the queue for 30 minutes.
      {
        const blocked = blockedByOf(nightClashes);
        const tracked = trackBlockers(state.blockers, blocked, now);
        state.blockers = tracked.state;
        try {
          writeFileSync(path.join(hermes, "rick-loop-doctor", "blocked-by.json"), `${JSON.stringify({ at: now.toISOString(), blocked }, null, 1)}\n`, "utf8");
        } catch {
          /* Health reads this file when it exists; a failed write must not stop the pass */
        }
        for (const late of tracked.alert) {
          await phone(env, "Rick alert", `Rick alert: ${late.blocker} has blocked ${late.count} ready task(s) for ${late.minutes} minutes. Look at it before more work piles up behind it.`, "urgent");
        }
      }
      if (readRoutingConfig(hermes).enabled) {
        const allJobsNow = await listWorkerJobs();
        const waiting = grokWaitLine(grokWaiting((await loadTaskLedger()).tasks.filter((task) => task.state === "READY"), allJobsNow, now), grokLaunchesToday(allJobsNow, now));
        if (waiting) say(waiting);
      }
      const launchedTask = (await loadTaskLedger()).tasks.find((task) => task.task_id === outcome.selected_task_id);
      const launchedJob = outcome.launched_job_id ? await loadWorkerJob(outcome.launched_job_id) : null;
      const step = launchOutcomeStep(
        outcome,
        launchedTask?.roadmap_item || null,
        state.infraAlerted,
        launchedJob
          ? {
              adapter: launchedJob.worker_adapter,
              model: (launchedJob.result_metadata?.cursor_model as string | undefined) || (launchedJob.result_metadata?.local_model as string | undefined) || null,
              reason: (launchedJob.result_metadata?.cursor_model_reason as string | undefined) || null,
            }
          : null,
      );
      if (step.kind === "launched") {
        say(step.message);
        // Grok is the first-line model now, so only a THIRD try (tries 1 and 2 both failed the Inspector) is worth telling Michael about.
        const grokMsg = (launchedTask?.quality_redos ?? 0) >= 2 ? grokNoticeForLaunch(launchedJob?.result_metadata?.cursor_model as string | undefined, launchedTask?.roadmap_item || String(outcome.selected_task_id)) : null;
        if (grokMsg) await phone(env, "Rick", grokMsg, "default");
        state.lastProgressAt = now.toISOString();
        state.idleAlertOpen = false;
        state.launchProblem = null;
      } else if (step.kind === "failed") {
        say(step.message);
        state.launchProblem = step.problem;
      } else if (step.kind === "alert") {
        say(step.message);
        state.infraAlerted[step.alertKey] = true;
        state.launchProblem = step.problem;
        await phone(env, "Rick alert", step.message, "urgent");
      } else if (step.kind === "quiet") {
        state.launchProblem = step.problem;
      } else {
        say(step.message);
      }
    } else if (action.kind === "plan_tasks") {
      const reasons = explainBlockedTasks(ledger.tasks);
      const why = reasons.length ? reasons.join(" ") : "Nothing is ready and nothing is blocked.";
      say(`No ready task. ${why}`);
      const nonDone = ledger.tasks.some((task) => task.state !== "DONE");
      const runningNow = views.some((job) => job.runStatus !== "FINISHED");
      if (nonDone && !runningNow) {
        if (!state.blockedSince) state.blockedSince = blockedStreakStart(now) || now.toISOString();
        const stuckFor = now.getTime() - Date.parse(state.blockedSince);
        if (stuckFor >= DOCTOR_BLOCKED_STUCK_MS && !state.blockedAlerted) {
          state.blockedAlerted = true;
          await phone(env, "Rick alert", `Rick alert: no ready task while work is still queued. ${why}`, "urgent");
        }
      }
    } else if (action.kind === "no_launch") {
      say(`No new worker started: ${action.reason}.`);
    } else if (action.kind === "alert_idle") {
      state.idleAlertOpen = true;
      // A known, calm cause (Cursor out of credits, daily limit, approvals waiting, night shift) is logged, not phoned.
      const calm = await knownIdleCause(state, rows as GateRow[], { launchesToday, quiet: nightModeNow(nsCfg, now), nextReadyItem: nextReady?.roadmap_item || null });
      if (calm) {
        say(`No progress for 60 minutes, and that is expected: ${calm}.`);
        continue;
      }
      const why = state.launchProblem ? ` The last launch failed: ${state.launchProblem}.` : "";
      await phone(env, "Rick alert", `Rick alert: no worker is running and no approval is waiting. The loop has made no progress for 60 minutes.${why}`, "urgent");
    }
    } catch (error) {
      if (!isExternalTimeout(error)) throw error;
      const message = scrubText((error as Error).message).slice(0, 160);
      noteTimeout(message);
      say(`Skipped a step: ${message}. The next pass retries it.`);
    }
  }

  const mirror = path.join(hermes, "rick-linux-mirror");
  mkdirSync(mirror, { recursive: true });
  let beatAge: number | null = null;
  const beatPath = path.join(mirror, "HEARTBEAT.json");
  if (existsSync(beatPath)) {
    try {
      beatAge = Date.now() - Date.parse(JSON.parse(readFileSync(beatPath, "utf8")).written_at);
    } catch {
      beatAge = null;
    }
  }
  const banner = statusBanner(beatAge);
  writeFileSync(path.join(mirror, "STATUS.txt"), [`Heartbeat ${banner}`, `Pending approvals ${gatesWaitingOnMichael(gates()).length}`, ""].join("\n"));
  appendFileSync(path.join(mirror, "PROGRESS.txt"), `${now.toISOString()} doctor pass pending=${gatesWaitingOnMichael(gates()).length} heartbeat=${banner}\n`);
  const clockPath = "/home/omni/rick-canonical-runtime/UNATTENDED_TEST.json";
  if (existsSync(clockPath)) {
    try {
      const started = String(JSON.parse(readFileSync(clockPath, "utf8")).started_at || "");
      const elapsed = Date.now() - Date.parse(started);
      const report = "/mnt/c/Users/falle/OneDrive/Desktop/RickVault/02 Current State/Autonomy Fix Report.md";
      if (Number.isFinite(elapsed) && elapsed >= 6 * 60 * 60 * 1000 && existsSync(report)) {
        const text = readFileSync(report, "utf8");
        if (!text.includes("SIX_HOUR_RESULT=")) {
          const pending = gatesWaitingOnMichael(gates()).length;
          writeFileSync(
            report,
            text.trimEnd() +
              `\n\n## Six-hour unattended run\n\nSIX_HOUR_RESULT=FINISHED\nSTARTED_AT=${started}\nFINISHED_AT=${now.toISOString()}\nGATES_WAITING=${pending}\n\nThe scheduled loop ran for six hours. This section was written when that clock elapsed.\n`,
          );
          appendFileSync(path.join(mirror, "PROGRESS.txt"), `${now.toISOString()} six-hour unattended test finished gates_waiting=${pending}\n`);
          await phone(env, "Rick loop", `Rick unattended test finished — ${pending} gates waiting`, "urgent");
        }
      }
    } catch {
      /* the clock file is optional */
    }
  }
  if (!state.lastProgressAt) state.lastProgressAt = now.toISOString();
  const runningLeft = (await listWorkerJobs()).some((j) => ["QUEUED", "LAUNCHING", "RUNNING"].includes(j.state));
  const readyLeft = (await loadTaskLedger()).tasks.some((task) => task.state === "READY" || task.state === "FAILED_RETRYABLE" || task.state === "APPROVED_PENDING_RESUME");
  if (runningLeft || readyLeft) {
    state.blockedSince = null;
    state.blockedAlerted = false;
  }
  await runNextActionReport(env, state, rows as GateRow[], now, { launchesToday, quiet: nightModeNow(nsCfg, now), nextReadyItem: nextReady?.roadmap_item || null });
  saveState(state);
  try {
    await rebasePageAuditAfterLand(env, transport, state);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    say(`Page-audit rebase did not run: ${scrubText(message).slice(0, 160)}`);
  }
  await refreshRoadmapMd(now);
  try {
    await writeLinuxMirror({ originMain, agents });
    say("Wrote the Linux state mirror.");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    say(`Could not write the Linux state mirror: ${scrubText(message).slice(0, 160)}`);
  }
}

await main();
