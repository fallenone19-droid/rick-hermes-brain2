/**
 * Phone alerts: one plain-English Discord message per problem,
 * only after self-heal has had 15 minutes. No live Discord.
 */
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  detectPhoneProblems,
  emptyPhoneAlertState,
  markPhoneAlertPosted,
  planPhoneAlerts,
  renderPhoneAlert,
} from "./rick-phone-alerts.mjs";
import {
  loadPhoneAlertSnapshot,
  postDiscordAlert,
  runPhoneAlertWatch,
} from "./rick-phone-alert-watch.mjs";

const now = new Date("2026-10-11T16:00:00.000Z");
const MIN = 60 * 1000;

function healthy() {
  return {
    identityState: "ACTIVE_VERIFIED_CURRENT",
    discordIdentityMissing: false,
    discordHealBlocked: false,
    pollExpected: true,
    pollLastOkAt: new Date(now.getTime() - 30 * 1000).toISOString(),
    jobs: [
      {
        worker_job_id: "wj_ok",
        title: "Phone alerts",
        roadmap_item: "rick-phone-alerts",
        state: "RUNNING",
        started_at: new Date(now.getTime() - 20 * MIN).toISOString(),
      },
    ],
    spendCapUsd: 20,
    spentUsd: 4,
    spendLastNote: "LAUNCHED",
    backup: { present: true, ok: true },
  };
}

function afterHeal(snapshot, state) {
  const later = new Date(now.getTime() + 15 * MIN);
  return planPhoneAlerts(snapshot, state, later);
}

const quiet = planPhoneAlerts(healthy(), emptyPhoneAlertState(), now);
assert.equal(quiet.sends.length, 0);
assert.deepEqual(quiet.state.open, {});

const broken = {
  ...healthy(),
  identityState: "INSTALLED_PENDING_VERIFICATION",
  pollLastOkAt: new Date(now.getTime() - 10 * MIN).toISOString(),
  jobs: [
    {
      worker_job_id: "wj_stuck",
      title: "Phone alerts",
      roadmap_item: "rick-phone-alerts",
      state: "RUNNING",
      started_at: new Date(now.getTime() - 3 * 60 * MIN).toISOString(),
    },
  ],
  spentUsd: 20,
  backup: { present: true, ok: false },
};

const keys = detectPhoneProblems(broken, now).map((problem) => problem.key);
assert.deepEqual(keys, [
  "discord-down",
  "poll-stopped",
  "worker-stuck:wj_stuck",
  "spend-cap",
  "backup-failed",
]);

const waiting = planPhoneAlerts(broken, emptyPhoneAlertState(), now);
assert.equal(waiting.sends.length, 0, "self-heal still has the 15 minute window");
assert.equal(Object.keys(waiting.state.open).length, 5);

const due = afterHeal(broken, waiting.state);
assert.equal(due.sends.length, 5);
const bodies = due.sends.map((send) => send.content).join("\n");
assert.match(bodies, /Discord is down/);
assert.match(bodies, /gate poll stopped/);
assert.match(bodies, /Phone alerts/);
assert.match(bodies, /more than 2 hours/);
assert.match(bodies, /\$20 spend cap was hit/);
assert.match(bodies, /backup failed/);
for (const send of due.sends) {
  assert.match(send.content, /^Rick needs you\./);
  assert.match(send.content, /Rick tried to fix it for 15 minutes and could not/);
  assert.match(send.content, /One alert for this problem\.$/);
  assert.doesNotMatch(send.content, /approve|deny|token|bearer|sk-/i);
}

let posted = due.state;
for (const send of due.sends) posted = markPhoneAlertPosted(posted, send.key, now);
const again = planPhoneAlerts(broken, posted, new Date(now.getTime() + 40 * MIN));
assert.equal(again.sends.length, 0, "one alert per problem");

const clearedAt = new Date(now.getTime() + 50 * MIN);
const cleared = planPhoneAlerts(
  { ...healthy(), pollLastOkAt: clearedAt.toISOString() },
  posted,
  clearedAt,
);
assert.deepEqual(cleared.state.open, {});
const recurWait = planPhoneAlerts(broken, cleared.state, new Date(now.getTime() + 60 * MIN));
assert.equal(recurWait.sends.length, 0);
const recur = planPhoneAlerts(broken, recurWait.state, new Date(now.getTime() + 80 * MIN));
assert.equal(recur.sends.length, 5);

const freshWorker = detectPhoneProblems(
  {
    ...healthy(),
    jobs: [
      {
        worker_job_id: "wj_new",
        title: "Morning summary",
        state: "RUNNING",
        started_at: new Date(now.getTime() - 90 * MIN).toISOString(),
      },
    ],
  },
  now,
);
assert.equal(freshWorker.length, 0);

assert.equal(
  detectPhoneProblems({ ...healthy(), pollExpected: false, pollLastOkAt: "" }, now).length,
  0,
);
assert.equal(detectPhoneProblems({ ...healthy(), backup: { present: false, ok: null } }, now).length, 0);
assert.equal(
  detectPhoneProblems({ ...healthy(), discordIdentityMissing: true, identityState: "" }, now)[0].key,
  "discord-down",
);
assert.equal(
  detectPhoneProblems({ ...healthy(), discordHealBlocked: true }, now)[0].key,
  "discord-down",
);
assert.equal(
  detectPhoneProblems({ ...healthy(), spendLastNote: "SKIP_SPEND_CAP", spentUsd: 0 }, now)[0].key,
  "spend-cap",
);

