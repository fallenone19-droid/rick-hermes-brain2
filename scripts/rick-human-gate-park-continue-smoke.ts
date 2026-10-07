/**
 * Human-gate park / continue / late-resume / wake-inbox state machine smoke.
 * Proves failure-class repair without live Discord / merge.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "rick-hg-park-"));
const waitPath = path.join(tmpRoot, "WAITING_TASKS.json");
const wakeInbox = path.join(tmpRoot, "controller-wake-inbox");
const wakeProcessed = path.join(tmpRoot, "controller-wake-processed");
const gateDir = path.join(tmpRoot, "discord-human-gates");
const ctrlPath = path.join(tmpRoot, "AUTONOMOUS_CONTROLLER.json");
fs.mkdirSync(wakeInbox, { recursive: true });
fs.mkdirSync(wakeProcessed, { recursive: true });
fs.mkdirSync(gateDir, { recursive: true });

process.env.RICK_WAITING_TASKS_PATH = waitPath;
process.env.RICK_ROADMAP_TASKS_PATH = path.join(tmpRoot, "ROADMAP_TASKS.json");
process.env.RICK_WORKER_JOBS_DIR = path.join(tmpRoot, "worker-jobs");
process.env.RICK_SCHEDULER_EVENTS_DIR = path.join(tmpRoot, "scheduler-events");
process.env.RICK_CONTROLLER_WAKE_INBOX = wakeInbox;
process.env.RICK_CONTROLLER_WAKE_INBOX_EXCLUSIVE = "1";
process.env.RICK_CONTROLLER_WAKE_PROCESSED = wakeProcessed;
process.env.RICK_DISCORD_HUMAN_GATE_DIR = gateDir;
process.env.RICK_CONTROLLER_DEADLINE_ARMS = path.join(tmpRoot, "deadline-arms");
process.env.RICK_CONTROLLER_DEADLINE_ARMS_EXCLUSIVE = "1";
process.env.RICK_HUMAN_GATE_FOREGROUND_WAIT_MS = "1000"; // 1s for tests
fs.mkdirSync(process.env.RICK_CONTROLLER_DEADLINE_ARMS, { recursive: true });

// Point controller state at temp via monkeypatch after import is awkward —
// reconcile uses CONTROLLER_STATE_PATH from module. We'll test scheduler pieces
// primarily; controller reconcile against real path is optional.

import {
  beginForegroundHumanWait,
  parkExpiredForegroundWaits,
  markApprovedPendingResume,
  loadWaitingLedger,
  clearWaitingTask,
  persistWaitingTask,
} from "../src/lib/rick-discord-human-gate/waiting-tasks";
import {
  enqueueControllerWake,
  listPendingWakeEvents,
  acknowledgeWakeEvent,
  classifyWakeAgainstGate,
} from "../src/lib/rick-discord-human-gate/wake-inbox";
import {
  selectNextEligibleSafeTask,
} from "../src/lib/rick-discord-human-gate/task-selector";
import {
  canEnterApprovedResume,
  describeSafeBoundary,
} from "../src/lib/rick-discord-human-gate/safe-boundary";
import {
  tickParkContinueScheduler,
  armForegroundHumanGateWait,
} from "../src/lib/rick-discord-human-gate/park-continue-scheduler";
import {
  handoffControllerResumedIsNotAuthority,
} from "../src/lib/rick-discord-human-gate/observability";
import {
  ingressExactGateBytes,
} from "../src/lib/rick-discord-human-gate/gate-ingress";
import {
  createDurableHumanGate,
  applyDiscordDecision,
  consumeHumanGateOnce,
} from "../src/lib/rick-discord-human-gate/gate-store";

let passed = 0;
function pass(name: string) {
  passed += 1;
  console.log(`PASS ${name}`);
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function main() {
  // --- WAIT PATH ---
  const t0 = new Date("2026-10-06T12:00:00.000Z");
  await armForegroundHumanGateWait({
    task_id: "task_a",
    stage_id: "stage_x",
    run_id: "run_a",
    gate_id: "dhg_aaaaaaaaaaaaaaaa",
    reason: "merge wait",
    dispatched_at: t0.toISOString(),
  });
  let ledger = await loadWaitingLedger();
  assert.equal(ledger.tasks[0].kind, "WAITING_HUMAN_FOREGROUND");
  assert.ok(ledger.tasks[0].foreground_wait_deadline_at);
  // < deadline
  const beforeDeadline = new Date(t0.getTime() + 500);
  let parked = await parkExpiredForegroundWaits({ now: beforeDeadline });
  assert.equal(parked.parked.length, 0);
  ledger = await loadWaitingLedger();
  assert.equal(ledger.tasks[0].kind, "WAITING_HUMAN_FOREGROUND");
  pass("foreground wait remains valid before deadline");

  // >= deadline
  const afterDeadline = new Date(t0.getTime() + 1500);
  parked = await parkExpiredForegroundWaits({ now: afterDeadline });
  assert.equal(parked.parked.length, 1);
  assert.equal(parked.parked[0].kind, "PARKED_AWAITING_HUMAN");
  pass(">=10m (test 1s) parks task PARKED_AWAITING_HUMAN");

  // --- SELECTION ---
  const candidates = [
    {
      task_id: "task_a",
      stage_id: "stage_x",
      owner_priority: 1,
      depends_on: [] as string[],
      safe_eligible: true,
    },
    {
      task_id: "task_b",
      stage_id: "stage_x",
      owner_priority: 2,
      depends_on: ["task_a"],
      safe_eligible: true,
    },
    {
      task_id: "task_c",
      stage_id: "stage_x",
      owner_priority: 3,
      depends_on: [] as string[],
      safe_eligible: true,
    },
  ];
  ledger = await loadWaitingLedger();
  let sel = selectNextEligibleSafeTask({
    candidates,
    waiting: ledger,
  });
  assert.equal(sel.ok, true);
  assert.equal(sel.selected?.task_id, "task_c");
  pass("parked Task A → independent Task C selectable");

  sel = selectNextEligibleSafeTask({
    candidates: candidates.filter((c) => c.task_id !== "task_c"),
    waiting: ledger,
  });
  assert.equal(sel.ok, false);
  assert.equal(sel.roadmap_exhausted, false);
  assert.match(sel.reason, /NO_ELIGIBLE_INDEPENDENT_WORK|NO_ELIGIBLE/);
  pass("Task B depends on A → not selectable; not ROADMAP_EXHAUSTED");

  // --- APPROVAL / WAKE ---
  // Create durable gate APPROVED then wake
  const gate = await createDurableHumanGate({
    roadmap_item: "TEST",
    stage_id: "stage_x",
    task_id: "task_a",
    run_id: "run_a",
    scope: "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD",
    pr_number: 414,
    branch: "cursor/test-4b54",
    bound_head: "8195445fe834dfae368b40db32b408b3d0081d83",
    bound_diff_sha256:
      "3aa316f77c5ebd034df2998b52c7bb47a8fc305f90de076180b63fae3c2cd3d3",
    bound_base_ref: "main",
    bound_base_sha: "64126765ff5bd427b6f86821445fbbfcc36fee5c",
    supervisor_review_id: "sup_e06e7eb098e48142",
    supervisor_verdict: "APPROVE",
    channelBinding: {
      human_gate_channel_name: "#ricks-approvals",
      human_gate_channel_id: "1555002829209600060",
      human_gate_channel_verified: true,
      live_gate_dispatch: "READY",
      blocker: null,
    },
  });
  // Rebind waiting task to real gate id
  await persistWaitingTask({
    ...(await loadWaitingLedger()).tasks[0],
    gate_id: gate.gate_id,
    kind: "PARKED_AWAITING_HUMAN",
  });

  const approved = await applyDiscordDecision(
    gate.gate_id,
    "APPROVE",
    "710274017864712283",
  );
  assert.equal(approved.status, "APPROVED");
  const pendingWakes = await listPendingWakeEvents();
  assert.ok(pendingWakes.some((w) => w.event.wake_reason === "HUMAN_GATE_APPROVED"));
  pass("Discord APPROVE enqueues durable wake (notification only)");

  // Duplicate wake while still pending → idempotent
  const wake2 = await enqueueControllerWake({
    wake_reason: "HUMAN_GATE_APPROVED",
    gate_id: gate.gate_id,
    task_id: "task_a",
    source: "test",
  });
  assert.equal(wake2.ok, true);
  if (wake2.ok) assert.equal(wake2.duplicate, true);
  pass("duplicate approval wake event idempotent");

  // Safe boundary while IMPLEMENT → wait
  let tick = await tickParkContinueScheduler({
    controllerPhase: "IMPLEMENT",
    candidates,
    boundedUnitCompleted: false,
  });
  assert.equal(tick.next_action, "WAIT_SAFE_BOUNDARY");
  pass("approval during active IMPLEMENT → wait safe boundary");

  // After boundary → ENTER_APPROVED_RESUME priority
  tick = await tickParkContinueScheduler({
    controllerPhase: "SELECT_NEXT",
    candidates,
    boundedUnitCompleted: true,
  });
  assert.equal(tick.next_action, "ENTER_APPROVED_RESUME");
  assert.equal(tick.selection?.selected?.task_id, "task_a");
  pass("after safe boundary → APPROVED_PENDING_RESUME has priority");

  // Wake without valid approved gate → no execution path (classify reject)
  const bogus = classifyWakeAgainstGate({
    event: {
      schemaVersion: 1,
      kind: "controller_wake_event_v1",
      event_id: "cwe_deadbeefdeadbeef",
      wake_reason: "HUMAN_GATE_APPROVED",
      gate_id: "dhg_bbbbbbbbbbbbbbbb",
      task_id: null,
      created_at: new Date().toISOString(),
      source: "test",
      authority: "NOTIFICATION_ONLY_NOT_AUTHORITY",
      forbidden_payload: {
        shell_command: null,
        merge_instruction: null,
        arbitrary_action: null,
      },
      walls: {
        businessOperationsGate: "CLOSED",
        liveAuthorityDecisionD: "NOT_AUTHORIZED",
        authorityExpansion: "NO",
        hourlyUnattendedPolling: "OFF",
      },
    },
    gateStatus: null,
  });
  assert.equal(bogus, "REJECT_NO_GATE");
  pass("wake without valid approved gate → reject");

  // Consumed replay
  const consumed = await consumeHumanGateOnce(gate.gate_id, {
    currentPr: 414,
    currentRemoteHead: gate.bound_head,
    currentDiffSha256: gate.bound_diff_sha256,
    supervisorApprovedHead: gate.bound_head,
    supervisorApprovedDiffSha256: gate.bound_diff_sha256,
    supervisorVerdict: "APPROVE",
    requiredTestsPass: true,
    branchChangedAfterApproval: false,
    currentPrBaseRef: "main",
    pinnedPrBaseRef: "main",
    currentPrBaseSha: gate.bound_base_sha,
    pinnedPrBaseSha: gate.bound_base_sha,
  });
  assert.equal(consumed.ok, true);
  const replay = await consumeHumanGateOnce(gate.gate_id, {
    currentPr: 414,
    currentRemoteHead: gate.bound_head,
    currentDiffSha256: gate.bound_diff_sha256,
    supervisorApprovedHead: gate.bound_head,
    supervisorApprovedDiffSha256: gate.bound_diff_sha256,
    supervisorVerdict: "APPROVE",
    requiredTestsPass: true,
    branchChangedAfterApproval: false,
    currentPrBaseRef: "main",
    pinnedPrBaseRef: "main",
    currentPrBaseSha: gate.bound_base_sha,
    pinnedPrBaseSha: gate.bound_base_sha,
  });
  assert.equal(replay.ok, false);
  pass("consumed gate replay rejected");

  // --- RECOVERY: restart after deadline ---
  await clearWaitingTask("task_a");
  await beginForegroundHumanWait({
    task_id: "task_r",
    stage_id: "stage_x",
    run_id: "run_r",
    gate_id: "dhg_cccccccccccccccc",
    reason: "restart test",
    dispatched_at: new Date(Date.now() - 5000).toISOString(),
  });
  const rec = await parkExpiredForegroundWaits({ now: new Date() });
  assert.equal(rec.parked[0]?.kind, "PARKED_AWAITING_HUMAN");
  pass("restart after deadline → parking occurs");

  // Multiple parked gates none lost
  await persistWaitingTask({
    task_id: "park1",
    stage_id: "s",
    run_id: "r1",
    kind: "PARKED_AWAITING_HUMAN",
    reason: "p1",
    gate_id: "dhg_1111111111111111",
    parked_at: "2026-10-06T12:00:00.000Z",
  });
  await persistWaitingTask({
    task_id: "park2",
    stage_id: "s",
    run_id: "r2",
    kind: "PARKED_AWAITING_HUMAN",
    reason: "p2",
    gate_id: "dhg_2222222222222222",
    parked_at: "2026-10-06T12:01:00.000Z",
  });
  ledger = await loadWaitingLedger();
  assert.ok(ledger.tasks.filter((t) => t.kind === "PARKED_AWAITING_HUMAN").length >= 2);
  pass("multiple parked human gates remain durable");

  // Safe boundary programmatic
  assert.equal(canEnterApprovedResume({ phase: "IMPLEMENT" }), false);
  assert.equal(canEnterApprovedResume({ phase: "SELECT_NEXT" }), true);
  assert.equal(
    canEnterApprovedResume({ phase: "IMPLEMENT", boundedUnitCompleted: true }),
    true,
  );
  assert.equal(describeSafeBoundary({ phase: "VALIDATE" }).state, "TEST_RUN");
  pass("safe boundary conditions defined");

  // Handoff honesty
  const honesty = handoffControllerResumedIsNotAuthority(
    "CONTROLLER_RESUMED=YES\n",
    "WAITING_HUMAN",
  );
  assert.equal(honesty.handoff_claims_resumed, true);
  assert.equal(honesty.durable_proves_resumed, false);
  assert.equal(honesty.executable_state_altered_by_handoff, false);
  pass("handoff CONTROLLER_RESUMED cannot alter executable state");

  // Ingress exact bytes (simulate PR414 artifact path)
  const artifactDir = path.join(tmpRoot, "artifacts");
  fs.mkdirSync(artifactDir, { recursive: true });
  const sample = {
    schemaVersion: 1,
    kind: "discord_human_gate_v1",
    gate_id: "dhg_f00af0edbcc850e4",
    gate_type: "PR_MERGE",
    status: "PENDING",
    discord_message_id: null,
  };
  const src = path.join(artifactDir, "dhg_f00af0edbcc850e4.json");
  const raw = `${JSON.stringify(sample, null, 2)}\n`;
  fs.writeFileSync(src, raw);
  const sha = createHash("sha256").update(raw).digest("hex");
  const repoRoot = path.join(tmpRoot, "repo");
  fs.mkdirSync(path.join(repoRoot, ".hermes", "development"), {
    recursive: true,
  });
  const ing = ingressExactGateBytes({
    gateId: "dhg_f00af0edbcc850e4",
    sourcePath: src,
    expectedSha256: sha,
    repoRoot,
  });
  assert.equal(ing.ok, true);
  assert.equal(ing.destSha256, sha);
  pass("exact gate ingress to allowlisted path preserves hash");

  // Ack wake
  const still = await listPendingWakeEvents();
  if (still.length) {
    const ack = await acknowledgeWakeEvent(still[0].event.event_id);
    assert.equal(ack.ok, true);
  }
  pass("wake event acknowledgement/consumption");

  console.log(`\nALL_PASS count=${passed} tmp=${tmpRoot}`);
}

main().catch((e) => {
  console.error("FAIL", e);
  process.exit(1);
});
