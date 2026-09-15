import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { BUSINESS_OPERATIONS_GATE, SAFETY, redactValue } from "../lib/gates.js";

describe("honesty / gates", () => {
  it("keeps BUSINESS_OPERATIONS_GATE closed and redacts secrets", () => {
    assert.equal(BUSINESS_OPERATIONS_GATE, true);
    assert.equal(SAFETY.spend, "DISABLED");
    assert.equal(SAFETY.publish, "DISABLED");
    assert.equal(SAFETY.deploy, "DISABLED");
    assert.equal(SAFETY.unrestrictedShell, "DISABLED");
    const redacted = redactValue({
      OPENAI_API_KEY: "sk-not-a-real-key-value",
      latestReviewId: "sup_abc",
    });
    assert.equal(redacted.OPENAI_API_KEY, "[REDACTED]");
    assert.equal(redacted.latestReviewId, "sup_abc");
  });
});