const sample = renderPhoneAlert({ text: "Discord is down. Self-heal could not fix it in 15 minutes." });
assert.equal(
  sample,
  "Rick needs you.\n\nDiscord is down. Self-heal could not fix it in 15 minutes.\n\nOne alert for this problem.",
);

const home = mkdtempSync(path.join(os.tmpdir(), "rick-phone-alerts-"));
mkdirSync(path.join(home, "rick-worker-jobs"), { recursive: true });
mkdirSync(path.join(home, "rick-gates-ref-poll"), { recursive: true });
mkdirSync(path.join(home, "rick-cursor-loop"), { recursive: true });
mkdirSync(path.join(home, "rick-nightly-backup"), { recursive: true });
writeFileSync(path.join(home, "rick-gates-ref-poll-launch.cmd"), "@echo off\n", "utf8");
writeFileSync(
  path.join(home, "DISCORD_RICK_IDENTITY.json"),
  JSON.stringify({ activationState: "ACTIVE_VERIFIED_CURRENT" }),
  "utf8",
);
writeFileSync(
  path.join(home, "rick-gates-ref-poll", "HEARTBEAT.json"),
  JSON.stringify({ ok: true, at: new Date(now.getTime() + 2 * 60 * MIN).toISOString() }),
  "utf8",
);
writeFileSync(
  path.join(home, "rick-cursor-loop", "STATUS.json"),
  JSON.stringify({ spend_cap_usd: 20, spent_usd: 1, last_note: "LAUNCHED" }),
  "utf8",
);
writeFileSync(
  path.join(home, "rick-nightly-backup", "LAST_STATUS.json"),
  JSON.stringify({ ok: false, finishedAt: now.toISOString() }),
  "utf8",
);
writeFileSync(
  path.join(home, "rick-worker-jobs", "wj_ok.json"),
  JSON.stringify({
    worker_job_id: "wj_ok",
    title: "Backups",
    state: "RUNNING",
    started_at: new Date(now.getTime() - 20 * MIN).toISOString(),
  }),
  "utf8",
);
writeFileSync(path.join(home, ".env"), "DISCORD_BOT_TOKEN=bot-token-not-real\nOTHER=1\n", "utf8");

const loaded = loadPhoneAlertSnapshot(home, {});
assert.equal(loaded.identityState, "ACTIVE_VERIFIED_CURRENT");
assert.equal(loaded.pollExpected, true);
assert.equal(loaded.backup.ok, false);
assert.equal(loaded.jobs.length, 1);
assert.equal(loaded.spendCapUsd, 20);

const first = await runPhoneAlertWatch({
  home,
  env: {},
  now,
  dryRun: true,
  skipLock: true,
});
assert.equal(first.posted, 0);
const seen = JSON.parse(readFileSync(path.join(home, "rick-phone-alerts", "state.json"), "utf8"));
assert.ok(seen.open["backup-failed"].seenAt);
assert.equal(seen.open["backup-failed"].alertedAt, null);

const token = "bot-token-not-real";
let calls = 0;
const fetchImpl = async (_url, init) => {
  calls += 1;
  assert.doesNotMatch(init.body, new RegExp(token));
  assert.match(init.body, /backup failed/);
  assert.equal(init.headers.Authorization, `Bot ${token}`);
  return { ok: true, status: 200 };
};
const sent = await runPhoneAlertWatch({
  home,
  env: { DISCORD_BOT_TOKEN: token },
  now: new Date(now.getTime() + 15 * MIN),
  fetchImpl,
  skipLock: true,
});
assert.equal(sent.posted, 1);
assert.equal(calls, 1);
const saved = JSON.parse(readFileSync(path.join(home, "rick-phone-alerts", "state.json"), "utf8"));
assert.ok(saved.open["backup-failed"].alertedAt);

const second = await runPhoneAlertWatch({
  home,
  env: { DISCORD_BOT_TOKEN: token },
  now: new Date(now.getTime() + 20 * MIN),
  fetchImpl,
  skipLock: true,
});
assert.equal(second.posted, 0);
assert.equal(calls, 1);

const dry = await postDiscordAlert({ content: "Rick needs you.", token, dryRun: true });
assert.equal(dry.reason, "DRY_RUN");
assert.doesNotMatch(dry.reason, /bot-token/);
const missing = await postDiscordAlert({ content: "Rick needs you.", token: "", dryRun: false });
assert.equal(missing.reason, "NO_TOKEN");

const poll = readFileSync("scripts/rick-gates-ref-poll.ps1", "utf8");
const pollCopy = readFileSync("control-center/lib/rick-gates-ref-poll.ps1", "utf8");
assert.equal(poll, pollCopy);
assert.match(poll, /POLL_HEARTBEAT=YES/);
assert.match(poll, /rick-phone-alert-watch\.mjs/);
const heal = readFileSync("scripts/rick-discord-self-heal.ps1", "utf8");
const healCopy = readFileSync("control-center/lib/rick-discord-self-heal.ps1", "utf8");
assert.equal(heal, healCopy);
assert.match(heal, /HEAL_DISCORD_POST=DEFERRED_TO_PHONE_ALERT/);
assert.doesNotMatch(heal, /RICK DISCORD HEAL FAILED/);
const watchdog = readFileSync("scripts/rick-permanent-watchdog.ps1", "utf8");
assert.match(watchdog, /rick-phone-alert-watch\.mjs/);
const sync = readFileSync("scripts/sync-hermes.ps1", "utf8");
assert.match(sync, /rick-phone-alerts\.mjs/);
assert.match(sync, /rick-phone-alert-watch\.mjs/);

console.log("RICK_PHONE_ALERTS_SMOKE=PASS");
