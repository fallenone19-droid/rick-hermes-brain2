/**
 * Sales & distribution — pure rules (mirrors src/lib/rick-sales-distribution/).
 * roadmap_item=michael-income-sales-distribution-expert-cc64d1
 */

export const SALES_DISTRIBUTION_ROADMAP_ITEM =
  "michael-income-sales-distribution-expert-cc64d1";

export const SALES_DISTRIBUTION_SAFETY = Object.freeze({
  livePublish: "DISABLED",
  paidAds: "DISABLED",
  automatedOutreach: "DISABLED",
  platformPriceChange: "DISABLED",
});

export const ETSY_TITLE_MAX = 140;
export const ETSY_TAG_COUNT = 13;

export function assertSalesDistributionDraftOnly() {
  if (SALES_DISTRIBUTION_SAFETY.livePublish !== "DISABLED") {
    throw new Error("live publish must stay DISABLED until Michael enables");
  }
}
