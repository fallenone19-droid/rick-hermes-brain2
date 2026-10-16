/**
 * Sales & distribution expert — listing SEO, A/B tests, pricing drafts.
 * roadmap_item=michael-income-sales-distribution-expert-cc64d1
 */

export const ROADMAP_ITEM =
  "michael-income-sales-distribution-expert-cc64d1" as const;

export const SKILL_NOTE_AREA = "sales-distribution";

/** Draft-only: no live publish, ads, email send, or price changes on platforms. */
export const DISTRIBUTION_SAFETY = Object.freeze({
  livePublish: "DISABLED",
  paidAds: "DISABLED",
  automatedOutreach: "DISABLED",
  platformPriceChange: "DISABLED",
});

export const LISTING_PLATFORMS = [
  "etsy",
  "kdp",
  "amazon_product",
  "youtube",
  "app_store",
] as const;

export type ListingPlatform = (typeof LISTING_PLATFORMS)[number];

export const AB_TEST_AXES = [
  "title",
  "thumbnail",
  "price",
  "cover",
  "hook",
] as const;

export type AbTestAxis = (typeof AB_TEST_AXES)[number];
