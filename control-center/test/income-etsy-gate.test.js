import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ETSY_GATE_DRAFT_COUNT,
  ETSY_GATE_ROADMAP_ITEM,
  ETSY_GATE_SAFETY,
  assertEtsyGateDraftCount,
} from "../lib/income-etsy-gate-core.js";

describe("income-etsy-gate-core", () => {
  it("roadmap item and safety flags", () => {
    assert.equal(ETSY_GATE_ROADMAP_ITEM, "income-etsy-gate");
    assert.equal(ETSY_GATE_SAFETY.livePublish, "DISABLED");
    assert.equal(ETSY_GATE_DRAFT_COUNT, 3);
  });

  it("requires three drafts per batch", () => {
    assert.throws(() => assertEtsyGateDraftCount(2));
    assertEtsyGateDraftCount(3);
  });
});
