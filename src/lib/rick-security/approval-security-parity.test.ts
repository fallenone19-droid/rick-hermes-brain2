import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createRequire } from "node:module";
import { evaluateHumanGateDecision as tsEval } from "./approvals-integrity";

const require = createRequire(import.meta.url);
const { evaluateHumanGateDecision: jsEval } = require(
  "../../../control-center/lib/approval-security-integrity.js",
);

const head = "a".repeat(40);
const base = "b".repeat(40);
const diff = "c".repeat(64);

const cases = [
  {
    label: "unverified actor",
    input: {
      gate: { status: "PENDING", pr_number: 1, bound_head: head, bound_base_sha: base, bound_diff_sha256: diff },
      actor: "attacker",
      decision: "APPROVE" as const,
    },
  },
  {
    label: "owner session actor approve",
    input: {
      gate: { status: "PENDING", pr_number: 1, bound_head: head, bound_base_sha: base, bound_diff_sha256: diff },
      actor: "owner",
      decision: "APPROVE" as const,
    },
  },
  {
    label: "bind incomplete diff",
    input: {
      gate: { status: "PENDING", pr_number: 1, bound_head: head, bound_base_sha: base },
      actor: "michael",
      decision: "APPROVE" as const,
    },
  },
  {
    label: "consumed gate",
    input: {
      gate: { status: "CONSUMED", pr_number: 1, bound_head: head, bound_base_sha: base, bound_diff_sha256: diff },
      actor: "owner",
      decision: "APPROVE" as const,
    },
  },
  {
    label: "consumed_at set",
    input: {
      gate: {
        status: "APPROVED",
        consumed_at: "2026-01-01T00:00:00.000Z",
        pr_number: 1,
        bound_head: head,
        bound_base_sha: base,
        bound_diff_sha256: diff,
      },
      actor: "owner",
      decision: "DENY" as const,
    },
  },
];

describe("approval-security parity (JS vs TS)", () => {
  it("evaluateHumanGateDecision matches control-center copy", () => {
    for (const c of cases) {
      const js = jsEval(c.input);
      const ts = tsEval(c.input);
      assert.deepEqual(js, ts, c.label);
    }
  });
});
