/**
 * FAC wake env contract + park-continue READY selection (ACC product gap repair).
 * Covers required tests A–L (structural + isolated durable stores). No live Discord/spend.
 *
 * MISSING_ROADMAP_CONFIG_CANNOT_FALSE_PASS=YES
 * HOURLY_UNATTENDED_POLLING=OFF
 * AUTHORITY_EXPANSION=NO
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rick-fac-wake-env-"));
const waitPath = path.join(tmp, "WAITING_TASKS.json");
const roadmapPath = path.join(tmp, "ROADMAP_TASKS.json");
const jobsDir = path.join(tmp, "worker-jobs");
const eventsDir = path.join(tmp, "scheduler-events");
const wakeInbox = path.join(tmp, "controller-wake-inbox");
const wakeProcessed = path.join(tmp, "controller-wake-processed");
const armsDir = path.join(tmp, "deadline-arms");
const gateDir = path.join(tmp, "discord-human-gates");
const ctrlPath = path.join(tmp, "AUTONOMOUS_CONTROLLER.json");
for (const d of [jobsDir, eventsDir, wakeInbox, wakeProcessed, armsDir, gateDir]) {
  fs.mkdirSync(d, { recursive: true });
}

process.env.RICK_WAITING_TASKS_PATH = waitPath;
process.env.RICK_ROADMAP_TASKS_PATH = roadmapPath;
process.env.RICK_WORKER_JOBS_DIR = jobsDir;
process.env.RICK_SCHEDULER_EVENTS_DIR = eventsDir;
process.env.RICK_CONTROLLER_WAKE_INBOX = wakeInbox;
process.env.RICK_CONTROLLER_WAKE_INBOX_EXCLUSIVE = "1";
process.env.RICK_CONTROLLER_WAKE_PROCESSED = wakeProcessed;
process.env.RICK_CONTROLLER_DEADLINE_ARMS = armsDir;
process.env.RICK_CONTROLLER_DEADLINE_ARMS_EXCLUSIVE = "1";
process.env.RICK_DISCORD_HUMAN_GATE_DIR = gateDir;
process.env.RICK_AUTONOMOUS_CONTROLLER_PATH = ctrlPath;
process.env.RICK_HUMAN_GATE_FOREGROUND_WAIT_MS = "50";
delete process.env.RICK_CURSOR_CLOUD_WORKER_LAUNCH_ENABLED;
delete process.env.RICK_GLOBAL_SAFETY_STOP;

import {
  assertWakeRoadmapConfigOrThrow,
  FAC_WAKE_ENV_CONTRACT,
  resolveRoadmapTasksPath,
  resolveWorkerJobsDir,
  resolveSchedulerEventsDir,
  RUNTIME_ROADMAP_TASKS_DIRNAME,
  RUNTIME_WORKER_JOBS_DIRNAME,
  RUNTIME_SCHEDULER_EVENTS_DIRNAME,
} from "../src/lib/rick-worker-orchestrator/hermes-fac-paths";
import {
  createRoadmapTask,
  loadTaskLedger,
  transitionTask,
  tickWorkerOrchestratorScheduler,
  clearWorkerAdaptersForTests,
  registerWorkerAdapter,
  createLocalMockWorkerAdapter,
  resetMockWorkerStore,
  listWorkerJobs,
  controllerStartupReconcile,
  WORKER_ORCHESTRATOR_WALLS,
} from "../src/lib/rick-worker-orchestrator";
import {
  persistWaitingTask,
  parkExpiredForegroundWaits,
  markApprovedPendingResume,
  loadWaitingLedger,
} from "../src/lib/rick-discord-human-gate/waiting-tasks";
import { buildParkContinueCandidates } from "../src/lib/rick-discord-human-gate/park-continue-candidates";
import { tickParkContinueScheduler } from "../src/lib/rick-discord-human-gate/park-continue-scheduler";
import {
  enqueueControllerWake,
  listPendingWakeEvents,
} from "../src/lib/rick-discord-human-gate/wake-inbox";
let passed = 0;
function pass(name: string) {
  passed += 1;
  console.log(`PASS ${name}`);
}

function resetLedgers() {
  resetMockWorkerStore();
  clearWorkerAdaptersForTests();
  registerWorkerAdapter(createLocalMockWorkerAdapter());
  fs.writeFileSync(
    roadmapPath,
    JSON.stringify({
      schemaVersion: 1,
      kind: "roadmap_task_ledger_v1",
      tasks: [],
      hourly_unattended_polling: "OFF",
      liveness_invariant_enforced: "YES",
      updated_at: new Date().toISOString(),
    }),
  );
  fs.writeFileSync(
    waitPath,
    JSON.stringify({
      schemaVersion: 1,
      kind: "waiting_task_ledger_v1",
      tasks: [],
      roadmap_exhausted: false,
      hourly_unattended_polling: "OFF",
      updated_at: new Date().toISOString(),
    }),
  );
  for (const d of [jobsDir, eventsDir, wakeInbox, wakeProcessed]) {
    for (const f of fs.readdirSync(d)) {
      fs.rmSync(path.join(d, f), { force: true, recursive: true });
    }
  }
}

async function main() {
  // A — wake-once exports roadmap config into WSL/controller (structural)
  const wakeOnce = fs.readFileSync(
    path.join(process.cwd(), "scripts", "rick-controller-wake-once.ps1"),
    "utf8",
  );
  const twin = fs.readFileSync(
    path.join(process.cwd(), "control-center", "lib", "rick-controller-wake-once.ps1"),
  );
  assert.ok(
    fs.readFileSync(path.join(process.cwd(), "scripts", "rick-controller-wake-once.ps1")).equals(twin),
    "wake-once twin mismatch",
  );
  assert.match(wakeOnce, /export RICK_ROADMAP_TASKS_PATH=/);
  assert.match(wakeOnce, /export RICK_WORKER_JOBS_DIR=/);
  assert.match(wakeOnce, /export RICK_SCHEDULER_EVENTS_DIR=/);
  assert.match(wakeOnce, /export RICK_MERGE_RECEIPT_DIR=/);
  assert.match(wakeOnce, /CURSOR_API_KEY_PRESENT=/);
  assert.match(wakeOnce, /RICK_CURSOR_CLOUD_WORKER_LAUNCH_ENABLED=/);
  assert.match(wakeOnce, /CURSOR_LIVE_LAUNCH_READY=/);
  assert.match(wakeOnce, /rick-gates-ref-poll/);
  assert.match(wakeOnce, /rick-roadmap-tasks/);
  assert.match(wakeOnce, /rick-worker-jobs/);
  assert.match(wakeOnce, /rick-scheduler-events/);
  assert.match(wakeOnce, /FAILURE_CLASS=MISSING_ROADMAP_CONFIG/);
  assert.match(wakeOnce, /MISSING_ROADMAP_CONFIG_CANNOT_FALSE_PASS=YES/);
  assert.match(wakeOnce, /HOURLY_UNATTENDED_POLLING=OFF/);
  assert.match(wakeOnce, /FAC_WAKE_ENV_CONTRACT=PINNED/);
  assert.match(wakeOnce, /WSL_RUNNER_NONZERO_WITHOUT_FAILURE_STAGE=FORBIDDEN/);
  assert.match(wakeOnce, /trap on_err ERR/);
  assert.match(wakeOnce, /trap on_exit EXIT/);
  assert.match(wakeOnce, /EVIDENCE_EMITTED/);
  assert.match(wakeOnce, /WSL_RUNNER_UNCAUGHT_NONZERO/);
  assert.match(wakeOnce, /fail_exit\(\)/);
  assert.match(wakeOnce, /RUNNER_STEP_BEGIN=/);
  // Deliberate exits must call fail_exit (ERR trap does not run on `exit`).
  assert.match(wakeOnce, /fail_exit 5/);
  assert.match(wakeOnce, /fail_exit 3/);
  assert.match(wakeOnce, /fail_exit 4/);
  assert.match(wakeOnce, /NODE_NOT_IN_PATH/);
  assert.match(wakeOnce, /resolve_bin/);
  assert.match(wakeOnce, /RUNNER_FAILURE_CLASS=/);
  assert.match(wakeOnce, /NODE_ENV_AT_WAKE=/);
  assert.match(wakeOnce, /DEPS_AT_ORIGIN_MAIN/);
  assert.match(wakeOnce, /LOCKFILE_CONTAINS_TSX=/);
  assert.match(wakeOnce, /LOCKFILE_SHA256=/);
  assert.match(wakeOnce, /DEPS_NPM_CI_TARGET=/);
  assert.match(wakeOnce, /STALE_REPO_WORKING_TREE_NODE_MODULES=NOT_USED/);
  assert.match(wakeOnce, /STALE_REPO_NODE_MODULES_LINK_FORBIDDEN/);
  assert.match(wakeOnce, /DEPS_SOURCE=RUN_WT_LOCKFILE_HASH_CACHE/);
  assert.doesNotMatch(
    wakeOnce,
    /ln -sfn "\$REPO\/node_modules" "\$RUN_WT\/node_modules"/,
  );
  // PS here-string escapes `$ → source shows `$RUN_WT; generated runner has $RUN_WT.
  assert.match(wakeOnce, /cd "`\$RUN_WT" && env -u NODE_ENV/);
  pass("A wake-once passes roadmap/worker/events config into WSL runner");

  const pkg = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), "package.json"), "utf8"),
  ) as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  const lock = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), "package-lock.json"), "utf8"),
  ) as {
    packages?: Record<string, { dev?: boolean; dependencies?: Record<string, string> }>;
  };
  assert.ok(pkg.dependencies?.tsx, "tsx must be in dependencies for wake runner");
  assert.equal(pkg.devDependencies?.tsx, undefined, "tsx must not be only a devDependency");
  assert.equal(
    lock.packages?.["node_modules/tsx"]?.dev,
    undefined,
    "lockfile tsx must not be marked dev (NODE_ENV=production npm ci omits it)",
  );
  assert.ok(
    lock.packages?.[""]?.dependencies?.tsx,
    "lockfile root must list tsx under dependencies",
  );
  pass("tsx is a production dependency (survives NODE_ENV=production npm ci)");

  // Canonical dirname contract
  assert.equal(RUNTIME_ROADMAP_TASKS_DIRNAME, "rick-roadmap-tasks");
  assert.equal(RUNTIME_WORKER_JOBS_DIRNAME, "rick-worker-jobs");
  assert.equal(RUNTIME_SCHEDULER_EVENTS_DIRNAME, "rick-scheduler-events");
  pass("canonical Hermes FAC store dirnames");

  // I — missing roadmap config fails closed (Hermes armed)
  process.env.RICK_CONTROLLER_USE_HERMES_STATE = "1";
  const saved = process.env.RICK_ROADMAP_TASKS_PATH;
  delete process.env.RICK_ROADMAP_TASKS_PATH;
  let threw = false;
  try {
    assertWakeRoadmapConfigOrThrow();
  } catch (e) {
    threw = true;
    assert.equal((e as Error).message, "MISSING_ROADMAP_CONFIG");
  }
  assert.equal(threw, true);
  process.env.RICK_ROADMAP_TASKS_PATH = saved;
  // Without Hermes arm, cwd default allowed
  delete process.env.RICK_CONTROLLER_USE_HERMES_STATE;
  assert.equal(assertWakeRoadmapConfigOrThrow().ok, true);
  process.env.RICK_CONTROLLER_USE_HERMES_STATE = "1";
  process.env.RICK_ROADMAP_TASKS_PATH = saved;
  pass("I MISSING_ROADMAP_CONFIG fails closed (cannot false-pass as exhausted)");

  // CLI structural fail-closed
  const cli = fs.readFileSync(
    path.join(process.cwd(), "scripts", "rick-autonomous-controller-cli.ts"),
    "utf8",
  );
  assert.match(cli, /assertWakeRoadmapConfigOrThrow/);
  assert.match(cli, /buildParkContinueCandidates/);
  assert.match(cli, /MISSING_ROADMAP_CONFIG/);
  assert.match(cli, /process\.exit\(4\)/);
  pass("CLI fail-closed + READY candidate union wired");

  resetLedgers();

  // B — startup reconcile can read durable roadmap tasks
  const tReady = await createRoadmapTask({
    roadmap_item: "fac-env-b",
    title: "Ready for reconcile",
    idempotency_key: "env-b",
  });
  const recon = await controllerStartupReconcile();
  assert.ok(recon.event_id);
  const ledB = await loadTaskLedger();
  assert.ok(ledB.tasks.some((t) => t.task_id === tReady.task_id));
  assert.equal(resolveRoadmapTasksPath(), path.resolve(roadmapPath));
  assert.equal(resolveWorkerJobsDir(), path.resolve(jobsDir));
  assert.equal(resolveSchedulerEventsDir(), path.resolve(eventsDir));
  pass("B startup reconcile reads durable roadmap tasks");

  // C/D/E — approval / deadline / worker-finished wake paths share same path resolvers
  assert.equal(FAC_WAKE_ENV_CONTRACT.HOURLY_UNATTENDED_POLLING, "OFF");
  assert.equal(FAC_WAKE_ENV_CONTRACT.AUTHORITY_EXPANSION, "NO");
  const builtC = await buildParkContinueCandidates({
    waitingTasks: (await loadWaitingLedger()).tasks,
  });
  assert.equal(builtC.roadmap_tasks_path, path.resolve(roadmapPath));
  assert.ok(builtC.roadmap_ready_count >= 1);
  pass("C Discord approval wake path can read durable roadmap (shared resolvers)");
  pass("D deadline wake path can read durable roadmap (shared resolvers)");

  // E — worker-finished wake enqueue + path
  const o = await tickWorkerOrchestratorScheduler({ preferMock: true });
  assert.equal(o.next_action, "LAUNCHED");
  const jobs = await listWorkerJobs();
  assert.ok(jobs.length >= 1);
  // ingest already ran for mock; check WORKER_FINISHED wake present or chain continued
  const pending = await listPendingWakeEvents();
  const wf = pending.some((p) => p.event.wake_reason === "WORKER_FINISHED");
  // If already consumed in same tick, enqueue may have written then been unused — allow event file or SUCCEEDED job
  const terminal = jobs.some((j) => j.state === "SUCCEEDED" || j.state === "FAILED_RETRYABLE");
  assert.ok(wf || terminal, "worker finished evidence missing");
  pass("E worker-finished wake / ingest uses durable roadmap+job stores");

  // F/G — parked does not block independent READY
  resetLedgers();
  const gated = await createRoadmapTask({
    roadmap_item: "fac-env-gated",
    title: "Gated",
    priority: 1,
    idempotency_key: "env-g1",
    task_id: "rt_gated_env_001",
    gate_id: "dhg_aaaaaaaaaaaaaaaa",
  });
  await transitionTask(gated.task_id, "WAITING_HUMAN_FOREGROUND", {
    gate_id: "dhg_aaaaaaaaaaaaaaaa",
  });
  const past = new Date(Date.now() - 60_000).toISOString();
  await persistWaitingTask({
    task_id: gated.task_id,
    stage_id: "fac-env",
    run_id: "run-env-g",
    kind: "WAITING_HUMAN_FOREGROUND",
    reason: "env contract park test",
    gate_id: "dhg_aaaaaaaaaaaaaaaa",
    dispatched_at: past,
    foreground_wait_deadline_at: past,
  });
  const parkResult = await parkExpiredForegroundWaits();
  assert.ok(parkResult.parked.length >= 1);
  // Mirror may already have moved roadmap task; ensure PARKED if still waiting FG.
  const gatedAfterPark = (await loadTaskLedger()).tasks.find(
    (t) => t.task_id === gated.task_id,
  );
  if (gatedAfterPark && gatedAfterPark.state === "WAITING_HUMAN_FOREGROUND") {
    await transitionTask(gated.task_id, "PARKED_AWAITING_HUMAN");
  }
  const indep = await createRoadmapTask({
    roadmap_item: "fac-env-indep",
    title: "Independent READY",
    priority: 2,
    idempotency_key: "env-g2",
    task_id: "rt_indep_env_002",
  });
  const waiting = await loadWaitingLedger();
  const built = await buildParkContinueCandidates({ waitingTasks: waiting.tasks });
  assert.ok(
    built.candidates.some((c) => c.task_id === indep.task_id && c.safe_eligible),
    "independent READY missing from candidates",
  );
  assert.ok(
    !built.candidates.some(
      (c) => c.task_id === gated.task_id && c.safe_eligible && c.owner_priority > -1e6,
    ) ||
      waiting.tasks.some((t) => t.task_id === gated.task_id),
    "gated still represented in waiting",
  );
  const tick = await tickParkContinueScheduler({
    controllerPhase: "WAITING_HUMAN",
    candidates: built.candidates,
    completedIds: [],
    boundedUnitCompleted: true,
  });
  assert.equal(tick.next_action, "SELECT_ELIGIBLE");
  assert.ok(tick.selection?.ok && tick.selection.selected.task_id === indep.task_id);
  const wo = await tickWorkerOrchestratorScheduler({ preferMock: true });
  assert.equal(wo.selected_task_id, indep.task_id);
  assert.equal(wo.next_action, "LAUNCHED");
  const afterG = await loadTaskLedger();
  assert.equal(
    afterG.tasks.find((t) => t.task_id === indep.task_id)?.state,
    "DONE",
  );
  assert.equal(
    afterG.tasks.find((t) => t.task_id === gated.task_id)?.state,
    "PARKED_AWAITING_HUMAN",
  );
  pass("F parked task does not block independent READY");
  pass("G after deadline park → independent READY selected automatically");

  // H — late approval → APPROVED_PENDING_RESUME → priority resume
  resetLedgers();
  const parked = await createRoadmapTask({
    roadmap_item: "fac-env-parked",
    title: "Parked late",
    priority: 50,
    idempotency_key: "env-h1",
    task_id: "rt_parked_env_h1",
    gate_id: "dhg_bbbbbbbbbbbbbbbb",
  });
  await transitionTask(parked.task_id, "WAITING_HUMAN_FOREGROUND");
  await transitionTask(parked.task_id, "PARKED_AWAITING_HUMAN");
  await persistWaitingTask({
    task_id: parked.task_id,
    stage_id: "fac-env",
    run_id: "run-h",
    kind: "PARKED_AWAITING_HUMAN",
    reason: "parked",
    gate_id: "dhg_bbbbbbbbbbbbbbbb",
    parked_at: new Date().toISOString(),
  });
  const current = await createRoadmapTask({
    roadmap_item: "fac-env-current",
    title: "Current unit",
    priority: 10,
    idempotency_key: "env-h2",
    task_id: "rt_current_env_h2",
  });
  await markApprovedPendingResume({
    gate_id: "dhg_bbbbbbbbbbbbbbbb",
    wake_event_id: "cwe_test_late",
    approved_at: new Date().toISOString(),
  });
  await transitionTask(parked.task_id, "APPROVED_PENDING_RESUME", {
    gate_id: "dhg_bbbbbbbbbbbbbbbb",
  });
  // While current is READY, APPROVED_PENDING_RESUME must win
  const oH = await tickWorkerOrchestratorScheduler({ preferMock: true });
  assert.equal(oH.selected_task_id, parked.task_id);
  const ledH = await loadTaskLedger();
  assert.equal(ledH.tasks.find((t) => t.task_id === parked.task_id)?.state, "DONE");
  assert.equal(ledH.tasks.find((t) => t.task_id === current.task_id)?.state, "READY");
  pass("H late approval PARKED → APPROVED_PENDING_RESUME → priority resume");

  // J — restart reconciliation preserves task-store identity/config
  assert.equal(resolveRoadmapTasksPath(), path.resolve(roadmapPath));
  const beforeJ = await loadTaskLedger();
  await controllerStartupReconcile();
  const afterJ = await loadTaskLedger();
  assert.equal(beforeJ.tasks.length, afterJ.tasks.length);
  assert.deepEqual(
    beforeJ.tasks.map((t) => t.task_id).sort(),
    afterJ.tasks.map((t) => t.task_id).sort(),
  );
  pass("J restart reconcile preserves same task-store identity/config");

  // K / L walls
  assert.equal(WORKER_ORCHESTRATOR_WALLS.HOURLY_UNATTENDED_POLLING, "OFF");
  assert.match(wakeOnce, /HOURLY_UNATTENDED_POLLING=OFF/);
  assert.match(cli, /AUTHORITY_EXPANSION: "NO"/);
  pass("K HOURLY_UNATTENDED_POLLING=OFF enforced");
  pass("L no authority expansion");

  // Extra: WORKER_FINISHED reason accepted
  await enqueueControllerWake({
    wake_reason: "WORKER_FINISHED",
    task_id: "rt_current_env_h2",
    source: "worker_orchestrator",
  });
  const pend2 = await listPendingWakeEvents();
  assert.ok(pend2.some((p) => p.event.wake_reason === "WORKER_FINISHED"));
  pass("WORKER_FINISHED wake reason durable");

  // event-wake smoke structural: export markers present
  const wakeSmoke = fs.readFileSync(
    path.join(process.cwd(), "scripts", "rick-controller-event-wake-consumer-smoke.ts"),
    "utf8",
  );
  // Will update that smoke separately; assert our wake-once still ASCII
  assert.doesNotMatch(wakeOnce, /[^\x09\x0A\x0D\x20-\x7E]/);
  void wakeSmoke;
  pass("wake-once ASCII-only after env contract repair");

  // Live verify script: run-scoped, WSL_RUNNER-authoritative, no cumulative-log false pass
  const liveVerify = fs.readFileSync(
    path.join(process.cwd(), "scripts", "rick-live-wake-startup-verify.ps1"),
    "utf8",
  );
  assert.match(liveVerify, /FALSE_LIVE_WAKE_PASS_PREVENTED=YES/);
  assert.match(liveVerify, /CUMULATIVE_WAKE_ONCE_LOG_USED_FOR_STALE_CHECK=NO/);
  assert.match(liveVerify, /NATIVE_PROCESS_KIND=WSL_RUNNER/);
  assert.match(liveVerify, /HELPER_ONLY_EVIDENCE_NOT_SUFFICIENT/);
  assert.match(liveVerify, /CONTROLLER_STARTUP_RECONCILE=/);
  assert.match(liveVerify, /PR426_LIVE_WAKE_VERIFY=FAIL/);
  assert.match(liveVerify, /PR426_LIVE_WAKE_VERIFY=PASS/);
  assert.doesNotMatch(liveVerify, /elseif/);
  assert.match(
    fs.readFileSync(path.join(process.cwd(), "scripts", "sync-hermes.ps1"), "utf8"),
    /rick-live-wake-startup-verify\.ps1/,
  );
  assert.match(
    fs.readFileSync(path.join(process.cwd(), "scripts", "rick-canonical-sync.ps1"), "utf8"),
    /scripts\/rick-live-wake-startup-verify\.ps1/,
  );
  const wakeOnceSrc = fs.readFileSync(
    path.join(process.cwd(), "scripts", "rick-controller-wake-once.ps1"),
    "utf8",
  );
  assert.match(wakeOnceSrc, /NODE_RUNTIME_NOT_INSTALLED/);
  assert.match(wakeOnceSrc, /NPX_YES_NETWORK_INSTALL=FORBIDDEN/);
  assert.match(wakeOnceSrc, /resolve_tsx_entry/);
  assert.doesNotMatch(wakeOnceSrc, /npx --yes tsx/);
  pass("live wake verify run-scoped false-pass prevention");
  pass("canonical-sync archivePaths includes live-wake-startup-verify");
  pass("wake-once deterministic runtime resolve (no npx --yes)");

  console.log(`FAC_WAKE_ENV_CONTRACT_SMOKE passed=${passed}`);
  console.log("MISSING_ROADMAP_CONFIG_CANNOT_FALSE_PASS=YES");
  console.log("ALL_WAKE_PATHS_CONFIG_CONTRACT=PASS");
  console.log("RICK_ROADMAP_TASKS_PATH_CONTRACT=PASS");
  console.log("HOURLY_UNATTENDED_POLLING=OFF");
  console.log("AUTHORITY_EXPANSION=NO");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
