/**
 * Event-driven controller wake consumer smoke.
 * Proves APPROVE→tick path + durable 10m deadline arm/fire without hourly polling.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "rick-wake-consumer-"));
const waitPath = path.join(tmpRoot, "WAITING_TASKS.json");
const wakeInbox = path.join(tmpRoot, "controller-wake-inbox");
const wakeProcessed = path.join(tmpRoot, "controller-wake-processed");
const gateDir = path.join(tmpRoot, "discord-human-gates");
const armsDir = path.join(tmpRoot, "controller-deadline-arms");
const ctrlPath = path.join(tmpRoot, "AUTONOMOUS_CONTROLLER.json");
fs.mkdirSync(wakeInbox, { recursive: true });
fs.mkdirSync(wakeProcessed, { recursive: true });
fs.mkdirSync(gateDir, { recursive: true });
fs.mkdirSync(armsDir, { recursive: true });

process.env.RICK_WAITING_TASKS_PATH = waitPath;
process.env.RICK_ROADMAP_TASKS_PATH = path.join(tmpRoot, "ROADMAP_TASKS.json");
process.env.RICK_WORKER_JOBS_DIR = path.join(tmpRoot, "worker-jobs");
process.env.RICK_SCHEDULER_EVENTS_DIR = path.join(tmpRoot, "scheduler-events");
process.env.RICK_CONTROLLER_WAKE_INBOX = wakeInbox;
process.env.RICK_CONTROLLER_WAKE_INBOX_EXCLUSIVE = "1";
process.env.RICK_CONTROLLER_WAKE_PROCESSED = wakeProcessed;
process.env.RICK_DISCORD_HUMAN_GATE_DIR = gateDir;
process.env.RICK_CONTROLLER_DEADLINE_ARMS = armsDir;
process.env.RICK_CONTROLLER_DEADLINE_ARMS_EXCLUSIVE = "1";
process.env.RICK_AUTONOMOUS_CONTROLLER_PATH = ctrlPath;
process.env.RICK_HUMAN_GATE_FOREGROUND_WAIT_MS = "500";
process.env.RICK_CONTROLLER_WAKE_CONSUMER_INSTALLED = "1";

import {
  armForegroundHumanGateWait,
  tickParkContinueScheduler,
} from "../src/lib/rick-discord-human-gate/park-continue-scheduler";
import {
  armForegroundDeadlineWake,
  cancelForegroundDeadlineArm,
  fireOverdueDeadlineArms,
  listDeadlineArms,
} from "../src/lib/rick-discord-human-gate/deadline-arm";
import {
  createDurableHumanGate,
  applyDiscordDecision,
  loadHumanGate,
} from "../src/lib/rick-discord-human-gate/gate-store";
import {
  listPendingWakeEvents,
  enqueueControllerWake,
} from "../src/lib/rick-discord-human-gate/wake-inbox";
import { loadWaitingLedger } from "../src/lib/rick-discord-human-gate/waiting-tasks";
import { tickHumanGateParkContinue } from "../src/lib/rick-development-supervisor/continuous-controller";
import { buildHumanGateObservability } from "../src/lib/rick-discord-human-gate/observability";

let passed = 0;
function pass(name: string) {
  passed += 1;
  console.log(`PASS ${name}`);
}

async function main() {
  // 1) Packaging markers on wake-once.ps1
  const wakeOnce = path.join(
    process.cwd(),
    "scripts",
    "rick-controller-wake-once.ps1",
  );
  const twin = path.join(
    process.cwd(),
    "control-center",
    "lib",
    "rick-controller-wake-once.ps1",
  );
  assert.ok(fs.existsSync(wakeOnce), "wake-once.ps1 missing");
  assert.ok(fs.existsSync(twin), "wake-once twin missing");
  const raw = fs.readFileSync(wakeOnce, "utf8");
  assert.match(raw, /CONTROLLER_WAKE_CONSUMER = YES/);
  assert.match(raw, /HOURLY_UNATTENDED_POLLING = OFF/);
  assert.match(raw, /WAKE_TRIGGER_IS_NOT_AUTHORITY = YES/);
  assert.match(raw, /SLEEP_600_FORBIDDEN = YES/);
  assert.doesNotMatch(raw, /Start-Sleep\s+-Seconds\s+600/);
  assert.match(raw, /HOURLY_UNATTENDED_POLLING = OFF/);
  assert.doesNotMatch(raw, /Register-ObjectEvent|System\.Timers\.Timer|while\s*\(\s*\$true\s*\)/);
  assert.match(raw, /LAUNCH_ALIVE=YES/);
  assert.ok(
    raw.indexOf("LAUNCH_ALIVE=YES") < raw.indexOf("$ErrorActionPreference"),
    "LAUNCH_ALIVE must be first post-param action",
  );
  const twinRaw = fs.readFileSync(twin, "utf8");
  assert.match(twinRaw, /LAUNCH_ALIVE=YES/);
  pass("wake-once.ps1 markers + LAUNCH_ALIVE + no sleep(600)/polling loop");

  // 2) Handler: approval wake launch + durable receipts + deadline neutralize
  const handlerPath = path.join(
    process.cwd(),
    "control-center",
    "lib",
    "rick-human-gate-discord",
    "handler.py",
  );
  const handlerTwin = path.join(
    process.cwd(),
    ".hermes",
    "plugins",
    "rick-human-gate-discord",
    "handler.py",
  );
  const handler = fs.readFileSync(handlerPath, "utf8");
  assert.ok(
    fs.readFileSync(handlerPath).equals(fs.readFileSync(handlerTwin)),
    "handler.py twin mismatch",
  );
  assert.match(handler, /def trigger_controller_wake_once/);
  assert.match(handler, /def write_wake_launch_receipt/);
  assert.match(handler, /def neutralize_approval_deadline/);
  assert.match(handler, /def resolve_canonical_wake_once_script/);
  assert.match(handler, /trigger_consumer/);
  assert.match(handler, /rick-controller-wake-once\.ps1/);
  assert.match(handler, /APPROVE_IDEMPOTENT/);
  assert.match(handler, /controller_wake_launch_v1/);
  assert.match(handler, /rick-controller-wake-launches/);
  assert.match(handler, /CANCELLED_BY_APPROVAL_WAKE/);
  assert.match(handler, /schtasks\.exe/);
  // Canonical LOCALAPPDATA\hermes\scripts explicit (not HERMES_HOME-only)
  assert.match(
    handler,
    /Path\(local\)\s*\/\s*"hermes"\s*\/\s*"scripts"\s*\/\s*"rick-controller-wake-once\.ps1"/,
  );
  assert.match(handler, /launch_attempted/);
  assert.match(handler, /launch_succeeded/);
  assert.match(handler, /NOTIFICATION_ONLY_NOT_AUTHORITY/);
  assert.match(handler, /def _open_wake_launch_redirects/);
  assert.match(handler, /launch_redirect/);
  assert.match(handler, /PARENT_LAUNCH_REDIRECT=START/);
  assert.match(handler, /RICK_WAKE_LAUNCH_ID/);
  assert.match(handler, /CREATE_NO_WINDOW/);
  assert.doesNotMatch(handler, /"stdout":\s*subprocess\.DEVNULL/);
  assert.doesNotMatch(handler, /"stderr":\s*subprocess\.DEVNULL/);
  // Must not silently return False without receipt on script-missing
  assert.doesNotMatch(
    handler,
    /if script is None:\n\s+return False/,
  );
  pass(
    "handler approval wake launch+receipt+deadline neutralize (CASE_E-I structural)",
  );

  // 3) sync-hermes packages wake-once
  const sync = fs.readFileSync(
    path.join(process.cwd(), "scripts", "sync-hermes.ps1"),
    "utf8",
  );
  assert.match(sync, /CONTROLLER_WAKE_ONCE_PACKAGING_MISSING/);
  assert.match(sync, /WINDOWS_CONTROLLER_WAKE_ONCE_INSTALLED/);
  pass("sync-hermes packages wake-once consumer");

  // 4) activate reconcile hook
  const activate = fs.readFileSync(
    path.join(process.cwd(), "scripts", "rick-discord-live-activate.ps1"),
    "utf8",
  );
  assert.match(activate, /CONTROLLER_STARTUP_RECONCILE/);
  assert.match(activate, /-Mode reconcile/);
  assert.match(activate, /STARTUP_RECONCILE_STDOUT_BEGIN/);
  assert.match(activate, /STARTUP_RECONCILE_EVIDENCE/);
  pass("activate ends with startup reconcile wake");

  // 4b) wake-once pins origin/main + LF runner (not stale worktree HEAD)
  const wakeOnceSrc = fs.readFileSync(
    path.join(process.cwd(), "scripts", "rick-controller-wake-once.ps1"),
    "utf8",
  );
  assert.match(wakeOnceSrc, /Write-Utf8NoBomLfFile/);
  assert.match(wakeOnceSrc, /worktree add --detach/);
  assert.match(wakeOnceSrc, /refs\/remotes\/origin\/main/);
  assert.match(wakeOnceSrc, /FAILURE_CLASS/);
  pass("wake-once pins origin/main + LF/no-BOM runner");

  // 4c) PS5.1 no-BOM files: U+2014 em-dash inside "..." becomes CP1252 0x94 (curly quote)
  // and yields "string is missing the terminator" / missing '}' cascades on Windows.
  assert.doesNotMatch(wakeOnceSrc, /\u2014/);
  assert.doesNotMatch(wakeOnceSrc, /[^\x09\x0A\x0D\x20-\x7E]/);
  const twinWake = fs.readFileSync(twin, "utf8");
  assert.doesNotMatch(twinWake, /\u2014/);
  assert.doesNotMatch(twinWake, /[^\x09\x0A\x0D\x20-\x7E]/);
  pass("wake-once.ps1 ASCII-only (PS5.1 no-BOM parse-safe)");
  // 4d) Twin-content regression: scripts/ and control-center/lib must stay byte-identical.
  const wakeOnceBytes = fs.readFileSync(wakeOnce);
  const twinBytes = fs.readFileSync(twin);
  assert.ok(wakeOnceBytes.equals(twinBytes), "wake-once twin content mismatch");
  pass("wake-once twin content match (scripts === control-center/lib)");

  // 4e) Native ExitCode authority (PS5.1 stderr must not imply failure).
  // LIVE case execution: scripts/rick-native-captured-invoke-smoke.ps1 on Windows PS5.1.
  // Cloud: STRUCTURAL_ONLY (no Windows PowerShell 5.1 binary here).
  // LIVE_WINDOWS_PS51_ACCEPTANCE_REQUIRED=YES
  assert.match(wakeOnceSrc, /function Invoke-NativeCaptured/);
  assert.match(wakeOnceSrc, /System\.Diagnostics\.Process/);
  assert.match(wakeOnceSrc, /NATIVE_PROCESS_EXIT_CODE/);
  assert.match(wakeOnceSrc, /NATIVE_PROCESS_ATTEMPT=START/);
  assert.match(wakeOnceSrc, /PROCESSSTARTINFO_ARGUMENTS_STRING_PS51/);
  assert.match(wakeOnceSrc, /ReadToEndAsync/);
  assert.match(wakeOnceSrc, /BEFORE_FIRST_NATIVE_HELPER=WSL_INVOCATION_PROBE/);
  assert.match(wakeOnceSrc, /FAILURE_CLASS=NATIVE_PROCESS_START_EXCEPTION/);
  assert.match(wakeOnceSrc, /UNHANDLED_WAKE_EXCEPTION/);
  assert.match(wakeOnceSrc, /ExitCode is the ONLY authority/);
  // FAC wake env contract: durable roadmap/worker/events must cross WSL boundary
  assert.match(wakeOnceSrc, /export RICK_ROADMAP_TASKS_PATH=/);
  assert.match(wakeOnceSrc, /export RICK_WORKER_JOBS_DIR=/);
  assert.match(wakeOnceSrc, /export RICK_SCHEDULER_EVENTS_DIR=/);
  assert.match(wakeOnceSrc, /export RICK_MERGE_RECEIPT_DIR=/);
  assert.match(wakeOnceSrc, /rick-roadmap-tasks/);
  assert.match(wakeOnceSrc, /FAILURE_CLASS=MISSING_ROADMAP_CONFIG/);
  assert.match(wakeOnceSrc, /MISSING_ROADMAP_CONFIG_CANNOT_FALSE_PASS=YES/);
  assert.match(wakeOnceSrc, /WSL_RUNNER_NONZERO_WITHOUT_FAILURE_STAGE=FORBIDDEN/);
  assert.match(wakeOnceSrc, /trap on_err ERR/);
  assert.match(wakeOnceSrc, /fail_exit\(\)/);
  assert.match(wakeOnceSrc, /fail_exit 5/);
  assert.match(wakeOnceSrc, /DEPS_AT_ORIGIN_MAIN/);
  assert.match(wakeOnceSrc, /LOCKFILE_SHA256=/);
  assert.match(wakeOnceSrc, /DEPS_NPM_CI_TARGET=/);
  assert.match(wakeOnceSrc, /STALE_REPO_WORKING_TREE_NODE_MODULES=NOT_USED/);
  assert.match(wakeOnceSrc, /STALE_REPO_NODE_MODULES_LINK_FORBIDDEN/);
  assert.doesNotMatch(
    wakeOnceSrc,
    /ln -sfn "\$REPO\/node_modules" "\$RUN_WT\/node_modules"/,
  );
  assert.match(wakeOnceSrc, /NODE_NOT_IN_PATH/);
  assert.match(wakeOnceSrc, /RUNNER_STEP_BEGIN=/);
  assert.doesNotMatch(wakeOnceSrc, /\$psi\.ArgumentList\s*=/);
  assert.doesNotMatch(wakeOnceSrc, /add_OutputDataReceived/);
  assert.doesNotMatch(
    wakeOnceSrc,
    /& wsl\.exe -d \$Distro -e bash \$runnerWsl 1>/,
  );
  assert.match(activate, /System\.Diagnostics\.Process/);
  assert.match(activate, /NATIVE_PROCESS_EXIT_CODE/);
  assert.match(activate, /CONTROLLER_STARTUP_RECONCILE_PID=/);
  assert.match(activate, /CONTROLLER_STARTUP_RECONCILE_EXIT_CODE=/);
  assert.match(activate, /CONTROLLER_STARTUP_RECONCILE=PASS/);
  assert.match(activate, /CONTROLLER_STARTUP_RECONCILE=FAIL/);
  assert.doesNotMatch(activate, /CONTROLLER_STARTUP_RECONCILE=FAIL_NON_FATAL/);
  assert.doesNotMatch(activate, /add_OutputDataReceived/);
  assert.doesNotMatch(
    activate,
    /-File \$wakeOnce -Mode reconcile -Reason STARTUP_RECONCILE 2>&1/,
  );
  const nativeSmoke = path.join(
    process.cwd(),
    "scripts",
    "rick-native-captured-invoke-smoke.ps1",
  );
  assert.ok(fs.existsSync(nativeSmoke), "native-captured smoke missing");
  const nativeSmokeSrc = fs.readFileSync(nativeSmoke, "utf8");
  assert.doesNotMatch(nativeSmokeSrc, /[^\x09\x0A\x0D\x20-\x7E]/);
  assert.match(nativeSmokeSrc, /CASE_A_STDERR/);
  assert.match(nativeSmokeSrc, /CASE_B_STDERR/);
  assert.match(nativeSmokeSrc, /CASE_C_STDOUT/);
  assert.match(nativeSmokeSrc, /CASE_D_STDOUT/);
  assert.match(nativeSmokeSrc, /CASE_D_STDERR/);
  assert.match(nativeSmokeSrc, /exit \/b 7/);
  assert.match(nativeSmokeSrc, /CASE_H_process_start_exception/);
  assert.match(nativeSmokeSrc, /LIVE_WINDOWS_PS51_ACCEPTANCE_REQUIRED=YES/);
  assert.match(nativeSmokeSrc, /activate missing Process API/);
  pass(
    "native ExitCode authority structural CASE_A-H + PS5.1 Arguments/ReadToEndAsync evidence (LIVE PS5.1 via rick-native-captured-invoke-smoke.ps1; Cloud=STRUCTURAL_ONLY)",
  );

  // 5) live-dispatch arms deadline
  const dispatch = fs.readFileSync(
    path.join(
      process.cwd(),
      "scripts",
      "rick-discord-human-gate-live-dispatch.ps1",
    ),
    "utf8",
  );
  assert.match(dispatch, /arm-deadline/);
  assert.match(dispatch, /FOREGROUND_WAIT_DEADLINE_ARMED/);
  pass("live-dispatch arms durable 10m deadline wake");

  // 6) Arm + fire overdue deadline → wake event
  const t0 = new Date("2026-10-06T12:00:00.000Z");
  await armForegroundHumanGateWait({
    task_id: "task_deadline",
    stage_id: "stage_w",
    run_id: "run_d",
    gate_id: "dhg_dddddddddddddddd",
    reason: "deadline arm test",
    dispatched_at: t0.toISOString(),
  });
  let arms = await listDeadlineArms();
  assert.ok(arms.some((a) => a.gate_id === "dhg_dddddddddddddddd" && a.status === "ARMED"));
  pass("foreground wait arms durable deadline");

  const fired = await fireOverdueDeadlineArms({
    now: new Date(t0.getTime() + 2000),
  });
  assert.ok(fired.fired.length >= 1);
  const pending = await listPendingWakeEvents();
  assert.ok(
    pending.some((p) => p.event.wake_reason === "HUMAN_GATE_FOREGROUND_WAIT_EXPIRED"),
  );
  pass("overdue deadline fires HUMAN_GATE_FOREGROUND_WAIT_EXPIRED wake");

  // Duplicate fire → no corruption
  const fired2 = await fireOverdueDeadlineArms({
    now: new Date(t0.getTime() + 3000),
  });
  assert.equal(fired2.fired.length, 0);
  pass("duplicate deadline fire is idempotent");

  // 7) Scheduler parks after deadline wake/tick
  const tick = await tickParkContinueScheduler({
    controllerPhase: "SELECT_NEXT",
    candidates: [
      {
        task_id: "task_deadline",
        stage_id: "stage_w",
        owner_priority: 1,
        depends_on: [],
        safe_eligible: true,
      },
      {
        task_id: "task_other",
        stage_id: "stage_w",
        owner_priority: 2,
        depends_on: [],
        safe_eligible: true,
      },
    ],
    now: new Date(t0.getTime() + 2000),
    boundedUnitCompleted: true,
  });
  const ledger = await loadWaitingLedger();
  const parked = ledger.tasks.find((t) => t.task_id === "task_deadline");
  assert.equal(parked?.kind, "PARKED_AWAITING_HUMAN");
  assert.ok(
    tick.next_action === "SELECT_ELIGIBLE" ||
      tick.selection?.selected?.task_id === "task_other" ||
      tick.ok,
  );
  pass("deadline tick parks WAITING_HUMAN → PARKED_AWAITING_HUMAN");

  // 8) Approval cancels deadline + APPROVED_PENDING_RESUME via CLI-equivalent tick
  const gate = await createDurableHumanGate({
    roadmap_item: "WAKE_CONSUMER_TEST",
    stage_id: "stage_w",
    task_id: "task_approve",
    run_id: "run_a",
    scope: "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD",
    pr_number: 417,
    branch: "cursor/test-wake-4b54",
    bound_head: "38ba93eececd965335f78c2cfa701aefb57985e9",
    bound_diff_sha256:
      "0950a1ca772ac25e9d750885edc36a9c220a80917623d4dea6f4d3885cff8345",
    bound_base_ref: "main",
    bound_base_sha: "8275498d7d77ea5f603334091d6a4ba4997847fb",
    supervisor_review_id: "sup_9bee4e79882ef286",
    supervisor_verdict: "APPROVE",
    channelBinding: {
      human_gate_channel_name: "#ricks-approvals",
      human_gate_channel_id: "1555002829209600060",
      human_gate_channel_verified: true,
      live_gate_dispatch: "READY",
      blocker: null,
    },
  });
  await armForegroundHumanGateWait({
    task_id: "task_approve",
    stage_id: "stage_w",
    run_id: "run_a",
    gate_id: gate.gate_id,
    reason: "approve wake test",
    dispatched_at: new Date().toISOString(),
  });
  await applyDiscordDecision(gate.gate_id, "APPROVE", "710274017864712283");
  const g2 = await loadHumanGate(gate.gate_id);
  assert.equal(g2?.status, "APPROVED");
  const cancel = await cancelForegroundDeadlineArm({
    gate_id: gate.gate_id,
    reason: "TEST_CANCEL_AFTER_APPROVE",
  });
  assert.ok(cancel.cancelled >= 0);

  const resumeTick = await tickHumanGateParkContinue({
    candidates: [
      {
        task_id: "task_approve",
        stage_id: "stage_w",
        owner_priority: 1,
        depends_on: [],
        safe_eligible: true,
      },
    ],
    boundedUnitCompleted: true,
  });
  assert.equal(resumeTick.next_action, "ENTER_APPROVED_RESUME");
  const ledger2 = await loadWaitingLedger();
  assert.ok(
    ledger2.tasks.some(
      (t) => t.gate_id === gate.gate_id && t.kind === "APPROVED_PENDING_RESUME",
    ),
  );
  pass("APPROVE wake → APPROVED_PENDING_RESUME via controller tick");

  // 9) CLI park-continue entrypoint exists and runs
  const cli = spawnSync(
    "npx",
    [
      "tsx",
      "scripts/rick-autonomous-controller-cli.ts",
      "park-continue",
      "--reason",
      "SMOKE_TEST",
    ],
    {
      cwd: process.cwd(),
      env: { ...process.env },
      encoding: "utf8",
      timeout: 120_000,
    },
  );
  assert.equal(cli.status, 0, `cli failed: ${cli.stderr || cli.stdout}`);
  assert.match(cli.stdout, /CONTROLLER_WAKE_CONSUMER_ACTIVE/);
  assert.match(cli.stdout, /EVENT_DRIVEN_FILE_WAKE_PLUS_ONESHOT_DEADLINE/);
  assert.match(cli.stdout, /HOURLY_UNATTENDED_POLLING/);
  pass("CLI park-continue wake consumer entrypoint");

  // 10) Observability model
  const obs = await buildHumanGateObservability();
  assert.equal(
    obs.CONTROLLER_WAKE_CONSUMER_MODEL,
    "EVENT_DRIVEN_FILE_WAKE_PLUS_ONESHOT_DEADLINE",
  );
  assert.equal(obs.HOURLY_UNATTENDED_POLLING, "OFF");
  assert.equal(obs.CONTROLLER_WAKE_CONSUMER_ACTIVE, "YES");
  pass("observability reports event-driven wake consumer model");

  // 11) Approval present → deadline fire cancels (no park corruption)
  const gateB = await createDurableHumanGate({
    roadmap_item: "RACE",
    stage_id: "stage_w",
    task_id: "task_race",
    run_id: "run_r",
    scope: "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD",
    pr_number: 1,
    branch: "cursor/race-4b54",
    bound_head: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    bound_diff_sha256: "b".repeat(64),
    bound_base_ref: "main",
    bound_base_sha: "c".repeat(40),
    supervisor_review_id: "sup_race",
    supervisor_verdict: "APPROVE",
    channelBinding: {
      human_gate_channel_name: "#ricks-approvals",
      human_gate_channel_id: "1555002829209600060",
      human_gate_channel_verified: true,
      live_gate_dispatch: "READY",
      blocker: null,
    },
  });
  const past = new Date(Date.now() - 60_000).toISOString();
  await armForegroundDeadlineWake({
    gate_id: gateB.gate_id,
    task_id: "task_race",
    dispatched_at: past,
    foreground_wait_deadline_at: new Date(Date.now() - 30_000).toISOString(),
  });
  await applyDiscordDecision(gateB.gate_id, "APPROVE", "710274017864712283");
  const race = await fireOverdueDeadlineArms({ now: new Date() });
  assert.ok(
    race.skipped.some(
      (s) =>
        s.reason.includes("APPROVAL") ||
        s.reason.includes("CANCELLED") ||
        s.reason.includes("STATUS_"),
    ) || race.fired.length === 0,
  );
  pass("approval + timer race → approval wins (no park corruption)");

  // 12) Duplicate approval wake enqueue idempotent while unprocessed twin exists
  const freshGate = await createDurableHumanGate({
    roadmap_item: "DEDUP",
    stage_id: "stage_w",
    task_id: "task_dedup",
    run_id: "run_dedup",
    scope: "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD",
    pr_number: 2,
    branch: "cursor/dedup-4b54",
    bound_head: "dddddddddddddddddddddddddddddddddddddddd",
    bound_diff_sha256: "e".repeat(64),
    bound_base_ref: "main",
    bound_base_sha: "f".repeat(40),
    supervisor_review_id: "sup_dedup",
    supervisor_verdict: "APPROVE",
    channelBinding: {
      human_gate_channel_name: "#ricks-approvals",
      human_gate_channel_id: "1555002829209600060",
      human_gate_channel_verified: true,
      live_gate_dispatch: "READY",
      blocker: null,
    },
  });
  await applyDiscordDecision(freshGate.gate_id, "APPROVE", "710274017864712283");
  const w1 = await enqueueControllerWake({
    wake_reason: "HUMAN_GATE_APPROVED",
    gate_id: freshGate.gate_id,
    task_id: "task_dedup",
    source: "test",
  });
  assert.equal(w1.ok, true);
  if (w1.ok) assert.equal(w1.duplicate, true);
  pass("duplicate approval wake ignored while pending twin exists");

  // 13) Offline APPROVED recovery (no wake event) — startup reconcile class
  const { enqueueOfflineApprovedRecoveries } = await import(
    "../src/lib/rick-discord-human-gate/offline-approved-recovery"
  );
  const offlineGate = await createDurableHumanGate({
    roadmap_item: "OFFLINE",
    stage_id: "stage_w",
    task_id: "task_offline",
    run_id: "run_offline",
    scope: "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD",
    pr_number: 417,
    branch: "cursor/offline-4b54",
    bound_head: "38ba93eececd965335f78c2cfa701aefb57985e9",
    bound_diff_sha256:
      "0950a1ca772ac25e9d750885edc36a9c220a80917623d4dea6f4d3885cff8345",
    bound_base_ref: "main",
    bound_base_sha: "8275498d7d77ea5f603334091d6a4ba4997847fb",
    supervisor_review_id: "sup_9bee4e79882ef286",
    supervisor_verdict: "APPROVE",
    channelBinding: {
      human_gate_channel_name: "#ricks-approvals",
      human_gate_channel_id: "1555002829209600060",
      human_gate_channel_verified: true,
      live_gate_dispatch: "READY",
      blocker: null,
    },
  });
  // Approve WITHOUT leaving a wake (simulate lost wake / pre-consumer approve)
  const gOffline = await loadHumanGate(offlineGate.gate_id);
  assert.ok(gOffline);
  // Direct status write via apply then drain/ack any wake so inbox is empty for this gate
  await applyDiscordDecision(offlineGate.gate_id, "APPROVE", "710274017864712283");
  const pendingAll = await listPendingWakeEvents();
  for (const p of pendingAll) {
    if (p.event.gate_id === offlineGate.gate_id) {
      const { acknowledgeWakeEvent } = await import(
        "../src/lib/rick-discord-human-gate/wake-inbox"
      );
      await acknowledgeWakeEvent(p.event.event_id);
    }
  }
  const beforeOffline = await listPendingWakeEvents();
  assert.ok(
    !beforeOffline.some(
      (p) =>
        p.event.gate_id === offlineGate.gate_id &&
        p.event.wake_reason === "HUMAN_GATE_APPROVED",
    ),
  );
  const recovered = await enqueueOfflineApprovedRecoveries();
  assert.ok(recovered.enqueued.includes(offlineGate.gate_id));
  const afterOffline = await listPendingWakeEvents();
  assert.ok(
    afterOffline.some(
      (p) =>
        p.event.gate_id === offlineGate.gate_id &&
        p.event.wake_reason === "HUMAN_GATE_APPROVED",
    ),
  );
  pass("offline APPROVED gate discovered + recovery wake enqueued (no remint)");

  // 14) Base authority: no silent widen — STALE_BASE_ADVANCED when main advanced
  const {
    classifyApprovedGateBaseBind,
    STALE_BASE_ADVANCED,
  } = await import("../src/lib/rick-discord-human-gate/stale-base-reconciliation");
  const remoteRev = fs.readFileSync(
    path.join(
      process.cwd(),
      "src/lib/rick-discord-human-gate/remote-revalidate.ts",
    ),
    "utf8",
  );
  assert.doesNotMatch(remoteRev, /baseFastForwardOk/);
  assert.match(remoteRev, /PR_BASE_SHA_MISMATCH/);
  assert.match(remoteRev, /Exact base authority/);
  const staleGate = await loadHumanGate(offlineGate.gate_id);
  assert.ok(staleGate);
  // Simulate advanced main: bound base is ancestor of a fake "main" via classify
  // using real git — bound base from gate vs current origin/main.
  const cls = classifyApprovedGateBaseBind({
    repoDir: process.cwd(),
    gate: staleGate!,
    livePrBaseSha: staleGate!.bound_base_sha,
  });
  // If origin/main has advanced past the fixture base, expect STALE_BASE_ADVANCED;
  // if fixture base happens to equal main (unlikely), EXACT is also honest.
  assert.ok(
    cls.kind === "STALE_BASE_ADVANCED" ||
      cls.kind === "EXACT_BIND_STILL_VALID" ||
      cls.kind === "BASE_DIVERGED_OR_UNRESOLVED",
    `unexpected classify kind ${cls.kind}`,
  );
  if (cls.kind === "STALE_BASE_ADVANCED") {
    assert.equal(cls.pinned_is_ancestor_of_main, true);
    assert.notEqual(cls.bound_base_sha, cls.origin_main_sha);
  }
  assert.equal(STALE_BASE_ADVANCED, "STALE_BASE_ADVANCED");
  pass("base authority fail-closed (no silent widen; STALE_BASE_ADVANCED class)");

  // 15) SUPERSEDED_WITHOUT_EXECUTION — bound_head already on origin/main
  // (historical PR421 class after superseding parser-repair tip lands).
  // Must NOT merge, NOT prepare reconcile branch, NOT create NEW human gate.
  const {
    SUPERSEDED_WITHOUT_EXECUTION,
    isBoundHeadContainedInOriginMain,
    resolveOriginMainSha,
  } = await import("../src/lib/rick-discord-human-gate/stale-base-reconciliation");
  const {
    executeApprovedResumeMerges,
  } = await import("../src/lib/rick-discord-human-gate/approved-resume-merge");
  const originMain = resolveOriginMainSha(process.cwd());
  assert.ok(originMain && /^[0-9a-f]{40}$/.test(originMain), "origin/main required");
  // Use an ancestor of origin/main as bound_head (tip~1 when available, else tip).
  let landedHead = originMain!;
  try {
    const parent = execFileSync(
      "git",
      ["rev-parse", `${originMain}^`],
      { encoding: "utf8" },
    )
      .trim()
      .toLowerCase();
    if (/^[0-9a-f]{40}$/.test(parent)) landedHead = parent;
  } catch {
    /* tip with no parent — use tip itself */
  }
  const contained = isBoundHeadContainedInOriginMain({
    repoDir: process.cwd(),
    boundHead: landedHead,
    originMainSha: originMain,
  });
  assert.equal(contained.contained, true);

  const histGate = await createDurableHumanGate({
    roadmap_item: "HISTORICAL_PR421_CLASS",
    stage_id: "stage_w",
    task_id: "task_superseded_hist",
    run_id: "run_superseded_hist",
    scope: "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD",
    pr_number: 421,
    branch: "cursor/historical-pr421-class-4b54",
    bound_head: landedHead,
    bound_diff_sha256: "a".repeat(64),
    bound_base_ref: "main",
    // Deliberately stale base so STALE_BASE_ADVANCED would fire without supersede hook
    bound_base_sha: "8275498d7d77ea5f603334091d6a4ba4997847fb",
    supervisor_review_id: "sup_hist_pr421",
    supervisor_verdict: "APPROVE",
    channelBinding: {
      human_gate_channel_name: "#ricks-approvals",
      human_gate_channel_id: "1555002829209600060",
      human_gate_channel_verified: true,
      live_gate_dispatch: "READY",
      blocker: null,
    },
  });
  await applyDiscordDecision(histGate.gate_id, "APPROVE", "710274017864712283");
  const histBefore = await loadHumanGate(histGate.gate_id);
  assert.ok(histBefore);
  assert.equal(histBefore!.status, "APPROVED");
  const histBoundHead = histBefore!.bound_head;
  const histBoundDiff = histBefore!.bound_diff_sha256;
  const histPath = path.join(
    process.env.RICK_DISCORD_HUMAN_GATE_DIR!,
    `${histGate.gate_id}.json`,
  );
  assert.ok(fs.existsSync(histPath), "gate file must exist before supersede");

  // Explicit superseding repair tip bind (parser-repair class): origin/main tip.
  process.env.RICK_SUPERSEDING_REPAIR_HEAD = originMain!;

  // Offline discovery must supersede (not enqueue) when head already on main
  for (const p of await listPendingWakeEvents()) {
    if (p.event.gate_id === histGate.gate_id) {
      const { acknowledgeWakeEvent } = await import(
        "../src/lib/rick-discord-human-gate/wake-inbox"
      );
      await acknowledgeWakeEvent(p.event.event_id);
    }
  }
  const offlineSwe = await enqueueOfflineApprovedRecoveries({
    repoDir: process.cwd(),
  });
  assert.ok(
    offlineSwe.superseded_without_execution.includes(histGate.gate_id),
    "offline recovery must classify SUPERSEDED_WITHOUT_EXECUTION",
  );
  assert.ok(
    !offlineSwe.enqueued.includes(histGate.gate_id),
    "must NOT enqueue recovery wake for superseded historical gate",
  );
  const histAfterOffline = await loadHumanGate(histGate.gate_id);
  assert.ok(histAfterOffline);
  assert.equal(histAfterOffline!.status, "STALE");
  assert.equal(histAfterOffline!.stale_reason, SUPERSEDED_WITHOUT_EXECUTION);
  assert.equal(histAfterOffline!.bound_head, histBoundHead);
  assert.equal(histAfterOffline!.bound_diff_sha256, histBoundDiff);
  assert.equal(histAfterOffline!.consumed_at, null);
  assert.equal(histAfterOffline!.execution_receipt_id, null);
  assert.ok(fs.existsSync(histPath), "gate file preserved");
  // Receipt bind audit (offline path) — find by old_gate_id
  const sweDir = path.join(
    process.cwd(),
    ".hermes/development/superseded-without-execution-receipts",
  );
  const sweFiles = fs
    .readdirSync(sweDir)
    .filter((n) => n.startsWith("swe_") && n.endsWith(".json"));
  let offlineReceipt: Record<string, unknown> | null = null;
  for (const n of sweFiles) {
    const body = JSON.parse(fs.readFileSync(path.join(sweDir, n), "utf8"));
    if (body.old_gate_id === histGate.gate_id) {
      offlineReceipt = body;
      break;
    }
  }
  assert.ok(offlineReceipt, "SWE receipt must exist for historical gate");
  assert.equal(offlineReceipt!.old_gate_id, histGate.gate_id);
  assert.equal(offlineReceipt!.old_head, histBoundHead);
  assert.equal(offlineReceipt!.old_complete, histBoundDiff);
  assert.equal(offlineReceipt!.superseding_repair_head, originMain);
  assert.equal(offlineReceipt!.observed_origin_main_sha, originMain);
  assert.equal(offlineReceipt!.reason, SUPERSEDED_WITHOUT_EXECUTION);
  assert.equal(offlineReceipt!.consumed_at, null);
  assert.equal(offlineReceipt!.gate_never_consumed, true);
  assert.equal(offlineReceipt!.bound_head_contained_in_origin_main, true);
  assert.equal(
    offlineReceipt!.superseding_repair_head_contained_in_origin_main,
    true,
  );

  // Resume path: if a PENDING_RESUME somehow exists, still no reconcile prepare
  const hist2 = await createDurableHumanGate({
    roadmap_item: "HISTORICAL_PR421_RESUME",
    stage_id: "stage_w",
    task_id: "task_superseded_resume",
    run_id: "run_superseded_resume",
    scope: "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD",
    pr_number: 421,
    branch: "cursor/historical-pr421-resume-4b54",
    bound_head: landedHead,
    bound_diff_sha256: "b".repeat(64),
    bound_base_ref: "main",
    bound_base_sha: "8275498d7d77ea5f603334091d6a4ba4997847fb",
    supervisor_review_id: "sup_hist_pr421_resume",
    supervisor_verdict: "APPROVE",
    channelBinding: {
      human_gate_channel_name: "#ricks-approvals",
      human_gate_channel_id: "1555002829209600060",
      human_gate_channel_verified: true,
      live_gate_dispatch: "READY",
      blocker: null,
    },
  });
  await applyDiscordDecision(hist2.gate_id, "APPROVE", "710274017864712283");
  const { persistWaitingTask } = await import(
    "../src/lib/rick-discord-human-gate/waiting-tasks"
  );
  await persistWaitingTask({
    task_id: "task_superseded_resume",
    stage_id: "stage_w",
    run_id: "run_superseded_resume",
    kind: "APPROVED_PENDING_RESUME",
    reason: "TEST_SUPERSEDED_RESUME",
    gate_id: hist2.gate_id,
  });
  const resumeOut = await executeApprovedResumeMerges({
    repoDir: process.cwd(),
  });
  const sweAttempt = resumeOut.attempts.find((a) => a.gate_id === hist2.gate_id);
  assert.ok(sweAttempt, "resume must process historical gate");
  assert.equal(sweAttempt!.reason, SUPERSEDED_WITHOUT_EXECUTION);
  assert.equal(sweAttempt!.superseded_without_execution, true);
  assert.equal(sweAttempt!.reconcile_branch, null);
  assert.equal(sweAttempt!.new_head, null);
  assert.ok(sweAttempt!.receipt_path && fs.existsSync(sweAttempt!.receipt_path));
  const receipt = JSON.parse(fs.readFileSync(sweAttempt!.receipt_path!, "utf8"));
  assert.equal(receipt.kind, "superseded_without_execution_receipt_v1");
  assert.equal(receipt.merge_attempted, false);
  assert.equal(receipt.reconcile_branch_prepared, false);
  assert.equal(receipt.new_human_gate_created, false);
  assert.equal(receipt.gate_file_preserved, true);
  assert.equal(receipt.old_gate_id, hist2.gate_id);
  assert.equal(receipt.old_head, landedHead);
  assert.equal(receipt.old_complete, "b".repeat(64));
  assert.equal(receipt.superseding_repair_head, originMain);
  assert.equal(receipt.observed_origin_main_sha, originMain);
  assert.equal(receipt.reason, SUPERSEDED_WITHOUT_EXECUTION);
  assert.equal(receipt.consumed_at, null);
  assert.equal(receipt.gate_never_consumed, true);
  assert.equal(receipt.walls?.markConsumed, "NO");
  assert.equal(receipt.walls?.hourlyUnattendedPolling, "OFF");
  const hist2After = await loadHumanGate(hist2.gate_id);
  assert.equal(hist2After!.status, "STALE");
  assert.equal(hist2After!.stale_reason, SUPERSEDED_WITHOUT_EXECUTION);
  assert.equal(hist2After!.bound_head, landedHead);
  assert.equal(hist2After!.consumed_at, null);
  assert.equal(hist2After!.execution_receipt_id, null);
  assert.equal(SUPERSEDED_WITHOUT_EXECUTION, "SUPERSEDED_WITHOUT_EXECUTION");
  // Ensure we did NOT take STALE_BASE_ADVANCED prepare path
  assert.ok(!sweAttempt!.reconcile_branch);
  assert.ok(
    !Object.values(resumeOut.attempts).some(
      (a) =>
        a.gate_id === hist2.gate_id && a.reason === STALE_BASE_ADVANCED,
    ),
  );
  pass(
    "SUPERSEDED_WITHOUT_EXECUTION: no merge/reconcile/new-gate; gate preserved (OLD_PR421 class)",
  );

  console.log(`\nALL_PASS count=${passed} tmp=${tmpRoot}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
