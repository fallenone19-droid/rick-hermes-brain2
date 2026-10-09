#!/usr/bin/env npx tsx
/**
 * Smoke: planner ignores non-PR / APPROVED / CONSUMED gates → NO_PENDING_GATE_READY
 * (maps to AUTO_DISPATCH=PASS_NOTHING_PENDING). Does not return PR_BASE_REF_NOT_MAIN
 * for leftover non-merge gates.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  createDurableHumanGate,
  isIgnorableAutoDispatchSkip,
  selectNextGateForAutoDispatch,
  verifyPendingGateForAutoDispatch,
} from "../src/lib/rick-discord-human-gate";
import { createHash } from "node:crypto";

function pass(m: string): void {
  console.log(`PASS ${m}`);
}

async function main(): Promise<void> {
  assert.equal(isIgnorableAutoDispatchSkip("GATE_STATUS_CONSUMED"), true);
  assert.equal(isIgnorableAutoDispatchSkip("GATE_STATUS_APPROVED"), true);
  assert.equal(isIgnorableAutoDispatchSkip("NOT_MERGE_ACTION"), true);
  assert.equal(isIgnorableAutoDispatchSkip("NOT_PR_MERGE_GATE"), true);
  assert.equal(isIgnorableAutoDispatchSkip("PR_BASE_REF_NOT_MAIN"), false);
  assert.equal(isIgnorableAutoDispatchSkip("CHANNEL_MISMATCH"), false);
  pass("isIgnorableAutoDispatchSkip taxonomy");

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rick-ad-ignore-"));
  const gateDir = path.join(tmp, "gates");
  const receiptDir = path.join(tmp, "receipts");
  const ccDir = path.join(tmp, "cc");
  fs.mkdirSync(gateDir, { recursive: true });
  fs.mkdirSync(receiptDir, { recursive: true });
  fs.mkdirSync(ccDir, { recursive: true });
  process.env.RICK_DISCORD_HUMAN_GATE_DIR = gateDir;
  process.env.RICK_DISCORD_HUMAN_GATE_DIR_EXCLUSIVE = "1";
  process.env.RICK_GATE_AUTO_DISPATCH_DIR = receiptDir;
  process.env.RICK_AUTO_DISPATCH_CC_DIR = ccDir;
  delete process.env.HERMES_HOME;
  delete process.env.LOCALAPPDATA;

  const channelBinding = {
    human_gate_channel_name: "#ricks-approvals",
    human_gate_channel_id: "1555002829209600060",
    human_gate_channel_verified: true,
    live_gate_dispatch: "READY" as const,
    blocker: null,
  };

  // Non-merge / non-PR style gate (repro: dhg_82d665f… class) with bad base ref.
  const nonPr = {
    schemaVersion: 1 as const,
    kind: "discord_human_gate_v1" as const,
    gate_id: "dhg_82d665f254cb57e9",
    gate_type: "ROADMAP_TRANSITION" as const,
    roadmap_item: "legacy-nonpr",
    stage_id: "legacy",
    task_id: "legacy",
    run_id: "legacy-nonpr",
    requested_action: "ACK_ROADMAP_TRANSITION",
    scope: "OTHER",
    pr_number: null,
    branch: null,
    bound_head: "a".repeat(40),
    bound_diff_sha256: "b".repeat(64),
    bound_base_ref: "develop",
    bound_base_sha: "c".repeat(40),
    supervisor_review_id: "sup_legacy",
    supervisor_verdict: "APPROVE",
    raw_external_verdict: "APPROVE",
    normalized_internal_verdict: "APPROVE",
    created_at: new Date().toISOString(),
    expires_at: null,
    status: "PENDING" as const,
    approved_by: null,
    approved_at: null,
    denied_at: null,
    stale_at: null,
    stale_reason: null,
    consumed_at: null,
    execution_receipt_id: null,
    discord_message_id: null,
    human_gate_channel_id: "1555002829209600060",
    human_gate_channel_name: "#ricks-approvals",
    human_gate_channel_verified: true,
    walls: {
      businessOperationsGate: "CLOSED" as const,
      liveAuthorityDecisionD: "NOT_AUTHORIZED" as const,
      authorityExpansion: "NO" as const,
      autoUpdate: "NO" as const,
      hourlyUnattendedPolling: "OFF" as const,
    },
  };
  const nonPrPath = path.join(gateDir, `${nonPr.gate_id}.json`);
  fs.writeFileSync(nonPrPath, JSON.stringify(nonPr, null, 2) + "\n");
  const nonPrSha = createHash("sha256")
    .update(fs.readFileSync(nonPrPath))
    .digest("hex");
  const vNon = verifyPendingGateForAutoDispatch({
    gate: nonPr as never,
    gateSha256: nonPrSha,
  });
  assert.equal(vNon.ok, false);
  assert.equal((vNon as { reason: string }).reason, "NOT_PR_MERGE_GATE");
  assert.equal(
    isIgnorableAutoDispatchSkip((vNon as { reason: string }).reason),
    true,
  );
  pass("non-PR gate → NOT_PR_MERGE_GATE (ignorable)");

  // CONSUMED PR_MERGE leftover
  const consumed = await createDurableHumanGate({
    roadmap_item: "consumed-leftover",
    stage_id: "stage_c",
    task_id: "rt_c",
    run_id: "run_c",
    scope: "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD",
    pr_number: 452,
    branch: "cursor/origin-pr-status-draft-check-693d",
    bound_head: "d".repeat(40),
    bound_diff_sha256: "e".repeat(64),
    bound_base_ref: "main",
    bound_base_sha: "f".repeat(40),
    supervisor_review_id: "sup_consumed",
    supervisor_verdict: "APPROVE",
    channelBinding,
  });
  const cPath = path.join(gateDir, `${consumed.gate_id}.json`);
  const cObj = JSON.parse(fs.readFileSync(cPath, "utf8"));
  cObj.status = "CONSUMED";
  cObj.consumed_at = new Date().toISOString();
  fs.writeFileSync(cPath, JSON.stringify(cObj, null, 2) + "\n");

  // APPROVED leftover
  const approved = await createDurableHumanGate({
    roadmap_item: "approved-leftover",
    stage_id: "stage_a",
    task_id: "rt_a",
    run_id: "run_a",
    scope: "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD",
    pr_number: 451,
    branch: "cursor/auto-dispatch-planner-capture-693d",
    bound_head: "1".repeat(40),
    bound_diff_sha256: "2".repeat(64),
    bound_base_ref: "main",
    bound_base_sha: "3".repeat(40),
    supervisor_review_id: "sup_approved",
    supervisor_verdict: "APPROVE",
    channelBinding,
  });
  const aPath = path.join(gateDir, `${approved.gate_id}.json`);
  const aObj = JSON.parse(fs.readFileSync(aPath, "utf8"));
  aObj.status = "APPROVED";
  aObj.approved_at = new Date().toISOString();
  aObj.approved_by = "michael";
  fs.writeFileSync(aPath, JSON.stringify(aObj, null, 2) + "\n");

  const daytime = new Date("2026-06-15T16:00:00.000Z");
  const currencyOk = () => ({ ok: true as const });
  const d = await selectNextGateForAutoDispatch({
    identity: { activationState: "ACTIVE_VERIFIED_CURRENT" },
    now: daytime,
    assessCurrency: currencyOk,
  });
  assert.equal(d.ok, false);
  assert.equal(d.action, "SKIP");
  assert.equal(d.reason, "NO_PENDING_GATE_READY");
  assert.notEqual(d.reason, "PR_BASE_REF_NOT_MAIN");
  assert.notEqual(d.reason, "GATE_STATUS_CONSUMED");
  assert.notEqual(d.reason, "NOT_PR_MERGE_GATE");
  pass("only non-PR/APPROVED/CONSUMED → NO_PENDING_GATE_READY");

  // Real PENDING PR_MERGE channel fail still REPORTS (not ignored).
  fs.rmSync(receiptDir, { recursive: true, force: true });
  fs.mkdirSync(receiptDir, { recursive: true });
  fs.unlinkSync(nonPrPath);
  fs.unlinkSync(cPath);
  fs.unlinkSync(aPath);
  const bad = await createDurableHumanGate({
    roadmap_item: "bad-channel",
    stage_id: "stage_b",
    task_id: "rt_b",
    run_id: "run_b",
    scope: "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD",
    pr_number: 453,
    branch: "cursor/rick-gates-poll-ps51-fix-693d",
    bound_head: "4".repeat(40),
    bound_diff_sha256: "5".repeat(64),
    bound_base_ref: "main",
    bound_base_sha: "6".repeat(40),
    supervisor_review_id: "sup_bad",
    supervisor_verdict: "APPROVE",
    channelBinding: {
      ...channelBinding,
      human_gate_channel_id: "0000000000000000000",
      human_gate_channel_verified: false,
    },
  });
  void bad;
  const badSel = await selectNextGateForAutoDispatch({
    identity: { activationState: "ACTIVE_VERIFIED_CURRENT" },
    now: daytime,
    assessCurrency: currencyOk,
  });
  assert.equal(badSel.ok, false);
  assert.equal(badSel.action, "REPORT");
  assert.ok(
    ["CHANNEL_MISMATCH", "CHANNEL_NOT_VERIFIED"].includes(String(badSel.reason)),
  );
  pass("real PENDING PR_MERGE verify-fail still REPORT");

  console.log("AUTO_DISPATCH_IGNORE_NONPR_SMOKE=PASS");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
