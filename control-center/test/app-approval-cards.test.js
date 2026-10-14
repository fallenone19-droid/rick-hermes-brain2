import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { approvalCards } from "../lib/app-api.js";
import { VERIFIED_APPROVALS_CHANNEL_ID } from "../lib/discord-gate-inbox.js";

const head = "a".repeat(40);
const diff = "b".repeat(64);
const base = "c".repeat(40);

function writeGate(dir, gate) {
  fs.writeFileSync(path.join(dir, `${gate.gate_id}.json`), JSON.stringify(gate));
}

function baseGate(overrides) {
  return {
    gate_id: "dhg_aabbccddeeff0011",
    status: "PENDING",
    scope: "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD",
    pr_number: 460,
    roadmap_item: "app-polish-feedback",
    bound_head: head,
    bound_diff_sha256: diff,
    bound_base_sha: base,
    human_gate_channel_id: VERIFIED_APPROVALS_CHANNEL_ID,
    human_gate_channel_verified: true,
    created_at: "2026-10-13T22:56:00.000Z",
    ...overrides,
  };
}

test("approval cards include lifecycle timestamps and sort newest first", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rick-approval-cards-"));
  const env = { RICK_DISCORD_GATE_INBOX_DIR: dir };

  writeGate(
    dir,
    baseGate({
      gate_id: "dhg_0000000000000001",
      status: "CONSUMED",
      created_at: "2026-10-10T21:14:00.000Z",
      approved_at: "2026-10-10T22:06:00.000Z",
      consumed_at: "2026-10-10T22:54:00.000Z",
      pr_number: 501,
    }),
  );
  writeGate(
    dir,
    baseGate({
      gate_id: "dhg_0000000000000002",
      status: "STALE",
      stale_reason: "GATE_SUPERSEDED_BASE_NOT_ORIGIN_MAIN",
      created_at: "2026-10-11T12:00:00.000Z",
      pr_number: 502,
    }),
  );
  writeGate(
    dir,
    baseGate({
      gate_id: "dhg_0000000000000003",
      status: "APPROVED",
      created_at: "2026-10-12T18:00:00.000Z",
      approved_at: "2026-10-12T18:30:00.000Z",
      pr_number: 503,
    }),
  );
  writeGate(
    dir,
    baseGate({
      gate_id: "dhg_0000000000000004",
      status: "STALE",
      created_at: "2026-10-12T10:00:00.000Z",
      pr_number: 504,
    }),
  );
  writeGate(
    dir,
    baseGate({
      gate_id: "dhg_0000000000000005",
      status: "PENDING",
      created_at: "2026-10-13T22:56:00.000Z",
      approval_carried_from: "dhg_0000000000000004",
      pr_number: 504,
    }),
  );

  const live = approvalCards(env);
  assert.deepEqual(live.map((c) => c.status), ["PENDING"], "the default list is only what is waiting for Michael");
  const cards = approvalCards(env, { history: true });
  assert.equal(cards.length, 5);
  assert.deepEqual(cards.map((c) => c.gateId), [
    "dhg_0000000000000005",
    "dhg_0000000000000003",
    "dhg_0000000000000004",
    "dhg_0000000000000002",
    "dhg_0000000000000001",
  ]);

  const pending = cards.find((c) => c.gateId === "dhg_0000000000000005");
  assert.equal(pending.status, "PENDING");
  assert.equal(pending.canDecide, true);
  assert.equal(pending.replacesEarlier, true);
  assert.equal(pending.taskName, "app polish feedback");
  assert.equal(pending.prNumber, 504);
  assert.equal(pending.createdAt, "2026-10-13T22:56:00.000Z");

  const approved = cards.find((c) => c.gateId === "dhg_0000000000000003");
  assert.equal(approved.canDecide, false);
  assert.equal(approved.approvedAt, "2026-10-12T18:30:00.000Z");

  const landed = cards.find((c) => c.gateId === "dhg_0000000000000001");
  assert.equal(landed.status, "CONSUMED");
  assert.equal(landed.consumedAt, "2026-10-10T22:54:00.000Z");

  const stale = cards.find((c) => c.gateId === "dhg_0000000000000002");
  assert.equal(stale.status, "STALE");
  assert.equal(stale.canDecide, false);
});
