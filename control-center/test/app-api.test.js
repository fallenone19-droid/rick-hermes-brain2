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
  assert.equal(alerts[0].screen, "Home");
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

test("home says one plain state: running, paused (the gentle switch) or stopped (the STOP button), with why and since", () => {
  const dir = path.join(os.tmpdir(), `rick-app-state-${Date.now()}`);
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "SNAPSHOT.json");
  writeFileSync(file, JSON.stringify({ jobs: [], handoff: {} }));
  // Its own gate folder too: the count of approvals waiting on Michael must not read the live ones (a real waiting gate made this test fail on 2026-10-21).
  const env = { RICK_LINUX_MIRROR_SNAPSHOT: file, HERMES_HOME: dir, RICK_DISCORD_HUMAN_GATE_DIR: path.join(dir, "gates"), RICK_PAUSE_FILE: path.join(dir, "RICK_PAUSE.json"), RICK_KILL_SWITCH_FILE: path.join(dir, "RICK_KILL_SWITCH.json") };
  assert.equal(homePayload(env).state, "running");
  assert.equal(homePayload(env).stateWhy, "");
  assert.equal(homePayload(env).needsYou, 0);
  assert.deepEqual(homePayload(env).needsYouTitles, []);
  writeFileSync(env.RICK_PAUSE_FILE, JSON.stringify({ paused: true, reason: "a pause", since: "2026-10-20T10:00:00Z" }));
  const paused = homePayload(env);
  assert.equal(paused.state, "paused");
  assert.match(paused.stateWhy, /Paused: a pause\. The running job finishes/);
  assert.equal(paused.stateSince, "2026-10-20T10:00:00Z");
  writeFileSync(env.RICK_KILL_SWITCH_FILE, JSON.stringify({ enabled: true, updatedAt: "2026-10-20T12:41:00.000Z" }));
  const stopped = homePayload(env);
  assert.equal(stopped.state, "stopped", "STOP wins over a pause");
  assert.match(stopped.stateWhy, /You pressed Stop\. Every worker was ended/);
  assert.equal(stopped.stateSince, "2026-10-20T12:41:00.000Z");
  assert.equal(stopped.invariantOk, true, "stopped on purpose is not a stuck loop");
  assert.equal(stopped.killSwitch, "stopped");
});

test("the phone's pause and stop endpoints need a session, change the right switch file, and are written to the audit", async () => {
  await withTestServer(async ({ base, dataDir }) => {
    const denied = await httpRequest(base, "POST", "/api/app/v1/pause", { headers: { "content-type": "application/json" }, body: { paused: true } });
    assert.equal(denied.status, 401);
    const login = await httpRequest(base, "POST", "/api/app/v1/login", { headers: { "content-type": "application/json" }, body: { password: "test-password-ok" } });
    const auth = { authorization: `Bearer ${login.json.token}`, "content-type": "application/json" };
    const on = await httpRequest(base, "POST", "/api/app/v1/pause", { headers: auth, body: { paused: true } });
    assert.equal(on.status, 200);
    assert.equal(on.json.paused, true);
    assert.equal((await httpRequest(base, "GET", "/api/app/v1/pause", { headers: auth })).json.paused, true);
    assert.equal((await httpRequest(base, "GET", "/api/app/v1/home", { headers: auth })).json.state, "paused");
    const stop = await httpRequest(base, "POST", "/api/app/v1/kill-switch", { headers: auth, body: { stopped: true } });
    assert.equal(stop.json.stopped, true);
    const home = await httpRequest(base, "GET", "/api/app/v1/home", { headers: auth });
    assert.equal(home.json.state, "stopped");
    assert.match(home.json.stateSince, /^\d{4}-\d{2}-\d{2}T/);
    assert.match((await httpRequest(base, "GET", "/api/app/v1/kill-switch", { headers: auth })).json.since, /^\d{4}-/);
    await httpRequest(base, "POST", "/api/app/v1/kill-switch", { headers: auth, body: { stopped: false } });
    await httpRequest(base, "POST", "/api/app/v1/pause", { headers: auth, body: { paused: false } });
    assert.equal((await httpRequest(base, "GET", "/api/app/v1/home", { headers: auth })).json.state, "running");
    void dataDir;
  });
});

