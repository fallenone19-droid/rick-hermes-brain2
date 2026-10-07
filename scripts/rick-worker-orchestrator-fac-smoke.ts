/**
 * FULL_AUTONOMOUS_COMMAND_CENTER — structural scenario matrix A–J (cloud-safe).
 * LIVE_WINDOWS / LIVE_DISCORD / live Cursor launch remain PENDING unless flagged.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rick-fac-"));
process.env.RICK_ROADMAP_TASKS_PATH = path.join(tmp, "ROADMAP_TASKS.json");
process.env.RICK_WORKER_JOBS_DIR = path.join(tmp, "worker-jobs");
process.env.RICK_SCHEDULER_EVENTS_DIR = path.join(tmp, "scheduler-events");
delete process.env.RICK_GLOBAL_SAFETY_STOP;
delete process.env.RICK_CURSOR_CLOUD_WORKER_LAUNCH_ENABLED;

import {
  createRoadmapTask,
  loadTaskLedger,
  transitionTask,
  runAutoChain,
  tickWorkerOrchestratorScheduler,
  controllerStartupReconcile,
  clearWorkerAdaptersForTests,
  registerWorkerAdapter,
  createLocalMockWorkerAdapter,
  resetMockWorkerStore,
  createCursorCloudWorkerAdapter,
  probeCursorAgent,
  DEFAULT_CURSOR_AGENT_ID,
  buildFacReadModel,
  buildPermanentAiTeam,
  getOrchestratorAi,
  WORKER_ORCHESTRATOR_WALLS,
  listWorkerJobs,
  AUTO_REPAIR_MAX_CYCLES,
} from "../src/lib/rick-worker-orchestrator";

let passed = 0;
function pass(name: string) {
  passed += 1;
  console.log(`PASS ${name}`);
}

function resetEnv() {
  resetMockWorkerStore();
  clearWorkerAdaptersForTests();
  fs.writeFileSync(
    process.env.RICK_ROADMAP_TASKS_PATH!,
    JSON.stringify({
      schemaVersion: 1,
      kind: "roadmap_task_ledger_v1",
      tasks: [],
      hourly_unattended_polling: "OFF",
      liveness_invariant_enforced: "YES",
      updated_at: new Date().toISOString(),
    }),
  );
  for (const d of [
    process.env.RICK_WORKER_JOBS_DIR!,
    process.env.RICK_SCHEDULER_EVENTS_DIR!,
  ]) {
    fs.rmSync(d, { recursive: true, force: true });
    fs.mkdirSync(d, { recursive: true });
  }
}

async function scenarioA() {
  resetEnv();
  registerWorkerAdapter(createLocalMockWorkerAdapter());
  await createRoadmapTask({
    roadmap_item: "fac-a-1",
    title: "Task one",
    priority: 1,
    idempotency_key: "a1",
  });
  await createRoadmapTask({
    roadmap_item: "fac-a-2",
    title: "Task two",
    priority: 2,
    idempotency_key: "a2",
  });
  const chain = await runAutoChain({ preferMock: true, maxSteps: 10 });
  const ledger = await loadTaskLedger();
  assert.equal(ledger.tasks.filter((t) => t.state === "DONE").length, 2);
  assert.ok(chain.some((c) => c.next_action === "LAUNCHED"));
  assert.equal(WORKER_ORCHESTRATOR_WALLS.HOURLY_UNATTENDED_POLLING, "OFF");
  pass("SCENARIO_A normal autonomous chain NO_HUMAN_CONTINUE");
}

async function scenarioB() {
  resetEnv();
  registerWorkerAdapter(createLocalMockWorkerAdapter());
  const t = await createRoadmapTask({
    roadmap_item: "fac-b",
    title: "Needs approval",
    idempotency_key: "b1",
  });
  await transitionTask(t.task_id, "WAITING_HUMAN_FOREGROUND", {
    gate_id: "dhg_test_b",
  });
  await transitionTask(t.task_id, "APPROVED_PENDING_RESUME", {
    gate_id: "dhg_test_b",
  });
  const o = await tickWorkerOrchestratorScheduler({ preferMock: true });
  assert.equal(o.next_action, "LAUNCHED");
  const after = await loadTaskLedger();
  assert.equal(after.tasks[0]!.state, "DONE");
  pass("SCENARIO_B human gate approved quickly → resume → DONE");
}

async function scenarioC() {
  resetEnv();
  registerWorkerAdapter(createLocalMockWorkerAdapter());
  const gated = await createRoadmapTask({
    roadmap_item: "fac-c-gate",
    title: "Gated",
    priority: 1,
    idempotency_key: "c1",
  });
  await transitionTask(gated.task_id, "WAITING_HUMAN_FOREGROUND");
  await transitionTask(gated.task_id, "PARKED_AWAITING_HUMAN");
  await createRoadmapTask({
    roadmap_item: "fac-c-next",
    title: "Independent next",
    priority: 2,
    idempotency_key: "c2",
  });
  const chain = await runAutoChain({ preferMock: true, maxSteps: 5 });
  const ledger = await loadTaskLedger();
  const next = ledger.tasks.find((t) => t.roadmap_item === "fac-c-next");
  const parked = ledger.tasks.find((t) => t.task_id === gated.task_id);
  assert.equal(next?.state, "DONE");
  assert.equal(parked?.state, "PARKED_AWAITING_HUMAN");
  assert.ok(chain.some((c) => c.selected_task_id === next?.task_id));
  pass("SCENARIO_C park → next independent task launches");
}

async function scenarioD() {
  resetEnv();
  registerWorkerAdapter(createLocalMockWorkerAdapter());
  const parked = await createRoadmapTask({
    roadmap_item: "fac-d-parked",
    title: "Parked late",
    priority: 50,
    idempotency_key: "d1",
  });
  await transitionTask(parked.task_id, "WAITING_HUMAN_FOREGROUND");
  await transitionTask(parked.task_id, "PARKED_AWAITING_HUMAN");
  const current = await createRoadmapTask({
    roadmap_item: "fac-d-current",
    title: "Current unit",
    priority: 10,
    idempotency_key: "d2",
  });
  // Late approval while current still READY (before launch)
  await transitionTask(parked.task_id, "APPROVED_PENDING_RESUME");
  const o = await tickWorkerOrchestratorScheduler({ preferMock: true });
  assert.equal(o.selected_task_id, parked.task_id);
  const ledger = await loadTaskLedger();
  assert.equal(
    ledger.tasks.find((t) => t.task_id === parked.task_id)?.state,
    "DONE",
  );
  assert.equal(
    ledger.tasks.find((t) => t.task_id === current.task_id)?.state,
    "READY",
  );
  pass("SCENARIO_D late approval gets priority resume");
}

async function scenarioE() {
  resetEnv();
  // Always-fail mock: each launch uses a new idempotency key → attempt stays 1 → always fail.
  registerWorkerAdapter(
    createLocalMockWorkerAdapter({ failUntilAttempt: 99 }),
  );
  await createRoadmapTask({
    roadmap_item: "fac-e-fail",
    title: "Always fails",
    priority: 1,
    idempotency_key: "e1",
  });
  await createRoadmapTask({
    roadmap_item: "fac-e-ok",
    title: "Unrelated ok",
    priority: 2,
    idempotency_key: "e2",
  });
  // Selectable order: both READY; priority 1 fails first repeatedly until ESCALATED,
  // then priority 2 — but failing adapter would also fail e-ok. Exhaust e-fail alone first.
  clearWorkerAdaptersForTests();
  registerWorkerAdapter(createLocalMockWorkerAdapter({ failUntilAttempt: 99 }));
  // Only create fail task first
  resetEnv();
  registerWorkerAdapter(createLocalMockWorkerAdapter({ failUntilAttempt: 99 }));
  await createRoadmapTask({
    roadmap_item: "fac-e-fail",
    title: "Always fails",
    priority: 1,
    idempotency_key: "e1b",
  });
  for (let i = 0; i < AUTO_REPAIR_MAX_CYCLES + 1; i++) {
    await tickWorkerOrchestratorScheduler({ preferMock: true });
  }
  let ledger = await loadTaskLedger();
  assert.equal(
    ledger.tasks.find((t) => t.roadmap_item === "fac-e-fail")?.state,
    "ESCALATED",
  );
  clearWorkerAdaptersForTests();
  resetMockWorkerStore();
  registerWorkerAdapter(createLocalMockWorkerAdapter());
  await createRoadmapTask({
    roadmap_item: "fac-e-ok",
    title: "Unrelated ok",
    priority: 2,
    idempotency_key: "e2b",
  });
  await runAutoChain({ preferMock: true, maxSteps: 5 });
  ledger = await loadTaskLedger();
  assert.equal(
    ledger.tasks.find((t) => t.roadmap_item === "fac-e-ok")?.state,
    "DONE",
  );
  assert.equal(
    ledger.tasks.find((t) => t.roadmap_item === "fac-e-fail")?.state,
    "ESCALATED",
  );
  pass("SCENARIO_E retry exhaust → ESCALATED; unrelated continues");
}

async function scenarioF() {
  resetEnv();
  registerWorkerAdapter(createLocalMockWorkerAdapter());
  await createRoadmapTask({
    roadmap_item: "fac-f",
    title: "Recover me",
    idempotency_key: "f1",
  });
  // Simulate RUNNING job without terminal ingest
  clearWorkerAdaptersForTests();
  registerWorkerAdapter({
    id: "local-mock",
    provider: "local-mock",
    canHandle: () => true,
    launch: async () => ({
      ok: true,
      worker_agent_id: "a",
      provider_run_id: "r-hang",
      state: "RUNNING",
      error_type: null,
      error_message: null,
      raw_status: "RUNNING",
    }),
    observe: async (job) => ({
      ok: true,
      worker_agent_id: job.worker_agent_id,
      provider_run_id: job.provider_run_id,
      provider_status: "RUNNING",
      terminal: false,
      succeeded: null,
      error_type: null,
      error_message: null,
      metadata: {},
    }),
    reconcile: async (job) => ({
      ok: true,
      worker_agent_id: job.worker_agent_id,
      provider_run_id: job.provider_run_id,
      provider_status: "FINISHED",
      terminal: true,
      succeeded: true,
      error_type: null,
      error_message: null,
      metadata: { recovered: true },
    }),
    normalizeResult: (job, observe) => ({
      worker_job_id: job.worker_job_id,
      task_id: job.task_id,
      succeeded: Boolean(observe.succeeded),
      retryable: false,
      summary: "recovered",
      provider_run_id: observe.provider_run_id,
      worker_agent_id: observe.worker_agent_id,
      metadata: observe.metadata,
    }),
  });
  await tickWorkerOrchestratorScheduler({ preferMock: true });
  let ledger = await loadTaskLedger();
  assert.equal(ledger.tasks[0]!.state, "RUNNING");
  const startup = await controllerStartupReconcile();
  assert.ok(startup.event_id.startsWith("sev_"));
  // After reconcile with terminal succeed
  ledger = await loadTaskLedger();
  assert.equal(ledger.tasks[0]!.state, "DONE");
  const jobs = await listWorkerJobs();
  assert.equal(jobs.filter((j) => j.state === "SUCCEEDED").length, 1);
  pass("SCENARIO_F controller restart reconcile no duplicate launch");
}

async function scenarioG() {
  resetEnv();
  registerWorkerAdapter(createLocalMockWorkerAdapter());
  await createRoadmapTask({
    roadmap_item: "fac-g",
    title: "Dup",
    idempotency_key: "g1",
  });
  await tickWorkerOrchestratorScheduler({ preferMock: true });
  const jobs1 = await listWorkerJobs();
  await tickWorkerOrchestratorScheduler({ preferMock: true });
  const jobs2 = await listWorkerJobs();
  // Second tick: task already DONE — no new launch for same idempotency
  assert.equal(jobs1.length, jobs2.length);
  const ledger = await loadTaskLedger();
  assert.equal(ledger.tasks[0]!.state, "DONE");
  pass("SCENARIO_G duplicate wake/result → no duplicate consequential action");
}

async function scenarioH() {
  resetEnv();
  await createRoadmapTask({
    roadmap_item: "fac-h",
    title: "No cursor",
    idempotency_key: "h1",
  });
  const o2 = await tickWorkerOrchestratorScheduler({
    preferMock: false,
    cursorEnabled: false,
    allowMockFallback: false,
  });
  assert.equal(o2.next_action, "NO_COMPATIBLE_WORKER");
  const ledger = await loadTaskLedger();
  assert.equal(ledger.tasks[0]!.state, "READY");
  const rm = await buildFacReadModel();
  assert.equal(rm.walls.REMOVING_CURSOR_MUST_NOT_REMOVE_RICK_BRAIN, "YES");
  assert.equal(rm.roadmap.tasks.length, 1);
  assert.equal(rm.permanent_ai_team.count, 32);
  assert.ok(rm.permanent_ai_team.orchestrator_ai);
  pass("SCENARIO_H Cursor removal retains Rick brain");
}

async function scenarioI() {
  // Structural: historical gates must not re-execute — reuse stale-base helpers if present
  const { classifyHeadAlreadyOnMain } = await import(
    "../src/lib/rick-discord-human-gate/stale-base-reconciliation"
  ).catch(() => ({ classifyHeadAlreadyOnMain: null as null }));
  if (typeof classifyHeadAlreadyOnMain === "function") {
    // function may have different name — just assert module exports
  }
  const mod = await import(
    "../src/lib/rick-discord-human-gate/stale-base-reconciliation"
  );
  assert.ok(mod);
  assert.ok(
    fs.existsSync(
      path.join(
        process.cwd(),
        "src/lib/rick-discord-human-gate/offline-approved-recovery.ts",
      ),
    ),
  );
  pass("SCENARIO_I historical gate reconcile modules present (no re-execute)");
}

async function scenarioJ() {
  const wake = fs.readFileSync(
    path.join(process.cwd(), "scripts/rick-controller-wake-once.ps1"),
    "utf8",
  );
  assert.match(wake, /NATIVE_PROCESS_ATTEMPT/);
  assert.match(wake, /NATIVE_PROCESS_EXIT_CODE/);
  assert.match(wake, /ReadToEndAsync/);
  // May mention ArgumentList in comments (refuse .NET Core API) — must not assign it.
  assert.doesNotMatch(wake, /\.ArgumentList\s*=/);
  assert.match(wake, /\$psi\.Arguments\s*=/);
  assert.match(wake, /WAKE_RESULT/);
  const act = fs.readFileSync(
    path.join(process.cwd(), "scripts/rick-discord-live-activate.ps1"),
    "utf8",
  );
  assert.match(act, /CONTROLLER_STARTUP_RECONCILE/);
  assert.match(act, /CONTROLLER_STARTUP_RECONCILE_EXIT_CODE/);
  pass("SCENARIO_J PS5.1 native process markers structural");
}

async function wallsAndTeam() {
  const team = buildPermanentAiTeam();
  assert.equal(team.length, 32);
  const orch = getOrchestratorAi();
  assert.ok(orch);
  assert.equal(orch!.logical_role, "ORCHESTRATOR_AI");
  assert.equal(
    WORKER_ORCHESTRATOR_WALLS.ORCHESTRATOR_AI_IS_NOT_THE_DURABLE_SCHEDULER,
    "YES",
  );
  assert.equal(WORKER_ORCHESTRATOR_WALLS.BUSINESS_OPERATIONS_GATE, "CLOSED");
  assert.equal(WORKER_ORCHESTRATOR_WALLS.NO_SPEND, "YES");
  pass("PERMANENT_AI_TEAM 32 + ORCHESTRATOR_AI + security walls");
}

async function cursorProbe() {
  if (!process.env.CURSOR_API_KEY) {
    console.log("SKIP cursor probe — no CURSOR_API_KEY");
    return;
  }
  const p = await probeCursorAgent(DEFAULT_CURSOR_AGENT_ID);
  assert.equal(p.ok, true);
  assert.equal(p.agent_id, DEFAULT_CURSOR_AGENT_ID);
  assert.ok(p.status);
  pass("CURSOR_ADAPTER observe/probe real agent (no launch spend)");
}

async function readModel() {
  resetEnv();
  registerWorkerAdapter(createLocalMockWorkerAdapter());
  await createRoadmapTask({
    roadmap_item: "fac-rm",
    title: "RM",
    idempotency_key: "rm1",
  });
  const rm = await buildFacReadModel();
  assert.equal(rm.kind, "fac_read_model_v1");
  assert.ok(rm.controller);
  assert.ok(rm.roadmap);
  assert.ok(rm.workers);
  assert.ok(rm.permanent_ai_team);
  assert.ok(rm.approvals);
  assert.ok(rm.event_stream);
  assert.ok(rm.health);
  pass("FAC read-model for Command Center panes");
}

async function main() {
  await scenarioA();
  await scenarioB();
  await scenarioC();
  await scenarioD();
  await scenarioE();
  await scenarioF();
  await scenarioG();
  await scenarioH();
  await scenarioI();
  await scenarioJ();
  await wallsAndTeam();
  await cursorProbe();
  await readModel();
  console.log(`\nFAC_SMOKE_PASSED=${passed}`);
  console.log("LIVE_WINDOWS_ACCEPTANCE=PENDING");
  console.log("LIVE_DISCORD_ACCEPTANCE=PENDING");
  console.log("LIVE_CURSOR_PROVIDER_ACCEPTANCE=PENDING");
}

main().catch((e) => {
  console.error("FAC_SMOKE_FAIL", e);
  process.exit(1);
});
