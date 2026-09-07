/**
 * Sample / fixture seed — never labeled LIVE.
 */
import { getDb, settingGet, settingSet } from "./db.js";
import { randomSecret } from "./security.js";

const PLATFORM_LABEL = {
  etsy: "Etsy",
  tiktok: "TikTok",
  youtube: "YouTube",
  facebook: "Facebook",
  kdp: "KDP",
  meta_ads: "Other",
  tiktok_ads: "Other",
  google_ads: "Other",
};

export function dataMode() {
  return settingGet("data_mode", "SAMPLE");
}

export function ensureAnalyticsToken() {
  let token =
    settingGet("analytics_bearer_token") ||
    process.env.CONTROL_DECK_ANALYTICS_TOKEN;
  if (!token) {
    token = randomSecret(32);
    settingSet("analytics_bearer_token", token);
  }
  return token;
}

export function seedSampleIfEmpty(opts = {}) {
  const mode = (opts.mode || dataMode() || "SAMPLE").toUpperCase();
  const source = mode === "FIXTURE" ? "FIXTURE" : "SAMPLE";
  const d = getDb();
  const existing = d.prepare("SELECT id FROM businesses LIMIT 1").get();
  if (existing) return { seeded: false, mode, source };

  const now = new Date().toISOString();
  const periodEnd = now.slice(0, 10);
  const periodStart = new Date(Date.now() - 30 * 86400000)
    .toISOString()
    .slice(0, 10);

  d.prepare(
    `INSERT INTO businesses (id, name, type, rick_entity_id, brand_group_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(
    "biz_etsy_print",
    "Etsy Print Shop",
    "etsy_store",
    "cd_biz_etsy_print",
    null,
    now,
  );
  d.prepare(
    `INSERT INTO businesses (id, name, type, rick_entity_id, brand_group_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(
    "biz_wife_creator",
    "Wife Creator Brand",
    "creator_brand",
    "cd_biz_wife_creator",
    "wife_creator_brand",
    now,
  );

  const platforms = [
    ["Etsy", "SAMPLE", "CONNECTED", "fixture adapter"],
    ["TikTok", "SAMPLE", "NOT_CONNECTED", "OAuth not configured"],
    ["YouTube", "SAMPLE", "NOT_CONNECTED", "OAuth not configured"],
    ["Facebook", "SAMPLE", "NOT_CONNECTED", "OAuth not configured"],
    ["KDP", "SAMPLE", "NOT_SUPPORTED", "Import-based only in Stage 1"],
  ];
  for (const [platform, dataModeVal, status, detail] of platforms) {
    d.prepare(
      `INSERT INTO platform_connections
        (platform, status, data_mode, last_attempt, last_success, freshness, last_error, records_received, detail)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      platform,
      status,
      dataModeVal,
      now,
      status === "CONNECTED" ? now : null,
      status === "CONNECTED" ? "fresh" : null,
      null,
      status === "CONNECTED" ? 2 : 0,
      detail,
    );
  }

  // Sale with known fees but UNKNOWN fulfillment → contribution profit UNKNOWN for aggregate honesty tests
  d.prepare(
    `INSERT INTO sales
      (id, business_id, platform, date, orders, units, revenue_cents, fees_cents, fulfillment_cents,
       refunds_cents, source, source_ref, upstream_source, upstream_record_id, retrieved_at, product_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    "sale_1",
    "biz_etsy_print",
    "Etsy",
    periodEnd,
    1,
    1,
    4200,
    520,
    null,
    0,
    source,
    `cd:etsy:sale:ORD-1001`,
    source === "FIXTURE" ? "FIXTURE" : "SAMPLE",
    "ORD-1001",
    now,
    "prod_print_1",
  );
  d.prepare(
    `INSERT INTO sales
      (id, business_id, platform, date, orders, units, revenue_cents, fees_cents, fulfillment_cents,
       refunds_cents, source, source_ref, upstream_source, upstream_record_id, retrieved_at, product_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    "sale_2",
    "biz_etsy_print",
    "Etsy",
    periodEnd,
    1,
    2,
    2800,
    340,
    900,
    0,
    source,
    `cd:etsy:sale:ORD-1002`,
    source === "FIXTURE" ? "FIXTURE" : "SAMPLE",
    "ORD-1002",
    now,
    "prod_print_2",
  );

  d.prepare(
    `INSERT INTO content_metrics
      (id, business_id, platform, content_id, date, views, watch_time, engagement, followers_gained,
       creator_revenue_cents, source, source_ref, upstream_source, retrieved_at, published_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    "cm_tt_1",
    "biz_wife_creator",
    "TikTok",
    "tt_vid_1",
    periodEnd,
    12500,
    84000,
    920,
    45,
    null,
    source,
    "cd:tiktok:views:tt_vid_1",
    source === "FIXTURE" ? "FIXTURE" : "SAMPLE",
    now,
    periodStart,
  );

  // Ad spend WITHOUT attributed revenue → ROAS must be UNKNOWN
  d.prepare(
    `INSERT INTO ad_campaigns
      (id, business_id, platform, name, status, date, spend_cents, impressions, clicks, conversions,
       attributed_revenue_cents, source, source_ref, upstream_source, retrieved_at, campaign_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    "ad_1",
    "biz_etsy_print",
    "Other",
    "Sample Meta prospecting",
    "active",
    periodEnd,
    5500,
    120000,
    840,
    null,
    null,
    source,
    "cd:meta_ads:spend:camp_1",
    source === "FIXTURE" ? "FIXTURE" : "SAMPLE",
    now,
    "camp_1",
  );

  d.prepare(
    `INSERT INTO goals (id, business_id, metric_name, target_value, period_start, period_end, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    "goal_rev_30",
    "biz_etsy_print",
    "gross_revenue",
    50000,
    periodStart,
    periodEnd,
    now,
  );

  settingSet("data_mode", mode);
  settingSet("sample_seeded_at", now);
  settingSet("period_start_default", periodStart);
  settingSet("period_end_default", periodEnd);
  return { seeded: true, mode, source, PLATFORM_LABEL };
}

export { PLATFORM_LABEL };
