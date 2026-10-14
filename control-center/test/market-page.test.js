import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { marketPageHtml } from "../lib/market-page.js";
import { withTestServer, httpRequest, login } from "./helpers.js";

describe("market page", () => {
  it("says NO DATA when the report file is missing", () => {
    process.env.RICK_MARKET_REPORT_PATH = path.join(os.tmpdir(), "missing-market-report.json");
    const html = marketPageHtml();
    assert.match(html, /NO DATA/);
    assert.doesNotMatch(html, /8400|3500|Fixture/);
  });

  it("shows live numbers with source and time", () => {
    const file = path.join(os.tmpdir(), `market-report-${Date.now()}.json`);
    fs.writeFileSync(
      file,
      JSON.stringify({
        generatedAt: "2026-10-11T01:30:00.000Z",
        etsy: {
          status: "LIVE",
          rows: [
            {
              keyword: "weekly planner printable",
              demandVsCompetition: {
                status: "LIVE",
                value: 12.5,
                source: "etsy/v3/application/listings/active.favorites_per_log_listings",
                observedAt: "2026-10-11T01:30:00.000Z",
              },
              listingCount: { status: "LIVE", value: 1000, source: "etsy.count", observedAt: "2026-10-11T01:30:00.000Z" },
              medianFavorites: { status: "LIVE", value: 40, source: "etsy.num_favorers", observedAt: "2026-10-11T01:30:00.000Z" },
              examples: [{ title: "A real listing" }],
            },
          ],
        },
        youtube: {
          status: "LIVE",
          ideas: [
            {
              keyword: "adhd planner",
              title: "A real video",
              views: { status: "LIVE", value: 12000, source: "youtube/v3/videos.statistics.viewCount", observedAt: "2026-10-11T01:30:00.000Z" },
            },
          ],
        },
        trends: { rows: [] },
        paidTools: "Paid tools such as eRank and Keepa are not connected.",
      }),
    );
    process.env.RICK_MARKET_REPORT_PATH = file;
    const html = marketPageHtml();
    assert.match(html, /weekly planner printable/);
    assert.match(html, /youtube\/v3\/videos\.statistics\.viewCount @ 2026-10-11T01:30:00.000Z/);
    assert.match(html, /eRank/);
  });

  it("serves /market and says NO DATA when no report exists", async () => {
    process.env.RICK_MARKET_REPORT_PATH = path.join(os.tmpdir(), "missing-market-report-route.json");
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      const page = await httpRequest(base, "GET", "/market", { headers: { cookie } });
      assert.equal(page.status, 200);
      assert.match(page.body, /Market/);
      assert.match(page.body, /No data yet/);
      assert.doesNotMatch(page.body, /Fixture YouTube/);
    });
  });
});
