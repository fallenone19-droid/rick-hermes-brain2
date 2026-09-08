/**
 * Canonical Rick Analytics Bridge API — /api/analytics/*
 * Matches src/lib/rick-control-deck-analytics contracts.
 */
import { getDb, settingGet } from "./db.js";
import { dataMode } from "./seed.js";

const PLATFORM_MAP = {
  etsy: "Etsy",
  tiktok: "TikTok",
  youtube: "YouTube",
  facebook: "Facebook",
  kdp: "KDP",
  Etsy: "Etsy",
  TikTok: "TikTok",
  YouTube: "YouTube",
  Facebook: "Facebook",
  KDP: "KDP",
  Other: "Other",
  meta_ads: "Other",
};

function mapPlatform(p) {
  if (!p) return "Other";
  return PLATFORM_MAP[p] || PLATFORM_MAP[String(p).toLowerCase()] || "Other";
}

function upstreamFromSource(source, platform, recordId, retrievedAt) {
  const s = String(source || "UNKNOWN").toUpperCase();
  let upstreamSource = "UNKNOWN";
  if (s === "LIVE" || s === "LIVE_PLATFORM_DATA") upstreamSource = "LIVE_PLATFORM_DATA";
  else if (s === "MANUAL" || s === "MANUAL_INPUT") upstreamSource = "MANUAL_INPUT";
  else if (s === "DERIVED") upstreamSource = "DERIVED";
  else if (s === "SAMPLE" || s === "FIXTURE" || s === "TEST" || s === "IMPORT") {
    // Never claim LIVE for sample/fixture/import
    upstreamSource = "UNKNOWN";
  }
  return {
    source: upstreamSource,
    platform: mapPlatform(platform),
    retrievedAt: retrievedAt || undefined,
    recordId: recordId || undefined,
  };
}

function periodDefaults() {
  // Always use a rolling window ending today so fresh LIVE syncs are visible.
  // Stale seeded period_end_default (from first-run) must not hide today's data.
  const today = new Date().toISOString().slice(0, 10);
  const configuredEnd = settingGet("period_end_default");
  const end = !configuredEnd || configuredEnd < today ? today : configuredEnd;
  const configuredStart = settingGet("period_start_default");
  const rollingStart = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const start =
    configuredStart && configuredStart <= end ? configuredStart : rollingStart;
  return {
    periodStart: new Date(start).toISOString(),
    periodEnd: new Date(end + "T23:59:59.999Z").toISOString(),
  };
}

export function listBusinesses() {
  const rows = getDb().prepare("SELECT * FROM businesses ORDER BY name").all();
  return rows.map((b) => {
    const platforms = getDb()
      .prepare(
        `SELECT DISTINCT platform FROM (
           SELECT platform FROM sales WHERE business_id = ?
           UNION SELECT platform FROM content_metrics WHERE business_id = ?
           UNION SELECT platform FROM ad_campaigns WHERE business_id = ?
         )`,
      )
      .all(b.id, b.id, b.id)
      .map((r) => mapPlatform(r.platform))
      .filter((p) => p !== "Other");

    // Also include connected platforms from connections when relevant
    const conns = getDb()
      .prepare(`SELECT platform FROM platform_connections WHERE status = 'CONNECTED'`)
      .all()
      .map((r) => mapPlatform(r.platform));

    const set = new Set([...platforms, ...conns.filter((p) => {
      // attach Etsy to etsy biz, creator platforms to creator biz
      if (b.id === "biz_etsy_print") return p === "Etsy";
      if (b.id === "biz_wife_creator") return ["TikTok", "YouTube", "Facebook", "KDP"].includes(p);
      return platforms.includes(p);
    })]);

    return {
      id: b.id,
      name: b.name,
      type: b.type,
      platforms: [...set],
      rickEntityId: b.rick_entity_id || undefined,
      brandGroupId: b.brand_group_id || undefined,
    };
  });
}

/**
 * Build metric rows. Null value = UNKNOWN. Never invent zeros for missing data.
 */
