import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { withTestServer, httpRequest, login, extractCsrf } from "./helpers.js";

describe("control-center stage3 task command live execution", () => {
  it("submits ordinary task, advances lifecycle, and blocks sensitive with human attention", async () => {
    await withTestServer(async ({ base }) => {
      const health = await httpRequest(base, "GET", "/api/health");
      assert.equal(health.status, 200);
      assert.equal(health.json.stage, 3);

      const { cookie } = await login(base);

      const page = await httpRequest(base, "GET", "/tasks/command", {
        headers: { cookie },
      });
      assert.equal(page.status, 200);
      assert.match(page.body, /Task Command/);
      assert.match(page.body, /Submit task/);
      const csrf = extractCsrf(page.body);
      assert.ok(csrf);

      const created = await httpRequest(base, "POST", "/tasks/command", {
        headers: {
          cookie,
          "content-type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          csrf,
          raw_text: "Implement ordinary Control Center status note",
        }).toString(),
      });
      assert.equal(created.status, 200);
      assert.match(created.body, /lifecycle running|Submitted tcmd_/);
      assert.doesNotMatch(created.body, /sk-[A-Za-z0-9]{10,}|OPENAI_API_KEY|crsr_/);

      const api = await httpRequest(base, "GET", "/api/task-commands", {
        headers: { cookie },
      });
      assert.equal(api.status, 200);
      assert.equal(api.json.ok, true);
      assert.ok(Array.isArray(api.json.commands));
      assert.ok(api.json.commands.length >= 1);
      const ordinary = api.json.commands[0];
      assert.equal(ordinary.sensitivity, "ordinary");
      assert.equal(ordinary.humanAttentionRequired, false);

      const page2 = await httpRequest(base, "GET", "/tasks/command", {
        headers: { cookie },
      });
      const csrf2 = extractCsrf(page2.body);
      const advanced = await httpRequest(base, "POST", "/tasks/command/advance", {
        headers: {
          cookie,
          "content-type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          csrf: csrf2,
          command_id: ordinary.id,
        }).toString(),
      });
      assert.equal(advanced.status, 200);
      assert.match(advanced.body, /Advanced/);

      const sensPage = await httpRequest(base, "GET", "/tasks/command", {
        headers: { cookie },
      });
      const csrf3 = extractCsrf(sensPage.body);
      const sensitive = await httpRequest(base, "POST", "/tasks/command", {
        headers: {
          cookie,
          "content-type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          csrf: csrf3,
          raw_text: "Please spend money and deploy hosting now",
        }).toString(),
      });
      assert.equal(sensitive.status, 200);
      assert.match(sensitive.body, /HUMAN ATTENTION REQUIRED/);
      assert.match(sensitive.body, /human_attention_required|sensitive/i);

      const anon = await httpRequest(base, "GET", "/api/task-commands");
      assert.equal(anon.status, 401);
    });
  });
});
