import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { gateMergeBindComplete, michaelMergeGuard } from "./gate-bind";

const head = "a".repeat(40);
const base = "b".repeat(40);
const diff = "c".repeat(64);

describe("gate-bind", () => {
  it("requires full durable bind before merge", () => {
    const incomplete = gateMergeBindComplete({ pr_number: 1, bound_head: head });
    assert.equal(incomplete.ok, false);
    const missingDiff = gateMergeBindComplete({
      pr_number: 1,
      bound_head: head,
      bound_base_sha: base,
    });
    assert.equal(missingDiff.ok, false);
    assert.equal(missingDiff.reason, "BIND_INCOMPLETE_DIFF");
    const complete = gateMergeBindComplete({
      pr_number: 1,
      bound_head: head,
      bound_base_sha: base,
      bound_diff_sha256: diff,
    });
    assert.equal(complete.ok, true);
  });

  it("refuses merge when bind fields missing", () => {
    const result = michaelMergeGuard(
      { status: "APPROVED", approved_by: "michael", bound_head: head, pr_number: 1 },
      head,
    );
    assert.equal(result.ok, false);
  });
});
