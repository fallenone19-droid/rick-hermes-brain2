/**
 * Metric name mapping Control Deck → Rick Analytics catalog.
 * Only maps metrics Rick actually knows — never invents unsupported ones.
 */
import { getMetricDefinition } from "@/lib/rick-analytics";

const ALIASES: Record<string, string> = {
  revenue: "gross_revenue",
  grossRevenue: "gross_revenue",
  netRevenue: "net_revenue",
  order_count: "orders",
  orderCount: "orders",
  units: "units_sold",
  unitSold: "units_sold",
  watchTime: "watch_time",
  watch_time_seconds: "watch_time",
  followers: "followers_gained",
  subscribers: "subscribers_gained",
  adSpend: "ad_spend",
  spend: "ad_spend",
  creatorRevenue: "creator_revenue",
  productViews: "product_views",
  listingClicks: "listing_clicks",
  addToCart: "add_to_cart",
  attributedRevenue: "attributed_revenue",
};

export function mapControlDeckMetricName(
  raw: string,
): { ok: true; metricName: string } | { ok: false; reason: string } {
  const candidate = ALIASES[raw] ?? raw;
  if (!getMetricDefinition(candidate)) {
    return { ok: false, reason: `Unsupported metric mapping: ${raw}` };
  }
  return { ok: true, metricName: candidate };
}

/** Business ID → Rick entity ID (stable, no duplicates). */
export function toRickEntityId(businessId: string, rickEntityId?: string): string {
  return rickEntityId ?? `cd_biz_${businessId}`;
}
