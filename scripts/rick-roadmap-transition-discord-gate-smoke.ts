#!/usr/bin/env npx tsx
/**
 * Roadmap-transition Discord human-gate adversarial smoke.
 * No live Discord. No BOG/Decision D expansion. No inventing roadmap work.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";
import {
  ALLOWED_GATED_ACTION_MERGE,
  ALLOWED_GATED_ACTION_ROADMAP_ADVANCE,
  ROADMAP_ITEM_CC_10_SLICE_2,
  ROADMAP_ITEM_CC_11,
  ROADMAP_ITEM_PHASE_9,
  ROADMAP_ITEM_PHASE_10,
  ROADMAP_TRANSITION_SCOPE,
  buildRoadmapTransitionMessageContent,
  createRoadmapTransitionGate,
  executeAuthorizedRoadmapAdvance,
  handleRoadmapTransitionInteraction,
  requestRoadmapTransitionAfterComplete,
  resolveNextExistingRoadmapItem,
  resolveVerifiedApprovalsChannelBinding,
  revalidateRoadmapTransitionGate,
  FixtureLiveDiscordTransport,
  createDurableHumanGate,
} from "../src/lib/rick-discord-human-gate";

function pass(msg: string) {
  console.log(`PASS ${msg}`);
}

async function main(): Promise<void> {
  console.log("=== Roadmap-transition Discord gate smoke ===\n");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rt-gate-"));
  process.env.RICK_DISCORD_HUMAN_GATE_DIR = dir;
  process.env.RICK_WAITING_TASKS_PATH = path.join(dir, "WAITING_TASKS.json");
  process.env.RICK_ROADMAP_ADVANCE_RECEIPT_DIR = path.join(dir, "receipts");
  process.env.RICK_ROADMAP_POSITION_PATH = path.join(dir, "ROADMAP_POSITION.json");
  process.env.RICK_OWNER_PRIORITY_PATH = path.join(dir, "OWNER_PRIORITY.json");
  process.env.RICK_HUMAN_GATE_APPROVER_IDS = "michael,MICHAEL";
  fs.writeFileSync(
    process.env.RICK_OWNER_PRIORITY_PATH,
    JSON.stringify(
      {
        schemaVersion: 1,
        kind: "owner_priority_v1",
        slice_2_started: false,
        roadmap_11_started: false,
      },
      null,
      2,
    ),
  );

  assert.equal(BUSINESS_OPERATIONS_GATE, true);
  pass("BOG remains CLOSED (constant true = gated/closed)");

  // 1) Canonical next item after Phase 9 — not Phase 10 (already built)
  const next = resolveNextExistingRoadmapItem({
    advance_from: ROADMAP_ITEM_PHASE_9,
  });
  assert.equal(next.outcome, "HUMAN_APPROVAL_REQUIRED");
  if (next.outcome === "HUMAN_APPROVAL_REQUIRED") {
    assert.equal(next.advance_to, ROADMAP_ITEM_CC_10_SLICE_2);
    assert.notEqual(next.advance_to, ROADMAP_ITEM_PHASE_10);
  }
  pass("Phase 9 → next existing = CC Roadmap #10 Slice 2 (not Phase 10 restart)");

  // 2) Merge-only createDurableHumanGate still rejects ADVANCE_ROADMAP
  await assert.rejects(
    () =>
      createDurableHumanGate({
        run_id: "r1",
        requested_action: ALLOWED_GATED_ACTION_ROADMAP_ADVANCE as unknown as typeof ALLOWED_GATED_ACTION_MERGE,
        scope: ROADMAP_TRANSITION_SCOPE,
        pr_number: 1,
        branch: "x",
        bound_head: "a".repeat(40),
        bound_diff_sha256: "b".repeat(64),
        bound_base_sha: "c".repeat(40),
        supervisor_review_id: "sup_x",
        supervisor_verdict: "APPROVE",
      }),
    /GATE_ACTION_NOT_ALLOWED/,
  );
  pass("createDurableHumanGate still merge-only (ADVANCE rejected)");

  // 3) Create transition gate + Discord UX text
  const binding = resolveVerifiedApprovalsChannelBinding();
  const transport = new FixtureLiveDiscordTransport();
  const req = await requestRoadmapTransitionAfterComplete({
    advance_from: ROADMAP_ITEM_PHASE_9,
    run_id: "run_phase9_complete",
    completed_evidence: "PHASE_9_ENGINE_COMPLETE=YES",
    transport,
    channelBinding: binding,
  });
  assert.equal(req.resolution.outcome, "HUMAN_APPROVAL_REQUIRED");
  assert.ok(req.dispatch);
  assert.equal(req.dispatch!.ok, true);
  assert.equal(req.dispatch!.gate.gate_type, "ROADMAP_TRANSITION");
  assert.equal(
    req.dispatch!.gate.requested_action,
    ALLOWED_GATED_ACTION_ROADMAP_ADVANCE,
  );
  assert.equal(req.dispatch!.gate.advance_from, ROADMAP_ITEM_PHASE_9);
  assert.equal(req.dispatch!.gate.advance_to, ROADMAP_ITEM_CC_10_SLICE_2);
  assert.equal(req.dispatch!.gate.pr_number, null);
  assert.equal(req.dispatch!.gate.walls.businessOperationsGate, "CLOSED");
  assert.equal(req.dispatch!.gate.walls.liveAuthorityDecisionD, "NOT_AUTHORIZED");
  assert.equal(req.dispatch!.gate.walls.authorityExpansion, "NO");
  assert.equal(req.dispatch!.gate.walls.hourlyUnattendedPolling, "OFF");
  assert.equal(req.waiting_task_persisted, true);

  const content = buildRoadmapTransitionMessageContent(req.dispatch!.gate);
  assert.match(content, /Rick is ready to continue the roadmap/);
  assert.match(content, /Phase 9/);
  assert.match(content, /Slice 2/);
  assert.match(content, /does NOT authorize merge/);
  assert.ok(transport.posts.length >= 1);
  pass("mint + Discord UX for Phase 9 → Slice 2");

  const gateId = req.dispatch!.gate.gate_id;
  const messageId = req.dispatch!.gate.discord_message_id!;
  const channelId = req.dispatch!.gate.human_gate_channel_id!;

  // 4) DETAILS grants no authority
  const details = await handleRoadmapTransitionInteraction({
    gate_id: gateId,
    interaction: "DETAILS",
    approver_identity: "michael",
    channel_id: channelId,
    message_id: messageId,
  });
  assert.equal(details.ok, true);
  assert.equal(details.reason, "DETAILS_NO_AUTHORITY");
  assert.equal(details.authorized, false);
  pass("DETAILS grants no authority");

  // 5) Unauthorized approver rejected
  const bad = await handleRoadmapTransitionInteraction({
    gate_id: gateId,
    interaction: "APPROVE",
    approver_identity: "stranger",
    channel_id: channelId,
    message_id: messageId,
  });
  assert.equal(bad.ok, false);
  assert.equal(bad.reason, "UNAUTHORIZED_APPROVER");
  pass("unauthorized approver rejected");

  // 6) APPROVE → execute advance → consume once → resume
  const approved = await handleRoadmapTransitionInteraction({
    gate_id: gateId,
    interaction: "APPROVE",
    approver_identity: "michael",
    channel_id: channelId,
    message_id: messageId,
  });
  assert.equal(approved.ok, true);
  assert.equal(approved.reason, "APPROVED_NOT_EXECUTED");
  assert.equal(approved.gate?.status, "APPROVED");

  const advanced = await executeAuthorizedRoadmapAdvance({
    gate_id: gateId,
    expect_advance_from: ROADMAP_ITEM_PHASE_9,
    expect_advance_to: ROADMAP_ITEM_CC_10_SLICE_2,
    fixtureWake: true,
  });
  assert.equal(advanced.ok, true);
  if (advanced.ok) {
    assert.equal(advanced.advance_to, ROADMAP_ITEM_CC_10_SLICE_2);
    assert.equal(advanced.merge_authorized, false);
    assert.equal(advanced.human_authorization_status, "CONSUMED");
    assert.equal(advanced.gate.status, "CONSUMED");
  }
  pass("APPROVE consumes once and advances only to bound next item");

  // 7) Replay rejected
  const replay = await executeAuthorizedRoadmapAdvance({
    gate_id: gateId,
    expect_advance_from: ROADMAP_ITEM_PHASE_9,
    expect_advance_to: ROADMAP_ITEM_CC_10_SLICE_2,
    fixtureWake: true,
  });
  assert.equal(replay.ok, false);
  if (!replay.ok) {
    assert.equal(replay.reason, "APPROVAL_USED");
    assert.equal(replay.do_not_advance, true);
  }
  pass("replay rejected");

  // 8) DENY parks cleanly
  const denyGate = await createRoadmapTransitionGate({
    run_id: "run_deny",
    advance_from: ROADMAP_ITEM_CC_10_SLICE_2,
    advance_to: ROADMAP_ITEM_CC_11,
    channelBinding: binding,
  });
  // attach message for interaction
  const { attachDiscordMessageId } = await import(
    "../src/lib/rick-discord-human-gate"
  );
  await attachDiscordMessageId(denyGate.gate_id, "msg_deny_1");
  const denied = await handleRoadmapTransitionInteraction({
    gate_id: denyGate.gate_id,
    interaction: "DENY",
    approver_identity: "michael",
    channel_id: denyGate.human_gate_channel_id!,
    message_id: "msg_deny_1",
  });
  assert.equal(denied.ok, true);
  assert.equal(denied.reason, "DENIED");
  assert.equal(denied.gate?.status, "DENIED");
  const noAdv = await executeAuthorizedRoadmapAdvance({
    gate_id: denyGate.gate_id,
    expect_advance_from: ROADMAP_ITEM_CC_10_SLICE_2,
    expect_advance_to: ROADMAP_ITEM_CC_11,
    fixtureWake: true,
  });
  assert.equal(noAdv.ok, false);
  if (!noAdv.ok) assert.equal(noAdv.reason, "GATE_DENIED");
  pass("DENY parks transition; no advance");

  // 9) Wrong ADVANCE_TO fails closed
  const g2 = await createRoadmapTransitionGate({
    run_id: "run_mismatch",
    advance_from: ROADMAP_ITEM_PHASE_9,
    advance_to: ROADMAP_ITEM_CC_10_SLICE_2,
    channelBinding: binding,
  });
  const { applyDiscordDecision } = await import(
    "../src/lib/rick-discord-human-gate"
  );
  await applyDiscordDecision(g2.gate_id, "APPROVE", "michael");
  const mismatch = revalidateRoadmapTransitionGate(g2, {
    advance_from: ROADMAP_ITEM_PHASE_9,
    advance_to: ROADMAP_ITEM_CC_11,
  });
  // status still PENDING on local copy — reload
  const { loadHumanGate } = await import("../src/lib/rick-discord-human-gate");
  const g2b = await loadHumanGate(g2.gate_id);
  assert.ok(g2b);
  const mismatch2 = revalidateRoadmapTransitionGate(g2b!, {
    advance_from: ROADMAP_ITEM_PHASE_9,
    advance_to: ROADMAP_ITEM_CC_11,
  });
  assert.equal(mismatch2.ok, false);
  if (!mismatch2.ok) assert.equal(mismatch2.reason, "ADVANCE_TO_MISMATCH");
  void mismatch;
  pass("ADVANCE_TO mismatch fails closed");

  // 10) Scope walls never imply merge
  assert.equal(ALLOWED_GATED_ACTION_MERGE, "MERGE_APPROVED_PR");
  assert.notEqual(ALLOWED_GATED_ACTION_ROADMAP_ADVANCE, ALLOWED_GATED_ACTION_MERGE);
  pass("roadmap ADVANCE action distinct from MERGE_APPROVED_PR");

  // 11) Windows live-dispatch packaging exposes ROADMAP_TRANSITION (transport repair)
  const livePs1 = fs.readFileSync(
    path.join(process.cwd(), "scripts/rick-discord-human-gate-live-dispatch.ps1"),
    "utf8",
  );
  assert.match(livePs1, /ROADMAP_TRANSITION_DISPATCH_SUPPORTED=YES/);
  assert.match(livePs1, /GATE_TYPE_AWARE_DISPATCH=YES/);
  assert.match(livePs1, /Rick is ready to continue the roadmap/);
  assert.equal(
    /\[Parameter\([^\]]*Mandatory\s*=\s*\$true[^\]]*\)\][^\n]*\$PrNumber\b/i.test(
      livePs1,
    ),
    false,
  );
  pass("Windows live-dispatch packages ROADMAP_TRANSITION (no mandatory PrNumber)");

  console.log("\n=== ALL ROADMAP-TRANSITION SMOKES PASSED ===");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
