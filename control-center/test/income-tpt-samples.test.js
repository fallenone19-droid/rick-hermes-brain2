import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  TPT_SAMPLES_DRAFT_COUNT,
  TPT_SAMPLES_MARKETPLACE_SAFETY,
  TPT_SAMPLES_ROADMAP_ITEM,
  assertTptSamplesDraftCount,
} from "../lib/income-tpt-samples-core.js";

describe("income-tpt-samples-core", () => {
  it("roadmap item and safety flags", () => {
    assert.equal(TPT_SAMPLES_ROADMAP_ITEM, "income-tpt-samples");
    assert.equal(TPT_SAMPLES_MARKETPLACE_SAFETY.tptUpload, "DISABLED");
    assert.equal(TPT_SAMPLES_DRAFT_COUNT, 3);
  });

  it("requires three drafts per batch", () => {
    assert.throws(() => assertTptSamplesDraftCount(2));
    assertTptSamplesDraftCount(3);
  });
});
