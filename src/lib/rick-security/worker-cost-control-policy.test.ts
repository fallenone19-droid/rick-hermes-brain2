import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { WORKER_COST_CONTROL_POLICY } from "./worker-cost-control-policy";

describe("worker cost-control policy", () => {
  it("cites rick-cost-control and spend gates", () => {
    assert.match(WORKER_COST_CONTROL_POLICY, /rick-cost-control/);
    assert.match(WORKER_COST_CONTROL_POLICY, /Michael's Approve/);
  });
});
