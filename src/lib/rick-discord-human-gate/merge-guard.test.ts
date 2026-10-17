import assert from "node:assert/strict";
import test from "node:test";
import { michaelMergeGuard } from "./merge-guard";

const head = "a".repeat(40);
const other = "b".repeat(40);
const base = "c".repeat(40);
const diff = "d".repeat(64);
const approved = {
  gate_id: "dhg_1",
  status: "APPROVED",
  approved_by: "michael",
  bound_head: head,
  pr_number: 42,
  bound_base_sha: base,
  bound_diff_sha256: diff,
};

test("allows an APPROVED gate from Michael at the live head", () => {
  assert.deepEqual(michaelMergeGuard(approved, head), { ok: true });
});

test("refuses a STALE gate", () => {
  const result = michaelMergeGuard({ ...approved, status: "STALE" }, head);
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.reason, "MERGE_REFUSED_GATE_STALE");
});

test("refuses a PENDING gate", () => {
  const result = michaelMergeGuard({ ...approved, status: "PENDING", approved_by: null }, head);
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.reason, "MERGE_REFUSED_GATE_PENDING");
});

test("refuses when the pull request head moved after approval", () => {
  const result = michaelMergeGuard(approved, other);
  assert.equal(result.ok, false);
  if (!result.ok) assert.match(result.reason, /^MERGE_REFUSED_HEAD_MISMATCH/);
});

test("refuses an approval that is not Michael's", () => {
  const result = michaelMergeGuard({ ...approved, approved_by: null }, head);
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.reason, "MERGE_REFUSED_APPROVED_BY");
});

test("refuses with no gate or no live head", () => {
  assert.equal(michaelMergeGuard(null, head).ok, false);
  assert.equal(michaelMergeGuard(approved, "").ok, false);
});
