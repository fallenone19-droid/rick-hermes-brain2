/**
 * Control Deck adapters — HTTP (live), fixture (smoke), unavailable.
 * READ-ONLY. Localhost preferred. No fixture fallback on live failure.
 */
import http from "node:http";
import https from "node:https";
import { redactSecretsInText } from "@/lib/rick-cyber/redact";
import type {
  ControlDeckAnalyticsAdapter,
  ControlDeckBusiness,
  ControlDeckHealth,
  ControlDeckMetricQuery,
  ControlDeckMetricResult,
} from "./types";

function assertSafeBaseUrl(url: string): URL {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    throw new Error("CONTROL_DECK_UNAVAILABLE: invalid URL");
  }
  const host = u.hostname;
  const allowRemote = process.env.CONTROL_DECK_ALLOW_REMOTE === "1";
  if (
    !allowRemote &&
    host !== "127.0.0.1" &&
    host !== "localhost"
  ) {
    throw new Error(
      "CONTROL_DECK_UNAVAILABLE: non-local host blocked (set CONTROL_DECK_ALLOW_REMOTE=1 only if isolated)",
    );
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") {
    throw new Error("CONTROL_DECK_UNAVAILABLE: bad protocol");
  }
  return u;
}

function httpGetJson(
  url: string,
  headers: Record<string, string>,
  timeoutMs: number,
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const lib = u.protocol === "https:" ? https : http;
    const req = lib.request(
      url,
      { method: "GET", headers, timeout: timeoutMs },
      (res) => {
        let body = "";
        res.on("data", (c) => (body += c));
        res.on("end", () => {
          if ((res.statusCode ?? 500) === 401 || (res.statusCode ?? 500) === 403) {
            reject(new Error("AUTH_REQUIRED"));
            return;
          }
          if ((res.statusCode ?? 500) === 429) {
            reject(new Error("RATE_LIMITED"));
            return;
          }
          if ((res.statusCode ?? 500) >= 400) {
            reject(
              new Error(
                `CONTROL_DECK_UNAVAILABLE: HTTP ${res.statusCode} ${redactSecretsInText(body).slice(0, 120)}`,
              ),
            );
            return;
          }
          try {
            resolve(JSON.parse(body));
          } catch (e) {
            reject(e);
          }
        });
      },
    );
    req.on("error", (e) =>
      reject(new Error(`CONTROL_DECK_UNAVAILABLE: ${redactSecretsInText(String(e.message))}`)),
    );
    req.on("timeout", () => {
      req.destroy();
      reject(new Error("CONTROL_DECK_UNAVAILABLE: timeout"));
    });
    req.end();
  });
}

/** Live HTTP adapter — never returns fixture data on failure. */
export function createHttpAdapter(opts: {
  baseUrl: string;
  token?: string;
  timeoutMs?: number;
}): ControlDeckAnalyticsAdapter {
  const base = assertSafeBaseUrl(opts.baseUrl);
  const timeoutMs = opts.timeoutMs ?? 15_000;
  const headers: Record<string, string> = {
    Accept: "application/json",
  };
  if (opts.token) {
    headers.Authorization = `Bearer ${opts.token}`;
  }

  return {
    mode: "LIVE",
    async getBusinesses() {
      const data = (await httpGetJson(
        `${base.origin}/api/analytics/businesses`,
        headers,
        timeoutMs,
      )) as { businesses?: ControlDeckBusiness[] };
      return data.businesses ?? [];
    },
    async getMetrics(query: ControlDeckMetricQuery) {
      const qs = new URLSearchParams();
      if (query.businessId) qs.set("businessId", query.businessId);
      qs.set("periodStart", query.periodStart);
      qs.set("periodEnd", query.periodEnd);
      if (query.since) qs.set("since", query.since);
      if (query.limit) qs.set("limit", String(query.limit));
      if (query.metrics?.length) qs.set("metrics", query.metrics.join(","));
      const data = (await httpGetJson(
        `${base.origin}/api/analytics/metrics?${qs}`,
        headers,
        timeoutMs,
      )) as { metrics?: ControlDeckMetricResult[] };
      return data.metrics ?? [];
    },
    async getConnectionHealth() {
      try {
        const data = (await httpGetJson(
          `${base.origin}/api/analytics/health`,
          headers,
          timeoutMs,
        )) as ControlDeckHealth;
        return { ...data, mode: "LIVE" as const };
      } catch (e) {
        const msg = String(e instanceof Error ? e.message : e);
        if (msg.includes("AUTH_REQUIRED")) {
          return {
            overall: "AUTH_REQUIRED",
            platforms: [],
            mode: "LIVE",
            detail: "AUTH_REQUIRED",
          };
        }
        if (msg.includes("RATE_LIMITED")) {
          return {
            overall: "RATE_LIMITED",
            platforms: [],
            mode: "LIVE",
            detail: "RATE_LIMITED",
          };
        }
        return {
          overall: "UNAVAILABLE",
          platforms: [],
          mode: "LIVE",
          detail: "CONTROL_DECK_UNAVAILABLE",
        };
      }
    },
  };
}

