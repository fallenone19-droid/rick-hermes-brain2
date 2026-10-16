#!/usr/bin/env npx tsx
/**
 * Smoke: Rick auto-dispatch planner — verify + identity CURRENT + once-only.
 * No live Discord. No merge.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import {
  assertIdentityCurrentForDispatch,
  selectNextGateForAutoDispatch,
  verifyPendingGateForAutoDispatch,
  writeAutoDispatchReceipt,
  hasAutoDispatchReceipt,
  createDurableHumanGate,
  VERIFIED_RICKS_APPROVALS_CHANNEL_ID,
} from "../src/lib/rick-discord-human-gate";
import fsPromises from "node:fs/promises";

const channelBinding = {
  human_gate_channel_name: "#ricks-approvals" as const,
  human_gate_channel_id: VERIFIED_RICKS_APPROVALS_CHANNEL_ID,
  human_gate_channel_verified: true as const,
  live_gate_dispatch: "READY" as const,
  blocker: null,
};

async function main(): Promise<void> {
  assert.equal(
    assertIdentityCurrentForDispatch(null).ok,
    false,
  );
  assert.equal(
    assertIdentityCurrentForDispatch({
      activationState: "INSTALLED_PENDING_VERIFICATION",
    }).ok,
    false,
  );
  assert.equal(
    assertIdentityCurrentForDispatch({
      activationState: "ACTIVE_VERIFIED_CURRENT",
    }).ok,
    true,
  );
  console.log("PASS assertIdentityCurrentForDispatch");

  const root = fs.mkdtempSync(path.join(os.tmpdir(), "adg-"));
  const gateDir = path.join(root, "gates");
  const receiptDir = path.join(root, "receipts");
  const ccDir = path.join(root, "cc-reports");
  fs.mkdirSync(gateDir, { recursive: true });
  process.env.RICK_DISCORD_HUMAN_GATE_DIR = gateDir;
  process.env.RICK_DISCORD_HUMAN_GATE_DIR_EXCLUSIVE = "1";
  process.env.RICK_GATE_AUTO_DISPATCH_DIR = receiptDir;
  process.env.RICK_GATE_AUTO_DISPATCH_CC_DIR = ccDir;

  const g = await createDurableHumanGate({
    roadmap_item: "auto-dispatch",
    stage_id: "stage_ad",
    task_id: "rt_ad",
    run_id: "run_ad",
    scope: "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD",
    pr_number: 444,
    branch: "cursor/coding-worker-fallback-chain-693d",
    bound_head: "7a02b5a0b36ab07112ae57753a4e78b62911f81c",
    bound_diff_sha256:
      "70881332417e44a38f99e6a2267c94d05dfec4870822b983286c9f57c3fb1ce6",
    bound_base_ref: "main",
    bound_base_sha: "5bbe04094d45e708241656f6d8e38434993fb83e",
    supervisor_review_id: "sup_23847ca16eb820f7",
    supervisor_verdict: "APPROVE",
    channelBinding,
  });
  const raw = fs.readFileSync(path.join(gateDir, `${g.gate_id}.json`));
  const sha = createHash("sha256").update(raw).digest("hex");
  const gate = JSON.parse(raw.toString("utf8"));
  const ok = verifyPendingGateForAutoDispatch({
    gate,
    gateSha256: sha,
    expectSha256: sha,
  });
  assert.equal(ok.ok, true, JSON.stringify(ok));
  console.log("PASS verifyPendingGateForAutoDispatch");

  const blocked = await selectNextGateForAutoDispatch({
    identity: { activationState: "INSTALLED_PENDING_VERIFICATION" },
  });
  assert.equal(blocked.ok, false);
  assert.match(String(blocked.reason), /NOT_CURRENT/);
  assert.ok(fs.existsSync(path.join(ccDir, "LATEST_REPORT.json")));
  const blockedReport = JSON.parse(
    fs.readFileSync(path.join(ccDir, "LATEST_REPORT.json"), "utf8"),
  );
  assert.equal(blockedReport.outcome, "BLOCKED");
  assert.equal(blockedReport.discord_posted, "NO");
  console.log("PASS selectNext blocks when identity not CURRENT + CC report");

  // Pin daytime America/Indianapolis so quiet-hours queue cannot flake this smoke.
  const daytime = new Date("2026-06-15T16:00:00.000Z"); // 12:00 Indianapolis (EDT)
  const currencyOk = () => ({ ok: true as const });
  const ready = await selectNextGateForAutoDispatch({
    identity: { activationState: "ACTIVE_VERIFIED_CURRENT" },
    now: daytime,
    assessCurrency: currencyOk,
  });
  assert.equal(ready.ok, true);
  if (ready.ok && ready.action === "DISPATCH") {
    assert.equal(ready.gate_id, g.gate_id);
    assert.equal(ready.action, "DISPATCH");
  } else {
    assert.fail(`expected DISPATCH, got ${JSON.stringify(ready)}`);
  }
  console.log("PASS selectNext dispatches PENDING gate when CURRENT");

  await writeAutoDispatchReceipt({
    gate_id: g.gate_id,
    gate_sha256: sha,
    discord_message_id: "1557903159869964429",
    outcome: "POSTED",
    reason: "TEST",
  });
  assert.equal(await hasAutoDispatchReceipt(g.gate_id), true);
  const again = await selectNextGateForAutoDispatch({
    identity: { activationState: "ACTIVE_VERIFIED_CURRENT" },
    now: daytime,
    assessCurrency: currencyOk,
  });
  assert.equal(again.ok, false);
  assert.equal(again.reason, "NO_PENDING_GATE_READY");
  console.log("PASS once-only receipt suppresses replay");

  // Verify-fail PENDING → no dispatch + CC report (fresh gate, bad channel).
  await fsPromises.rm(receiptDir, { recursive: true, force: true });
  fs.mkdirSync(receiptDir, { recursive: true });
  const bad = await createDurableHumanGate({
    roadmap_item: "auto-dispatch-bad",
    stage_id: "stage_ad_bad",
    task_id: "rt_ad_bad",
    run_id: "run_ad_bad",
    scope: "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD",
    pr_number: 446,
    branch: "cursor/discord-identity-autosync-gate-693d",
    bound_head: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    bound_diff_sha256:
      "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
    bound_base_ref: "main",
    bound_base_sha: "cccccccccccccccccccccccccccccccccccccccc",
    supervisor_review_id: "sup_deadbeef",
    supervisor_verdict: "APPROVE",
    channelBinding: {
      ...channelBinding,
      human_gate_channel_id: "0000000000000000000",
      human_gate_channel_verified: false,
    },
  });
  // Remove the good gate so only bad remains.
  fs.unlinkSync(path.join(gateDir, `${g.gate_id}.json`));
  const badSelect = await selectNextGateForAutoDispatch({
    identity: { activationState: "ACTIVE_VERIFIED_CURRENT" },
    now: daytime,
    assessCurrency: currencyOk,
  });
  assert.equal(badSelect.ok, false);
  assert.equal(badSelect.action, "REPORT");
  assert.ok(
    ["CHANNEL_MISMATCH", "CHANNEL_NOT_VERIFIED"].includes(
      String(badSelect.reason),
    ),
    String(badSelect.reason),
  );
  assert.equal(await hasAutoDispatchReceipt(bad.gate_id), true);
  const failReport = JSON.parse(
    fs.readFileSync(path.join(ccDir, "LATEST_REPORT.json"), "utf8"),
  );
  assert.equal(failReport.outcome, "FAILED");
  assert.equal(failReport.gate_id, bad.gate_id);
  console.log("PASS PENDING verify-fail → no post + CC report + receipt");

  const wake = fs.readFileSync(
    path.join(process.cwd(), "scripts", "rick-controller-wake-once.ps1"),
    "utf8",
  );
  assert.match(wake, /POST_APPROVE_AUTO_SYNC_DEFERRED_UNTIL_LOCK_RELEASE/);
  assert.match(wake, /GATE_AUTO_DISPATCH_AFTER_WAKE/);
  assert.match(wake, /GATE_AUTO_DISPATCH_WAKE_WORKTREE/);
  assert.match(wake, /RICK_LIVE_WAKE_VERIFY_NESTED/);
  const adPs1 = fs.readFileSync(
    path.join(process.cwd(), "scripts", "rick-discord-auto-dispatch-gates.ps1"),
    "utf8",
  );
  assert.match(adPs1, /PASS_NOTHING_PENDING/);
  assert.match(adPs1, /WakeWorktree/);
  assert.match(adPs1, /\.rick-controller-wake-run/);
  assert.match(adPs1, /AUTO_DISPATCH_STALE_REPO_FORBIDDEN/);
  assert.match(adPs1, /SCRIPT_FILE_NOT_TSX_E/);
  assert.match(adPs1, /AUTO_DISPATCH_PLANNER_EVIDENCE/);
  assert.match(adPs1, /planner_exit_code/);
  assert.match(adPs1, /RESULT_JSON_PATH=/);
  assert.match(adPs1, /rick-discord-auto-dispatch-planner-wsl\.sh/);
  console.log("PASS auto-dispatch uses wake worktree + PASS_NOTHING_PENDING + RESULT_JSON capture");
  const verify = fs.readFileSync(
    path.join(process.cwd(), "scripts", "rick-live-wake-startup-verify.ps1"),
    "utf8",
  );
  assert.match(verify, /PARENT_WAKE_LOCK_HELD_PASS/);
  assert.match(verify, /NestedUnderParentWake/);
  assert.match(verify, /WAKE_LOCK_HELD_BY_OTHER_NOT_NESTED/);
  console.log("PASS wake defers auto-sync until lock release; verify nested PASS");

  console.log("\nALL DISCORD_AUTO_DISPATCH_GATES SMOKES PASS");
  console.log("DISPATCH_ONLY=YES MERGE=NO APPROVE=NO");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
