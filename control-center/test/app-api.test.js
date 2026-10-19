import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { withTestServer, httpRequest } from "./helpers.js";
import { appAlerts, homePayload, releaseDir, updateOffer } from "../lib/app-api.js";
import { writeKillSwitch } from "../lib/kill-switch.js";

test("app login returns a bearer token and home refuses a missing token", async () => {
    await withTestServer(async ({ base }) => {
    const denied = await httpRequest(base, "GET", "/api/app/v1/home");
    assert.equal(denied.status, 401);
    const login = await httpRequest(base, "POST", "/api/app/v1/login", {
      headers: { "content-type": "application/json" },
      body: { password: "test-password-ok" },
    });
    assert.equal(login.status, 200);
    assert.equal(typeof login.json.token, "string");
    const home = await httpRequest(base, "GET", "/api/app/v1/home", {
      headers: { authorization: `Bearer ${login.json.token}` },
    });
    assert.equal(home.status, 200);
    assert.equal(typeof home.json.worker, "string");
    assert.equal(typeof home.json.invariant, "string");
  });
});

test("home payload stays in plain sentences", () => {
  const dir = path.join(os.tmpdir(), `rick-app-snap-${Date.now()}`);
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "SNAPSHOT.json");
  writeFileSync(
    file,
    JSON.stringify({
      jobs: [{ roadmap_item: "page-audit", state: "SUCCEEDED", finished_at: "2026-10-11T00:00:00Z" }],
      handoff: { pr: "506" },
    }),
  );
  const home = homePayload({ RICK_LINUX_MIRROR_SNAPSHOT: file, HERMES_HOME: dir });
  assert.match(home.worker, /Nothing is running/);
  assert.match(home.lastLand, /page audit landed/);
  assert.equal(home.invariantOk, true);
  assert.doesNotMatch(home.nextTask, /paused/i, "not paused: the normal words");

  // Michael's pause switch: the phone says so in the fields it already shows
  const pauseFile = path.join(dir, "RICK_PAUSE.json");
  writeFileSync(pauseFile, JSON.stringify({ paused: true, reason: "workers paused until the 3090s (Michael, 10-19)", since: "2026-10-19T11:44:43Z" }));
  const paused = homePayload({ RICK_LINUX_MIRROR_SNAPSHOT: file, HERMES_HOME: dir, RICK_PAUSE_FILE: pauseFile });
  assert.match(paused.nextTask, /Workers are paused: workers paused until the 3090s \(Michael, 10-19\)\. No new work starts\./);
  assert.match(paused.invariant, /paused on purpose.*still checks, inspects and lands what you approve/);
  assert.equal(paused.invariantOk, true);
  writeFileSync(pauseFile, JSON.stringify({ paused: false }));
  assert.doesNotMatch(homePayload({ RICK_LINUX_MIRROR_SNAPSHOT: file, HERMES_HOME: dir, RICK_PAUSE_FILE: pauseFile }).nextTask, /paused/i, "switched off: back to normal");
});

test("Command Center banner says workers are paused (not 'quality audit') and carries the reason", async () => {
  const { pauseBannerHtml } = await import("../lib/modern-home.js");
  const dir = path.join(os.tmpdir(), `rick-pause-banner-${Date.now()}`);
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "RICK_PAUSE.json");
  assert.equal(pauseBannerHtml({ RICK_PAUSE_FILE: file }), "", "no file: no banner");
  writeFileSync(file, JSON.stringify({ paused: true, reason: "workers paused until the 3090s (Michael, 10-19)" }));
  const html = pauseBannerHtml({ RICK_PAUSE_FILE: file });
  assert.match(html, /<strong>Workers paused<\/strong>/);
  assert.match(html, /until the 3090s \(Michael, 10-19\)/);
  assert.match(html, /approved changes still land/);
  assert.doesNotMatch(html, /quality audit/i);
});

test("app alerts require a session and stay plain", async () => {
  await withTestServer(async ({ base }) => {
    const denied = await httpRequest(base, "GET", "/api/app/v1/alerts");
    assert.equal(denied.status, 401);
    const login = await httpRequest(base, "POST", "/api/app/v1/login", {
      headers: { "content-type": "application/json" },
      body: { password: "test-password-ok" },
    });
    const alerts = await httpRequest(base, "GET", "/api/app/v1/alerts", {
      headers: { authorization: `Bearer ${login.json.token}` },
    });
    assert.equal(alerts.status, 200);
    assert.equal(Array.isArray(alerts.json.alerts), true);
    assert.ok(alerts.json.alerts.length >= 1);
    for (const row of alerts.json.alerts) {
      assert.equal(typeof row.id, "string");
      assert.equal(typeof row.title, "string");
      assert.equal(typeof row.body, "string");
      assert.equal(typeof row.screen, "string");
    }
    assert.doesNotMatch(alerts.body, /bearer\s+\S+/i);
    assert.doesNotMatch(alerts.body, /ntfy\.sh/i);
  });
});

