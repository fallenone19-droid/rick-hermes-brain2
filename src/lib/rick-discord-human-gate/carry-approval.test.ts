import assert from "node:assert/strict";
import test from "node:test";
import {
  carryApprovalAfterBaseMove,
  mergeAuthorizedByMichael,
} from "./carry-approval";

const sameDiff = "a".repeat(64);
const otherDiff = "b".repeat(64);
const oldBase = "1".repeat(40);
const newBase = "2".repeat(40);

test("carries Michael's approval when only the base moved", () => {
  const decision = carryApprovalAfterBaseMove({
    previous: {
      gate_id: "dhg_56f83ac8961413b4",
      status: "STALE",
      approved_by: "michael",
      stale_reason: "GATE_SUPERSEDED_BASE_NOT_ORIGIN_MAIN",
      bound_diff_sha256: sameDiff,
      bound_base_sha: oldBase,
    },
    nextDiffSha256: sameDiff,
    nextBaseSha: newBase,
  });
  assert.equal(decision.carry, true);
  if (decision.carry) {
    assert.equal(decision.approved_by, "michael");
    assert.equal(decision.approval_carried_from, "dhg_56f83ac8961413b4");
  }
});

test("does not carry when the diff changed", () => {
  const decision = carryApprovalAfterBaseMove({
    previous: {
      gate_id: "dhg_old",
      status: "STALE",
      approved_by: "michael",
      stale_reason: "GATE_SUPERSEDED_BASE_NOT_ORIGIN_MAIN",
      bound_diff_sha256: sameDiff,
      bound_base_sha: oldBase,
    },
    nextDiffSha256: otherDiff,
    nextBaseSha: newBase,
  });
  assert.deepEqual(decision, { carry: false, reason: "DIFF_CHANGED" });
});

test("a carried approval is only ever Michael's: a gate approved by anyone else, or by no one, is not carried over a base move that changed nothing else", () => {
  const carry = (approved_by: string | null) =>
    carryApprovalAfterBaseMove({
      previous: { gate_id: "dhg_carry_who", status: "STALE", approved_by, stale_reason: "GATE_SUPERSEDED_BASE_NOT_ORIGIN_MAIN", bound_diff_sha256: sameDiff, bound_base_sha: oldBase },
      nextDiffSha256: sameDiff,
      nextBaseSha: newBase,
    });
  assert.deepEqual(carry("rick"), { carry: false, reason: "NOT_MICHAEL" });
  assert.deepEqual(carry(null), { carry: false, reason: "NOT_MICHAEL" });
  assert.deepEqual(carry("  Michael "), carry("michael"), "case and spaces do not matter");
  assert.equal(carry("michael").carry, true, "the same inputs from Michael are carried");
  assert.deepEqual(carryApprovalAfterBaseMove({ previous: null, nextDiffSha256: sameDiff, nextBaseSha: newBase }), { carry: false, reason: "NOT_MICHAEL" }, "no earlier gate: nothing to carry");
});

test("refuses a merge unless approved_by is michael", () => {
  assert.equal(mergeAuthorizedByMichael({ status: "APPROVED", approved_by: null }).ok, false);
  assert.equal(mergeAuthorizedByMichael({ status: "PENDING", approved_by: "michael" }).ok, false);
  assert.equal(mergeAuthorizedByMichael({ status: "APPROVED", approved_by: "michael" }).ok, true);
});

const patchA = "c".repeat(40);
const patchB = "d".repeat(40);
const approvedGate = {
  gate_id: "dhg_patchid0000001",
  status: "STALE",
  approved_by: "michael",
  stale_reason: "STALE_BASE_ADVANCED",
  bound_diff_sha256: sameDiff,
  bound_base_sha: oldBase,
  bound_patch_id: patchA,
};

test("same patch-id after a rebase carries the approval even when the diff hash moved", () => {
  const decision = carryApprovalAfterBaseMove({
    previous: approvedGate,
    nextDiffSha256: otherDiff,
    nextBaseSha: newBase,
    nextPatchId: patchA,
  });
  assert.equal(decision.carry, true);
  if (decision.carry) assert.equal(decision.approval_carried_from, "dhg_patchid0000001");
});

test("a different patch-id after a rebase needs a new approval", () => {
  const decision = carryApprovalAfterBaseMove({
    previous: approvedGate,
    nextDiffSha256: sameDiff,
    nextBaseSha: newBase,
    nextPatchId: patchB,
  });
  assert.deepEqual(decision, { carry: false, reason: "PATCH_ID_CHANGED" });
});

test("a carried approval does not cover a higher risk colour, but does cover the same or a lower one", () => {
  const previous = {
    gate_id: "dhg_old",
    status: "STALE",
    approved_by: "michael",
    stale_reason: "GATE_SUPERSEDED_BASE_NOT_ORIGIN_MAIN",
    bound_diff_sha256: sameDiff,
    bound_base_sha: oldBase,
    bound_patch_id: "p".repeat(40),
    risk_color: "GREEN",
  };
  const base = { previous, nextDiffSha256: sameDiff, nextBaseSha: newBase, nextPatchId: "p".repeat(40) };
  assert.equal(carryApprovalAfterBaseMove({ ...base, nextRisk: "GREEN" }).carry, true);
  assert.equal(carryApprovalAfterBaseMove({ ...base, nextRisk: null }).carry, true, "no colour on the new card: unchanged");
  const raised = carryApprovalAfterBaseMove({ ...base, nextRisk: "AMBER" });
  assert.deepEqual(raised, { carry: false, reason: "RISK_RAISED" });
  assert.equal(carryApprovalAfterBaseMove({ ...base, previous: { ...previous, risk_color: "RED" }, nextRisk: "GREEN" }).carry, true, "lower is fine");
  assert.equal(carryApprovalAfterBaseMove({ ...base, nextPatchId: "q".repeat(40), nextRisk: "GREEN" }).carry, false, "a changed patch still needs approval");
});
