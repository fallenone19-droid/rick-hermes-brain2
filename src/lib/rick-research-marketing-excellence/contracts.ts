/**
 * Research + marketing excellence: teardowns, trend radar, playbooks, results loop.
 * roadmap_item=michael-rick-research-marketing-excellence-b9cbcf
 */

export const ROADMAP_ITEM = "michael-rick-research-marketing-excellence-b9cbcf";

export const TREND_RADAR_KIND = "rick_trend_radar_weekly_v1";
export const SCORECARD_KIND = "rick_marketing_scorecard_weekly_v1";
export const TEARDOWN_KIND = "rick_competitor_teardown_v1";

export const PLATFORMS = [
  "youtube",
  "youtube_shorts",
  "tiktok",
  "instagram_reels",
  "etsy",
  "amazon_kdp",
  "gumroad",
  "local_web",
] as const;

export type MarketingPlatform = (typeof PLATFORMS)[number];
