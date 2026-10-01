#!/usr/bin/env npx tsx
/**
 * Autonomous Roadmap MVP + Discord Human Gate — Slice A smoke.
 * No live Discord send. No BOG open. No channel ID invention.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";
import {
  applyDiscordDecision,
  assertLiveDispatchAllowed,
  bindVerifiedApprovalsChannelId,
  consumeHumanGateOnce,
  createDurableHumanGate,
  loadHumanGate,
  revalidateExactGate,
  unresolvedApprovalsChannelBinding,
  HUMAN_GATE_CHANNEL_NAME,
} from "../src/lib/rick-discord-human-gate";
import {
  generateCompleteArtifact,
  verifyCompleteB64,
} from "../src/lib/rick-complete-artifact";
import {
  isRequestChangesVerdict,
  normalizeSupervisorVerdict,
  toExternalVerdictLabel,
} from "../src/lib/rick-development-supervisor/verdict-alias";

async function main(): Promise<void> {
  console.log("=== Autonomous Roadmap MVP + Discord Human Gate smoke ===\n");

  assert.equal(BUSINESS_OPERATIONS_GATE, true);
  console.log("PASS BUSINESS_OPERATIONS_GATE CLOSED");

  assert.equal(HUMAN_GATE_CHANNEL_NAME, "#ricks-approvals");
  const unresolved = unresolvedApprovalsChannelBinding();
  assert.equal(unresolved.human_gate_channel_verified, false);
  assert.equal(unresolved.live_gate_dispatch, "WAITING_EXTERNAL_DEPENDENCY");
  assert.equal(assertLiveDispatchAllowed(unresolved).ok, false);
  console.log("PASS unresolved channel binding fail-closed (no invent)");

  const bad = bindVerifiedApprovalsChannelId("not-a-snowflake");
  assert.equal(bad.human_gate_channel_verified, false);
  const okBind = bindVerifiedApprovalsChannelId("123456789012345678");
  assert.equal(okBind.human_gate_channel_verified, true);
  assert.equal(okBind.live_gate_dispatch, "READY");
  console.log("PASS channel ID bind accepts snowflake only");

  assert.equal(normalizeSupervisorVerdict("REQUEST_CHANGES"), "REVISE");
  assert.equal(isRequestChangesVerdict("REQUEST_CHANGES"), true);
  assert.equal(toExternalVerdictLabel("REVISE"), "REQUEST_CHANGES");
  assert.equal(normalizeSupervisorVerdict("APPROVE"), "APPROVE");
  console.log("PASS REQUEST_CHANGES ↔ REVISE alias");

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dhg-"));
  process.env.RICK_DISCORD_HUMAN_GATE_DIR = dir;

  const head = "7f2a5f7b1a7dc5df39684373101881338e32f2de";
  const diff =
    "5013db26959e59375c2e8d6627d1d6b9901319ae1b0091bd6c81a7ab47278fab";
  const current = {
    currentPr: 376,
    currentRemoteHead: head,
    currentDiffSha256: diff,
    supervisorApprovedHead: head,
    supervisorApprovedDiffSha256: diff,
    supervisorVerdict: "APPROVE",
    requiredTestsPass: true,
    branchChangedAfterApproval: false,
  };

  const gate = await createDurableHumanGate({
    run_id: "run_smoke_1",
    requested_action: "MERGE_PR",
    scope: "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD",
    roadmap_item: "10",
    task_id: "mvp-slice-a",
    pr_number: 376,
    branch: "cursor/test",
    bound_head: head,
    bound_diff_sha256: diff,
    supervisor_review_id: "sup_smoke",
    supervisor_verdict: "APPROVE",
    channelBinding: unresolved,
  });
  assert.equal(gate.status, "PENDING");
  assert.equal(gate.human_gate_channel_verified, false);
  console.log("PASS durable gate created PENDING before Discord notify");

  await applyDiscordDecision(gate.gate_id, "APPROVE", "MICHAEL");
  const approved = await loadHumanGate(gate.gate_id);
  assert.ok(approved);
  assert.equal(approved!.status, "APPROVED");
  assert.equal(revalidateExactGate(approved!, current).ok, true);
  console.log("PASS approve + exact revalidate");

  const staleTry = await consumeHumanGateOnce(gate.gate_id, {
    ...current,
    currentRemoteHead: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  });
  assert.equal(staleTry.ok, false);
  assert.equal(staleTry.reason, "CURRENT_REMOTE_HEAD_MISMATCH");
  assert.equal((await loadHumanGate(gate.gate_id))!.status, "STALE");
  console.log("PASS mismatch → DO_NOT_EXECUTE + MARK_GATE_STALE");

  const gate2 = await createDurableHumanGate({
    run_id: "run_smoke_2",
    requested_action: "MERGE_PR",
    scope: "ONLY_MERGE",
    pr_number: 376,
    branch: "cursor/test",
    bound_head: head,
    bound_diff_sha256: diff,
    supervisor_review_id: "sup_smoke2",
    supervisor_verdict: "APPROVE",
  });
  await applyDiscordDecision(gate2.gate_id, "APPROVE", "MICHAEL");
  const cons = await consumeHumanGateOnce(gate2.gate_id, current);
  assert.equal(cons.ok, true);
  if (cons.ok) {
    assert.equal(cons.gate.status, "CONSUMED");
    assert.ok(cons.execution_receipt_id);
  }
  const replay = await consumeHumanGateOnce(gate2.gate_id, current);
  assert.equal(replay.ok, false);
  assert.equal(replay.reason, "APPROVAL_USED");
  console.log("PASS one-time consume + replay rejected");

  const repo = process.cwd();
  const base = "0522bba7abad20bbd9e9909f93da36b9d7003b93";
  const tip = "c09127d3617d0a877959dc133b8aff778dfb7004";
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "complete-"));
  const art = generateCompleteArtifact({
    repoDir: repo,
    baseCommit: base,
    headCommit: tip,
    outDir: out,
    expectedRemoteHead: tip,
  });
  assert.ok(art.completeDiffBytes > 0);
  assert.equal(art.changedFiles, 4);
  assert.equal(verifyCompleteB64(art.b64Path, art.completeDiffSha256).ok, true);
  console.log("PASS COMPLETE .patch/.b64 generate + decode verify");

  console.log("\nALL SMOKES PASS");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
