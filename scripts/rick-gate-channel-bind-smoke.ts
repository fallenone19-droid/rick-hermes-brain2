#!/usr/bin/env npx tsx
/**
 * Freeze mint must fail closed when the gate channel is null or unverified.
 * The poll's CHANNEL_MISMATCH is not the check.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  assertMintedGateChannel,
  VERIFIED_RICKS_APPROVALS_CHANNEL_ID,
} from "../src/lib/rick-discord-human-gate/verified-channel.ts";
import { createHumanGateAfterSupervisorApprove } from "../src/lib/rick-discord-human-gate/complete-auto-submit.ts";
import { createDurableHumanGate } from "../src/lib/rick-discord-human-gate/gate-store.ts";
import { recomputeCompleteDiffSha256 } from "../src/lib/rick-discord-human-gate/remote-revalidate.ts";
import { deleteRickGatesRef } from "../src/lib/rick-discord-human-gate/gate-ref-transport.ts";
import type { CreatePrMergeGateInput } from "../src/lib/rick-discord-human-gate/gate-store.ts";
import type { DiscordHumanGate } from "../src/lib/rick-discord-human-gate/types.ts";

const repo = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const base = "ff233d60b4cf71ed622f4b9ac59a0ce513bb5b42";
const head = "112937a04cd9ce4ff82969ad621a82bb701aea1f";

function throwsUnbound(gate: {
  human_gate_channel_id?: string | null;
  human_gate_channel_verified?: boolean | null;
}) {
  assert.throws(() => assertMintedGateChannel(gate), /GATE_CHANNEL_UNBOUND/);
}

throwsUnbound({ human_gate_channel_id: null, human_gate_channel_verified: false });
throwsUnbound({ human_gate_channel_id: null, human_gate_channel_verified: true });
throwsUnbound({
  human_gate_channel_id: VERIFIED_RICKS_APPROVALS_CHANNEL_ID,
  human_gate_channel_verified: false,
});
throwsUnbound({
  human_gate_channel_id: "0000000000000000000",
  human_gate_channel_verified: true,
});
assertMintedGateChannel({
  human_gate_channel_id: VERIFIED_RICKS_APPROVALS_CHANNEL_ID,
  human_gate_channel_verified: true,
});
console.log("ASSERT_MINTED_GATE_CHANNEL=PASS");

const diff = recomputeCompleteDiffSha256({
  repoDir: repo,
  baseCommit: base,
  remoteHead: head,
});

const gateDir = fs.mkdtempSync(path.join(os.tmpdir(), "rick-gate-channel-"));
process.env.RICK_DISCORD_HUMAN_GATE_DIR = gateDir;
process.env.RICK_DISCORD_HUMAN_GATE_DIR_EXCLUSIVE = "1";
process.env.RICK_GATES_REF_SKIP_PUSH = "1";

const ingressDir = path.join(repo, ".hermes", "development", "discord-human-gates");
const before = new Set(
  fs.existsSync(ingressDir) ? fs.readdirSync(ingressDir) : [],
);

const testOnly = {
  __rickTestOnlyAuthority: true as const,
  authoritative: {
    prNumber: 460,
    baseRef: "main",
    baseSha: base,
    remoteHead: head,
    source: "test-fixture" as const,
  },
};

const gateInput = {
  run_id: "channel_bind_smoke",
  scope: "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD",
  roadmap_item: "CC_SEND_KEEPALIVE",
  stage_id: "CC_SEND_KEEPALIVE",
  task_id: "cc_send_keepalive",
  pr_number: 460,
  branch: "cursor/cc-send-keepalive-693d",
  bound_head: head,
  bound_diff_sha256: diff,
  bound_base_sha: base,
  bound_base_ref: "main",
  supervisor_review_id: "sup_channel_bind_smoke",
  supervisor_verdict: "APPROVE" as const,
};

async function main() {
let unboundRejected = false;
try {
  await createHumanGateAfterSupervisorApprove({
    adapter: {
      async createAndNotify(input: CreatePrMergeGateInput) {
        const dropped = {
          gate_id: "dhg_channelunbound",
          human_gate_channel_id: null,
          human_gate_channel_verified: false,
          bound_head: input.bound_head,
          bound_diff_sha256: input.bound_diff_sha256,
          bound_base_sha: input.bound_base_sha,
        } as unknown as DiscordHumanGate;
        return {
          ok: false as const,
          mode: "PARKED" as const,
          reason: "NULL_CHANNEL",
          gate: dropped,
          fabricated: false as const,
        };
      },
      async handleInteraction() {
        return { ok: false, authorized: false };
      },
    },
    repoDir: repo,
    pinnedAuthoritativeBaseSha: base,
    callerClaimedPrBaseRef: "main",
    executionMode: "test",
    testOnly,
    gateInput,
  });
} catch (e) {
  const msg = e instanceof Error ? e.message : String(e);
  assert.match(msg, /GATE_CHANNEL_UNBOUND/);
  unboundRejected = true;
}
assert.equal(unboundRejected, true);
console.log("MINT_NULL_CHANNEL_REJECTED=PASS");

const minted = await createHumanGateAfterSupervisorApprove({
  adapter: {
    async createAndNotify(input: CreatePrMergeGateInput) {
      const gate = await createDurableHumanGate(input);
      return {
        ok: false as const,
        mode: "PARKED" as const,
        reason: "PC_POLL_POSTS",
        gate,
        fabricated: false as const,
      };
    },
    async handleInteraction() {
      return { ok: false, authorized: false };
    },
  },
  repoDir: repo,
  pinnedAuthoritativeBaseSha: base,
  callerClaimedPrBaseRef: "main",
  executionMode: "test",
  testOnly,
  gateInput: { ...gateInput, run_id: "channel_bind_smoke_ok" },
});
assert.equal(
  minted.dispatch.gate.human_gate_channel_id,
  VERIFIED_RICKS_APPROVALS_CHANNEL_ID,
);
assert.equal(minted.dispatch.gate.human_gate_channel_verified, true);
console.log("MINT_CHANNEL_BOUND=PASS");
console.log("GATE_CHANNEL_BIND_SMOKE=PASS");
deleteRickGatesRef({
  gateId: minted.dispatch.gate.gate_id,
  repoDir: repo,
  skipPush: true,
});

if (fs.existsSync(ingressDir)) {
  for (const name of fs.readdirSync(ingressDir)) {
    if (!before.has(name)) {
      fs.unlinkSync(path.join(ingressDir, name));
    }
  }
}
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
