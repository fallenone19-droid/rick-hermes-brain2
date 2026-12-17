/**
 * Level 2 glue (Michael, 2026-12-17): only the deterministic, pre-spawn validation paths are covered here —
 * a real build turn needs bwrap + network + an Ollama Cloud key, none of which belong in this unit suite.
 */
import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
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
  JOB_BUILD_INSTRUCTION_REQUIRED,
  JOB_BUILD_STOPPED,
} from "../lib/job-builder-api.js";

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
});
