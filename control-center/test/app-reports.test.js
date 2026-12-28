import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, mkdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { withTestServer, httpRequest } from "./helpers.js";
import { appAlerts } from "../lib/app-api.js";
import { listAppReports, queueJobDoneAlert, queueTestAlert, readPhoneStatus, recordPhoneSeen, saveAppReport, scrubReportText, shapeAppReport } from "../lib/app-reports.js";
import { renderHealthOpsHtml } from "../lib/health-ops-status.js";
import { appAlertInboxPath } from "../lib/app-alerts.js";

function homeEnv() {
  const home = mkdtempSync(path.join(os.tmpdir(), "rick-app-reports-"));
  mkdirSync(path.join(home, "rick-loop-doctor"), { recursive: true });
  return { env: { HERMES_HOME: home }, home };
}

test("scrubReportText removes tokens, bearer headers and long secret-looking strings", () => {
  const raw = "failed with Bearer abcdef1234567890 and token=zzz999 and sk-ABCDEFGH12345678 and " + "a".repeat(64) + " ok";
  const out = scrubReportText(raw);
  assert.doesNotMatch(out, /abcdef1234567890|zzz999|sk-ABCDEFGH|a{40}/);
  assert.match(out, /<hidden>/);
  assert.match(out, /ok$/);
});

test("shapeAppReport keeps a whitelisted, clipped shape and a readable reason", () => {
  const shaped = shapeAppReport(JSON.stringify({
    kind: "crash", time: "2026-10-15T13:00:00Z", screen: "Approvals", action: "tap Refresh", appVersion: "4",
    error: { type: "java.net.SocketTimeoutException", message: "timeout" },
    stack: Array.from({ length: 80 }, (_, i) => `at line ${i}`).join("\n"), evil: "ignored",
  }));
  assert.equal(shaped.kind, "crash");
  assert.equal(shaped.reason, "java.net.SocketTimeoutException: timeout");
  assert.equal(shaped.screen, "Approvals");
  assert.equal(shaped.stack.split("\n").length, 40);
  assert.equal("evil" in shaped, false);
  assert.match(shaped.summary, /^Phone app crashed: java\.net\.SocketTimeoutException/);
  assert.equal(shapeAppReport("just text").reason, "just text");
});