export function createUnavailableAdapter(
  detail = "CONTROL_DECK_UNAVAILABLE",
): ControlDeckAnalyticsAdapter {
  return {
    mode: "UNAVAILABLE",
    async getBusinesses() {
      throw new Error(detail);
    },
    async getMetrics() {
      throw new Error(detail);
    },
    async getConnectionHealth() {
      return {
        overall: "UNAVAILABLE",
        platforms: [
          { platform: "Etsy", status: "NOT_CONNECTED" },
          { platform: "TikTok", status: "NOT_CONNECTED" },
          { platform: "YouTube", status: "NOT_CONNECTED" },
          { platform: "Facebook", status: "NOT_CONNECTED" },
          { platform: "KDP", status: "NOT_CONNECTED" },
        ],
        mode: "UNAVAILABLE",
        detail,
      };
    },
  };
}

/**
 * Explicit fixture adapter for smoke tests ONLY.
 * Never used as fallback when live Control Deck fails.
 */
export function createFixtureAdapter(opts?: {
  disconnectedPlatforms?: Array<"Etsy" | "TikTok" | "YouTube" | "Facebook" | "KDP">;
  revenue?: number;
  orders?: number;
  /** Simulate correction of prior sourceRef */
  correctedOrders?: number;
}): ControlDeckAnalyticsAdapter {
  const periodEnd = new Date().toISOString();
  const periodStart = new Date(Date.now() - 30 * 86400000).toISOString();
  const disconnected = new Set(opts?.disconnectedPlatforms ?? []);

  const businesses: ControlDeckBusiness[] = [
    {
      id: "cd_store_merch",
      name: "Merch Store",
      platforms: ["Etsy"],
      rickEntityId: "biz_merch_main",
      brandGroupId: "wife_creator_brand",
    },
    {
      id: "cd_creator_tiktok",
      name: "Creator TikTok",
      platforms: ["TikTok"],
      rickEntityId: "biz_creator_tiktok",
      brandGroupId: "wife_creator_brand",
    },
    {
      id: "cd_creator_yt",
      name: "Creator YouTube",
      platforms: ["YouTube"],
      rickEntityId: "biz_creator_youtube",
      brandGroupId: "wife_creator_brand",
    },
  ];

  return {
    mode: "FIXTURE",
    async getBusinesses() {
      return businesses;
    },
    async getMetrics(query) {
      const rows: ControlDeckMetricResult[] = [];
      const rev = opts?.revenue ?? 1000;
      const orders =
        opts?.correctedOrders != null ? opts.correctedOrders : (opts?.orders ?? 72);

      if (!disconnected.has("Etsy")) {
        rows.push(
          {
            businessId: "cd_store_merch",
            metricName: "gross_revenue",
            value: rev,
            unit: "currency",
            periodStart: query.periodStart,
            periodEnd: query.periodEnd,
            platform: "Etsy",
            currency: "USD",
            upstream: {
              source: "LIVE_PLATFORM_DATA",
              platform: "Etsy",
              retrievedAt: new Date().toISOString(),
              recordId: "etsy_rev_1",
            },
            sourceRef: "cd:etsy:revenue:period1",
            productId: "prod_shirt_1",
          },
          {
            businessId: "cd_store_merch",
            metricName: "orders",
            value: orders,
            unit: "count",
            periodStart: query.periodStart,
            periodEnd: query.periodEnd,
            platform: "Etsy",
            upstream: {
              source: "LIVE_PLATFORM_DATA",
              platform: "Etsy",
              retrievedAt: new Date().toISOString(),
              recordId: "etsy_ord_1",
            },
            sourceRef: "cd:etsy:orders:period1",
          },
          {
            businessId: "cd_store_merch",
            metricName: "fees",
            value: 80,
            unit: "currency",
            periodStart: query.periodStart,
            periodEnd: query.periodEnd,
            platform: "Etsy",
            currency: "USD",
            upstream: {
              source: "LIVE_PLATFORM_DATA",
              platform: "Etsy",
              retrievedAt: new Date().toISOString(),
            },
            sourceRef: "cd:etsy:fees:period1",
          },
          {
            businessId: "cd_store_merch",
            metricName: "ad_spend",
            value: 150,
            unit: "currency",
            periodStart: query.periodStart,
            periodEnd: query.periodEnd,
            platform: "Etsy",
            currency: "USD",
            upstream: {
              source: "LIVE_PLATFORM_DATA",
              platform: "Etsy",
              retrievedAt: new Date().toISOString(),
            },
            sourceRef: "cd:etsy:ads:period1",
            campaignId: "camp_boost_1",
          },
        );
      }

      if (!disconnected.has("TikTok")) {
        rows.push({
          businessId: "cd_creator_tiktok",
          metricName: "views",
          value: 50000,
          unit: "count",
          periodStart: query.periodStart,
          periodEnd: query.periodEnd,
          platform: "TikTok",
          upstream: {
            source: "LIVE_PLATFORM_DATA",
            platform: "TikTok",
            retrievedAt: new Date().toISOString(),
          },
          sourceRef: "cd:tt:views:period1",
          contentId: "tt_video_abc",
        });
      }
      // YouTube disconnected → no metrics (UNKNOWN later), not zero

      if (query.since) {
        // Incremental: only return if sourceRef newer than since — fixture returns all for simplicity
        // but sync layer uses sourceRef idempotency
      }

      let filtered = rows;
      if (query.businessId) {
        filtered = filtered.filter((r) => r.businessId === query.businessId);
      }
      if (query.limit) filtered = filtered.slice(0, query.limit);
      return filtered;
    },
    async getConnectionHealth() {
      const platforms = (
        ["Etsy", "TikTok", "YouTube", "Facebook", "KDP"] as const
      ).map((platform) => ({
        platform,
        status: disconnected.has(platform)
          ? ("NOT_CONNECTED" as const)
          : platform === "Facebook" || platform === "KDP"
            ? ("NOT_CONNECTED" as const)
            : ("CONNECTED" as const),
      }));
      return {
        overall: "CONNECTED",
        platforms,
        mode: "FIXTURE",
        detail: "FIXTURE adapter — not live Control Deck",
      };
    },
  };
}

/** Resolve adapter from env — never silently fall back to fixture. */
export function resolveAdapter(opts?: {
  forceFixture?: boolean;
  fixtureOpts?: Parameters<typeof createFixtureAdapter>[0];
}): ControlDeckAnalyticsAdapter {
  if (opts?.forceFixture) {
    return createFixtureAdapter(opts.fixtureOpts);
  }
  const url = process.env.CONTROL_DECK_ANALYTICS_URL?.trim();
  if (!url) {
    return createUnavailableAdapter(
      "CONTROL_DECK_UNAVAILABLE: CONTROL_DECK_ANALYTICS_URL not set",
    );
  }
  try {
    return createHttpAdapter({
      baseUrl: url,
      token: process.env.CONTROL_DECK_ANALYTICS_TOKEN,
    });
  } catch (e) {
    return createUnavailableAdapter(
      e instanceof Error ? e.message : "CONTROL_DECK_UNAVAILABLE",
    );
  }
}
