import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { withTestServer, httpRequest } from "./helpers.js";

describe("analytics API", () => {
  it("businesses / metrics / health with Bearer auth", async () => {
    await withTestServer(async ({ base, token }) => {
      const bad = await httpRequest(base, "GET", "/api/analytics/businesses", {
        headers: { Authorization: "Bearer wrong-token-wrong-token-wrong" },
      });
      assert.equal(bad.status, 401);

      const biz = await httpRequest(base, "GET", "/api/analytics/businesses", {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(biz.status, 200);
      assert.ok(Array.isArray(biz.json.businesses));
      assert.ok(biz.json.businesses.length >= 1);
      assert.ok(biz.json.businesses[0].id);
      assert.ok(biz.json.businesses[0].name);

      const periodStart = new Date(Date.now() - 30 * 86400000).toISOString();
      const periodEnd = new Date().toISOString();
      const metrics = await httpRequest(
        base,
        "GET",
        `/api/analytics/metrics?periodStart=${encodeURIComponent(periodStart)}&periodEnd=${encodeURIComponent(periodEnd)}`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      assert.equal(metrics.status, 200);
      assert.ok(Array.isArray(metrics.json.metrics));
      assert.ok(metrics.json.metrics.length >= 1);
      const rev = metrics.json.metrics.find((m) => m.metricName === "gross_revenue");
      assert.ok(rev);
      assert.equal(typeof rev.sourceRef, "string");
      assert.ok(rev.upstream);
      // Fixture must not claim LIVE_PLATFORM_DATA
      assert.notEqual(rev.upstream.source, "LIVE_PLATFORM_DATA");

      const health = await httpRequest(base, "GET", "/api/analytics/health", {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(health.status, 200);
      assert.ok(health.json.overall);
      assert.ok(["LIVE", "FIXTURE", "UNAVAILABLE"].includes(health.json.mode));
      assert.match(JSON.stringify(health.json), /live_platform_data_verified=NO/i);
    });
  });
});
