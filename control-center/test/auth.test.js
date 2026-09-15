import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { withTestServer, httpRequest, login, extractCsrf } from "./helpers.js";

describe("auth", () => {
  it("rejects bad password and supports remote sign-out", async () => {
    await withTestServer(async ({ base }) => {
      const bad = await httpRequest(base, "POST", "/login", {
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: "password=nope-nope-nope",
      });
      assert.equal(bad.status, 401);

      const { cookie } = await login(base);
      const settings = await httpRequest(base, "GET", "/settings", { headers: { cookie } });
      assert.equal(settings.status, 200);
      assert.match(settings.body, /Sign out all sessions/);
      const csrf = extractCsrf(settings.body);
      const out = await httpRequest(base, "POST", "/settings/signout-all", {
        headers: {
          cookie,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: `csrf=${encodeURIComponent(csrf)}`,
      });
      assert.equal(out.status, 302);
      const after = await httpRequest(base, "GET", "/inbox", { headers: { cookie } });
      assert.equal(after.status, 302);
    });
  });
});
