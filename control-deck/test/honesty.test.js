import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { withTestServer, httpRequest } from "./helpers.js";

describe("honesty", () => {
  it("contribution profit and ROAS are UNKNOWN when costs/attribution incomplete", async () => {
    await withTestServer(async ({ base, token }) => {
      const periodStart = new Date(Date.now() - 30 * 86400000).toISOString();
      const periodEnd = new Date().toISOString();
      const res = await httpRequest(
        base,
        "GET",
        `/api/analytics/metrics?periodStart=${encodeURIComponent(periodStart)}&periodEnd=${encodeURIComponent(periodEnd)}`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      assert.equal(res.status, 200);
      const profit = res.json.metrics.find((m) => m.metricName === "contribution_profit");
      assert.ok(profit, "profit metric row should exist");
      assert.equal(profit.value, null, "incomplete costs => UNKNOWN not zero");

      const roas = res.json.metrics.find((m) => m.metricName === "roas");
      assert.ok(roas);
      assert.equal(roas.value, null, "spend without attributed revenue => ROAS UNKNOWN");

      const creatorRev = res.json.metrics.find((m) => m.metricName === "creator_revenue");
      assert.ok(creatorRev);
      assert.equal(creatorRev.value, null);

      // No silent LIVE labeling
      for (const m of res.json.metrics) {
        assert.notEqual(m.upstream?.source, "LIVE_PLATFORM_DATA");
      }
    });
  });

  it("does not emit secret token in health or metrics bodies", async () => {
    await withTestServer(async ({ base, token }) => {
      const health = await httpRequest(base, "GET", "/api/analytics/health", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const metrics = await httpRequest(base, "GET", "/api/analytics/metrics", {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(health.body.includes(token), false);
      assert.equal(metrics.body.includes(token), false);
    });
  });
});
