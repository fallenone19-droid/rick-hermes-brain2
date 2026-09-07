import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { withTestServer, httpRequest } from "./helpers.js";

describe("auth", () => {
  it("rejects wrong bearer and accepts correct token", async () => {
    await withTestServer(async ({ base, token }) => {
      const missing = await httpRequest(base, "GET", "/api/analytics/health");
      assert.equal(missing.status, 401);

      const wrong = await httpRequest(base, "GET", "/api/analytics/health", {
        headers: { Authorization: "Bearer totally-wrong-token-value-xx" },
      });
      assert.equal(wrong.status, 401);

      const ok = await httpRequest(base, "GET", "/api/analytics/health", {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(ok.status, 200);
    });
  });

  it("legacy X-Api-Key ledger still works", async () => {
    await withTestServer(async ({ base, token }) => {
      const bad = await httpRequest(base, "GET", "/api/ledger/summary", {
        headers: { "X-Api-Key": "nope" },
      });
      assert.equal(bad.status, 401);
      const ok = await httpRequest(base, "GET", "/api/ledger/summary", {
        headers: { "X-Api-Key": token },
      });
      assert.equal(ok.status, 200);
      assert.equal(ok.json.dataMode, "FIXTURE");
    });
  });
});