export function listMetrics(query = {}) {
  const d = getDb();
  const defaults = periodDefaults();
  const periodStart = query.periodStart || defaults.periodStart;
  const periodEnd = query.periodEnd || defaults.periodEnd;
  const limit = Math.min(Number(query.limit) || 500, 2000);
  const want = query.metrics
    ? new Set(String(query.metrics).split(",").map((s) => s.trim()).filter(Boolean))
    : null;
  const businessId = query.businessId || null;

  const out = [];

  function push(row) {
    if (businessId && row.businessId !== businessId) return;
    if (want && !want.has(row.metricName) && !want.has(row.metricName.replace(/_/g, ""))) {
      // also allow aliases
      const aliases = {
        revenue: "gross_revenue",
        orders: "orders",
        ad_spend: "ad_spend",
        watch_time: "watch_time",
        followers_gained: "followers_gained",
      };
      const ok = [...want].some(
        (m) => aliases[m] === row.metricName || m === row.metricName,
      );
      if (!ok) return;
    }
    out.push(row);
  }

  // Aggregate sales by business
  const salesBiz = d
    .prepare(
      `SELECT business_id, platform, source, MIN(retrieved_at) AS retrieved_at,
              SUM(COALESCE(orders, 0)) AS orders,
              SUM(COALESCE(units, 0)) AS units,
              SUM(revenue_cents) AS revenue_cents,
              SUM(fees_cents) AS fees_cents,
              SUM(fulfillment_cents) AS fulfillment_cents,
              SUM(COALESCE(refunds_cents, 0)) AS refunds_cents,
              COUNT(*) AS n,
              SUM(CASE WHEN revenue_cents IS NULL THEN 1 ELSE 0 END) AS null_rev,
              SUM(CASE WHEN fulfillment_cents IS NULL THEN 1 ELSE 0 END) AS null_ful
       FROM sales
       WHERE date >= date(?) AND date <= date(?)
       GROUP BY business_id, platform, source`,
    )
    .all(periodStart.slice(0, 10), periodEnd.slice(0, 10));

  for (const s of salesBiz) {
    const src = s.source;
    const up = upstreamFromSource(src, s.platform, null, s.retrieved_at);
    if (s.null_rev === 0) {
      push({
        businessId: s.business_id,
        metricName: "gross_revenue",
        value: Number(s.revenue_cents) / 100,
        unit: "USD",
        periodStart,
        periodEnd,
        platform: mapPlatform(s.platform),
        currency: "USD",
        upstream: up,
        sourceRef: `cd:${s.platform.toLowerCase()}:revenue:${s.business_id}:${periodStart.slice(0, 10)}`,
      });
    } else {
      push({
        businessId: s.business_id,
        metricName: "gross_revenue",
        value: null,
        unit: "USD",
        periodStart,
        periodEnd,
        platform: mapPlatform(s.platform),
        currency: "USD",
        upstream: { ...up, source: "UNKNOWN" },
        sourceRef: `cd:${s.platform.toLowerCase()}:revenue:${s.business_id}:${periodStart.slice(0, 10)}:unknown`,
      });
    }
    push({
      businessId: s.business_id,
      metricName: "orders",
      value: Number(s.orders),
      unit: "count",
      periodStart,
      periodEnd,
      platform: mapPlatform(s.platform),
      upstream: up,
      sourceRef: `cd:${s.platform.toLowerCase()}:orders:${s.business_id}:${periodStart.slice(0, 10)}`,
    });
    if (s.fees_cents != null) {
      push({
        businessId: s.business_id,
        metricName: "fees",
        value: Number(s.fees_cents) / 100,
        unit: "USD",
        periodStart,
        periodEnd,
        platform: mapPlatform(s.platform),
        currency: "USD",
        upstream: up,
        sourceRef: `cd:${s.platform.toLowerCase()}:fees:${s.business_id}:${periodStart.slice(0, 10)}`,
      });
    }
    // Contribution profit only when ALL rows have fulfillment costs
    if (s.null_ful === 0 && s.null_rev === 0) {
      const profit =
        Number(s.revenue_cents) -
        Number(s.fees_cents || 0) -
        Number(s.fulfillment_cents || 0) -
        Number(s.refunds_cents || 0);
      push({
        businessId: s.business_id,
        metricName: "contribution_profit",
        value: profit / 100,
        unit: "USD",
        periodStart,
        periodEnd,
        platform: mapPlatform(s.platform),
        currency: "USD",
        upstream: { ...up, source: "DERIVED" },
        sourceRef: `cd:${s.platform.toLowerCase()}:contrib_profit:${s.business_id}:${periodStart.slice(0, 10)}`,
      });
    } else {
      push({
        businessId: s.business_id,
        metricName: "contribution_profit",
        value: null, // UNKNOWN — incomplete costs
        unit: "USD",
        periodStart,
        periodEnd,
        platform: mapPlatform(s.platform),
        currency: "USD",
        upstream: { source: "UNKNOWN", platform: mapPlatform(s.platform) },
        sourceRef: `cd:${s.platform.toLowerCase()}:contrib_profit:${s.business_id}:${periodStart.slice(0, 10)}:unknown`,
      });
    }
  }

  // Content metrics
  const content = d
    .prepare(
      `SELECT * FROM content_metrics WHERE date >= date(?) AND date <= date(?)`,
    )
    .all(periodStart.slice(0, 10), periodEnd.slice(0, 10));
  for (const c of content) {
    const up = upstreamFromSource(c.source, c.platform, c.content_id, c.retrieved_at);
    if (c.views != null) {
      push({
        businessId: c.business_id,
        metricName: "views",
        value: Number(c.views),
        unit: "count",
        periodStart,
        periodEnd,
        platform: mapPlatform(c.platform),
        upstream: up,
        sourceRef: c.source_ref || `cd:${c.platform}:views:${c.content_id}`,
        contentId: c.content_id || undefined,
      });
    }
    if (c.watch_time != null) {
      push({
        businessId: c.business_id,
        metricName: "watch_time",
        value: Number(c.watch_time),
        unit: "seconds",
        periodStart,
        periodEnd,
        platform: mapPlatform(c.platform),
        upstream: up,
        sourceRef: `cd:${c.platform}:watch_time:${c.content_id}`,
        contentId: c.content_id || undefined,
      });
    }
    if (c.followers_gained != null) {
      push({
        businessId: c.business_id,
        metricName: "followers_gained",
        value: Number(c.followers_gained),
        unit: "count",
        periodStart,
        periodEnd,
        platform: mapPlatform(c.platform),
        upstream: up,
        sourceRef: `cd:${c.platform}:followers:${c.content_id}`,
        contentId: c.content_id || undefined,
      });
    }
    if (c.creator_revenue_cents == null) {
      // Explicit UNKNOWN — do not emit 0
      push({
        businessId: c.business_id,
        metricName: "creator_revenue",
        value: null,
        unit: "USD",
        periodStart,
        periodEnd,
        platform: mapPlatform(c.platform),
        currency: "USD",
        upstream: { source: "UNKNOWN", platform: mapPlatform(c.platform) },
        sourceRef: `cd:${c.platform}:creator_revenue:${c.content_id}:unknown`,
        contentId: c.content_id || undefined,
      });
    } else {
      push({
        businessId: c.business_id,
        metricName: "creator_revenue",
        value: Number(c.creator_revenue_cents) / 100,
        unit: "USD",
        periodStart,
        periodEnd,
        platform: mapPlatform(c.platform),
        currency: "USD",
        upstream: up,
        sourceRef: `cd:${c.platform}:creator_revenue:${c.content_id}`,
        contentId: c.content_id || undefined,
      });
    }
  }

  // Ads — ROAS only when attributed_revenue present
  const ads = d
    .prepare(
      `SELECT * FROM ad_campaigns WHERE date >= date(?) AND date <= date(?)`,
    )
    .all(periodStart.slice(0, 10), periodEnd.slice(0, 10));
  for (const a of ads) {
    const up = upstreamFromSource(a.source, a.platform, a.campaign_id, a.retrieved_at);
    if (a.spend_cents != null) {
      push({
        businessId: a.business_id,
        metricName: "ad_spend",
        value: Number(a.spend_cents) / 100,
        unit: "USD",
        periodStart,
        periodEnd,
        platform: mapPlatform(a.platform),
        currency: "USD",
        upstream: up,
        sourceRef: a.source_ref || `cd:ads:spend:${a.campaign_id}`,
        campaignId: a.campaign_id || undefined,
      });
    }
    if (a.attributed_revenue_cents != null && a.spend_cents != null && a.spend_cents > 0) {
      push({
        businessId: a.business_id,
        metricName: "attributed_revenue",
        value: Number(a.attributed_revenue_cents) / 100,
        unit: "USD",
        periodStart,
        periodEnd,
        platform: mapPlatform(a.platform),
        currency: "USD",
        upstream: up,
        sourceRef: `cd:ads:attr_rev:${a.campaign_id}`,
        campaignId: a.campaign_id || undefined,
      });
      push({
        businessId: a.business_id,
        metricName: "roas",
        value: Number(a.attributed_revenue_cents) / Number(a.spend_cents),
        unit: "ratio",
        periodStart,
        periodEnd,
        platform: mapPlatform(a.platform),
        upstream: { ...up, source: "DERIVED" },
        sourceRef: `cd:ads:roas:${a.campaign_id}`,
        campaignId: a.campaign_id || undefined,
      });
    } else {
      // Spend exists but no attribution → ROAS UNKNOWN (not computed from store revenue)
      push({
        businessId: a.business_id,
        metricName: "roas",
        value: null,
        unit: "ratio",
        periodStart,
        periodEnd,
        platform: mapPlatform(a.platform),
        upstream: { source: "UNKNOWN", platform: mapPlatform(a.platform) },
        sourceRef: `cd:ads:roas:${a.campaign_id || a.id}:unknown`,
        campaignId: a.campaign_id || undefined,
      });
    }
  }

  // Disconnected platforms: do NOT emit zero metrics (UNKNOWN via absence or explicit nulls handled by Rick)
  return out.slice(0, limit);
}

