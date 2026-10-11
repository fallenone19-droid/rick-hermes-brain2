import assert from "node:assert/strict";
import { scoreKeyword } from "../src/lib/rick-market/etsy";
import { buildMarketReport } from "../src/lib/rick-market/report";
import { directionFromPoints } from "../src/lib/rick-market/trends";
import { createYoutubeClient, freshYoutubeBudget } from "../src/lib/rick-market/youtube";
import { liveValue, noData } from "../src/lib/rick-market/values";

const now = "2026-10-11T01:30:00.000Z";

assert.equal(directionFromPoints([{ date: "a", interest: 10 }, { date: "b", interest: 10 }, { date: "c", interest: 40 }, { date: "d", interest: 40 }]), "RISING");

const blocked = scoreKeyword({
  keyword: "empty",
  count: null,
  listings: [],
  observedAt: now,
  source: "etsy/test",
});
assert.equal(blocked.demandVsCompetition.status, "NO_DATA");
assert.equal(blocked.demandVsCompetition.value, null);

const scored = scoreKeyword({
  keyword: "planner",
  count: 1000,
  listings: [
    {
      listingId: "1",
      title: "Weekly",
      url: "https://www.etsy.com/listing/1",
      price: liveValue(8, "etsy/test.price", now),
      favorites: liveValue(200, "etsy/test.num_favorers", now),
      ageDays: liveValue(30, "etsy/test.age", now),
    },
  ],
  observedAt: now,
  source: "etsy/test",
});
assert.equal(scored.demandVsCompetition.status, "LIVE");
assert.ok((scored.demandVsCompetition.value || 0) > 0);

const budget = freshYoutubeBudget(50);
const client = createYoutubeClient({
  apiKey: "test-key",
  budget,
  now: () => now,
  fetchImpl: async () => ({ status: 200, json: { items: [] } }),
});
const searched = await client.searchVideos("planner");
assert.equal((searched as { status: string }).status, "NO_DATA");
assert.match(String((searched as { reason?: string }).reason), /QUOTA/);
assert.equal(budget.unitsLeft, 50);

const missing = await createYoutubeClient({
  apiKey: "",
  now: () => now,
  fetchImpl: async () => {
    throw new Error("should not fetch");
  },
}).searchVideos("planner");
assert.equal((missing as { status: string }).status, "NO_DATA");

const report = await buildMarketReport({
  youtubeKey: "",
  etsyKey: "",
  now: () => now,
  youtubeFetch: async () => {
    throw new Error("no youtube");
  },
  etsyFetch: async () => {
    throw new Error("no etsy");
  },
  trendsFetch: async (url) => {
    if (url.includes("/explore")) {
      return {
        status: 200,
        text: `)]}'\n${JSON.stringify({
          widgets: [{ id: "TIMESERIES", token: "t", request: { req: 1 } }],
        })}`,
      };
    }
    return {
      status: 200,
      text: `)]}'\n${JSON.stringify({
        default: {
          timelineData: [
            { formattedAxisTime: "Jan", value: [10] },
            { formattedAxisTime: "Feb", value: [12] },
            { formattedAxisTime: "Mar", value: [40] },
            { formattedAxisTime: "Apr", value: [48] },
          ],
        },
      })}`,
    };
  },
});
assert.equal(report.etsy.status, "NO_DATA");
assert.equal(report.youtube.status, "NO_DATA");
assert.equal(report.trends.status, "LIVE");
assert.equal(report.trends.rows[0]?.direction, "RISING");
assert.equal(noData("src", now, "x").value, null);

console.log("REAL_MARKET_DATA_SMOKE=PASS");
