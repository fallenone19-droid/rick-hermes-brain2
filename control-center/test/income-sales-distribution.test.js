import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ETSY_TAG_COUNT,
  ETSY_TITLE_MAX,
  SALES_DISTRIBUTION_ROADMAP_ITEM,
  SALES_DISTRIBUTION_SAFETY,
  assertSalesDistributionDraftOnly,
} from "../lib/income-sales-distribution-core.js";

describe("income-sales-distribution-core", () => {
  it("roadmap item and safety flags", () => {
    assert.equal(
      SALES_DISTRIBUTION_ROADMAP_ITEM,
      "michael-income-sales-distribution-expert-cc64d1",
    );
    assert.equal(SALES_DISTRIBUTION_SAFETY.paidAds, "DISABLED");
    assert.equal(ETSY_TITLE_MAX, 140);
    assert.equal(ETSY_TAG_COUNT, 13);
    assertSalesDistributionDraftOnly();
  });
});