test("app chat: a build request starts a Job lane the app's Jobs list and detail can both read back", async () => {
  await withTestServer(async ({ base }) => {
    const denied = await httpRequest(base, "GET", "/api/app/v1/jobs");
    assert.equal(denied.status, 401);
    const login = await httpRequest(base, "POST", "/api/app/v1/login", {
      headers: { "content-type": "application/json" },
      body: { password: "test-password-ok" },
    });
    const auth = { authorization: `Bearer ${login.json.token}`, "content-type": "application/json" };

    const chat = await httpRequest(base, "POST", "/api/app/v1/chat", { headers: auth, body: { message: "build me a landing page" } });
    assert.equal(chat.status, 200);
    assert.equal(chat.json.ok, true);
    assert.equal(typeof chat.json.jobCreated, "string");
    assert.ok(chat.json.jobCreated.length > 0);

    // Messages the auto-lane just wrote carry an id and a real timestamp (not a joined-together transcript string).
    const messages = await httpRequest(base, "GET", "/api/app/v1/chat", { headers: auth });
    assert.equal(messages.status, 200);
    const last = messages.json.messages.at(-1);
    assert.equal(typeof last.messageId, "string");
    assert.match(last.createdAt, /^\d{4}-/);

    const list = await httpRequest(base, "GET", "/api/app/v1/jobs", { headers: auth });
    assert.equal(list.status, 200);
    assert.equal(Array.isArray(list.json.jobs), true);
    const found = list.json.jobs.find((j) => j.jobId === chat.json.jobCreated);
    assert.ok(found, "the job the chat auto-lane created must appear in the jobs list");
    assert.equal(found.name, "Landing page");
    assert.equal(found.status, "OPEN");

    const detail = await httpRequest(base, "GET", `/api/app/v1/jobs/${chat.json.jobCreated}`, { headers: auth });
    assert.equal(detail.status, 200);
    assert.equal(detail.json.job.jobId, chat.json.jobCreated);
    assert.equal(detail.json.job.name, "Landing page");
    assert.ok(Array.isArray(detail.json.notes));
    assert.ok(detail.json.notes.length >= 1, "the chat request itself is pinned as the job's first note");
    assert.equal(detail.json.notes[0].role, "build-request");

    const missing = await httpRequest(base, "GET", "/api/app/v1/jobs/job_does_not_exist", { headers: auth });
    assert.equal(missing.status, 404);
  });
});

test("app jobs: a plain doneLabel (Not started yet / Archived) and a working Archive action, same as the web", async () => {
  await withTestServer(async ({ base }) => {
    const login = await httpRequest(base, "POST", "/api/app/v1/login", {
      headers: { "content-type": "application/json" },
      body: { password: "test-password-ok" },
    });
    const auth = { authorization: `Bearer ${login.json.token}`, "content-type": "application/json" };

    const chat = await httpRequest(base, "POST", "/api/app/v1/chat", { headers: auth, body: { message: "build me a landing page" } });
    const jobId = chat.json.jobCreated;

    // The auto-lane's real (sandbox-less, doomed) spawn needs a moment to close before buildInFlight clears.
    let before;
    const deadline = Date.now() + 15_000;
    do {
      before = await httpRequest(base, "GET", `/api/app/v1/jobs/${jobId}`, { headers: auth });
      if (!before.json.job.buildInFlight) break;
      await new Promise((r) => setTimeout(r, 200));
    } while (Date.now() < deadline);
    // The sandboxed build itself can genuinely succeed or fail here depending on this machine's own setup
    // (bwrap/network/Ollama key) — either way the build must have finished, landing on one settled label.
    assert.equal(before.json.job.buildInFlight, false);
    assert.ok(["Not started yet", "Done"].includes(before.json.job.doneLabel), before.json.job.doneLabel);
    const beforeList = await httpRequest(base, "GET", "/api/app/v1/jobs", { headers: auth });
    const listed = beforeList.json.jobs.find((j) => j.jobId === jobId);
    assert.equal(listed.doneLabel, before.json.job.doneLabel, "the list and the detail view must agree on the job's state");

    const denied = await httpRequest(base, "POST", `/api/app/v1/jobs/${jobId}/archive`);
    assert.equal(denied.status, 401);

    const archived = await httpRequest(base, "POST", `/api/app/v1/jobs/${jobId}/archive`, { headers: auth });
    assert.equal(archived.status, 200);
    assert.equal(archived.json.ok, true);

    const after = await httpRequest(base, "GET", `/api/app/v1/jobs/${jobId}`, { headers: auth });
    assert.equal(after.json.job.status, "ARCHIVED");
    assert.equal(after.json.job.doneLabel, "Archived");

    const missing = await httpRequest(base, "POST", "/api/app/v1/jobs/job_does_not_exist/archive", { headers: auth });
    assert.equal(missing.status, 404);
  });
});

