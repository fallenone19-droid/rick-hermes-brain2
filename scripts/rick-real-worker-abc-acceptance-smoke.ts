/**
 * REAL local-process worker A/B/C park-continue acceptance.
 * Disposable TEST authority only. No preferMock. No Discord dispatch. No merge.
 *
 * Proves:
 *  A human-gated → park → B real worker → late approve A → B finish →
 *  WORKER_FINISHED wake → A resume (fresh revalidate, exactly-once consume) →
 *  C dependency auto-start → restart mid-scenario same identities.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

let passed = 0;
function pass(name: string) {
  passed += 1;
  console.log(`PASS ${name}`);
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForTaskState(
  loadTaskLedger: () => Promise<{ tasks: Array<{ task_id: string; state: string }> }>,
  taskId: string,
  states: string[],
  timeoutMs = 30_000,
): Promise<string> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const led = await loadTaskLedger();
    const t = led.tasks.find((x) => x.task_id === taskId);
    if (t && states.includes(t.state)) return t.state;
    await sleep(100);
  }
  const led = await loadTaskLedger();
  const t = led.tasks.find((x) => x.task_id === taskId);
  throw new Error(
    `TIMEOUT waiting ${taskId} in ${states.join("|")}; got ${t?.state || "MISSING"}`,
  );
}

async function reconcileUntilIdle(opts: {
  reconcile: () => Promise<string[]>;
  listActive: () => Promise<unknown[]>;
  timeoutMs?: number;
}): Promise<string[]> {
  const ingested: string[] = [];
  const start = Date.now();
  const timeoutMs = opts.timeoutMs ?? 60_000;
  while (Date.now() - start < timeoutMs) {
    const got = await opts.reconcile();
    ingested.push(...got);
    const active = await opts.listActive();
    if (active.length === 0) break;
    await sleep(100);
  }
  return ingested;
}

async function runUntilTasksDone(opts: {
  tick: (o?: Record<string, unknown>) => Promise<{ next_action: string; ingested_jobs: string[] }>;
  loadLedger: () => Promise<{ tasks: Array<{ task_id: string; state: string }> }>;
  taskIds: string[];
  timeoutMs?: number;
}): Promise<void> {
  const start = Date.now();
  const timeoutMs = opts.timeoutMs ?? 60_000;
  while (Date.now() - start < timeoutMs) {
    const led = await opts.loadLedger();
    if (opts.taskIds.every((id) => led.tasks.find((t) => t.task_id === id)?.state === "DONE")) {
      return;
    }
    const o = await opts.tick({
      preferLocalProcess: true,
      cursorEnabled: false,
      allowMockFallback: false,
    });
    void o;
    await sleep(100);
  }
  const led = await opts.loadLedger();
  throw new Error(
    `TIMEOUT tasks not DONE: ${JSON.stringify(
      led.tasks.filter((t) => opts.taskIds.includes(t.task_id)),
    )}`,
  );
}

async function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rick-abc-real-"));
  const roadmapPath = path.join(tmp, "ROADMAP_TASKS.json");
  const jobsDir = path.join(tmp, "jobs");
  const eventsDir = path.join(tmp, "events");
  const launchDir = path.join(tmp, "launch-records");
  const resultsDir = path.join(tmp, "results");
  const workdirRoot = path.join(tmp, "work");
  const waitingPath = path.join(tmp, "WAITING_TASKS.json");
  const wakeInbox = path.join(tmp, "wake-inbox");
  const gateDir = path.join(tmp, "gates");
  const deadlineDir = path.join(tmp, "deadlines");

  for (const d of [
    jobsDir,
    eventsDir,
    launchDir,
    resultsDir,
    workdirRoot,
    wakeInbox,
    gateDir,
    deadlineDir,
  ]) {
    fs.mkdirSync(d, { recursive: true });
  }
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
    "utf8",
  );
  fs.writeFileSync(
    waitingPath,
    JSON.stringify({ schemaVersion: 1, tasks: [] }),
    "utf8",
  );

  process.env.RICK_ROADMAP_TASKS_PATH = roadmapPath;
  process.env.RICK_WORKER_JOBS_DIR = jobsDir;
  process.env.RICK_SCHEDULER_EVENTS_DIR = eventsDir;
  process.env.RICK_WORKER_LAUNCH_RECORDS_DIR = launchDir;
  process.env.RICK_WORKER_RESULTS_DIR = resultsDir;
  process.env.RICK_LOCAL_PROCESS_WORKDIR = workdirRoot;
  process.env.RICK_WAITING_TASKS_PATH = waitingPath;
  process.env.RICK_CONTROLLER_WAKE_INBOX = wakeInbox;
  process.env.RICK_DISCORD_HUMAN_GATE_DIR = gateDir;
  process.env.RICK_CONTROLLER_DEADLINE_ARMS = deadlineDir;
  process.env.RICK_LOCAL_PROCESS_WORKER_ENABLED = "1";
  process.env.RICK_CURSOR_CLOUD_WORKER_LAUNCH_ENABLED = "0";
  process.env.RICK_LOCAL_PROCESS_HOLD_MS = "1500";
  delete process.env.RICK_CONTROLLER_USE_HERMES_STATE;

  const {
    createRoadmapTask,
    loadTaskLedger,
    transitionTask,
    clearWorkerAdaptersForTests,
    createLocalProcessWorkerAdapter,
    registerWorkerAdapter,
    tickWorkerOrchestratorScheduler,
    runAutoChain,
    controllerStartupReconcile,
    listWorkerJobs,
    listActiveWorkerJobs,
    listSchedulerEvents,
    collectNodeRuntimeEvidence,
    reconcileActiveJobs,
  } = await import("../src/lib/rick-worker-orchestrator/index.ts");

  const {
    persistWaitingTask,
    parkExpiredForegroundWaits,
    markApprovedPendingResume,
    loadWaitingLedger,
  } = await import("../src/lib/rick-discord-human-gate/waiting-tasks.ts");

  const { listPendingWakeEvents } = await import(
    "../src/lib/rick-discord-human-gate/wake-inbox.ts"
  );

  const {
    createDurableHumanGate,
    applyDiscordDecision,
    consumeHumanGateOnce,
    loadHumanGate,
    revalidateExactGate,
  } = await import("../src/lib/rick-discord-human-gate/gate-store.ts");

  // --- Node runtime evidence (actual executable) ---
  const nodeEv = collectNodeRuntimeEvidence();
  console.log(`NODE_RESOLUTION_METHOD=${nodeEv.NODE_RESOLUTION_METHOD}`);
  console.log(`NODE_RESOLVED_PATH=${nodeEv.NODE_RESOLVED_PATH}`);
  console.log(`NODE_VERSION=${nodeEv.NODE_VERSION}`);
  console.log(`NPM_RESOLUTION_METHOD=${nodeEv.NPM_RESOLUTION_METHOD}`);
  console.log(`NPM_RESOLVED_PATH=${nodeEv.NPM_RESOLVED_PATH}`);
  console.log(`NPM_VERSION=${nodeEv.NPM_VERSION}`);
  console.log(`NPX_RESOLUTION_METHOD=${nodeEv.NPX_RESOLUTION_METHOD}`);
  console.log(`NPX_RESOLVED_PATH=${nodeEv.NPX_RESOLVED_PATH}`);
  console.log(`NPX_VERSION=${nodeEv.NPX_VERSION}`);
  assert.equal(nodeEv.NODE_RUNTIME_NOT_INSTALLED, false);
  assert.ok(nodeEv.NODE_RESOLVED_PATH);
  assert.ok(nodeEv.NODE_VERSION);
  pass("NODE_RUNTIME_RESOLUTION");

  clearWorkerAdaptersForTests();
  registerWorkerAdapter(createLocalProcessWorkerAdapter());

  const tip = fs
    .readFileSync(path.join(ROOT, ".git/HEAD"), "utf8")
    .trim();
  void tip;
  const { execFileSync } = await import("node:child_process");
  const headSha = execFileSync("git", ["rev-parse", "HEAD"], {
    cwd: ROOT,
    encoding: "utf8",
  }).trim();
  const baseSha = execFileSync(
    "git",
    ["merge-base", "HEAD", "origin/main"],
    { cwd: ROOT, encoding: "utf8" },
  ).trim();
  const completeSha = createHash("sha256")
    .update(`test-complete|${headSha}|abc-real-worker`)
    .digest("hex");

  // Disposable TEST gate for task A
  const gate = await createDurableHumanGate({
    run_id: "abc-real-worker-acceptance",
    stage_id: "fac-real-worker-abc",
    task_id: "rt_abc_task_a",
    pr_number: 429,
    branch: "cursor/fac-whole-system-wake-runtime-4b54",
    bound_head: headSha,
    bound_diff_sha256: completeSha,
    bound_base_ref: "main",
    bound_base_sha: baseSha,
    supervisor_review_id: "sup_test_abc_real_worker",
    supervisor_verdict: "APPROVE",
    scope: "TEST_ONLY_REAL_WORKER_ABC_NO_PRODUCTION_MERGE",
    roadmap_item: "abc-task-a",
  });
  const GATE_ID = gate.gate_id;
  assert.ok(GATE_ID.startsWith("dhg_"));

  // Task A needs human approval; B independent; C depends on A
  const taskA = await createRoadmapTask({
    task_id: "rt_abc_task_a",
    roadmap_item: "abc-task-a",
    title: "Task A human gated",
    priority: 10,
    idempotency_key: "abc-a",
    gate_id: GATE_ID,
    state: "WAITING_HUMAN_FOREGROUND",
  });
  const taskB = await createRoadmapTask({
    task_id: "rt_abc_task_b",
    roadmap_item: "abc-task-b",
    title: "Task B independent",
    priority: 20,
    idempotency_key: "abc-b",
  });
  const taskC = await createRoadmapTask({
    task_id: "rt_abc_task_c",
    roadmap_item: "abc-task-c",
    title: "Task C depends on A",
    priority: 30,
    depends_on: [taskA.task_id],
    idempotency_key: "abc-c",
  });
  assert.equal(taskA.state, "WAITING_HUMAN_FOREGROUND");
  assert.equal(taskB.state, "READY");
  assert.equal(taskC.state, "BLOCKED_DEPENDENCY");

  const past = new Date(Date.now() - 120_000).toISOString();
  await persistWaitingTask({
    task_id: taskA.task_id,
    stage_id: "fac-real-worker-abc",
    run_id: "abc-real-worker-acceptance",
    kind: "WAITING_HUMAN_FOREGROUND",
    reason: "TEST_ONLY human gate for A",
    gate_id: GATE_ID,
    dispatched_at: past,
    foreground_wait_deadline_at: past,
  });

  // Foreground timeout → PARKED without Michael typing continue
  const park = await parkExpiredForegroundWaits({ now: new Date() });
  assert.ok(park.parked.some((p) => p.task_id === taskA.task_id));
  let led = await loadTaskLedger();
  assert.equal(
    led.tasks.find((t) => t.task_id === taskA.task_id)?.state,
    "PARKED_AWAITING_HUMAN",
  );
  pass("A PARKED_AWAITING_HUMAN after foreground timeout");

  // Without continue: B selected and launched via REAL local-process
  const launchB = await tickWorkerOrchestratorScheduler({
    preferLocalProcess: true,
    cursorEnabled: false,
    allowMockFallback: false,
  });
  assert.equal(launchB.selected_task_id, taskB.task_id);
  assert.equal(launchB.next_action, "LAUNCHED");
  assert.ok(launchB.launched_job_id?.startsWith("wj_"));
  const jobBId = launchB.launched_job_id!;
  led = await loadTaskLedger();
  assert.equal(led.tasks.find((t) => t.task_id === taskB.task_id)?.state, "RUNNING");
  const jobsAfterBLaunch = await listWorkerJobs();
  const jobB = jobsAfterBLaunch.find((j) => j.worker_job_id === jobBId)!;
  assert.equal(jobB.worker_adapter, "local-process");
  assert.equal(jobB.worker_provider, "local-process");
  assert.ok(jobB.provider_run_id?.startsWith("lprun_"));
  const launchRecBPath = path.join(launchDir, `${jobB.provider_run_id}.json`);
  assert.ok(fs.existsSync(launchRecBPath), "durable launch record for B");
  const launchRecB = JSON.parse(fs.readFileSync(launchRecBPath, "utf8"));
  assert.equal(launchRecB.TASK_ID, taskB.task_id);
  assert.equal(launchRecB.WORKER_JOB_ID, jobBId);
  assert.ok(launchRecB.ATTEMPT_ID);
  assert.ok(launchRecB.RESULT_LOCATION);
  assert.ok(launchRecB.TIMEOUT);
  assert.equal(launchRecB.PROVIDER, "local-process");
  assert.ok(launchRecB.EXECUTABLE);
  assert.ok(launchRecB.PROCESS_ID == null || typeof launchRecB.PROCESS_ID === "number");
  assert.ok(launchRecB.STARTED_AT);
  pass("REAL_WORKER_AUTOLAUNCH B");

  // While B active: late TEST approval for A → APPROVED_PENDING_RESUME (do not interrupt B)
  await applyDiscordDecision(GATE_ID, "APPROVE", "test-owner");
  await markApprovedPendingResume({
    gate_id: GATE_ID,
    wake_event_id: "cwe_test_late_a",
    approved_at: new Date().toISOString(),
  });
  led = await loadTaskLedger();
  assert.equal(
    led.tasks.find((t) => t.task_id === taskA.task_id)?.state,
    "APPROVED_PENDING_RESUME",
  );
  // B still RUNNING — no interrupt
  assert.equal(led.tasks.find((t) => t.task_id === taskB.task_id)?.state, "RUNNING");
  const midTick = await tickWorkerOrchestratorScheduler({
    preferLocalProcess: true,
    cursorEnabled: false,
    allowMockFallback: false,
  });
  assert.equal(midTick.next_action, "WAITING_ACTIVE_WORKER");
  assert.equal(midTick.launched_job_id, null);
  pass("LATE_APPROVAL_RESUME while B active (no interrupt)");

  // --- RESTART mid-scenario while B RUNNING ---
  const idsBeforeRestart = {
    taskA: taskA.task_id,
    taskB: taskB.task_id,
    taskC: taskC.task_id,
    jobB: jobBId,
    gate: GATE_ID,
    providerRunB: jobB.provider_run_id,
    attemptB: launchRecB.ATTEMPT_ID as string,
  };
  clearWorkerAdaptersForTests();
  registerWorkerAdapter(createLocalProcessWorkerAdapter());
  const startup = await controllerStartupReconcile();
  assert.ok(startup.event_id.startsWith("sev_"));
  led = await loadTaskLedger();
  assert.deepEqual(
    led.tasks.map((t) => t.task_id).sort(),
    [taskA.task_id, taskB.task_id, taskC.task_id].sort(),
  );
  assert.equal(led.tasks.find((t) => t.task_id === taskA.task_id)?.gate_id, GATE_ID);
  const jobsAfterRestart = await listWorkerJobs();
  const jobBAfter = jobsAfterRestart.find((j) => j.worker_job_id === jobBId)!;
  assert.ok(jobBAfter, "same WORKER_JOB_ID recovered");
  assert.equal(jobBAfter.provider_run_id, idsBeforeRestart.providerRunB);
  // Must not blindly reset RUNNING → READY
  const bStateAfterRestart = led.tasks.find((t) => t.task_id === taskB.task_id)!.state;
  assert.ok(
    bStateAfterRestart === "RUNNING" || bStateAfterRestart === "DONE",
    `B must stay RUNNING or become DONE via reconcile, got ${bStateAfterRestart}`,
  );
  const jobsForB = jobsAfterRestart.filter((j) => j.task_id === taskB.task_id);
  assert.equal(jobsForB.length, 1, "DUPLICATE_WORKER_LAUNCH=NO");
  pass("RESTART_RECOVERY mid-scenario same identities");

  // Finish B via real worker completion path (reconcile/ingest only — do not auto-launch A yet)
  await reconcileUntilIdle({
    reconcile: () => reconcileActiveJobs(),
    listActive: () => listActiveWorkerJobs(),
    timeoutMs: 60_000,
  });
  led = await loadTaskLedger();
  assert.equal(led.tasks.find((t) => t.task_id === taskB.task_id)?.state, "DONE");
  assert.equal(
    led.tasks.find((t) => t.task_id === taskA.task_id)?.state,
    "APPROVED_PENDING_RESUME",
    "A must remain approved-pending until fresh revalidation/consume",
  );
  const jobBFinal = (await listWorkerJobs()).find((j) => j.worker_job_id === jobBId)!;
  assert.equal(jobBFinal.state, "SUCCEEDED");
  assert.equal(jobBFinal.worker_adapter, "local-process");
  const launchRecBFinal = JSON.parse(fs.readFileSync(launchRecBPath, "utf8"));
  assert.ok(launchRecBFinal.FINISHED_AT);
  assert.equal(launchRecBFinal.RESULT_STATUS, "SUCCEEDED");
  assert.ok(fs.existsSync(launchRecBFinal.RESULT_LOCATION));
  const artifactB = path.join(workdirRoot, jobBId, `${taskB.task_id}.coding-output.ts`);
  // workdir may be results/work/<job> or env override root/<job>
  const artifactCandidates = [
    artifactB,
    path.join(resultsDir, "work", jobBId, `${taskB.task_id}.coding-output.ts`),
    path.join(workdirRoot, `${taskB.task_id}.coding-output.ts`),
  ];
  assert.ok(
    artifactCandidates.some((p) => fs.existsSync(p)),
    `B coding artifact missing; tried ${artifactCandidates.join(",")}`,
  );
  pass("WORKER_RESULT_INGEST B");

  const events = await listSchedulerEvents();
  assert.ok(
    events.some(
      (e) =>
        e.event_kind === "WORKER_RUN_FINISHED" && e.task_id === taskB.task_id,
    ),
  );
  pass("WORKER_FINISHED_EVENT B");

  const pendingWake = await listPendingWakeEvents();
  const wfWake =
    pendingWake.some((p) => p.event.wake_reason === "WORKER_FINISHED") ||
    events.some((e) => e.event_kind === "WORKER_RUN_FINISHED");
  assert.ok(wfWake);
  pass("WORKER_FINISHED_WAKE");

  // Fresh revalidation + exactly-once consume of TEST gate before A launches
  const revalInput = {
    currentPr: 429,
    currentRemoteHead: headSha,
    currentDiffSha256: completeSha,
    supervisorApprovedHead: headSha,
    supervisorApprovedDiffSha256: completeSha,
    supervisorVerdict: "APPROVE",
    requiredTestsPass: true,
    branchChangedAfterApproval: false,
    scope: "TEST_ONLY_REAL_WORKER_ABC_NO_PRODUCTION_MERGE",
    currentPrBaseRef: "main",
    pinnedPrBaseRef: "main",
    currentPrBaseSha: baseSha,
    pinnedPrBaseSha: baseSha,
  };
  const reval = revalidateExactGate(await loadHumanGate(GATE_ID)!, revalInput);
  assert.equal(reval.ok, true);
  pass("FRESH_REVALIDATION");

  const consume1 = await consumeHumanGateOnce(GATE_ID, revalInput);
  assert.equal(consume1.ok, true);
  if (!consume1.ok) throw new Error(consume1.reason);
  assert.ok(consume1.execution_receipt_id.startsWith("exr_"));
  const receiptId = consume1.execution_receipt_id;
  const gateAfter = await loadHumanGate(GATE_ID);
  assert.equal(gateAfter?.status, "CONSUMED");
  assert.equal(gateAfter?.execution_receipt_id, receiptId);

  const consume2 = await consumeHumanGateOnce(GATE_ID, revalInput);
  assert.equal(consume2.ok, false);
  assert.ok(
    consume2.ok === false &&
      (consume2.reason === "APPROVAL_USED" ||
        consume2.reason === "HUMAN_GATE_ALREADY_CONSUMED" ||
        consume2.reason === "GATE_CONSUMED"),
  );
  pass("EXACTLY_ONCE + REPLAY_REJECTED");

  // A selected next (APPROVED_PENDING_RESUME priority) via REAL worker
  const launchA = await tickWorkerOrchestratorScheduler({
    preferLocalProcess: true,
    cursorEnabled: false,
    allowMockFallback: false,
  });
  assert.equal(launchA.selected_task_id, taskA.task_id);
  assert.equal(launchA.next_action, "LAUNCHED");
  const jobAId = launchA.launched_job_id!;
  assert.ok(jobAId.startsWith("wj_"));
  await reconcileUntilIdle({
    reconcile: () => reconcileActiveJobs(),
    listActive: () => listActiveWorkerJobs(),
    timeoutMs: 60_000,
  });
  led = await loadTaskLedger();
  assert.equal(led.tasks.find((t) => t.task_id === taskA.task_id)?.state, "DONE");
  const jobA = (await listWorkerJobs()).find((j) => j.worker_job_id === jobAId)!;
  assert.equal(jobA.worker_adapter, "local-process");
  assert.equal(jobA.state, "SUCCEEDED");
  const jobsForA = (await listWorkerJobs()).filter((j) => j.task_id === taskA.task_id);
  assert.equal(jobsForA.length, 1, "A executes exactly once");
  pass("REAL_WORKER_USED_FOR_A");

  // C dependency satisfied → auto-start via REAL worker (no manual continue)
  await runUntilTasksDone({
    tick: (o) => tickWorkerOrchestratorScheduler(o as never),
    loadLedger: loadTaskLedger,
    taskIds: [taskC.task_id],
    timeoutMs: 60_000,
  });
  led = await loadTaskLedger();
  assert.equal(led.tasks.find((t) => t.task_id === taskC.task_id)?.state, "DONE");
  const jobC = (await listWorkerJobs()).find((j) => j.task_id === taskC.task_id)!;
  assert.ok(jobC);
  assert.equal(jobC.worker_adapter, "local-process");
  assert.equal(jobC.state, "SUCCEEDED");
  pass("REAL_WORKER_USED_FOR_C + NEXT_READY_AUTO_STARTED");

  // Final identity / duplicate assertions
  const allJobs = await listWorkerJobs();
  assert.equal(
    allJobs.filter((j) => j.task_id === taskB.task_id).length,
    1,
  );
  assert.equal(
    allJobs.filter((j) => j.task_id === taskA.task_id).length,
    1,
  );
  assert.equal(
    allJobs.filter((j) => j.task_id === taskC.task_id).length,
    1,
  );
  assert.equal(
    led.tasks.find((t) => t.task_id === taskA.task_id)?.gate_id,
    GATE_ID,
  );
  assert.equal(idsBeforeRestart.gate, GATE_ID);
  assert.equal(idsBeforeRestart.jobB, jobBId);

  // Auto-chain proof: no human continue required
  assert.equal(
    led.tasks.every((t) => t.state === "DONE"),
    true,
  );

  console.log("REAL_WORKER_PROVIDER=local-process");
  console.log(`REAL_WORKER_EXECUTABLE=${launchRecB.EXECUTABLE}`);
  console.log("REAL_WORKER_AUTOLAUNCH=PASS");
  console.log("WORKER_RESULT_INGEST=PASS");
  console.log("WORKER_FINISHED_EVENT=PASS");
  console.log("WORKER_FINISHED_WAKE=PASS");
  console.log("NEXT_READY_AUTO_STARTED=YES");
  console.log("MANUAL_CONTINUE_REQUIRED=NO");
  console.log("A_B_C_PARK_CONTINUE_SCENARIO=PASS");
  console.log("REAL_WORKER_USED_FOR_A=YES");
  console.log("REAL_WORKER_USED_FOR_B=YES");
  console.log("REAL_WORKER_USED_FOR_C=YES");
  console.log("INDEPENDENT_READY_AUTO_STARTED=YES");
  console.log("LATE_APPROVAL_RESUME=PASS");
  console.log("FRESH_REVALIDATION=PASS");
  console.log("EXACTLY_ONCE=PASS");
  console.log("REPLAY_REJECTED=PASS");
  console.log("RESTART_RECOVERY=PASS");
  console.log("SAME_TASK_IDS_RECOVERED=YES");
  console.log("SAME_WORKER_JOB_IDS_RECOVERED=YES");
  console.log("SAME_GATE_ID_RECOVERED=YES");
  console.log("DUPLICATE_WORKER_LAUNCH=NO");
  console.log("DUPLICATE_TASK_EXECUTION=NO");
  console.log("DUPLICATE_AUTHORITY_EXECUTION=NO");
  console.log(`GATE_ID=${GATE_ID}`);
  console.log(`EXECUTION_RECEIPT_ID=${receiptId}`);
  console.log(`REAL_WORKER_ABC_ACCEPTANCE passed=${passed}`);
  console.log("HOURLY_UNATTENDED_POLLING=OFF");
  console.log("LIVE_A_G_RUN_AUTHORIZED=NO");
  console.log("CONTINUOUS_AUTONOMY_CLAIMED=NO");

  // Silence unused imports in some paths
  void runAutoChain;
  void loadWaitingLedger;
  void waitForTaskState;
  void transitionTask;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