export function healthPayload() {
  const mode = dataMode().toUpperCase();
  const anyLive = settingGet("any_live_platform_verified") === "1";
  const healthMode = anyLive
    ? "LIVE"
    : mode === "LIVE"
      ? "LIVE"
      : mode === "FIXTURE" || mode === "SAMPLE"
        ? "FIXTURE"
        : "UNAVAILABLE";

  const rows = getDb()
    .prepare("SELECT * FROM platform_connections ORDER BY platform")
    .all();

  const platforms = rows.map((p) => {
    const liveVerified = Boolean(p.live_verified);
    return {
      platform: mapPlatform(p.platform),
      status: normalizeStatus(p.status),
      detail: [
        p.detail || "",
        `data_mode=${p.data_mode || "UNAVAILABLE"}`,
        `last_attempt=${p.last_attempt || "none"}`,
        `last_success=${p.last_success || "none"}`,
        `freshness=${p.freshness || "unknown"}`,
        `records_received=${p.records_received || 0}`,
        `live_verified=${liveVerified ? "YES" : "NO"}`,
        p.last_error ? `error=${String(p.last_error).slice(0, 80)}` : null,
      ]
        .filter(Boolean)
        .join("; "),
    };
  });

  // Ensure catalog platforms appear even if no row yet
  for (const name of ["Etsy", "YouTube", "TikTok", "Facebook", "KDP"]) {
    if (!platforms.some((p) => p.platform === name)) {
      platforms.push({
        platform: name,
        status: "NOT_CONNECTED",
        detail: `data_mode=UNAVAILABLE; live_verified=NO`,
      });
    }
  }

  const anyConnected = platforms.some((p) => p.status === "CONNECTED");
  const overall = anyLive
    ? "CONNECTED"
    : anyConnected
      ? "DEGRADED"
      : "NOT_CONNECTED";

  return {
    overall,
    platforms,
    mode: healthMode,
    detail: [
      `control_deck_status=${settingGet("setup_state", "READY")}`,
      `database=ok`,
      `schema_version=${settingGet("schema_version_cache", "1")}`,
      `data_mode=${mode}`,
      `live_platform_data_verified=${anyLive ? "YES" : "NO"}`,
      `youtube_live=${settingGet("live_acceptance_verified_YouTube") === "1" ? "YES" : "NO"}`,
      `meta_live=${settingGet("live_acceptance_verified_Facebook") === "1" ? "YES" : "NO"}`,
      `tiktok_live=${settingGet("live_acceptance_verified_TikTok") === "1" ? "YES" : "NO"}`,
      `etsy_live=${settingGet("live_acceptance_verified_Etsy") === "1" ? "YES" : "NO"}`,
      `kdp_import=${settingGet("kdp_import_verified") === "1" ? "YES" : "NO"}`,
    ].join("; "),
  };
}

