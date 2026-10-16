import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { WORKER_RESEARCH_MARKETING_EXCELLENCE_POLICY } from "./worker-research-marketing-excellence-policy";

describe("worker research-marketing-excellence policy", () => {
  it("names the roadmap rule and honest marketing bar", () => {
    assert.match(WORKER_RESEARCH_MARKETING_EXCELLENCE_POLICY, /rick-research-marketing-excellence/);
    assert.match(WORKER_RESEARCH_MARKETING_EXCELLENCE_POLICY, /income-sales-distribution-expert/);
    assert.match(WORKER_RESEARCH_MARKETING_EXCELLENCE_POLICY, /no fake reviews/);
    assert.match(WORKER_RESEARCH_MARKETING_EXCELLENCE_POLICY, /90 days/);
  });
});