test("app alerts serve the inbox once and drop a token", () => {
  const dir = path.join(os.tmpdir(), `rick-app-alerts-${Date.now()}`);
  const gates = path.join(dir, "gates");
  mkdirSync(gates, { recursive: true });
  const inbox = path.join(dir, "inbox.json");
  writeFileSync(
    inbox,
    JSON.stringify({
      alerts: [
        {
          id: "approval:dhg_abc123",
          kind: "approval",
          title: "Rick needs your approval",
          body: "Rick needs you to approve: pull request 508, app in app alerts",
          screen: "Approvals",
          at: "2026-10-12T00:00:00.000Z",
          revision: "2026-10-12T00:00:00.000Z",
          actionsHeader: "view, Open, https://evil.example",
        },
        {
          id: "alert:secret",
          kind: "alert",
          title: "Rick alert",
          body: "Authorization: Bearer super-secret-value",
          screen: "Alerts",
        },
      ],
    }),
  );
  const gate = {
    status: "PENDING",
    human_gate_channel_id: "1555002829209600060",
    human_gate_channel_verified: true,
    scope: "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD",
    created_at: "2026-10-12T00:00:00Z",
  };
  writeFileSync(path.join(gates, "one.json"), JSON.stringify({ ...gate, gate_id: "dhg_abc123", pr_number: 508 }));
  writeFileSync(path.join(gates, "two.json"), JSON.stringify({ ...gate, gate_id: "dhg_def456", pr_number: 509 }));
  const env = {
    RICK_APP_ALERTS_FILE: inbox,
    RICK_DISCORD_GATE_INBOX_DIR: gates,
    RICK_KILL_SWITCH_FILE: path.join(dir, "kill.json"),
  };
  writeKillSwitch(true, env);
  const alerts = appAlerts(env, { via: "list" });
  assert.equal(alerts[0].id, "kill");
  assert.equal(alerts[0].screen, "Stop");
  assert.equal(alerts.filter((row) => row.id === "approval:dhg_abc123").length, 1);
  assert.equal(alerts.some((row) => row.id === "dhg_abc123"), false);
  assert.equal(alerts.some((row) => row.id === "dhg_def456"), true);
  assert.equal(alerts.some((row) => row.id === "alert:secret"), false);
  const packed = JSON.stringify(alerts);
  assert.equal(packed.includes("actionsHeader"), false);
  assert.equal(packed.includes("evil.example"), false);
  assert.doesNotMatch(packed, /Bearer|super-secret/);
  writeFileSync(
    inbox,
    JSON.stringify({
      alerts: {
        id: "alert:one",
        kind: "alert",
        title: "Rick alert",
        body: "Command Center is down.",
        screen: "Alerts",
        revision: "1",
      },
    }),
  );
  const single = appAlerts({
    RICK_APP_ALERTS_FILE: inbox,
    RICK_DISCORD_GATE_INBOX_DIR: gates,
    RICK_KILL_SWITCH_FILE: path.join(dir, "missing-kill.json"),
  }, { via: "list" });
  assert.equal(single.some((row) => row.id === "alert:one"), true);
});

test("update offer only names a newer signed apk", () => {
  const dir = path.join(os.tmpdir(), `rick-app-apk-${Date.now()}`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "Rick-1.apk"), "one");
  writeFileSync(path.join(dir, "Rick-2.apk"), "two");
  const newer = updateOffer(1, { RICK_APP_RELEASE_DIR: dir });
  assert.equal(newer.updateAvailable, true);
  assert.equal(newer.versionCode, 2);
  assert.equal(newer.sha256.length, 64);
  const current = updateOffer(2, { RICK_APP_RELEASE_DIR: dir });
  assert.equal(current.updateAvailable, false);
});

test("release dir defaults under Hermes when unset", () => {
  const home = path.join(os.tmpdir(), `rick-hermes-${Date.now()}`);
  assert.equal(releaseDir({ HERMES_HOME: home }), path.join(home, "rick-android-release"));
  assert.equal(releaseDir({}), "");
});

