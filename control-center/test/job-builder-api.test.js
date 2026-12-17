/**
 * Level 2 glue (Michael, 2026-12-17): only the deterministic, pre-spawn validation paths are covered here —
 * a real build turn needs bwrap + network + an Ollama Cloud key, none of which belong in this unit suite.
 */
import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { closeDb, runMigrations } from "../lib/db.js";
import { LEGACY_TENANT_BIND_KEY } from "../lib/chat-threads.js";
import { createJob, JOB_NOT_FOUND, JOB_TENANT_MISMATCH } from "../lib/chat-jobs.js";
import { writeKillSwitch } from "../lib/kill-switch.js";
import {
  startBuildTurn,
  jobBuildInFlight,
  previewStatusFor,
  startJobPreview,
  proxyJobPreview,
  stopJobPreview,
  summarizeBuildResult,
  __setActivePreviewForTest,
  JOB_BUILD_INSTRUCTION_REQUIRED,
  JOB_BUILD_STOPPED,
} from "../lib/job-builder-api.js";

function listenOnSocket(server, socketPath) {
  return new Promise((resolve) => server.listen(socketPath, resolve));
}

describe("job builder api (pre-spawn validation only)", () => {
  let dir;
  const BIND = LEGACY_TENANT_BIND_KEY;
  const OTHER_BIND = "TENANT:other-tenant";

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-jobbuild-"));
    process.env.CONTROL_CENTER_DATA_DIR = dir;
    delete process.env.RICK_KILL_SWITCH_FILE;
    closeDb();
    runMigrations();
  });
  afterEach(() => {
    closeDb();
    delete process.env.RICK_KILL_SWITCH_FILE;
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("refuses an empty or blank instruction before anything is spawned", () => {
    const job = createJob(BIND, "Etsy listing refresh", { audit: false });
    assert.throws(() => startBuildTurn(job.jobId, BIND, "   ", {}), (e) => e.code === JOB_BUILD_INSTRUCTION_REQUIRED);
    assert.equal(jobBuildInFlight(job.jobId), false);
  });

  it("refuses a build for a job that doesn't exist, or belongs to another tenant", () => {
    const job = createJob(BIND, "Etsy listing refresh", { audit: false });
    assert.throws(() => startBuildTurn("nope", BIND, "build it", {}), (e) => e.code === JOB_NOT_FOUND);
    assert.throws(() => startBuildTurn(job.jobId, OTHER_BIND, "build it", {}), (e) => e.code === JOB_TENANT_MISMATCH);
  });

  it("refuses to start a build while the kill switch is on", () => {
    const job = createJob(BIND, "Etsy listing refresh", { audit: false });
    const killFile = path.join(dir, "kill.json");
    process.env.RICK_KILL_SWITCH_FILE = killFile;
    writeKillSwitch(true);
    assert.throws(() => startBuildTurn(job.jobId, BIND, "build it", {}), (e) => e.code === JOB_BUILD_STOPPED);
  });

  it("marks a job's build as in flight synchronously, before the (doomed, no real sandbox here) spawn resolves", () => {
    const job = createJob(BIND, "Etsy listing refresh", { audit: false });
    assert.equal(jobBuildInFlight(job.jobId), false);
    startBuildTurn(job.jobId, BIND, "build it", {});
    assert.equal(jobBuildInFlight(job.jobId), true);
  });

  it("reports no preview running for a job that never started one", () => {
    const job = createJob(BIND, "Etsy listing refresh", { audit: false });
    assert.deepEqual(previewStatusFor(job.jobId), { running: false });
  });

  it("refuses to start a preview while the kill switch is on", async () => {
    const job = createJob(BIND, "Etsy listing refresh", { audit: false });
    const killFile = path.join(dir, "kill.json");
    process.env.RICK_KILL_SWITCH_FILE = killFile;
    writeKillSwitch(true);
    await assert.rejects(async () => startJobPreview(job.jobId, BIND), (e) => e.code === "JOB_PREVIEW_STOPPED");
  });

  it("summarizeBuildResult never shows a raw refusalReason code to Michael", () => {
    for (const refusalReason of ["bwrap_unavailable", "ollama_api_key_not_configured", "instruction_required", "change_too_large", "something_new_and_unmapped"]) {
      const text = summarizeBuildResult({ ok: false, refusalReason });
      assert.doesNotMatch(text, /_/, `refusalReason "${refusalReason}" leaked an underscore code: ${text}`);
    }
  });

  describe("proxyJobPreview (fake sandboxed server on a unix socket)", () => {
    let backend;
    let frontend;
    let frontendBase;
    let socketPath;
    let seenRequestHeaders;

    beforeEach(async () => {
      socketPath = path.join(dir, "fake-preview.sock");
      seenRequestHeaders = null;
      backend = http.createServer((req, res) => {
        seenRequestHeaders = req.headers;
        res.writeHead(200, { "content-type": "text/html", "set-cookie": "evil=1", "x-made-up": "should not cross" });
        res.end("<h1>built page</h1>");
      });
      await listenOnSocket(backend, socketPath);
      frontend = http.createServer((req, res) => {
        proxyJobPreview("the-job", BIND, "/", req, res);
      });
      await new Promise((resolve) => frontend.listen(0, "127.0.0.1", resolve));
      frontendBase = `http://127.0.0.1:${frontend.address().port}`;
    });
    afterEach(async () => {
      __setActivePreviewForTest(null);
      await new Promise((resolve) => backend.close(resolve));
      await new Promise((resolve) => frontend.close(resolve));
    });

    it("never forwards Michael's cookie to the sandboxed server, and never lets it set one back", async () => {
      const job = createJob(BIND, "the-job-name", { audit: false });
      __setActivePreviewForTest({ jobId: job.jobId, proc: { pid: process.pid }, hostSocketPath: socketPath });
      frontend.removeAllListeners("request");
      frontend.on("request", (req, res) => proxyJobPreview(job.jobId, BIND, "/", req, res));

      const res = await fetch(`${frontendBase}/`, { headers: { cookie: "session=michael-secret", accept: "text/html" } });
      assert.equal(seenRequestHeaders.cookie, undefined, "the sandboxed server must never see Michael's cookie");
      assert.equal(seenRequestHeaders.accept, "text/html", "an allowlisted header must still cross");
      assert.equal(res.headers.get("set-cookie"), null, "a cookie the sandboxed page tried to set must never reach Michael's browser");
      assert.equal(res.headers.get("x-made-up"), null, "only the response header allowlist may cross");
      const csp = res.headers.get("content-security-policy");
      assert.equal(csp, "sandbox allow-scripts", "the CSP must match the iframe's own sandbox=\"allow-scripts\" attribute exactly");
      assert.ok(!csp.includes("allow-same-origin"), "allow-same-origin must never be added — it would let the sandboxed content break out of its opaque origin");
      assert.equal(await res.text(), "<h1>built page</h1>");
    });

    it("refuses with a 404 (same as no preview running) when the caller's tenant does not own the job", async () => {
      const job = createJob(BIND, "the-job-name-2", { audit: false });
      __setActivePreviewForTest({ jobId: job.jobId, proc: { pid: process.pid }, hostSocketPath: socketPath });
      frontend.removeAllListeners("request");
      frontend.on("request", (req, res) => proxyJobPreview(job.jobId, "TENANT:other-tenant", "/", req, res));
      const res = await fetch(`${frontendBase}/`);
      assert.equal(res.status, 404);
    });
  });

  it("stopJobPreview refuses a wrong-tenant caller rather than stopping (or revealing) another tenant's preview", () => {
    const job = createJob(BIND, "the-job-name-3", { audit: false });
    __setActivePreviewForTest({ jobId: job.jobId, proc: { pid: process.pid, kill: () => {} } });
    assert.throws(() => stopJobPreview(job.jobId, "TENANT:other-tenant"), (e) => e.code === JOB_TENANT_MISMATCH);
    assert.equal(previewStatusFor(job.jobId).running, true, "a refused stop must not have touched the running preview");
    __setActivePreviewForTest(null);
  });
});
