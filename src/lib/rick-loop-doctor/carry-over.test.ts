import assert from "node:assert/strict";
import test from "node:test";
import { describeCarryOver, findDuplicateOpenGate, supervisorBlockStands } from "./carry-over";

const patch = "a1b2c3d4e5f6a7b8c9d0";

test("an approved gate carried over says so, with the old and the new gate ids", () => {
  const line = describeCarryOver(
    591,
    { gate_id: "dhg_old", status: "STALE", approved_by: "michael", bound_patch_id: patch, risk_color: "GREEN" },
    { gate_id: "dhg_new", status: "APPROVED", approval_carried_from: "dhg_old", bound_patch_id: patch, risk_color: "GREEN" },
  );
  assert.match(line, /Carried over pull request 591: old gate dhg_old -> new gate dhg_new\. Michael's approval was kept/);
  assert.match(line, /risk GREEN/);
});

test("a refreshed gate that needs a new approval says why", () => {
  const changed = describeCarryOver(
    592,
    { gate_id: "dhg_old", approved_by: "michael", bound_patch_id: "aaaa", risk_color: "GREEN" },
    { gate_id: "dhg_new", status: "PENDING", bound_patch_id: "bbbb", risk_color: "GREEN" },
  );
  assert.match(changed, /old gate dhg_old -> new gate dhg_new/);
  assert.match(changed, /the change itself differs/);
  const raised = describeCarryOver(
    592,
    { gate_id: "dhg_old", approved_by: "michael", bound_patch_id: patch, risk_color: "GREEN" },
    { gate_id: "dhg_new", status: "PENDING", bound_patch_id: patch, risk_color: "RED" },
  );
  assert.match(raised, /risk colour went up \(GREEN -> RED\)/);
  const pending = describeCarryOver(593, { gate_id: "dhg_old", status: "STALE", bound_patch_id: patch }, { gate_id: "dhg_new", status: "PENDING", bound_patch_id: patch });
  assert.match(pending, /Same change after main moved; it waits for Michael \(nothing was approved yet\)/);
  assert.match(describeCarryOver(593, { gate_id: "dhg_old" }, null), /the new gate could not be read/);
});

test("a Supervisor block stops applying once a gate exists for the PR, and holds until then", () => {
  assert.equal(supervisorBlockStands(true, false), true, "blocked and still no gate: keep waiting for Michael");
  assert.equal(supervisorBlockStands(true, true), false, "a gate exists: refreshes resume (PRs 591 to 593)");
  assert.equal(supervisorBlockStands(undefined, false), false);
});

test("a second gate for the same pull request, head and main is a duplicate while one is open", () => {
  const rows = [
    { gate_id: "g1", status: "PENDING", pr_number: 764, bound_head: "4BC15E2C", bound_base_sha: "604a0d85" },
    { gate_id: "g2", status: "STALE", pr_number: 765, bound_head: "aaaa", bound_base_sha: "bbbb" },
  ];
  assert.equal(findDuplicateOpenGate(rows, 764, "4bc15e2c", "604A0D85")?.gate_id, "g1");
  assert.equal(findDuplicateOpenGate(rows, 764, "other", "604a0d85"), undefined, "a new head is a new change");
  assert.equal(findDuplicateOpenGate(rows, 764, "4bc15e2c", "moved"), undefined, "a moved main is gated again");
  assert.equal(findDuplicateOpenGate(rows, 765, "aaaa", "bbbb"), undefined, "a stale gate is not open");
  assert.equal(findDuplicateOpenGate([{ ...rows[0], status: "CONSUMED" }], 764, "4bc15e2c", "604a0d85"), undefined, "a landed gate is not open");
});
