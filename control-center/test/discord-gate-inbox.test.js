import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  clearGateRecordCache,
  decideDiscordGate,
  discordGateToAttentionItem,
  listDiscordGateAttentionItems,
  listPendingMichaelGates,
  plainEnglishGateStatus,
  VERIFIED_APPROVALS_CHANNEL_ID,
} from "../lib/discord-gate-inbox.js";
import { listHumanAttentionItems } from "../lib/approvals-inbox.js";

const head = "a".repeat(40);
const diff = "b".repeat(64);
const base = "c".repeat(40);

function gate(overrides) {
  return {
    gate_id: "dhg_aabbccddeeff0011",
    status: "PENDING",
    scope: "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD",
    pr_number: 460,
    bound_head: head,
    bound_diff_sha256: diff,
    bound_base_sha: base,
    human_gate_channel_id: VERIFIED_APPROVALS_CHANNEL_ID,
    human_gate_channel_verified: true,
    created_at: "2026-10-09T21:20:00.000Z",
    ...overrides,
  };
}

test("plain English covers the gate lifecycle", () => {
  assert.match(plainEnglishGateStatus("PENDING"), /Waiting for your Approve/);
  assert.match(plainEnglishGateStatus("APPROVED"), /has not merged/);
  assert.match(plainEnglishGateStatus("CONSUMED"), /Landed/);
  assert.match(plainEnglishGateStatus("STALE", "SUPERSEDED_CHANNEL_UNBOUND"), /SUPERSEDED_CHANNEL_UNBOUND/);
  assert.match(plainEnglishGateStatus("DENIED"), /Denied/);
});

test("null channel is not actionable", () => {
  const item = discordGateToAttentionItem(
    gate({ human_gate_channel_id: null, human_gate_channel_verified: false }),
  );
  assert.equal(item.actionable, false);
  assert.equal(item.actions.approve, false);
  assert.match(item.why, /Channel is not/);
});

test("pending verified gate can be approved and a stale gate cannot", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-gates-"));
  const env = { RICK_DISCORD_GATE_INBOX_DIR: dir };
  const pending = gate({ gate_id: "dhg_0011223344556677" });
  fs.writeFileSync(path.join(dir, `${pending.gate_id}.json`), JSON.stringify(pending));
  const stale = gate({
    gate_id: "dhg_8899aabbccddeeff",
    status: "STALE",
    stale_reason: "SUPERSEDED_CHANNEL_UNBOUND",
  });
  fs.writeFileSync(path.join(dir, `${stale.gate_id}.json`), JSON.stringify(stale));
  const consumed = gate({
    gate_id: "dhg_1122334455667788",
    status: "CONSUMED",
  });
  fs.writeFileSync(path.join(dir, `${consumed.gate_id}.json`), JSON.stringify(consumed));
  clearGateRecordCache();

  const items = listDiscordGateAttentionItems(env);
  const waiting = listPendingMichaelGates(env);
  assert.deepEqual(waiting.map((i) => i.id), [pending.gate_id]);
  const pendingItem = items.find((i) => i.id === pending.gate_id);
  assert.equal(pendingItem.actionable, true);
  assert.match(pendingItem.plainEnglish, /Waiting for your Approve/);
  const staleItem = items.find((i) => i.id === stale.gate_id);
  assert.equal(staleItem.actionable, false);
  assert.match(staleItem.plainEnglish, /SUPERSEDED_CHANNEL_UNBOUND/);

  const approved = decideDiscordGate({
    gateId: pending.gate_id,
    decision: "APPROVE",
    actor: "michael",
    env,
  });
  assert.equal(approved.ok, true);
  assert.equal(approved.status, "APPROVED");
  const written = JSON.parse(fs.readFileSync(path.join(dir, `${pending.gate_id}.json`), "utf8"));
  assert.equal(written.status, "APPROVED");
  assert.equal(written.approved_by, "michael");

  const deniedStale = decideDiscordGate({
    gateId: stale.gate_id,
    decision: "APPROVE",
    actor: "michael",
    env,
  });
  assert.equal(deniedStale.ok, false);
  assert.equal(deniedStale.reason, "GATE_STALE");

  const mismatch = decideDiscordGate({
    gateId: pending.gate_id,
    decision: "DENY",
    actor: "michael",
    env: { RICK_DISCORD_GATE_INBOX_DIR: dir },
  });
  assert.equal(mismatch.ok, true);
  assert.equal(mismatch.status, "DENIED");

  clearGateRecordCache();
  const replay = decideDiscordGate({
    gateId: consumed.gate_id,
    decision: "APPROVE",
    actor: "owner",
    env,
  });
  assert.equal(replay.ok, false);
  assert.equal(replay.reason, "GATE_ALREADY_CONSUMED");

  const consumedAt = gate({
    gate_id: "dhg_deadbeefcafebabe",
    status: "APPROVED",
    consumed_at: "2026-01-02T00:00:00.000Z",
  });
  fs.writeFileSync(path.join(dir, `${consumedAt.gate_id}.json`), JSON.stringify(consumedAt));
  clearGateRecordCache();
  const replayAt = decideDiscordGate({
    gateId: consumedAt.gate_id,
    decision: "DENY",
    actor: "owner",
    env,
  });
  assert.equal(replayAt.ok, false);
  assert.equal(replayAt.reason, "GATE_ALREADY_CONSUMED");
});

test("chat sidebar lists only pending gates", () => {
  const src = fs.readFileSync(new URL("../lib/stage-a-pages.js", import.meta.url), "utf8");
  assert.match(src, /listPendingMichaelGates\(\)/);
  assert.match(src, /Nothing waiting on you/);
  assert.doesNotMatch(src, /listHumanAttentionItems\(\)\.slice\(0, 4\)/);
});

test("night shift origin-token card is stale", () => {
  const card = listHumanAttentionItems().find((i) => i.id === "ns-merge-capability");
  assert.ok(card);
  assert.equal(card.status, "STALE");
  assert.equal(card.actions.approve, false);
  assert.match(card.why, /ORIGIN_TOKEN_SCOPE/);
  assert.match(card.why, /Superseded/);
});
