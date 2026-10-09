#!/usr/bin/env npx tsx
/**
 * Smoke: Rick human-gate policy SSOT — classify, quiet hours, batching, enforce.
 * No live Discord. No merge.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  classifyHumanGateAction,
  enforceHumanGatePolicy,
  isQuietHours,
  mayPostGateNow,
  planSameKindDispatch,
  applyBatchRevalidationDrops,
  buildHumanGateBatch,
  buildHumanGatePolicyDocument,
  enqueueQuietHoursGate,
  listQuietHoursQueue,
  flushQuietHoursQueueToBatches,
  encodeBatchCustomId,
  decodeBatchCustomId,
  GATED_POLICY_KINDS,
  ALONE_POLICY_KINDS,
  QUIET_HOURS,
} from "../src/lib/rick-human-gate-policy";
import {
  selectNextGateForAutoDispatch,
  createDurableHumanGate,
  VERIFIED_RICKS_APPROVALS_CHANNEL_ID,
} from "../src/lib/rick-discord-human-gate";

function pass(msg: string): void {
  console.log(`PASS ${msg}`);
}

async function main(): Promise<void> {
  const doc = buildHumanGatePolicyDocument();
  assert.equal(doc.unknownDefault, "REQUIRES_GATE");
  assert.equal(doc.quietHours.timezone, "America/Indianapolis");
  assert.equal(doc.quietHours.startHour, 22);
  assert.equal(doc.quietHours.endHour, 7);
  assert.equal(doc.sections[0].items.length, 8);
  assert.equal(GATED_POLICY_KINDS.length, 9); // 8 + UNKNOWN
  assert.equal(ALONE_POLICY_KINDS.length, 5);
  pass("policy document SSOT shape");

  // Gated classifications
  assert.equal(
    classifyHumanGateAction({ requestedAction: "MERGE_APPROVED_PR" }).policyKind,
    "LAND_ON_MAIN",
  );
  assert.equal(
    classifyHumanGateAction({ textBlob: "purchase a new paid plan" }).verdict,
    "REQUIRES_GATE",
  );
  assert.equal(
    classifyHumanGateAction({ textBlob: "publish video to YouTube" }).policyKind,
    "PUBLIC_OUTSIDE_WORLD",
  );
  assert.equal(
    classifyHumanGateAction({ textBlob: "send email to customer" }).policyKind,
    "SPEAK_AS_MICHAEL",
  );
  assert.equal(
    classifyHumanGateAction({ textBlob: "change gate rules in human-gate-policy" })
      .policyKind,
    "RICK_OWN_POWERS",
  );
  assert.equal(
    classifyHumanGateAction({ textBlob: "delete vault note permanently" })
      .policyKind,
    "DESTRUCTIVE_IRREVERSIBLE",
  );
  assert.equal(
    classifyHumanGateAction({ textBlob: "install software on Michael PC" })
      .policyKind,
    "MICHAEL_PC_SYSTEM",
  );
  assert.equal(
    classifyHumanGateAction({ textBlob: "add top-level goal to roadmap" })
      .policyKind,
    "ROADMAP_DIRECTION",
  );
  // Unknown fail-closed
  const unk = classifyHumanGateAction({ textBlob: "do the mysterious thing" });
  assert.equal(unk.verdict, "REQUIRES_GATE");
  assert.equal(unk.unknownFailClosed, true);
  pass("classify gated + unknown fail-closed");

  // Alone
  assert.equal(
    classifyHumanGateAction({ actionKind: "CODE_BRANCH_PR_TEST_SUPERVISOR" })
      .verdict,
    "ALONE",
  );
  assert.equal(
    classifyHumanGateAction({ textBlob: "open PR and run supervisor review" })
      .verdict,
    "ALONE",
  );
  pass("classify alone");

  const root = fs.mkdtempSync(path.join(os.tmpdir(), "hgp-"));
  process.env.RICK_HUMAN_GATE_POLICY_DIR = root;

  const blocked = await enforceHumanGatePolicy({
    textBlob: "merge to main now",
    summary: "should block",
  });
  assert.equal(blocked.allow, false);
  assert.equal(blocked.outcome, "BLOCK_REQUIRES_GATE");

  const alone = await enforceHumanGatePolicy({
    actionKind: "SYNC_RECOVERY_RERUN",
    summary: "sync alone logged",
  });
  assert.equal(alone.allow, true);
  assert.equal(alone.outcome, "ALLOW_ALONE");
  assert.ok(alone.aloneActivityId);
  pass("enforce block vs alone+log");

  // Quiet hours: construct a Date that is 23:00 Indianapolis via Intl search
  let quietNow: Date | null = null;
  let dayNow: Date | null = null;
  const base = Date.now();
  for (let i = 0; i < 60 * 48; i++) {
    const d = new Date(base + i * 60_000);
    if (isQuietHours(d) && !quietNow) quietNow = d;
    if (!isQuietHours(d) && !dayNow) dayNow = d;
    if (quietNow && dayNow) break;
  }
  assert.ok(quietNow && dayNow);
  assert.equal(mayPostGateNow(quietNow!).allow, false);
  assert.equal(mayPostGateNow(dayNow!).allow, true);
  assert.equal(QUIET_HOURS.timezone, "America/Indianapolis");
  pass("quiet hours mayPostGateNow");

  // Batching: same kind → DISPATCH_BATCH; drop failed revalidate only
  const gates = [
    {
      gate_id: "dhg_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      requested_action: "MERGE_APPROVED_PR",
      status: "PENDING",
      discord_message_id: null,
      pr_number: 1,
      bound_head: "a".repeat(40),
      bound_base_sha: "b".repeat(40),
      bound_diff_sha256: "c".repeat(64),
      supervisor_review_id: "sup_1",
      supervisor_verdict: "APPROVE",
    },
    {
      gate_id: "dhg_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
      requested_action: "MERGE_APPROVED_PR",
      status: "PENDING",
      discord_message_id: null,
      pr_number: 2,
      bound_head: "d".repeat(40),
      bound_base_sha: "e".repeat(40),
      bound_diff_sha256: "f".repeat(64),
      supervisor_review_id: "sup_2",
      supervisor_verdict: "APPROVE",
    },
  ];
  const plan = planSameKindDispatch(gates, dayNow!);
  assert.equal(plan.action, "DISPATCH_BATCH");
  if (plan.action === "DISPATCH_BATCH") {
    assert.equal(plan.batch.member_gate_ids.length, 2);
    const dropped = applyBatchRevalidationDrops(plan.batch, [
      { gate_id: gates[0].gate_id, ok: true },
      { gate_id: gates[1].gate_id, ok: false, reason: "HEAD_MOVED" },
    ]);
    assert.deepEqual(dropped.approvedGateIds, [gates[0].gate_id]);
    assert.deepEqual(dropped.droppedGateIds, [gates[1].gate_id]);
    assert.equal(dropped.batch.status, "PARTIAL");
  }
  const quietPlan = planSameKindDispatch(gates, quietNow!);
  assert.equal(quietPlan.action, "QUEUE_QUIET_HOURS");
  pass("same-kind batch + quiet queue plan + drop-only");

  const batch = buildHumanGateBatch({
    policyKind: "LAND_ON_MAIN",
    gates,
    now: dayNow!,
  });
  const cid = encodeBatchCustomId(batch.batch_id, "APPROVE");
  const dec = decodeBatchCustomId(cid);
  assert.ok(dec);
  assert.equal(dec!.batch_id, batch.batch_id);
  assert.equal(dec!.interaction, "APPROVE");
  pass("batch custom_id encode/decode");

  // Quiet queue enqueue + flush outside quiet hours
  await enqueueQuietHoursGate({
    gate_id: gates[0].gate_id,
    policy_kind: "LAND_ON_MAIN",
    now: quietNow!,
  });
  await enqueueQuietHoursGate({
    gate_id: gates[1].gate_id,
    policy_kind: "LAND_ON_MAIN",
    now: quietNow!,
  });
  const q = await listQuietHoursQueue({ status: "QUEUED" });
  assert.equal(q.length, 2);
  const flushStillQuiet = await flushQuietHoursQueueToBatches({
    gatesById: new Map(gates.map((g) => [g.gate_id, g])),
    now: quietNow!,
  });
  assert.equal(flushStillQuiet.flushed, false);
  const flushed = await flushQuietHoursQueueToBatches({
    gatesById: new Map(gates.map((g) => [g.gate_id, g])),
    now: dayNow!,
  });
  assert.equal(flushed.flushed, true);
  assert.equal(flushed.batches.length, 1);
  assert.equal(flushed.batches[0].member_gate_ids.length, 2);
  pass("quiet queue enqueue + flush at end of quiet hours");

  // Auto-dispatch respects quiet hours
  const gateDir = path.join(root, "gates");
  const receiptDir = path.join(root, "receipts");
  const ccDir = path.join(root, "cc");
  fs.mkdirSync(gateDir, { recursive: true });
  process.env.RICK_DISCORD_HUMAN_GATE_DIR = gateDir;
  process.env.RICK_DISCORD_HUMAN_GATE_DIR_EXCLUSIVE = "1";
  process.env.RICK_GATE_AUTO_DISPATCH_DIR = receiptDir;
  process.env.RICK_GATE_AUTO_DISPATCH_CC_DIR = ccDir;

  await createDurableHumanGate({
    roadmap_item: "hgp-smoke",
    stage_id: "hgp-smoke",
    task_id: "hgp-smoke",
    run_id: "run_hgp_smoke",
    requested_action: "MERGE_APPROVED_PR",
    scope: "TEST_ONLY_NO_PRODUCTION_MERGE",
    pr_number: 448,
    branch: "cursor/human-gate-policy-693d",
    bound_head: "1".repeat(40),
    bound_diff_sha256: "2".repeat(64),
    bound_base_ref: "main",
    bound_base_sha: "3".repeat(40),
    supervisor_review_id: "sup_hgp_smoke",
    supervisor_verdict: "APPROVE",
    channelBinding: {
      human_gate_channel_name: "#ricks-approvals",
      human_gate_channel_id: VERIFIED_RICKS_APPROVALS_CHANNEL_ID,
      human_gate_channel_verified: true,
      live_gate_dispatch: "READY",
      blocker: null,
    },
  });

  const quietDispatch = await selectNextGateForAutoDispatch({
    identity: { activationState: "ACTIVE_VERIFIED_CURRENT" },
    now: quietNow!,
    assessCurrency: () => ({ ok: true }),
  });
  assert.equal(quietDispatch.ok, false);
  assert.equal(quietDispatch.action, "QUEUE_QUIET_HOURS");
  pass("auto-dispatch quiet hours queues (no Discord post)");

  console.log("ALL PASS rick-human-gate-policy-smoke");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
