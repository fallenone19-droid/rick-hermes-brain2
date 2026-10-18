import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { emptyNtfyState, planNtfy } from "./ntfy-push.mjs";
import { alertFromSend, applyAppAlerts, emptyAppAlertInbox, readAppAlertInbox } from "./rick-app-alerts.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const now = new Date("2026-10-11T15:00:00.000Z");

const dropped = alertFromSend(
  { kind: "alert", key: "leak", title: "Rick alert", message: "token=super-secret-value" },
  now.toISOString(),
);
assert.equal(dropped, null);

const kept = alertFromSend(
  {
    kind: "approval",
    key: "dhg_abc123",
    title: "Rick needs your approval",
    message: "Rick needs you to approve: pull request 508",
  },
  now.toISOString(),
);
assert.equal(kept.id, "approval:dhg_abc123");
assert.equal(kept.screen, "Approvals");
assert.equal(kept.actions, undefined);

let inbox = emptyAppAlertInbox();
inbox = applyAppAlerts(inbox, [
  { kind: "approval", key: "dhg_abc123", title: "Rick needs your approval", message: "first" },
]);
inbox = applyAppAlerts(
  inbox,
  [{ kind: "approval", key: "dhg_abc123", title: "Rick needs your approval", message: "second" }],
  new Date("2026-10-11T16:00:00.000Z"),
);
assert.equal(inbox.alerts.length, 1);
assert.equal(inbox.alerts[0].body, "second");
assert.equal(inbox.alerts[0].revision, "2026-10-11T16:00:00.000Z");

const many = [];
for (let i = 0; i < 41; i += 1) {
  many.push({ kind: "alert", key: `k${i}`, title: "Rick alert", message: `row ${i}` });
}
const capped = applyAppAlerts(emptyAppAlertInbox(), many, now);
assert.equal(capped.alerts.length, 40);
assert.equal(capped.alerts[0].id, "alert:k1");

const gate = {
  gate_id: "dhg_abc123",
  status: "PENDING",
  pr_number: 508,
  roadmap_item: "app-in-app-alerts",
  created_at: now.toISOString(),
};
const snapshot = {
  inApp: true,
  identityState: "ACTIVE_VERIFIED_CURRENT",
  identityUpdatedAt: now.toISOString(),
  gates: [gate],
  jobs: [],
  lastActivityAt: now.toISOString(),
  ccListening: true,
  ccUpdatedAt: now.toISOString(),
  publishToken: "ntfy-test-token-not-real",
  timeZone: "America/New_York",
};
const first = planNtfy(snapshot, emptyNtfyState(), now);
assert.equal(first.sends.length, 1);
assert.equal(first.sends[0].kind, "approval");
assert.equal(first.sends[0].actions.length, 0);
assert.equal(first.sends[0].actionsHeader, "");
assert.doesNotMatch(JSON.stringify(first.sends), /ntfy-test-token|bearer|https?:/i);

const quietNight = new Date("2026-10-11T03:00:00.000Z");
const queued = planNtfy(
  { ...snapshot, lastActivityAt: quietNight.toISOString(), ccUpdatedAt: quietNight.toISOString() },
  emptyNtfyState(),
  quietNight,
);
// The row is written at night too; the phone side holds the buzz for the morning summary.
assert.equal(queued.sends.filter((row) => row.kind === "approval").length, 1);

const singleHome = mkdtempSync(path.join(os.tmpdir(), "rick-app-alerts-one-"));
const singleFile = path.join(singleHome, "inbox.json");
writeFileSync(
  singleFile,
  JSON.stringify({
    alerts: { id: "alert:one", kind: "alert", title: "Rick alert", body: "Command Center is down." },
  }),
);
const single = readAppAlertInbox(singleHome, { RICK_APP_ALERTS_FILE: singleFile });
assert.equal(single.alerts.length, 1);
assert.equal(single.alerts[0].id, "alert:one");

const home = mkdtempSync(path.join(os.tmpdir(), "rick-app-alerts-"));
const jobs = path.join(home, "jobs");
mkdirSync(path.join(home, "rick-discord-human-gates"), { recursive: true });
mkdirSync(path.join(home, "control-center-keepalive"), { recursive: true });
mkdirSync(jobs, { recursive: true });
writeFileSync(
  path.join(home, "rick-discord-human-gates", "gate.json"),
  JSON.stringify({ ...gate, created_at: new Date().toISOString() }),
);
writeFileSync(
  path.join(home, "control-center-keepalive", "STATUS.json"),
  JSON.stringify({ listening: true, updatedAt: new Date().toISOString() }),
);
const env = {
  ...process.env,
  HERMES_HOME: home,
  RICK_WORKER_JOBS_DIR: jobs,
  RICK_NTFY_TOPIC: "rick-should-not-appear",
  RICK_NTFY_SERVER: "https://ntfy.example",
  RICK_NTFY_TOKEN: "ntfy-test-token-not-real",
};
const run = spawnSync(process.execPath, ["scripts/rick-ntfy-watch.mjs"], {
  cwd: root,
  env,
  encoding: "utf8",
});
assert.equal(run.status, 0, run.stderr || run.stdout);
assert.match(run.stdout, /APP_ALERT_WATCH=PASS wrote=1/);
assert.match(run.stdout, /NTFY_PUBLISH=SKIPPED/);
assert.doesNotMatch(run.stdout, /rick-should-not-appear|ntfy\.example|ntfy-test-token/);
const saved = JSON.parse(readFileSync(path.join(home, "rick-app-alerts", "inbox.json"), "utf8"));
assert.equal(saved.alerts.length, 1);
assert.equal(saved.alerts[0].kind, "approval");
assert.equal(saved.alerts[0].screen, "Approvals");
assert.equal(saved.alerts[0].actions, undefined);
const again = spawnSync(process.execPath, ["scripts/rick-ntfy-watch.mjs"], {
  cwd: root,
  env,
  encoding: "utf8",
});
assert.match(again.stdout, /APP_ALERT_WATCH=PASS wrote=0/);
const savedAgain = JSON.parse(readFileSync(path.join(home, "rick-app-alerts", "inbox.json"), "utf8"));
assert.equal(savedAgain.alerts.length, 1);

const watchSrc = readFileSync(path.join(root, "scripts/rick-ntfy-watch.mjs"), "utf8");
assert.match(watchSrc, /applyAppAlerts/);
assert.doesNotMatch(watchSrc, /publishNtfy|discord\.com/);
const setup = readFileSync(path.join(root, "scripts/set-ntfy.ps1"), "utf8");
assert.match(setup, /APP_ALERTS=IN_APP/);
assert.doesNotMatch(setup, /Install ntfy/);
const canon = readFileSync(path.join(root, "scripts/rick-canonical-sync.ps1"), "utf8");
assert.match(canon, /scripts\/rick-app-alerts\.mjs/);

console.log("RICK_APP_ALERTS_SMOKE=PASS");
