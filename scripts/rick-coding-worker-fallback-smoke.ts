#!/usr/bin/env npx tsx
/**
 * Coding-worker fallback chain smoke:
 * 1) Provider order config (Cursor → Claude → Ollama)
 * 2) Fallback on launch/infra failure only (not code/test fail)
 * 3) WORKER_FINISHED wake enqueue + wake-once trigger attempt
 * 4) Park-continue always reconciles worker orchestrator
 * 5) Run log + Rick run counter
 * 6) Circuit breaker threshold = 3
 * 7) selectOnly docs: live path launches; smoke path can selectOnly
 *
 * HOURLY_UNATTENDED_POLLING=OFF. BOG CLOSED. Decision D NOT_AUTHORIZED.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  clearWorkerAdaptersForTests,
  registerWorkerAdapter,
} from "../src/lib/rick-worker-orchestrator/worker-adapter";
import {
  createLocalMockWorkerAdapter,
  resetMockWorkerStore,
} from "../src/lib/rick-worker-orchestrator/adapters/local-mock-worker-adapter";
import {
  resolveCodingProviderOrder,
  DEFAULT_CODING_PROVIDER_ORDER,
  isProviderFallbackError,
  classifyFallbackReason,
  CIRCUIT_BREAKER_FAILURE_THRESHOLD,
} from "../src/lib/rick-worker-orchestrator/provider-chain";
import {
  appendWorkerRunLog,
  getWorkerRunCounter,
  listWorkerRunLogs,
} from "../src/lib/rick-worker-orchestrator/run-log";
import {
  seedCodingWorkerProofTasks,
  seedSelectionOnlyProofTasks,
} from "../src/lib/rick-worker-orchestrator/seed-roadmap-tasks";
import {
  tickWorkerOrchestratorScheduler,
  ensureDefaultAdapters,
} from "../src/lib/rick-worker-orchestrator/scheduler";
import {
  createCursorCloudWorkerAdapter,
  CURSOR_CLOUD_REPO_URL,
  cursorAgentDisplayName,
  DEFAULT_CURSOR_AGENT_ID,
} from "../src/lib/rick-worker-orchestrator/adapters/cursor-cloud-worker-adapter";
import { createClaudeCodeWorkerAdapter } from "../src/lib/rick-worker-orchestrator/adapters/claude-code-worker-adapter";
import { createOllamaCloudWorkerAdapter } from "../src/lib/rick-worker-orchestrator/adapters/ollama-cloud-worker-adapter";
import { enqueueControllerWake, listPendingWakeEvents } from "../src/lib/rick-discord-human-gate/wake-inbox";
import { resolveWakeOnceScript } from "../src/lib/rick-worker-orchestrator/trigger-wake-once";
import { AUTO_REPAIR_MAX_CYCLES } from "../src/lib/rick-worker-orchestrator/types";

function pass(msg: string): void {
  console.log(`PASS ${msg}`);
}

async function withTempEnv(fn: () => Promise<void>): Promise<void> {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "rick-cwf-"));
  const prev = { ...process.env };
  process.env.RICK_ROADMAP_TASKS_PATH = path.join(root, "ROADMAP_TASKS.json");
  process.env.RICK_WORKER_JOBS_DIR = path.join(root, "jobs");
  process.env.RICK_SCHEDULER_EVENTS_DIR = path.join(root, "events");
  process.env.RICK_WORKER_LAUNCH_RECORDS_DIR = path.join(root, "launches");
  process.env.RICK_WORKER_RESULTS_DIR = path.join(root, "results");
  process.env.RICK_WORKER_RUN_LOG_DIR = path.join(root, "run-log");
  process.env.RICK_CONTROLLER_WAKE_INBOX = path.join(root, "wake-inbox");
  process.env.RICK_CONTROLLER_WAKE_INBOX_EXCLUSIVE = "1";
  process.env.RICK_CONTROLLER_WAKE_PROCESSED = path.join(root, "wake-processed");
  process.env.RICK_ORCH_DISCORD_MODE = "fixture";
  process.env.RICK_WORKER_WAKE_TRIGGER = "0"; // don't spawn powershell in CI
  delete process.env.RICK_CURSOR_CLOUD_WORKER_LAUNCH_ENABLED;
  delete process.env.RICK_CLAUDE_CODE_WORKER_LAUNCH_ENABLED;
  delete process.env.RICK_OLLAMA_CLOUD_WORKER_LAUNCH_ENABLED;
  delete process.env.RICK_LOCAL_PROCESS_WORKER_ENABLED;
  delete process.env.RICK_CODING_WORKER_PROVIDER_ORDER;
  try {
    await fn();
  } finally {
    for (const k of Object.keys(process.env)) {
      if (!(k in prev)) delete process.env[k];
    }
    Object.assign(process.env, prev);
    clearWorkerAdaptersForTests();
    resetMockWorkerStore();
  }
}

async function main(): Promise<void> {
  console.log("=== coding-worker-fallback smoke ===");

  assert.deepEqual(
    [...DEFAULT_CODING_PROVIDER_ORDER],
    ["cursor-cloud", "claude-code", "ollama-cloud"],
  );
  assert.deepEqual(resolveCodingProviderOrder({}), [
    "cursor-cloud",
    "claude-code",
    "ollama-cloud",
  ]);
  assert.ok(
    resolveCodingProviderOrder({
      RICK_LOCAL_PROCESS_WORKER_ENABLED: "1",
    }).includes("local-process"),
  );
  process.env.RICK_CODING_WORKER_PROVIDER_ORDER = "ollama-cloud,claude-code";
  assert.deepEqual(resolveCodingProviderOrder(), [
    "ollama-cloud",
    "claude-code",
  ]);
  delete process.env.RICK_CODING_WORKER_PROVIDER_ORDER;
  pass("provider order config");

  assert.equal(CIRCUIT_BREAKER_FAILURE_THRESHOLD, 3);
  assert.equal(CIRCUIT_BREAKER_FAILURE_THRESHOLD, AUTO_REPAIR_MAX_CYCLES);
  assert.ok(isProviderFallbackError("HTTP_429"));
  assert.ok(isProviderFallbackError("CLAUDE_AUTH_FAILED"));
  assert.ok(isProviderFallbackError("OLLAMA_QUOTA_EXCEEDED"));
  assert.ok(isProviderFallbackError("LIVE_LAUNCH_DISABLED"));
  assert.equal(isProviderFallbackError("LOCAL_PROCESS_WORKER_FAILED"), false);
  assert.equal(classifyFallbackReason("HTTP_429"), "QUOTA_OR_LIMIT");
  assert.equal(classifyFallbackReason("CLAUDE_AUTH_FAILED"), "UNAVAILABLE_OR_AUTH");
  pass("fallback eligibility + circuit breaker=3");

  await withTempEnv(async () => {
    clearWorkerAdaptersForTests();
    // Reset module-level defaultsRegistered by clearing + explicit register path
    ensureDefaultAdapters({
      cursorEnabled: true,
      allowMockFallback: false,
      allowLocalProcess: true,
    });
    const { listWorkerAdapters, getWorkerAdapter } = await import(
      "../src/lib/rick-worker-orchestrator/worker-adapter"
    );
    const ids = listWorkerAdapters().map((a) => a.id);
    assert.ok(getWorkerAdapter("cursor-cloud"));
    assert.ok(getWorkerAdapter("claude-code"));
    assert.ok(getWorkerAdapter("ollama-cloud"));
    assert.ok(ids.includes("cursor-cloud"));
    assert.ok(ids.includes("claude-code"));
    assert.ok(ids.includes("ollama-cloud"));
    const cursor = createCursorCloudWorkerAdapter({
      enabled: true,
      env: {
        CURSOR_API_KEY: "",
        RICK_CURSOR_CLOUD_WORKER_LAUNCH_ENABLED: "",
      },
    });
    assert.equal(await cursor.canHandle({} as never), false);
    const claude = createClaudeCodeWorkerAdapter({
      env: { RICK_CLAUDE_CODE_WORKER_LAUNCH_ENABLED: "" },
    });
    assert.equal(await claude.canHandle(), false);
    const ollama = createOllamaCloudWorkerAdapter({
      env: {
        RICK_OLLAMA_CLOUD_WORKER_LAUNCH_ENABLED: "",
        OLLAMA_API_KEY: "",
      },
    });
    assert.equal(await ollama.canHandle(), false);
    pass("adapters registered; live launch gated");
  });

  await withTempEnv(async () => {
    clearWorkerAdaptersForTests();
    resetMockWorkerStore();
    // Simulate Cursor disabled → fall through to mock when allowed.
    registerWorkerAdapter(
      createCursorCloudWorkerAdapter({
        enabled: true,
        env: {
          CURSOR_API_KEY: "test-key",
          RICK_CURSOR_CLOUD_WORKER_LAUNCH_ENABLED: "",
        },
      }),
    );
    registerWorkerAdapter(createLocalMockWorkerAdapter());
    process.env.RICK_CODING_WORKER_PROVIDER_ORDER = "cursor-cloud,local-mock";
    process.env.RICK_ALLOW_LOCAL_MOCK_WORKER = "1";

    const seed = await seedCodingWorkerProofTasks();
    assert.equal(seed.seeded.length, 3);
    assert.equal(seed.seeded[0]!.state, "READY");
    assert.equal(seed.seeded[1]!.state, "BLOCKED_DEPENDENCY");
    assert.equal(seed.seeded[2]!.state, "BLOCKED_DEPENDENCY");
    assert.match(seed.seeded[0]!.roadmap_item, /phase9/);

    const tick = await tickWorkerOrchestratorScheduler({
      preferMock: true,
      cursorEnabled: false,
    });
    // preferMock short-circuits to mock only
    assert.ok(
      tick.next_action === "LAUNCHED" || tick.next_action === "RECONCILED",
      `expected launch via mock, got ${tick.next_action} ${tick.detail}`,
    );
    pass("phase9 seeds (3) + mock launch path");

    const counter = await getWorkerRunCounter();
    assert.ok(counter.total_runs >= 1);
    const logs = await listWorkerRunLogs(10);
    assert.ok(logs.length >= 1);
    assert.ok(logs[0]!.run_number >= 1);
    pass("run log + Rick run counter");
  });

  await withTempEnv(async () => {
    // Fallback: Cursor launch fails LIVE_LAUNCH_DISABLED → next provider
    clearWorkerAdaptersForTests();
    resetMockWorkerStore();
    registerWorkerAdapter(
      createCursorCloudWorkerAdapter({
        enabled: true,
        env: {
          CURSOR_API_KEY: "x",
          RICK_CURSOR_CLOUD_WORKER_LAUNCH_ENABLED: "0",
        },
      }),
    );
    registerWorkerAdapter(createLocalMockWorkerAdapter());
    process.env.RICK_CODING_WORKER_PROVIDER_ORDER = "cursor-cloud,local-mock";

    await seedCodingWorkerProofTasks();
    // First tick: cursor canHandle false (live disabled) → mock selected
    const tick = await tickWorkerOrchestratorScheduler({
      allowMockFallback: true,
    });
    // With canHandle false on cursor, selectCompatibleAdapter picks mock
    assert.ok(
      tick.next_action === "LAUNCHED" ||
        tick.detail.includes("local-mock") ||
        tick.launched_job_id,
      `fallback path: ${tick.next_action} ${tick.detail}`,
    );
    pass("infra fallback skips disabled Cursor to next provider");
  });

  await withTempEnv(async () => {
    const w1 = await enqueueControllerWake({
      wake_reason: "WORKER_FINISHED",
      task_id: "rt_task_aaa",
      source: "worker_orchestrator",
    });
    const w2 = await enqueueControllerWake({
      wake_reason: "WORKER_FINISHED",
      task_id: "rt_task_bbb",
      source: "worker_orchestrator",
    });
    assert.equal(w1.ok, true);
    assert.equal(w2.ok, true);
    if (w1.ok && w2.ok) {
      assert.equal(w1.duplicate, false);
      assert.equal(w2.duplicate, false);
    }
    const pending = await listPendingWakeEvents();
    const wf = pending.filter((p) => p.event.wake_reason === "WORKER_FINISHED");
    assert.ok(wf.length >= 2, "distinct task_ids must not dedupe WORKER_FINISHED");
    pass("WORKER_FINISHED wake dedupe is per-task");
  });

  // Structural: continuous-controller always ticks worker orchestrator
  const cc = fs.readFileSync(
    path.join(
      process.cwd(),
      "src/lib/rick-development-supervisor/continuous-controller.ts",
    ),
    "utf8",
  );
  assert.match(cc, /ALWAYS reconcile \+ tick worker orchestrator/);
  assert.ok(
    !cc.includes('tick.next_action === "SELECT_ELIGIBLE"') ||
      cc.indexOf("ALWAYS reconcile") <
        cc.indexOf("tickWorkerOrchestratorScheduler"),
  );
  pass("park-continue always reconciles worker orchestrator");

  // selectOnly smoke still works via legacy seed
  await withTempEnv(async () => {
    clearWorkerAdaptersForTests();
    const seed = await seedSelectionOnlyProofTasks();
    assert.equal(seed.seeded.length, 3);
    const tick = await tickWorkerOrchestratorScheduler({
      selectOnly: true,
      cursorEnabled: false,
      allowMockFallback: false,
      allowLocalProcess: false,
    });
    assert.equal(tick.next_action, "SELECTED_ONLY");
    assert.equal(tick.launched_job_id, null);
    pass("selectOnly remains smoke-only (docs corrected)");
  });

  // wake-once script resolvable from repo
  assert.ok(resolveWakeOnceScript(), "wake-once.ps1 present in repo");
  pass("wake-once script resolve");

  await appendWorkerRunLog({
    task_id: "rt_smoke",
    roadmap_item: "smoke",
    worker_job_id: null,
    provider: "test",
    adapter_id: "test",
    started_at: new Date().toISOString(),
    finished_at: new Date().toISOString(),
    duration_ms: 1,
    outcome: "SUCCEEDED",
    fallback_reason: null,
    error_type: null,
    summary: "smoke marker",
  });

  const calls: Array<{ method: string; path: string; body?: unknown }> = [];
  const fresh = createCursorCloudWorkerAdapter({
    enabled: true,
    env: {
      CURSOR_API_KEY: "test-key",
      RICK_CURSOR_CLOUD_WORKER_LAUNCH_ENABLED: "1",
    },
    transport: {
      async request(opts) {
        calls.push(opts);
        return {
          status: 201,
          json: {
            agent: { id: "bc-fresh-task" },
            run: { id: "run-fresh-task", status: "CREATING" },
          },
        };
      },
    },
  });
  const launched = await fresh.launch({
    task: {
      schemaVersion: 1,
      kind: "roadmap_task_v1",
      task_id: "rt_nav",
      roadmap_item: "cc-nav-coming-soon",
      title: "Coming soon",
      state: "READY",
      priority: 1,
      depends_on: [],
      blocked_reason: null,
      active_worker_job_id: null,
      gate_id: null,
      repair_cycles: 0,
      input_hash: null,
      assigned_permanent_ai_id: null,
      created_at: "2026-10-10T00:00:00.000Z",
      updated_at: "2026-10-10T00:00:00.000Z",
      finished_at: null,
      last_error: null,
      idempotency_key: "k",
    },
    prompt_text: "move empty pages",
    idempotency_key: "launch:1",
  });
  assert.equal(launched.ok, true);
  assert.equal(launched.worker_agent_id, "bc-fresh-task");
  assert.equal(calls.length, 1);
  assert.equal(calls[0]!.method, "POST");
  assert.equal(calls[0]!.path, "/agents");
  const body = calls[0]!.body as {
    name: string;
    repos: Array<{ url: string; startingRef: string }>;
  };
  assert.equal(body.name, cursorAgentDisplayName("cc-nav-coming-soon"));
  assert.equal(body.name, "rick: cc-nav-coming-soon");
  assert.equal(body.repos[0]!.url, CURSOR_CLOUD_REPO_URL);
  assert.equal(body.repos[0]!.startingRef, "main");
  assert.ok(!calls[0]!.path.includes(DEFAULT_CURSOR_AGENT_ID));
  pass("cursor launch creates a fresh named agent");

  console.log("\nALL CODING_WORKER_FALLBACK SMOKES PASS");
  console.log("HOURLY_UNATTENDED_POLLING=OFF");
  console.log("PROVIDER_ORDER=cursor-cloud,claude-code,ollama-cloud");
  console.log("FALLBACK=INFRA_ONLY");
  console.log("CIRCUIT_BREAKER=3");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
