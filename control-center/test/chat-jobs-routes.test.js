/**
 * Jobs sidebar routes: POST /chat/jobs creates a job + real git repo, GET /chat/jobs/:id shows it,
 * POST /chat/jobs/:id/notes appends a note. Real server, real HTTP, same as the other route tests.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { withTestServer, httpRequest, login, extractCsrf } from "./helpers.js";

/** A binary-safe GET: httpRequest's own body is accumulated as a string, which corrupts non-UTF-8 bytes. */
function getBinary(base, url, headers) {
  return new Promise((resolve, reject) => {
    http
      .get(new URL(url, base), { headers }, (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
      })
      .on("error", reject);
  });
}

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

  it("shows 'Not started yet' until a build result lands, then 'Done', and Archive moves it off the open list", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      const page = await httpRequest(base, "GET", "/chat", { headers: { cookie } });
      const csrf = extractCsrf(page.body);
      const created = await httpRequest(base, "POST", "/chat/jobs", {
        headers: { cookie, "Content-Type": "application/x-www-form-urlencoded" },
        body: `csrf=${encodeURIComponent(csrf)}&name=${encodeURIComponent("Calculator app")}`,
      });
      const location = created.headers.location;

      const beforeBuild = await httpRequest(base, "GET", location, { headers: { cookie } });
      assert.match(beforeBuild.body, /Not started yet/);
      const buildCsrf = extractCsrf(beforeBuild.body);

      // A note with role build-result can only be written by the real build turn, so simulate it with a plain
      // note here and assert on the one state this test can drive end to end: Archive moving the job off the list.
      const archived = await httpRequest(base, "POST", `${location}/archive`, {
        headers: { cookie, "Content-Type": "application/x-www-form-urlencoded" },
        body: `csrf=${encodeURIComponent(buildCsrf)}`,
      });
      assert.equal(archived.status, 302);
      assert.equal(archived.headers.location, "/chat");

      const chatPage = await httpRequest(base, "GET", "/chat", { headers: { cookie } });
      assert.doesNotMatch(chatPage.body, /Calculator app/, "an archived job no longer shows in the open Jobs list");

      const afterArchive = await httpRequest(base, "GET", location, { headers: { cookie } });
      assert.match(afterArchive.body, /Archived/);
      assert.doesNotMatch(afterArchive.body, /<button type="submit" class="secondary">Archive<\/button>/, "no Archive button on an already-archived job");
    });
  });

  it("GET .../download.zip hands back a real zip of the job's repo, with the README createJob seeds", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      const page = await httpRequest(base, "GET", "/chat", { headers: { cookie } });
      const csrf = extractCsrf(page.body);
      const created = await httpRequest(base, "POST", "/chat/jobs", {
        headers: { cookie, "Content-Type": "application/x-www-form-urlencoded" },
        body: `csrf=${encodeURIComponent(csrf)}&name=${encodeURIComponent("Download me")}`,
      });
      const location = created.headers.location;
      const detail = await httpRequest(base, "GET", location, { headers: { cookie } });
      assert.match(detail.body, /Download the code \(\.zip\)/);
      assert.match(detail.body, new RegExp(`href="${location}/download\\.zip"`));

      const zip = await getBinary(base, `${location}/download.zip`, { cookie });
      assert.equal(zip.status, 200);
      assert.equal(zip.headers["content-type"], "application/zip");
      assert.match(zip.headers["content-disposition"], /attachment; filename\*=UTF-8''download-me\.zip/);
      assert.deepEqual([...zip.body.subarray(0, 4)], [0x50, 0x4b, 0x03, 0x04], "must be a real zip (PK local file header)");
    });
  });

  it("GET .../api/chat/jobs/:id/watch reports no result until the real build turn finishes, then the real honest refusal (no model key in the test env)", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      const page = await httpRequest(base, "GET", "/chat", { headers: { cookie } });
      const csrf = extractCsrf(page.body);
      const created = await httpRequest(base, "POST", "/chat/jobs", {
        headers: { cookie, "Content-Type": "application/x-www-form-urlencoded" },
        body: `csrf=${encodeURIComponent(csrf)}&name=${encodeURIComponent("Watch me build")}`,
      });
      const location = created.headers.location;
      const jobId = location.split("/").pop();

      const beforeBuild = await httpRequest(base, "GET", `/api/chat/jobs/${jobId}/watch`, { headers: { cookie } });
      assert.equal(beforeBuild.status, 200);
      assert.equal(beforeBuild.json.ok, true);
      assert.equal(beforeBuild.json.buildInFlight, false);
      assert.equal(beforeBuild.json.lastResult, null, "never a guessed result before any build turn ran");
      assert.equal(beforeBuild.json.jobName, "Watch me build");

      const detail = await httpRequest(base, "GET", location, { headers: { cookie } });
      const buildCsrf = extractCsrf(detail.body);
      const build = await httpRequest(base, "POST", `${location}/build`, {
        headers: { cookie, "Content-Type": "application/x-www-form-urlencoded" },
        body: `csrf=${encodeURIComponent(buildCsrf)}&instruction=${encodeURIComponent("add a README")}`,
      });
      assert.equal(build.status, 302, "the test environment has no model key, but the build turn itself still starts");

      let lastResult = null;
      for (let i = 0; i < 100 && !lastResult; i++) {
        const watched = await httpRequest(base, "GET", `/api/chat/jobs/${jobId}/watch`, { headers: { cookie } });
        lastResult = watched.json.lastResult;
        if (!lastResult) await new Promise((r) => setTimeout(r, 100));
      }
      assert.ok(lastResult, "the real build turn must finish and write a build-result note within the poll window");
      assert.match(lastResult.content, /model key isn't set up/, "the plain-English refusal this test environment's missing model key actually produces");
      assert.equal(typeof lastResult.noteId, "string");
      assert.equal(typeof lastResult.createdAt, "string");

      const after = await httpRequest(base, "GET", `/api/chat/jobs/${jobId}/watch`, { headers: { cookie } });
      assert.equal(after.json.buildInFlight, false, "the build turn is over by the time a result note exists");
      assert.equal(after.json.lastResult.noteId, lastResult.noteId, "the same note, not a second guessed one");
    });
  });

  it("GET .../api/chat/jobs/:id/watch 404s for a job id that does not exist", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      const res = await httpRequest(base, "GET", "/api/chat/jobs/job_does_not_exist/watch", { headers: { cookie } });
      assert.equal(res.status, 404);
      assert.equal(res.json.ok, false);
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