test("app chat: New Chat starts a fresh thread, the old one is listed and can be opened and deleted", async () => {
  await withTestServer(async ({ base }) => {
    const login = await httpRequest(base, "POST", "/api/app/v1/login", {
      headers: { "content-type": "application/json" },
      body: { password: "test-password-ok" },
    });
    const auth = { authorization: `Bearer ${login.json.token}`, "content-type": "application/json" };

    const firstSend = await httpRequest(base, "POST", "/api/app/v1/chat", { headers: auth, body: { message: "remember this: the first chat" } });
    assert.equal(firstSend.status, 200);
    const before = await httpRequest(base, "GET", "/api/app/v1/chat", { headers: auth });
    const firstThreadId = before.json.threadId;
    assert.equal(typeof firstThreadId, "string");

    // The open chat can't be deleted yet (same rule as the web): start a New Chat first.
    const deleteWhileOpen = await httpRequest(base, "POST", `/api/app/v1/chat/threads/${firstThreadId}/delete`, { headers: auth, body: {} });
    assert.equal(deleteWhileOpen.status, 409);

    const started = await httpRequest(base, "POST", "/api/app/v1/chat/new", { headers: auth, body: {} });
    assert.equal(started.status, 200);
    assert.equal(started.json.ok, true);
    assert.notEqual(started.json.threadId, firstThreadId);

    const after = await httpRequest(base, "GET", "/api/app/v1/chat", { headers: auth });
    assert.equal(after.json.threadId, started.json.threadId);
    assert.equal(after.json.messages.length, 0, "the new chat starts empty");

    const threads = await httpRequest(base, "GET", "/api/app/v1/chat/threads", { headers: auth });
    assert.equal(threads.status, 200);
    const oldRow = threads.json.threads.find((t) => t.threadId === firstThreadId);
    assert.ok(oldRow, "the archived first chat is still listed");
    assert.equal(oldRow.writable, false);

    const opened = await httpRequest(base, "GET", `/api/app/v1/chat/threads/${firstThreadId}`, { headers: auth });
    assert.equal(opened.status, 200);
    assert.equal(opened.json.messages.some((m) => m.text.includes("the first chat")), true);

    const deleted = await httpRequest(base, "POST", `/api/app/v1/chat/threads/${firstThreadId}/delete`, { headers: auth, body: {} });
    assert.equal(deleted.status, 200);
    assert.equal(deleted.json.ok, true);

    const afterDelete = await httpRequest(base, "GET", "/api/app/v1/chat/threads", { headers: auth });
    assert.equal(afterDelete.json.threads.some((t) => t.threadId === firstThreadId), false, "a deleted chat drops off the list");

    const missingThread = await httpRequest(base, "GET", "/api/app/v1/chat/threads/thread_does_not_exist", { headers: auth });
    assert.equal(missingThread.status, 404);
  });
});

test("app chat: attach a file and send it, same store the web's Attach button uses", async () => {
  await withTestServer(async ({ base }) => {
    const login = await httpRequest(base, "POST", "/api/app/v1/login", {
      headers: { "content-type": "application/json" },
      body: { password: "test-password-ok" },
    });
    const auth = { authorization: `Bearer ${login.json.token}` };

    const upload = await httpRequest(base, "POST", "/api/app/v1/chat/files?name=notes.txt", {
      headers: { ...auth, "content-type": "application/octet-stream" },
      body: "the note's own text",
    });
    assert.equal(upload.status, 200);
    assert.equal(upload.json.ok, true);
    assert.match(upload.json.file.id, /^cf_[0-9a-f]{24}$/);
    assert.equal(upload.json.file.name, "notes.txt");
    assert.equal(upload.json.file.kind, "text");

    const download = await httpRequest(base, "GET", `/api/app/v1/chat/files/${upload.json.file.id}`, { headers: auth });
    assert.equal(download.status, 200);
    assert.equal(download.body, "the note's own text");

    const sent = await httpRequest(base, "POST", "/api/app/v1/chat", {
      headers: { ...auth, "content-type": "application/json" },
      body: { message: `what does this say?\n[[file:${upload.json.file.id}|notes.txt]]` },
    });
    assert.equal(sent.status, 200);
    assert.equal(sent.json.ok, true);

    const rejected = await httpRequest(base, "POST", "/api/app/v1/chat/files?name=a.exe", {
      headers: { ...auth, "content-type": "application/octet-stream" },
      body: "not a real program",
    });
    assert.equal(rejected.status, 400);
    assert.match(rejected.json.reason, /not allowed/);

    const missingFile = await httpRequest(base, "GET", "/api/app/v1/chat/files/cf_000000000000000000000000", { headers: auth });
    assert.equal(missingFile.status, 404);
  });
});
