import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { evaluateHumanGateDecision } from "./approvals-integrity";

const head = "a".repeat(40);
const base = "b".repeat(40);
const diff = "c".repeat(64);

describe("approvals-integrity", () => {
  it("refuses unverified approvers", () => {
    const result = evaluateHumanGateDecision({
      gate: { status: "PENDING", pr_number: 1, bound_head: head, bound_base_sha: base, bound_diff_sha256: diff },
      actor: "attacker",
      decision: "APPROVE",
    });
    assert.equal(result.allow, false);
    assert.equal(result.reason, "APPROVER_NOT_VERIFIED");
  });

  it("refuses approve when bind incomplete", () => {
    const result = evaluateHumanGateDecision({
      gate: { status: "PENDING", pr_number: 1, bound_head: head },
      actor: "michael",
      decision: "APPROVE",
    });
    assert.equal(result.allow, false);
    assert.match(result.reason, /^BIND_INCOMPLETE/);
  });

  it("refuses replay on CONSUMED gate", () => {
    const result = evaluateHumanGateDecision({
      gate: {
        status: "CONSUMED",
        pr_number: 1,
        bound_head: head,
        bound_base_sha: base,
        bound_diff_sha256: diff,
      },
      actor: "michael",
      decision: "APPROVE",
    });
    assert.equal(result.allow, false);
    assert.equal(result.reason, "GATE_ALREADY_CONSUMED");
  });

  it("refuses when consumed_at is set", () => {
    const result = evaluateHumanGateDecision({
      gate: {
        status: "APPROVED",
        consumed_at: "2026-01-01T00:00:00.000Z",
        pr_number: 1,
        bound_head: head,
        bound_base_sha: base,
        bound_diff_sha256: diff,
      },
      actor: "owner",
      decision: "DENY",
    });
    assert.equal(result.allow, false);
    assert.equal(result.reason, "GATE_ALREADY_CONSUMED");
  });
});
