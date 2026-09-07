/**
 * Wife Creator Brand — data grouping preparation only (Stage 1).
 * Do NOT build full Wife Creator Brand automation yet.
 */

export const WIFE_CREATOR_BRAND_GROUP = {
  brandId: "wife_creator_brand",
  label: "Wife Creator Brand",
  channels: [
    { key: "tiktok", platform: "TikTok", role: "content" as const },
    { key: "youtube", platform: "YouTube", role: "content" as const },
    { key: "merchandise", platform: "Etsy", role: "merch" as const },
    { key: "brand_deals", platform: "Brand Deals", role: "deals" as const },
    { key: "creator_revenue", platform: "Creator Revenue", role: "revenue" as const },
  ],
  /** Future attribution fields — prepared, unused for claims */
  futureAttributionFields: ["contentRef", "campaignRef", "productRef"] as const,
} as const;

export function mapBusinessToBrandChannel(
  platform: string | undefined,
): (typeof WIFE_CREATOR_BRAND_GROUP.channels)[number] | null {
  if (!platform) return null;
  const p = platform.toLowerCase();
  if (p.includes("tiktok")) return WIFE_CREATOR_BRAND_GROUP.channels[0];
  if (p.includes("youtube")) return WIFE_CREATOR_BRAND_GROUP.channels[1];
  if (p.includes("etsy") || p.includes("merch") || p.includes("printify")) {
    return WIFE_CREATOR_BRAND_GROUP.channels[2];
  }
  if (p.includes("deal") || p.includes("sponsor")) return WIFE_CREATOR_BRAND_GROUP.channels[3];
  if (p.includes("creator") || p.includes("kdp")) return WIFE_CREATOR_BRAND_GROUP.channels[4];
  return null;
}
