import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { withTestServer, httpRequest, login, extractCsrf } from "./helpers.js";

describe("control-center smoke", () => {
  it("serves health, login, PWA shell, and authed core views", async () => {
    await withTestServer(async ({ base }) => {
      const health = await httpRequest(base, "GET", "/api/health");
      assert.equal(health.status, 200);
      assert.equal(health.json.service, "rick-control-center");

      const loginPage = await httpRequest(base, "GET", "/login");
      assert.equal(loginPage.status, 200);
      assert.match(loginPage.body, /Sign in|password/i);

      const manifest = await httpRequest(base, "GET", "/manifest.webmanifest");
      assert.equal(manifest.status, 200);
      assert.match(manifest.body, /Rick Control Center/);

      const sw = await httpRequest(base, "GET", "/sw.js");
      assert.equal(sw.status, 200);
      assert.match(sw.body, /never HTML/i);

      const gated = await httpRequest(base, "GET", "/inbox");
      assert.equal(gated.status, 302);

      const { cookie } = await login(base);
      assert.ok(cookie.includes("cc_session="));

      const views = [
        "/",
        "/inbox",
        "/queue",
        "/jobs",
        "/approvals",
        "/review",
        "/projects",
        "/status",
        "/logs",
        "/receipts",
        "/settings",
      ];
      for (const v of views) {
        const page = await httpRequest(base, "GET", v, { headers: { cookie } });
        assert.equal(page.status, 200, v);
        assert.doesNotMatch(page.body, /sk-[A-Za-z0-9]{10,}|LINEAR_API_KEY|OPENAI_API_KEY/);
      }

      const inbox = await httpRequest(base, "GET", "/inbox", { headers: { cookie } });
      const csrf = extractCsrf(inbox.body);
      assert.ok(csrf);
      const created = await httpRequest(base, "POST", "/inbox", {
        headers: {
          cookie,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: `csrf=${encodeURIComponent(csrf)}&title=${encodeURIComponent("Queue me")}&notes=n`,
      });
      assert.equal(created.status, 200);
      assert.match(created.body, /cc_task_/);
      assert.match(created.body, /Queue me/);
    });
  });
});
