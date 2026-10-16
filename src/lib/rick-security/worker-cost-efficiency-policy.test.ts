import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { WORKER_COST_EFFICIENCY_POLICY } from "./worker-cost-efficiency-policy";

describe("worker cost-efficiency policy", () => {
  it("extends cost-control and lists efficiency practices", () => {
    assert.match(WORKER_COST_EFFICIENCY_POLICY, /EXTENDS rick-cost-control/);
    assert.match(WORKER_COST_EFFICIENCY_POLICY, /local\/Ollama first/);
    assert.match(WORKER_COST_EFFICIENCY_POLICY, /monthly/);
    assert.match(WORKER_COST_EFFICIENCY_POLICY, /rick-cost-efficiency/);
  });
});