function normalizeStatus(s) {
  const allowed = new Set([
    "CONNECTED",
    "NOT_CONNECTED",
    "DEGRADED",
    "AUTH_REQUIRED",
    "RATE_LIMITED",
    "ERROR",
    "UNKNOWN",
    "UNAVAILABLE",
    "EXPIRED",
    "NOT_SUPPORTED",
  ]);
  if (allowed.has(s)) {
    if (s === "EXPIRED") return "AUTH_REQUIRED";
    if (s === "NOT_SUPPORTED") return "NOT_CONNECTED";
    return s;
  }
  return "UNKNOWN";
}

/** Legacy ledger summary for optional compatibility */
export function legacyLedgerSummary() {
  const metrics = listMetrics({});
  const revenue = metrics.find((m) => m.metricName === "gross_revenue" && m.value != null);
  const orders = metrics.find((m) => m.metricName === "orders" && m.value != null);
  const spend = metrics.find((m) => m.metricName === "ad_spend" && m.value != null);
  const profit = metrics.find((m) => m.metricName === "contribution_profit");
  return {
    revenue: revenue?.value ?? null,
    orders: orders?.value ?? null,
    adSpend: spend?.value ?? null,
    contributionProfit: profit ? profit.value : null,
    dataMode: dataMode(),
    note: "Legacy /api/ledger — prefer /api/analytics/*",
  };
}