test("app update route checks version and serves apk bytes", async () => {
  const dir = path.join(os.tmpdir(), `rick-app-http-${Date.now()}`);
  mkdirSync(dir, { recursive: true });
  const bytes = "rick-apk-proof-bytes";
  writeFileSync(path.join(dir, "Rick-3.apk"), bytes);
  await withTestServer(
    async ({ base }) => {
      const denied = await httpRequest(base, "GET", "/api/app/v1/update?versionCode=2");
      assert.equal(denied.status, 401);
      const login = await httpRequest(base, "POST", "/api/app/v1/login", {
        headers: { "content-type": "application/json" },
        body: { password: "test-password-ok" },
      });
      const token = login.json.token;
      const offer = await httpRequest(base, "GET", "/api/app/v1/update?versionCode=2", {
        headers: { authorization: `Bearer ${token}` },
      });
      assert.equal(offer.status, 200);
      assert.equal(offer.json.updateAvailable, true);
      assert.equal(offer.json.versionCode, 3);
      assert.match(offer.json.path, /^\/api\/app\/v1\/releases\/Rick-3\.apk$/);
      const current = await httpRequest(base, "GET", "/api/app/v1/update?versionCode=3", {
        headers: { authorization: `Bearer ${token}` },
      });
      assert.equal(current.json.updateAvailable, false);
      const apk = await httpRequest(base, "GET", offer.json.path, {
        headers: { authorization: `Bearer ${token}` },
      });
      assert.equal(apk.status, 200);
      assert.equal(apk.body, bytes);
      const traversal = await httpRequest(base, "GET", "/api/app/v1/releases/Rick-99.apk", {
        headers: { authorization: `Bearer ${token}` },
      });
      assert.equal(traversal.status, 404);
    },
    { serverEnv: { RICK_APP_RELEASE_DIR: dir } },
  );
});

test("the phone's own checks get only what may buzz it; the Alerts list gets the rest, silent", () => {
  const dir = path.join(os.tmpdir(), `rick-app-push-${Date.now()}`);
  const gates = path.join(dir, "gates");
  mkdirSync(gates, { recursive: true });
  const inbox = path.join(dir, "inbox.json");
  const now = new Date("2026-10-18T16:00:00Z");
  const at = new Date(now.getTime() - 60_000).toISOString();
  const row = (id, kind, body) => ({ id, kind, title: "t", body, at, revision: at });
  const env = { RICK_APP_ALERTS_FILE: inbox, RICK_DISCORD_GATE_INBOX_DIR: gates, RICK_KILL_SWITCH_FILE: path.join(dir, "kill.json") };
  // The very first check only records history (nothing old ever buzzes); rows that arrive after it are news.
  writeFileSync(inbox, JSON.stringify({ alerts: [] }));
  appAlerts(env, { via: "service", now: new Date(now.getTime() - 120_000) });
  writeFileSync(
    inbox,
    JSON.stringify({
      alerts: [
        row("alert:cc-down", "alert", "Command Center is down."),
        row("alert:gate-not-posted:dhg_575a0818af0db041", "alert", "approval dhg_575a0818af0db041 was not posted to Discord"),
        row("recovered:cc-down", "recovered", "Rick recovered: Command Center is up."),
        row("stopped:launch", "stopped", "The monthly Cursor spend cap is reached, so Rick cannot start new work.\nRaise the spend cap."),
      ],
    }),
  );
  const buzz = appAlerts(env, { via: "service", now });
  assert.deepEqual(buzz.map((r) => [r.id, r.push, r.screen]), [["stopped:launch", true, "Home"]]);
  const list = appAlerts(env, { via: "list", now });
  assert.deepEqual(list.map((r) => r.id).sort(), ["alert:cc-down", "stopped:launch"], "Discord and recovered rows are gone");
  assert.equal(list.find((r) => r.id === "alert:cc-down").push, false);
  assert.doesNotMatch(JSON.stringify(list), /dhg_|Discord/);
  for (const via of ["app", "service", "job", "test", undefined]) {
    assert.deepEqual(appAlerts(env, { via, now }).map((r) => r.id), ["stopped:launch"], `via=${via}: a silent row can never be posted as a notification`);
  }
  const again = appAlerts(env, { via: "service", now: new Date(now.getTime() + 60_000) });
  assert.equal(again[0].push, true, "a poll that missed the first one still gets it (the decision is kept)");
});
