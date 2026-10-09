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
  fs.mkdirSync(gateDir, { recursive: true });
  process.env.RICK_DISCORD_HUMAN_GATE_DIR = gateDir;
  process.env.RICK_DISCORD_HUMAN_GATE_DIR_EXCLUSIVE = "1";
  process.env.RICK_GATE_AUTO_DISPATCH_DIR = receiptDir;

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
  console.log("PASS selectNext blocks when identity not CURRENT");

  const ready = await selectNextGateForAutoDispatch({
    identity: { activationState: "ACTIVE_VERIFIED_CURRENT" },
  });
  assert.equal(ready.ok, true);
  if (ready.ok) {
    assert.equal(ready.gate_id, g.gate_id);
    assert.equal(ready.action, "DISPATCH");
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
  });
  assert.equal(again.ok, false);
  assert.equal(again.reason, "NO_PENDING_GATE_READY");
  console.log("PASS once-only receipt suppresses replay");

  console.log("\nALL DISCORD_AUTO_DISPATCH_GATES SMOKES PASS");
  console.log("DISPATCH_ONLY=YES MERGE=NO APPROVE=NO");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