test("saving a report writes a file and one doctor log line, and the list shows it", () => {
  const { env, home } = homeEnv();
  const now = new Date("2026-10-15T13:00:00Z");
  const saved = saveAppReport(JSON.stringify({ kind: "problem", note: "the list froze", screen: "Home", appVersion: "4" }), env, now);
  assert.equal(saved.ok, true);
  assert.equal(readdirSync(path.join(home, "rick-app-reports")).filter((n) => n.endsWith(".json")).length, 1);
  const log = readFileSync(path.join(home, "rick-loop-doctor", "LOG.txt"), "utf8");
  assert.match(log, /2026-10-15T13:00:00\.000Z Phone app problem: the list froze \(screen Home, app 4, report /);
  assert.equal(listAppReports(env, 5)[0].note, "the list froze");
});

test("the phone heartbeat and test alert reach the alert list the phone polls", () => {
  const { env, home } = homeEnv();
  const now = new Date("2026-10-15T13:00:00Z");
  recordPhoneSeen({ appVersion: "4", via: "service", notifications: "on" }, env, now);
  const status = readPhoneStatus(env, new Date("2026-10-15T13:03:00Z"));
  assert.equal(status.minutesAgo, 3);
  assert.equal(status.notifications, "on");
  assert.match(status.label, /checked in 3 min ago/);
  // The first check on a fresh PC only records history; the test alert arrives after it.
  appAlerts({ ...env, RICK_APP_ALERTS_FILE: path.join(home, "inbox.json") }, { via: "list", now: new Date(now.getTime() - 60_000) });
  const queued = queueTestAlert({ ...env, RICK_APP_ALERTS_FILE: path.join(home, "inbox.json") }, now);
  assert.equal(queued.ok, true);
  const alerts = appAlerts({ ...env, RICK_APP_ALERTS_FILE: path.join(home, "inbox.json") }, { via: "test", now });
  const test = alerts.find((a) => a.id === queued.id);
  assert.ok(test, "the test alert is in the list");
  assert.equal(test.kind, "test");
  assert.equal(test.title, "Rick test notification");
  // pressing it again keeps only the last few
  for (let i = 0; i < 5; i += 1) queueTestAlert({ ...env, RICK_APP_ALERTS_FILE: path.join(home, "inbox.json") }, new Date(now.getTime() + (i + 1) * 1000));
  const after = appAlerts({ ...env, RICK_APP_ALERTS_FILE: path.join(home, "inbox.json") }, { via: "list", now: new Date(now.getTime() + 10_000) }).filter((a) => a.kind === "test");
  assert.equal(after.length, 3);
});

test("the Health page shows the phone check-in and recent crash reports", () => {
  const { env } = homeEnv();
  saveAppReport(JSON.stringify({ kind: "crash", error: { type: "IllegalStateException", message: "boom" }, screen: "Approvals", appVersion: "4" }), env);
  const html = renderHealthOpsHtml({ phone: readPhoneStatus(env), gatePoll: {}, loopDoctor: {}, lessons: {}, nextAction: {}, logTail: { lines: [] } }, "csrf");
  assert.match(html, /data-health-phone="1"/);
  assert.match(html, /IllegalStateException: boom/);
});

test("crash and test-notification routes need a session and answer plainly", async () => {
  const { home } = homeEnv();
  const saved = { HERMES_HOME: process.env.HERMES_HOME, RICK_APP_ALERTS_FILE: process.env.RICK_APP_ALERTS_FILE };
  process.env.HERMES_HOME = home;
  process.env.RICK_APP_ALERTS_FILE = path.join(home, "inbox.json");
  try {
    await routes();
  } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});

async function routes() {
  await withTestServer(async ({ base }) => {
    const denied = await httpRequest(base, "POST", "/api/app/v1/crash", { headers: { "content-type": "application/json" }, body: { report: "x" } });
    assert.equal(denied.status, 401);
    const login = await httpRequest(base, "POST", "/api/app/v1/login", {
      headers: { "content-type": "application/json" },
      body: { password: "test-password-ok" },
    });
    const auth = { authorization: `Bearer ${login.json.token}`, "content-type": "application/json" };
    const crash = await httpRequest(base, "POST", "/api/app/v1/crash", { headers: auth, body: { report: JSON.stringify({ kind: "crash", error: { message: "x" } }) } });
    assert.equal(crash.status, 200);
    assert.equal(crash.json.ok, true);
    const test = await httpRequest(base, "POST", "/api/app/v1/test-notification", { headers: auth, body: {} });
    assert.equal(test.status, 200);
    assert.match(test.json.id, /^test:/);
    const alerts = await httpRequest(base, "GET", "/api/app/v1/alerts?v=4&via=service&notif=on", { headers: auth });
    assert.equal(alerts.status, 200);
  });
}

test("queueJobDoneAlert adds a job-done row the phone can buzz, merged with other alerts, kept to the last few", () => {
  const { env } = homeEnv();
  // A pre-existing doctor row must survive the merge.
  const file = appAlertInboxPath(env);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify({ alerts: [{ id: "stopped:x", kind: "stopped", title: "Rick has stopped", body: "b", screen: "Home", at: "2026-12-27T00:00:00Z", revision: "stopped:x" }] }));
  const res = queueJobDoneAlert({ id: "dl_abc123", title: "SpoofCaller", version: "3.0" }, env, new Date("2026-12-27T20:00:00Z"));
  assert.ok(res.ok);
  const parsed = JSON.parse(readFileSync(file, "utf8"));
  const done = parsed.alerts.find((a) => a.id === "job-done:dl_abc123");
  assert.ok(done, "job-done row written");
  assert.equal(done.kind, "job-done");
  assert.equal(done.screen, "Chat");
  assert.match(done.body, /SpoofCaller \(3\.0\)/);
  assert.ok(parsed.alerts.some((a) => a.id === "stopped:x"), "the doctor's row is not clobbered");
  // Only the last KEEP are kept.
  for (let i = 0; i < 15; i++) queueJobDoneAlert({ id: `dl_${i}`, title: `job ${i}` }, env, new Date());
  const after = JSON.parse(readFileSync(file, "utf8")).alerts.filter((a) => String(a.id).startsWith("job-done:"));
  assert.ok(after.length <= 10, `kept ${after.length} job-done rows (<=10)`);
});
