/**
 * Health page shows Fix buttons plus poll, log tail, and loop-doctor status.
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { withTestServer, httpRequest, login, extractCsrf } from "./helpers.js";

describe("control-center Health fix buttons", () => {
  let tmp;
  let prevHermes;
  let prevLocal;
  let prevJobs;

  before(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cc-health-page-"));
    const home = path.join(tmp, "hermes");
    prevHermes = process.env.HERMES_HOME;
    prevLocal = process.env.LOCALAPPDATA;
    prevJobs = process.env.RICK_WORKER_JOBS_DIR;
    process.env.LOCALAPPDATA = tmp;
    process.env.HERMES_HOME = home;
    process.env.RICK_WORKER_JOBS_DIR = path.join(home, "rick-worker-jobs");
    fs.mkdirSync(path.join(home, "control-center-keepalive"), { recursive: true });
    fs.mkdirSync(path.join(home, "rick-gates-ref-poll"), { recursive: true });
    fs.mkdirSync(path.join(home, "rick-gates-ref-poll-logs"), { recursive: true });
    fs.mkdirSync(path.join(home, "rick-loop-doctor"), { recursive: true });
    fs.mkdirSync(path.join(home, "rick-worker-jobs"), { recursive: true });
    fs.writeFileSync(
      path.join(home, "control-center-keepalive", "STATUS.json"),
      JSON.stringify({ listening: true, task: "RickControlCenterKeepalive", ollamaApiKey: "sk-keepsecret" }),
    );
    fs.writeFileSync(
      path.join(home, "DISCORD_RICK_IDENTITY.json"),
      JSON.stringify({
        activationState: "INSTALLED_PENDING_VERIFICATION",
        botToken: "sk-discordsecret",
      }),
    );
    fs.writeFileSync(path.join(home, "rick-gates-ref-poll-launch.cmd"), "@echo off\n");
    fs.writeFileSync(
      path.join(home, "rick-gates-ref-poll", "HEARTBEAT.json"),
      JSON.stringify({ ok: true, at: new Date().toISOString() }),
    );
    fs.writeFileSync(
      path.join(home, "rick-gates-ref-poll-logs", "LATEST.log"),
      "gate poll ok\nAPI_KEY=sk-pollsecret\n",
    );
    fs.writeFileSync(path.join(home, "rick-loop-doctor-launch.cmd"), "@echo off\n");
    fs.writeFileSync(
      path.join(home, "rick-loop-doctor", "state.json"),
      JSON.stringify({ lastProgressAt: "2026-10-11T11:40:00.000Z", idleAlertOpen: false }),
    );
    fs.writeFileSync(
      path.join(home, "rick-loop-doctor", "LOG.txt"),
      "loop doctor pass\nBearer sk-doctorsecret\n",
    );
    fs.writeFileSync(
      path.join(home, "rick-worker-jobs", "job.json"),
      JSON.stringify({
        state: "RUNNING",
        started_at: new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString(),
        title: "sk-workersecret",
      }),
    );
  });

  after(() => {
    if (prevHermes === undefined) delete process.env.HERMES_HOME;
    else process.env.HERMES_HOME = prevHermes;
    if (prevLocal === undefined) delete process.env.LOCALAPPDATA;
    else process.env.LOCALAPPDATA = prevLocal;
    if (prevJobs === undefined) delete process.env.RICK_WORKER_JOBS_DIR;
    else process.env.RICK_WORKER_JOBS_DIR = prevJobs;
  });

  it("renders the five fixes, poll status, log tail, and loop doctor without secrets", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      const health = await httpRequest(base, "GET", "/health", { headers: { cookie } });
      assert.equal(health.status, 200);
      for (const target of ["discord", "gate_poll", "sync", "workers", "keepalive"]) {
        assert.match(health.body, new RegExp(`data-health-fix="${target}"`));
      }
      assert.match(health.body, /name="target" value="discord"/);
      assert.match(health.body, /Not current|NOT_CURRENT/);
      assert.match(health.body, /name="target" value="workers"/);
      assert.match(health.body, /Worker stalled|WORKER_STALLED/);
      assert.match(health.body, /No fix needed\. (Running|LISTENER_UP)/);
      assert.match(health.body, /No fix needed\. (Checked recently|POLL_FRESH)/);
      assert.match(health.body, /data-health-poll="1"/);
      assert.match(health.body, /FRESH /);
      assert.match(health.body, /data-health-loop-doctor="1"/);
      assert.match(health.body, /loop doctor pass/);
      assert.match(health.body, /data-health-log-tail="1"/);
      assert.match(health.body, /gate poll ok/);
      assert.doesNotMatch(health.body, /sk-[A-Za-z0-9]+/);
      assert.doesNotMatch(health.body, /Force Resync/);

      const csrf = extractCsrf(health.body);
      const refused = await httpRequest(base, "POST", "/health/fix", {
        headers: { cookie, "Content-Type": "application/x-www-form-urlencoded" },
        body: `csrf=${encodeURIComponent(csrf)}&target=${encodeURIComponent("../merge")}`,
      });
      assert.equal(refused.status, 200);
      assert.match(refused.body, /Fix refused: UNKNOWN_TARGET/);
      assert.doesNotMatch(refused.body, /sk-[A-Za-z0-9]+/);
    });
  });
});