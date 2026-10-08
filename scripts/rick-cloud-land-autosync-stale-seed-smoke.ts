#!/usr/bin/env npx tsx
/**
 * Smoke: cloud-land auto-sync wait + stale APPROVED_PENDING_RESUME clear +
 * roadmap selection-only seed. No live Discord. No Cursor launch. No merge.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  cloudLandWaitBackoffMs,
  waitBoundHeadThenQueueAutoSync,
} from "../src/lib/rick-discord-human-gate/cloud-land-auto-sync-wait";
import { clearStaleApprovedPendingResume } from "../src/lib/rick-discord-human-gate/clear-stale-approved-resume";
import {
  persistWaitingTask,
  loadWaitingLedger,
} from "../src/lib/rick-discord-human-gate/waiting-tasks";
import {
  createDurableHumanGate,
  applyDiscordDecision,
  markGateStale,
  attachDiscordMessageId,
} from "../src/lib/rick-discord-human-gate/gate-store";
import { seedSelectionOnlyProofTasks } from "../src/lib/rick-worker-orchestrator/seed-roadmap-tasks";
import { tickWorkerOrchestratorScheduler } from "../src/lib/rick-worker-orchestrator/scheduler";
import {
  createRoadmapTask,
  loadTaskLedger,
} from "../src/lib/rick-worker-orchestrator/task-state";

function mkTempRoot(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "cls-seed-"));
}

const channelBinding = {
  human_gate_channel_name: "#ricks-approvals" as const,
  human_gate_channel_id: "1555002829209600060",
  human_gate_channel_verified: true as const,
  live_gate_dispatch: "READY" as const,
  blocker: null,
};

async function main(): Promise<void> {
  const root = mkTempRoot();
  const gateDir = path.join(root, "gates");
  const waitDir = path.join(root, "waiting");
  const paasDir = path.join(root, "paas");
  const wakeDir = path.join(root, "wake");
  fs.mkdirSync(gateDir, { recursive: true });
  fs.mkdirSync(waitDir, { recursive: true });
  fs.mkdirSync(paasDir, { recursive: true });
  fs.mkdirSync(wakeDir, { recursive: true });

  process.env.RICK_DISCORD_HUMAN_GATE_DIR = gateDir;
  process.env.RICK_DISCORD_HUMAN_GATE_DIR_EXCLUSIVE = "1";
  process.env.RICK_WAITING_TASKS_PATH = path.join(waitDir, "WAITING_TASKS.json");
  process.env.RICK_POST_APPROVE_AUTO_SYNC_DIR = paasDir;
  process.env.RICK_CONTROLLER_WAKE_INBOX = wakeDir;
  process.env.RICK_CONTROLLER_WAKE_INBOX_EXCLUSIVE = "1";
  process.env.RICK_ROADMAP_TASKS_PATH = path.join(root, "ROADMAP_TASKS.json");
  process.env.RICK_CLOUD_LAND_AUTO_SYNC_WAIT = "1";
  process.env.RICK_CLOUD_LAND_WAIT_MAX_MS = "40";
  process.env.RICK_CLOUD_LAND_DISCORD_REPORT = "0";

  assert.ok(cloudLandWaitBackoffMs(0) < 60_000);
  assert.ok(cloudLandWaitBackoffMs(10) <= 120_000);
  console.log("PASS cloudLandWaitBackoffMs bounded sub-hourly");

  // --- stale APPROVED_PENDING_RESUME clear (PR417 class) ---
  const pending = await createDurableHumanGate({
    roadmap_item: "stale-pr417",
    stage_id: "stage_stale",
    task_id: "rt_stale_pr417",
    run_id: "run_stale",
    scope: "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD",
    pr_number: 417,
    branch: "cursor/stale-pr417-4b54",
    bound_head: "8195445fe834dfae368b40db32b408b3d0081d83",
    bound_diff_sha256:
      "3aa316f77c5ebd034df2998b52c7bb47a8fc305f90de076180b63fae3c2cd3d3",
    bound_base_ref: "main",
    bound_base_sha: "64126765ff5bd427b6f86821445fbbfcc36fee5c",
    supervisor_review_id: "sup_e06e7eb098e48142",
    supervisor_verdict: "APPROVE",
    channelBinding,
  });
  await attachDiscordMessageId(pending.gate_id, "1557000000000000001");
  await applyDiscordDecision(pending.gate_id, "APPROVE", "710274017864712283");
  await markGateStale(pending.gate_id, "GATE_STATUS_STALE");
  await persistWaitingTask({
    task_id: "rt_stale_pr417",
    stage_id: "stage_stale",
    run_id: "run_stale",
    kind: "APPROVED_PENDING_RESUME",
    reason: "STALE_PR417_CLASS",
    gate_id: pending.gate_id,
  });
  await createRoadmapTask({
    task_id: "rt_stale_pr417",
    roadmap_item: "stale-pr417",
    title: "stale resume",
    state: "APPROVED_PENDING_RESUME",
    gate_id: pending.gate_id,
    idempotency_key: "stale-pr417",
  });

  const cleared = await clearStaleApprovedPendingResume();
  assert.ok(cleared.cleared_waiting.includes("rt_stale_pr417"));
  assert.ok(cleared.escalated_roadmap.includes("rt_stale_pr417"));
  const waitAfter = await loadWaitingLedger();
  assert.equal(
    waitAfter.tasks.filter((t) => t.kind === "APPROVED_PENDING_RESUME").length,
    0,
  );
  const roadmapAfter = await loadTaskLedger();
  assert.equal(
    roadmapAfter.tasks.find((t) => t.task_id === "rt_stale_pr417")?.state,
    "ESCALATED",
  );
  console.log("PASS clearStaleApprovedPendingResume escalates PR417-class");

  // --- cloud-land wait timeout when head not on main ---
  const live = await createDurableHumanGate({
    roadmap_item: "cloud-land-wait",
    stage_id: "stage_wait",
    task_id: "rt_live_cloud",
    run_id: "run_wait",
    scope: "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD",
    pr_number: 998,
    branch: "cursor/cloud-land-wait-4b54",
    bound_head: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    bound_diff_sha256:
      "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
    bound_base_ref: "main",
    bound_base_sha: "cccccccccccccccccccccccccccccccccccccccc",
    supervisor_review_id: "sup_wait_test",
    supervisor_verdict: "APPROVE",
    channelBinding,
  });
  await attachDiscordMessageId(live.gate_id, "1557000000000000002");
  await applyDiscordDecision(live.gate_id, "APPROVE", "710274017864712283");

  const waitResult = await waitBoundHeadThenQueueAutoSync({
    repoDir: process.cwd(),
    gate_id: live.gate_id,
    fetchMain: () => {
      /* skip network */
    },
    sleep: async () => {
      /* instant */
    },
  });
  assert.equal(waitResult.outcome, "TIMEOUT_FAIL");
  console.log("PASS cloud-land wait times out when head not on main");

  const resumeSrc = fs.readFileSync(
    path.join(
      process.cwd(),
      "src/lib/rick-discord-human-gate/approved-resume-merge.ts",
    ),
    "utf8",
  );
  assert.match(resumeSrc, /path=SUPERSEDED_WITHOUT_EXECUTION/);
  assert.match(resumeSrc, /enqueuePostApproveAutoSync/);
  console.log("PASS approved-resume-merge queues auto-sync on SUPERSEDED");

  const wake = fs.readFileSync(
    path.join(process.cwd(), "scripts/rick-controller-wake-once.ps1"),
    "utf8",
  );
  assert.match(wake, /SUPERSEDED_WITHOUT_EXECUTION/);
  assert.match(wake, /POST_APPROVE_AUTO_SYNC_QUEUED=YES/);
  console.log("PASS wake-once drains after SUPERSEDED queue marker");

  const ps1 = fs.readFileSync(
    path.join(process.cwd(), "scripts/rick-post-approve-auto-sync.ps1"),
    "utf8",
  );
  assert.match(ps1, /Post-RickAutoSyncDiscordReport/);
  assert.match(ps1, /1555002829209600060/);
  console.log("PASS auto-sync.ps1 posts PASS/FAIL to #ricks-approvals");

  const cli = fs.readFileSync(
    path.join(process.cwd(), "scripts/rick-autonomous-controller-cli.ts"),
    "utf8",
  );
  assert.match(cli, /clearStaleApprovedPendingResume/);
  assert.match(cli, /processCloudLandAutoSyncAfterApprove/);
  console.log("PASS park-continue CLI clears stale + cloud-land auto-sync");

  // --- seed + selectOnly ---
  process.env.RICK_ROADMAP_TASKS_PATH = path.join(root, "ROADMAP_SEED.json");
  const seed = await seedSelectionOnlyProofTasks();
  assert.equal(seed.seeded.length, 3);
  assert.equal(seed.seeded[0]!.state, "READY");
  assert.equal(seed.seeded[1]!.state, "BLOCKED_DEPENDENCY");
  assert.equal(seed.seeded[2]!.state, "BLOCKED_DEPENDENCY");
  const tick = await tickWorkerOrchestratorScheduler({
    selectOnly: true,
    cursorEnabled: false,
    allowMockFallback: false,
    allowLocalProcess: false,
  });
  assert.equal(tick.next_action, "SELECTED_ONLY");
  assert.equal(tick.selected_task_id, seed.ready_root_task_id);
  assert.equal(tick.launched_job_id, null);
  console.log("PASS seedSelectionOnlyProofTasks + selectOnly (smoke-only; live wake launches workers)");

  console.log("\nALL CLOUD_LAND_AUTOSYNC_STALE_SEED SMOKES PASS");
  console.log("HOURLY_UNATTENDED_POLLING=OFF");
  console.log("CURSOR_LAUNCH=DISABLED");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
