import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import path from "node:path";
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
      // Pages (navigations) and the API are never handled by the service worker: the code that skips them, not a comment about it.
      assert.match(sw.body, /req\.mode === "navigate"/);
      assert.match(sw.body, /\(\?:api\|login\|setup\|logout\|reset-site\)/);

      const gated = await httpRequest(base, "GET", "/inbox");
      assert.equal(gated.status, 302);

      const { cookie } = await login(base);
      assert.ok(cookie.includes("cc_session="));

      const views = [
        "/",
        "/ops",
        "/inbox",
        "/queue",
        "/jobs",
        "/approvals",
        "/review",
        "/audits",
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
      const idMatch = created.body.match(/cc_task_[a-z0-9]+_[a-f0-9]+/);
      assert.ok(idMatch);
      const queued = await httpRequest(base, "POST", "/inbox/queue", {
        headers: {
          cookie,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: `csrf=${encodeURIComponent(csrf)}&task_id=${encodeURIComponent(idMatch[0])}`,
      });
      assert.equal(queued.status, 302);
      assert.equal(queued.headers.location, "/queue");
      const queuePage = await httpRequest(base, "GET", "/queue", { headers: { cookie } });
      assert.equal(queuePage.status, 200);
      assert.match(queuePage.body, new RegExp(idMatch[0]));
      assert.match(queuePage.body, /Queue me/);
    });
  });

  it("surfaces pending review id over stale supervisor STATE", async () => {
    await withTestServer(async ({ base, rickRoot }) => {
      writeFileSync(
        path.join(rickRoot, ".hermes/development/PENDING_REVIEW.json"),
        JSON.stringify({
          reviewId: "rev_test_cc_stage1",
          stageId: "rick-control-center-stage1",
          status: "HUMAN_REVIEW_REQUIRED",
          stopPacketHash: "hash_test_cc_stage1",
        }),
        "utf8",
      );
      writeFileSync(
        path.join(rickRoot, ".hermes/development/supervisor/STATE.json"),
        JSON.stringify({
          currentStageId: "rick-control-center-stage1",
          latestReviewId: "sup_stale_should_not_win",
          latestDecision: "APPROVE",
          latestReviewedDiffHash: "stale_hash",
        }),
        "utf8",
      );
      const { cookie } = await login(base);
      const page = await httpRequest(base, "GET", "/review", { headers: { cookie } });
      assert.equal(page.status, 200);
      assert.match(page.body, /rev_test_cc_stage1/);
      assert.match(page.body, /hash_test_cc_stage1/);
      assert.doesNotMatch(page.body, /sup_stale_should_not_win/);
    });
  });
});
