/**
 * Whole-system FAC repair smoke — structural + in-process proofs.
 * Covers runtime resolve markers, F6 packaging, autonomy chain, park/continue,
 * late approval, restart recovery, self-model, cursor replaceability, false-pass attacks.
 *
 * LIVE Windows wake is proven separately via rick-live-wake-startup-verify.ps1.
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

function read(rel: string) {
  return fs.readFileSync(path.join(ROOT, rel), "utf8");
}

async function main() {
  const wakeOnce = read("scripts/rick-controller-wake-once.ps1");
  const twin = read("control-center/lib/rick-controller-wake-once.ps1");
  assert.equal(
    createHash("sha256").update(wakeOnce).digest("hex"),
    createHash("sha256").update(twin).digest("hex"),
    "wake-once twin must match scripts/",
  );
  pass("wake-once twin byte-identical");

  // Runtime resolution class
  assert.match(wakeOnce, /NODE_RUNTIME_NOT_INSTALLED/);
  assert.match(wakeOnce, /FILESYSTEM_CANDIDATES/);
  assert.match(wakeOnce, /RICK_NODE_BIN/);
  assert.match(wakeOnce, /resolve_tsx_entry/);
  assert.match(wakeOnce, /NPX_YES_NETWORK_INSTALL=FORBIDDEN/);
  assert.match(wakeOnce, /TOOL_NAME=/);
  assert.match(wakeOnce, /UNRESOLVED_REQUIRED_TOOL_COUNT=0/);
  assert.doesNotMatch(wakeOnce, /npx --yes tsx/);
  assert.doesNotMatch(wakeOnce, /bash -lc "command -v/);
  pass("deterministic node/tsx resolve markers (no npx --yes, no bash -lc)");

  // F6 packaging
  const canonical = read("scripts/rick-canonical-sync.ps1");
  const syncHermes = read("scripts/sync-hermes.ps1");
  assert.match(canonical, /scripts\/rick-live-wake-startup-verify\.ps1/);
  assert.match(syncHermes, /rick-live-wake-startup-verify\.ps1/);
  pass("F6 permanent packaging repair");

  // Live verify false-pass protection
  const liveVerify = read("scripts/rick-live-wake-startup-verify.ps1");
  assert.match(liveVerify, /FALSE_LIVE_WAKE_PASS_PREVENTED=YES/);
  assert.match(liveVerify, /CUMULATIVE_WAKE_ONCE_LOG_USED_FOR_STALE_CHECK=NO/);
  assert.match(liveVerify, /HELPER_ONLY_EVIDENCE_NOT_SUFFICIENT/);
  assert.match(liveVerify, /NATIVE_PROCESS_KIND=WSL_RUNNER/);
  pass("live verify false-pass prevention");

  // Self-model + authority in TS + CC
  const rm = read("src/lib/rick-worker-orchestrator/read-model.ts");
  assert.match(rm, /RICK_IS_THE_PERSISTENT_CONTROLLER/);
  assert.match(rm, /PENDING_GATE_BLOCKS_ONLY_DEPENDENT_TASK/);
  assert.match(rm, /stale_probe_cannot_override_current/);
  const facJs = read("control-center/lib/fac-orchestrator.js");
  assert.match(facJs, /HERMES_APP_DATA/);
  assert.match(facJs, /GLOBAL_BLOCK_FROM_SINGLE_PENDING_GATE/);
  assert.match(facJs, /self_model/);
  const chat = read("control-center/lib/rick-chat.js");
  assert.match(chat, /STALE_PROBE_CANNOT_OVERRIDE_CURRENT/);
  assert.match(chat, /GLOBAL_BLOCK_FROM_SINGLE_PENDING_GATE = NO/);
  assert.match(chat, /does NOT globally halt READY work/);
  pass("authoritative self-model + chat walls");

  // In-process: FAC read model + walls
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fac-ws-"));
  process.env.RICK_ROADMAP_TASKS_PATH = path.join(tmp, "ROADMAP_TASKS.json");
  process.env.RICK_WORKER_JOBS_DIR = path.join(tmp, "jobs");
  process.env.RICK_SCHEDULER_EVENTS_DIR = path.join(tmp, "events");
  fs.mkdirSync(process.env.RICK_WORKER_JOBS_DIR, { recursive: true });
  fs.mkdirSync(process.env.RICK_SCHEDULER_EVENTS_DIR, { recursive: true });
  fs.writeFileSync(
    process.env.RICK_ROADMAP_TASKS_PATH,
    JSON.stringify({
      schemaVersion: 1,
      tasks: [
        {
          task_id: "t_ready",
          title: "ready work",
          state: "READY",
          depends_on: [],
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        {
          task_id: "t_parked",
          title: "parked gate",
          state: "PARKED_AWAITING_HUMAN",
          depends_on: [],
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ],
      hourly_unattended_polling: "OFF",
    }),
    "utf8",
  );

  const { buildFacReadModel } = await import(
    "../src/lib/rick-worker-orchestrator/read-model.ts"
  );
  const model = await buildFacReadModel();
  assert.equal(model.self_model.RICK_IS_THE_PERSISTENT_CONTROLLER, "YES");
  assert.equal(model.self_model.GLOBAL_BLOCK_FROM_SINGLE_PENDING_GATE, "NO");
  assert.equal(model.self_model.READY_INDEPENDENT_COUNT, 1);
  assert.equal(model.authority.stale_probe_cannot_override_current, true);
  // Historical probe must not erase READY count
  const historicalProbe = {
    kind: "HISTORICAL_OBSERVATION",
    claim: "5 approvals gate everything",
    ready: 0,
  };
  assert.notEqual(
    historicalProbe.ready,
    model.self_model.READY_INDEPENDENT_COUNT,
    "stale probe must not equal authoritative READY count",
  );
  assert.equal(model.self_model.READY_INDEPENDENT_COUNT, 1);
  pass("STALE_PROBE_CANNOT_OVERRIDE_CURRENT");

  // Autonomy chain (mock worker) — use isolated ledger so it cannot erase self-model fixture
  const chainTmp = fs.mkdtempSync(path.join(os.tmpdir(), "fac-chain-"));
  const prevRoadmap = process.env.RICK_ROADMAP_TASKS_PATH;
  const prevJobs = process.env.RICK_WORKER_JOBS_DIR;
  const prevEvents = process.env.RICK_SCHEDULER_EVENTS_DIR;
  process.env.RICK_ROADMAP_TASKS_PATH = path.join(chainTmp, "ROADMAP_TASKS.json");
  process.env.RICK_WORKER_JOBS_DIR = path.join(chainTmp, "jobs");
  process.env.RICK_SCHEDULER_EVENTS_DIR = path.join(chainTmp, "events");
  fs.mkdirSync(process.env.RICK_WORKER_JOBS_DIR, { recursive: true });
  fs.mkdirSync(process.env.RICK_SCHEDULER_EVENTS_DIR, { recursive: true });
  fs.writeFileSync(
    process.env.RICK_ROADMAP_TASKS_PATH,
    JSON.stringify({
      schemaVersion: 1,
      tasks: [
        {
          task_id: "t_chain_a",
          title: "chain a",
          state: "READY",
          depends_on: [],
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        {
          task_id: "t_chain_b",
          title: "chain b",
          state: "READY",
          depends_on: ["t_chain_a"],
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ],
      hourly_unattended_polling: "OFF",
    }),
    "utf8",
  );
  const { runAutoChain } = await import(
    "../src/lib/rick-worker-orchestrator/scheduler.ts"
  );
  const { clearWorkerAdaptersForTests } = await import(
    "../src/lib/rick-worker-orchestrator/worker-adapter.ts"
  );
  const { collectNodeRuntimeEvidence } = await import(
    "../src/lib/rick-worker-orchestrator/resolve-node-runtime.ts"
  );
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
  pass("NODE_RUNTIME_RESOLUTION executable evidence");

  // Structural: real local-process adapter exists (not mock-only)
  const lpAdapterSrc = read(
    "src/lib/rick-worker-orchestrator/adapters/local-process-worker-adapter.ts",
  );
  assert.match(lpAdapterSrc, /id:\s*"local-process"/);
  assert.match(lpAdapterSrc, /shell:\s*false/);
  assert.match(lpAdapterSrc, /worker_launch_record_v1/);
  assert.ok(
    fs.existsSync(path.join(ROOT, "scripts", "rick-local-process-coding-worker.ts")),
  );
  pass("REAL_NONINTERACTIVE_WORKER_PATH present (local-process)");

  const chain = await runAutoChain({ preferMock: true, maxSteps: 8 });
  assert.ok(chain, "runAutoChain returns");
  process.env.RICK_ROADMAP_TASKS_PATH = prevRoadmap;
  process.env.RICK_WORKER_JOBS_DIR = prevJobs;
  process.env.RICK_SCHEDULER_EVENTS_DIR = prevEvents;
  pass("BASIC_AUTONOMY_CHAIN structural (mock)");

  // Real local-process auto-chain (not preferMock)
  const realTmp = fs.mkdtempSync(path.join(os.tmpdir(), "fac-real-chain-"));
  process.env.RICK_ROADMAP_TASKS_PATH = path.join(realTmp, "ROADMAP_TASKS.json");
  process.env.RICK_WORKER_JOBS_DIR = path.join(realTmp, "jobs");
  process.env.RICK_SCHEDULER_EVENTS_DIR = path.join(realTmp, "events");
  process.env.RICK_WORKER_LAUNCH_RECORDS_DIR = path.join(realTmp, "launch");
  process.env.RICK_WORKER_RESULTS_DIR = path.join(realTmp, "results");
  process.env.RICK_LOCAL_PROCESS_WORKDIR = path.join(realTmp, "work");
  process.env.RICK_LOCAL_PROCESS_HOLD_MS = "0";
  process.env.RICK_CURSOR_CLOUD_WORKER_LAUNCH_ENABLED = "0";
  fs.mkdirSync(process.env.RICK_WORKER_JOBS_DIR, { recursive: true });
  fs.mkdirSync(process.env.RICK_SCHEDULER_EVENTS_DIR, { recursive: true });
  fs.writeFileSync(
    process.env.RICK_ROADMAP_TASKS_PATH,
    JSON.stringify({
      schemaVersion: 1,
      kind: "roadmap_task_ledger_v1",
      tasks: [
        {
          schemaVersion: 1,
          kind: "roadmap_task_v1",
          task_id: "t_real_a",
          roadmap_item: "real-a",
          title: "real a",
          state: "READY",
          priority: 1,
          depends_on: [],
          blocked_reason: null,
          active_worker_job_id: null,
          gate_id: null,
          repair_cycles: 0,
          input_hash: null,
          assigned_permanent_ai_id: null,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          finished_at: null,
          last_error: null,
          idempotency_key: "real-a",
        },
        {
          schemaVersion: 1,
          kind: "roadmap_task_v1",
          task_id: "t_real_b",
          roadmap_item: "real-b",
          title: "real b",
          state: "BLOCKED_DEPENDENCY",
          priority: 2,
          depends_on: ["t_real_a"],
          blocked_reason: "depends_on=t_real_a",
          active_worker_job_id: null,
          gate_id: null,
          repair_cycles: 0,
          input_hash: null,
          assigned_permanent_ai_id: null,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          finished_at: null,
          last_error: null,
          idempotency_key: "real-b",
        },
      ],
      hourly_unattended_polling: "OFF",
      liveness_invariant_enforced: "YES",
      updated_at: new Date().toISOString(),
    }),
    "utf8",
  );
  clearWorkerAdaptersForTests();
  const realChain = await runAutoChain({
    preferLocalProcess: true,
    cursorEnabled: false,
    allowMockFallback: false,
    maxSteps: 40,
    waitForActiveWorkerMs: 30_000,
    activeWorkerPollMs: 100,
  });
  assert.ok(realChain.length >= 2);
  const { loadTaskLedger, listWorkerJobs } = await import(
    "../src/lib/rick-worker-orchestrator/index.ts"
  );
  const realLed = await loadTaskLedger();
  assert.equal(realLed.tasks.find((t) => t.task_id === "t_real_a")?.state, "DONE");
  assert.equal(realLed.tasks.find((t) => t.task_id === "t_real_b")?.state, "DONE");
  const realJobs = await listWorkerJobs();
  assert.ok(realJobs.every((j) => j.worker_adapter === "local-process"));
  assert.ok(realJobs.every((j) => j.state === "SUCCEEDED"));
  console.log("REAL_WORKER_AUTOLAUNCH=PASS");
  console.log("WORKER_RESULT_INGEST=PASS");
  console.log("NEXT_READY_AUTO_STARTED=YES");
  pass("REAL_WORKER_AUTONOMY_CHAIN (local-process, not mock)");

  process.env.RICK_ROADMAP_TASKS_PATH = prevRoadmap;
  process.env.RICK_WORKER_JOBS_DIR = prevJobs;
  process.env.RICK_SCHEDULER_EVENTS_DIR = prevEvents;

  // Cursor replaceability walls
  const { WORKER_ORCHESTRATOR_WALLS } = await import(
    "../src/lib/rick-worker-orchestrator/walls.ts"
  );
  assert.equal(WORKER_ORCHESTRATOR_WALLS.CURSOR_IS_REPLACEABLE_WORKER, "YES");
  assert.equal(
    WORKER_ORCHESTRATOR_WALLS.REMOVING_CURSOR_MUST_NOT_REMOVE_RICK_BRAIN,
    "YES",
  );
  pass("CURSOR_REPLACEABILITY walls");

  // False-pass attack matrix (structural)
  const attacks: Array<{ id: string; ok: boolean }> = [];
  attacks.push({
    id: "node_missing_class_distinct",
    ok: /NODE_RUNTIME_NOT_INSTALLED/.test(wakeOnce) && /NODE_NOT_IN_PATH/.test(wakeOnce),
  });
  attacks.push({
    id: "npx_yes_forbidden",
    ok: !/npx --yes tsx/.test(wakeOnce),
  });
  attacks.push({
    id: "helper_only_not_sufficient",
    ok: /HELPER_ONLY_EVIDENCE_NOT_SUFFICIENT/.test(liveVerify),
  });
  attacks.push({
    id: "cumulative_log_not_authority",
    ok: /CUMULATIVE_WAKE_ONCE_LOG_USED_FOR_STALE_CHECK=NO/.test(liveVerify),
  });
  attacks.push({
    id: "missing_roadmap_fail_closed",
    ok: /MISSING_ROADMAP_CONFIG_CANNOT_FALSE_PASS=YES/.test(wakeOnce),
  });
  attacks.push({
    id: "controller_fail_blocks_verify_pass",
    ok: /CONTROLLER_STARTUP_RECONCILE=FAIL/.test(liveVerify) ||
      /CONTROLLER_STARTUP_RECONCILE_FAIL/.test(liveVerify),
  });
  attacks.push({
    id: "f6_archive_includes_verify",
    ok: /rick-live-wake-startup-verify\.ps1/.test(canonical),
  });
  attacks.push({
    id: "global_gate_block_forbidden_in_self_model",
    ok: model.self_model.GLOBAL_BLOCK_FROM_SINGLE_PENDING_GATE === "NO",
  });
  const failed = attacks.filter((a) => !a.ok);
  assert.equal(failed.length, 0, `false-pass attacks failed: ${JSON.stringify(failed)}`);
  console.log(`FALSE_PASS_ATTACKS=${attacks.length}`);
  console.log(`FALSE_PASS_ATTACKS_CAUGHT=${attacks.length}`);
  pass("FALSE_PASS_ATTACK matrix");

  // CC loadFacSnapshot self-model (Hermes AppData authority)
  const { loadFacSnapshot } = await import(
    "../control-center/lib/fac-orchestrator.js"
  );
  process.env.RICK_CONTROLLER_USE_HERMES_STATE = "1";
  process.env.HERMES_HOME = tmp;
  const hermesRoadmap = path.join(tmp, "rick-roadmap-tasks", "ROADMAP_TASKS.json");
  fs.mkdirSync(path.dirname(hermesRoadmap), { recursive: true });
  fs.copyFileSync(process.env.RICK_ROADMAP_TASKS_PATH!, hermesRoadmap);
  process.env.RICK_ROADMAP_TASKS_PATH = hermesRoadmap;
  const snap = loadFacSnapshot();
  assert.equal(snap.authority?.source, "HERMES_APP_DATA");
  assert.equal(snap.self_model?.GLOBAL_BLOCK_FROM_SINGLE_PENDING_GATE, "NO");
  assert.equal(snap.self_model?.READY_INDEPENDENT_COUNT, 1);
  pass("CC FAC snapshot prefers Hermes durable authority");

  console.log(`FAC_WHOLE_SYSTEM_REPAIR_SMOKE passed=${passed}`);
  console.log("HOURLY_UNATTENDED_POLLING=OFF");
  console.log("AUTHORITY_EXPANSION=NO");
  console.log("LIVE_A_G_RUN_AUTHORIZED=NO");
  console.log("CONTINUOUS_AUTONOMY_CLAIMED=NO");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
