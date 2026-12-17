/**
 * Real end-to-end proof that the "run it" half of Level 2 actually works through the real HTTP routes: real
 * server, real job, a static page with real JS committed straight into the job's own repo (standing in for
 * whatever Rick's build turn would have written — a real build turn needs a live Ollama Cloud key and is not
 * exercised here, same boundary the local-worker pilot's own tests already draw), a real sandboxed preview
 * launched via the real CLI wrapper (bubblewrap, no mocks), proxied back through server.js's own route.
 *
 * What this does NOT prove: that the browser actually executes the JS inside the iframe (no browser was driven
 * here) — only that the bytes, content-type and CSP the browser would receive are exactly right for it to.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { withTestServer, httpRequest, login, extractCsrf } from "./helpers.js";
import { bwrapAvailable } from "../../src/lib/rick-local-worker/sandbox.ts";

describe("job builder preview, real end to end (real server, real bwrap, no mocks)", { skip: !bwrapAvailable() }, () => {
  it("serves a real committed page, with working JS left intact, through the real preview routes", async () => {
    await withTestServer(async ({ base, dataDir }) => {
      const { cookie } = await login(base);
      const page = await httpRequest(base, "GET", "/chat", { headers: { cookie } });
      const csrf = extractCsrf(page.body);

      const created = await httpRequest(base, "POST", "/chat/jobs", {
        headers: { cookie, "Content-Type": "application/x-www-form-urlencoded" },
        body: `csrf=${encodeURIComponent(csrf)}&name=${encodeURIComponent("preview e2e job")}`,
      });
      assert.equal(created.status, 302);
      const jobPath = created.headers.location;

      const beforeDetail = (await httpRequest(base, "GET", jobPath, { headers: { cookie } })).body;
      // The repo folder is named after the job's slug, not its jobId (chat-jobs.js's createJob) — read the real
      // one back from the page itself rather than guessing it, so a slugify or collision-numbering change can't
      // silently break this test without also breaking what Michael is actually told.
      const slugMatch = beforeDetail.match(/job-repos\/([a-z0-9-]+)/);
      assert.ok(slugMatch, "the job detail page must show its own job-repos/<slug> path");
      const repoPath = path.join(dataDir, "job-repos", slugMatch[1]);
      writeFileSync(
        path.join(repoPath, "index.html"),
        '<!doctype html><html><body><div id="out">before</div><script>document.getElementById("out").textContent = "js ran";</script></body></html>',
      );
      mkdirSync(path.join(repoPath, ".git-marker-should-never-matter"), { recursive: true });
      execFileSync("git", ["add", "-A"], { cwd: repoPath });
      execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", "commit", "-q", "-m", "stand-in build output"], { cwd: repoPath });

      const detailCsrf = extractCsrf(beforeDetail);
      const started = await httpRequest(base, "POST", `${jobPath}/preview/start`, {
        headers: { cookie, "Content-Type": "application/x-www-form-urlencoded" },
        body: `csrf=${encodeURIComponent(detailCsrf)}`,
      });
      assert.equal(started.status, 302, `starting the preview on a real, existing job must succeed: ${started.body.match(/<[^>]*flash[^>]*>([^<]*)</i)?.[1] ?? started.body.slice(0, 500)}`);

      // The preview process starts the sandboxed server asynchronously; poll the real proxy route until it answers.
      let res;
      let lastStatus = null;
      for (let i = 0; i < 40; i++) {
        res = await httpRequest(base, "GET", `${jobPath}/preview/`, { headers: { cookie } });
        lastStatus = res.status;
        if (res.status === 200) break;
        await new Promise((r) => setTimeout(r, 150));
      }
      assert.equal(lastStatus, 200, "the real sandboxed preview must come up and serve the real committed page");
      assert.match(res.body, /document\.getElementById\("out"\)\.textContent = "js ran"/, "the JS must reach the browser byte-for-byte, unmodified");
      const csp = res.headers["content-security-policy"];
      assert.equal(csp, "sandbox allow-scripts", "the CSP actually sent over the real route must allow the script to run");

      const gitLeak = await httpRequest(base, "GET", `${jobPath}/preview/.git/config`, { headers: { cookie } });
      assert.equal(gitLeak.status, 404, "the real route must never serve the job's own .git back through the preview");

      await httpRequest(base, "POST", `${jobPath}/preview/stop`, {
        headers: { cookie, "Content-Type": "application/x-www-form-urlencoded" },
        body: `csrf=${encodeURIComponent(detailCsrf)}`,
      });
    });
  });
});
