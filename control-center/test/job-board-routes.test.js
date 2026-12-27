/**
 * The Jobs page's routes on the real server over real HTTP: the receipts board, Send to Inspector, Put in the example folder, Delete.
 * Also the "do not work on the same job" rule on the Jobs page's own create form.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { extractCsrf, httpRequest, login, withTestServer } from "./helpers.js";
import { upsertReceipt } from "../lib/job-receipts.js";

const form = (cookie) => ({ cookie, "Content-Type": "application/x-www-form-urlencoded" });
const json = (cookie) => ({ cookie, "Content-Type": "application/json", Accept: "application/json" });

describe("job board routes (real server)", () => {
  it("lists receipts, refuses a job the other assistant holds, and only inspects a built job on a real button press", async () => {
    const shared = fs.mkdtempSync(path.join(os.tmpdir(), "cc-board-shared-"));
    const library = fs.mkdtempSync(path.join(os.tmpdir(), "cc-board-library-"));
    try {
      await withTestServer(
        async ({ base }) => {
          // not signed in: nothing is shown and nothing can be sent
          assert.equal((await httpRequest(base, "GET", "/api/jobs/board")).status, 401);
          const { cookie } = await login(base);
          const page = await httpRequest(base, "GET", "/chat", { headers: { cookie } });
          const csrf = extractCsrf(page.body);
          // the board left the chat (Michael, 2026-12-27) for its own Jobs page, which is in the nav
          assert.doesNotMatch(page.body, /job-board\.js/);
          const jobsPage = await httpRequest(base, "GET", "/jobs-board", { headers: { cookie } });
          assert.equal(jobsPage.status, 200);
          assert.match(jobsPage.body, /<script src="\/job-board\.js" defer><\/script>/);
          assert.match(jobsPage.body, /<div id="jobs-page" class="jobs-page" data-me="Rick">/);
          assert.match(jobsPage.body, /id="jobs-page-csrf"/);
          assert.match(jobsPage.body, /href="\/jobs-board"[^>]*>[\s\S]{0,900}?<span>Jobs<\/span>/);
          assert.equal((await httpRequest(base, "GET", "/job-board.js", { headers: { cookie } })).status, 200);
          assert.match((await httpRequest(base, "GET", "/inner.css", { headers: { cookie } })).body, /#jobs-page li\.jb-row/);

          const empty = JSON.parse((await httpRequest(base, "GET", "/api/jobs/board", { headers: { cookie } })).body);
          assert.deepEqual({ ok: empty.ok, me: empty.me, n: empty.receipts.length }, { ok: true, me: "rick", n: 0 });

          // Morty holds "Recipe box": Rick's Jobs page will not start the same job
          upsertReceipt({ jobId: "job_morty_1", name: "Recipe box" }, { dir: shared, owner: "morty", status: "in_progress", vaultDir: null });
          const refused = await httpRequest(base, "POST", "/chat/jobs", { headers: form(cookie), body: `csrf=${encodeURIComponent(csrf)}&name=${encodeURIComponent("a recipe box app")}` });
          assert.equal(refused.status, 200);
          assert.match(refused.body, /Morty already has this job/);

          // a different job is created and gets its receipt
          const created = await httpRequest(base, "POST", "/chat/jobs", { headers: form(cookie), body: `csrf=${encodeURIComponent(csrf)}&name=${encodeURIComponent("Tip calculator")}` });
          assert.equal(created.status, 302);
          const jobId = decodeURIComponent(created.headers.location.split("/").pop());
          const board = JSON.parse((await httpRequest(base, "GET", "/api/jobs/board", { headers: { cookie } })).body);
          const mine = board.receipts.find((r) => r.jobId === jobId);
          const theirs = board.receipts.find((r) => r.owner === "morty");
          assert.deepEqual({ mine: mine.mine, status: mine.status, canInspect: mine.canInspect }, { mine: true, status: "in_progress", canInspect: false });
          assert.deepEqual({ mine: theirs.mine, name: theirs.ownerName, canInspect: theirs.canInspect, message: theirs.message }, { mine: false, name: "Morty", canInspect: false, message: "" });

          // the button: no CSRF token is refused; a job that was never built has nothing to inspect; nobody else's job can be sent
          const inspectUrl = `/api/chat/jobs/${encodeURIComponent(jobId)}/inspect`;
          assert.equal((await httpRequest(base, "POST", inspectUrl, { headers: json(cookie), body: JSON.stringify({}) })).status, 403);
          const notBuilt = await httpRequest(base, "POST", inspectUrl, { headers: json(cookie), body: JSON.stringify({ csrf }) });
          assert.equal(notBuilt.status, 409);
          assert.equal(JSON.parse(notBuilt.body).error, "JOB_INSPECT_NOT_BUILT");
          const unknown = await httpRequest(base, "POST", "/api/chat/jobs/job_morty_1/inspect", { headers: json(cookie), body: JSON.stringify({ csrf }) });
          assert.equal(unknown.status, 404);
          // nothing above started an inspection
          const after = JSON.parse((await httpRequest(base, "GET", "/api/jobs/board", { headers: { cookie } })).body);
          assert.ok(after.receipts.every((r) => r.status !== "at_inspector" && r.round === 0));

          // Put in the example folder: not while the job is "in progress" (the board says so), but the route itself copies a built folder
          assert.deepEqual({ ex: mine.canExample, del: mine.canDelete }, { ex: false, del: true });
          const exampleUrl = `/api/jobs/${encodeURIComponent(jobId)}/example`;
          assert.equal((await httpRequest(base, "POST", exampleUrl, { headers: json(cookie), body: JSON.stringify({}) })).status, 403, "no CSRF token");
          const saved = JSON.parse((await httpRequest(base, "POST", exampleUrl, { headers: json(cookie), body: JSON.stringify({ csrf, note: "a clean start" }) })).body);
          assert.equal(saved.ok, true, saved.message);
          assert.equal(saved.slug, "tip-calculator");
          assert.ok(fs.existsSync(path.join(library, "examples", "tip-calculator", "README.md")), "the job's own files were copied");
          assert.match(fs.readFileSync(path.join(library, "examples", "tip-calculator.md"), "utf8"), /# Example: Tip calculator \(Rick, not graded by the Inspector; Michael checked it/);
          assert.match(fs.readFileSync(path.join(shared, "examples.jsonl"), "utf8"), /"name":"Tip calculator"/);
          assert.equal(JSON.parse((await httpRequest(base, "POST", "/api/jobs/job_morty_1/example", { headers: json(cookie), body: JSON.stringify({ csrf }) })).body).error, "JOB_RECEIPT_NOT_FOUND", "Morty's job is not Rick's to save");

          // Delete: Morty's receipt cannot be deleted from here; Rick's own goes, the folder stays
          assert.equal((await httpRequest(base, "POST", "/api/jobs/job_morty_1/delete", { headers: json(cookie), body: JSON.stringify({ csrf }) })).status, 404);
          const deleted = JSON.parse((await httpRequest(base, "POST", `/api/jobs/${encodeURIComponent(jobId)}/delete`, { headers: json(cookie), body: JSON.stringify({ csrf }) })).body);
          assert.equal(deleted.ok, true);
          assert.match(deleted.message, /folder and its chat were not touched/);
          const left = JSON.parse((await httpRequest(base, "GET", "/api/jobs/board", { headers: { cookie } })).body).receipts;
          assert.deepEqual(left.map((r) => r.jobId), ["job_morty_1"]);
          assert.ok(fs.existsSync(mine.repoPath || path.join(library, "examples", "tip-calculator")), "nothing but the receipt was removed");
          assert.equal((await httpRequest(base, "POST", `/api/jobs/${encodeURIComponent(jobId)}/delete`, { headers: json(cookie), body: JSON.stringify({ csrf }) })).status, 404, "already gone");
        },
        { serverEnv: { RICK_MORTY_SHARED_DIR: shared, ASSISTANT_ID: "rick", LIBRARY_DIR: library } },
      );
    } finally {
      fs.rmSync(shared, { recursive: true, force: true });
      fs.rmSync(library, { recursive: true, force: true });
    }
  });
});
