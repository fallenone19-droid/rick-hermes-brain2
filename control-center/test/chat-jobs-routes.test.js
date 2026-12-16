/**
 * Jobs sidebar routes: POST /chat/jobs creates a job + real git repo, GET /chat/jobs/:id shows it,
 * POST /chat/jobs/:id/notes appends a note. Real server, real HTTP, same as the other route tests.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { withTestServer, httpRequest, login, extractCsrf } from "./helpers.js";

describe("chat jobs routes (real server)", () => {
  it("creates a job via the form post, shows it at its detail page, and lets a note be added", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      const page = await httpRequest(base, "GET", "/chat", { headers: { cookie } });
      const csrf = extractCsrf(page.body);
      assert.match(page.body, /No jobs yet/);

      const created = await httpRequest(base, "POST", "/chat/jobs", {
        headers: { cookie, "Content-Type": "application/x-www-form-urlencoded" },
        body: `csrf=${encodeURIComponent(csrf)}&name=${encodeURIComponent("Etsy listing refresh")}`,
      });
      assert.equal(created.status, 302, "a successful create redirects to the job's detail page");
      const location = created.headers.location;
      assert.match(location, /^\/chat\/jobs\//);

      const detail = await httpRequest(base, "GET", location, { headers: { cookie } });
      assert.equal(detail.status, 200);
      assert.match(detail.body, /Etsy listing refresh/);
      assert.match(detail.body, /own project folder/i);
      assert.match(detail.body, /job-repos\//);
      assert.match(detail.body, /No notes yet/);

      const detailCsrf = extractCsrf(detail.body);
      const noted = await httpRequest(base, "POST", `${location}/notes`, {
        headers: { cookie, "Content-Type": "application/x-www-form-urlencoded" },
        body: `csrf=${encodeURIComponent(detailCsrf)}&content=${encodeURIComponent("talked to the buyer, they want a bundle")}`,
      });
      assert.equal(noted.status, 302);

      const afterNote = await httpRequest(base, "GET", location, { headers: { cookie } });
      assert.match(afterNote.body, /talked to the buyer, they want a bundle/);

      const chatPage = await httpRequest(base, "GET", "/chat", { headers: { cookie } });
      assert.match(chatPage.body, /Etsy listing refresh/);
      assert.doesNotMatch(chatPage.body, /No jobs yet/);
    });
  });

  it("refuses to create a job without a valid CSRF token", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      const res = await httpRequest(base, "POST", "/chat/jobs", {
        headers: { cookie, "Content-Type": "application/x-www-form-urlencoded" },
        body: `csrf=wrong&name=${encodeURIComponent("Should not be created")}`,
      });
      assert.equal(res.status, 403);
      const chatPage = await httpRequest(base, "GET", "/chat", { headers: { cookie } });
      assert.doesNotMatch(chatPage.body, /Should not be created/);
    });
  });
});
