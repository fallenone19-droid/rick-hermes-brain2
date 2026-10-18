/**
 * One pass of the phone-alert watch.
 * Writes at most one plain-English row per open problem to the Rick app's Alerts list (silent; Discord is retired).
 * Then runs the morning summary. Prints status lines only.
 */
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { applyAppAlerts, readAppAlertInbox, writeAppAlertInbox } from "./rick-app-alerts.mjs";
import {
  emptyPhoneAlertState,
  markPhoneAlertPosted,
  planPhoneAlerts,
} from "./rick-phone-alerts.mjs";
import { runMorningSummaryWatch } from "./rick-morning-summary-watch.mjs";

const LOCK_STALE_MS = 2 * 60 * 1000;

export function hermesHome(env = process.env) {
  if (env.HERMES_HOME) return env.HERMES_HOME;
  if (env.LOCALAPPDATA) return path.join(env.LOCALAPPDATA, "hermes");
  return "/mnt/c/Users/falle/AppData/Local/hermes";
}

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  } catch {
    return null;
  }
}

function listJobs(dir) {
  if (!existsSync(dir)) return [];
  const jobs = [];
  for (const name of readdirSync(dir)) {
    if (!name.endsWith(".json")) continue;
    const job = readJson(path.join(dir, name));
    if (job) jobs.push(job);
  }
  return jobs;
}

export function loadPhoneAlertSnapshot(home, env = process.env) {
  const heartbeat = readJson(path.join(home, "rick-gates-ref-poll", "HEARTBEAT.json")) || {};
  const loop = readJson(path.join(home, "rick-cursor-loop", "STATUS.json")) || {};
  const backup = readJson(path.join(home, "rick-nightly-backup", "LAST_STATUS.json"));
  const jobsDir = env.RICK_WORKER_JOBS_DIR || path.join(home, "rick-worker-jobs");
  const pollExpected =
    env.RICK_POLL_EXPECTED === "1" || existsSync(path.join(home, "rick-gates-ref-poll-launch.cmd"));
  return {
    pollExpected,
    pollLastOkAt: String(heartbeat.at || ""),
    jobs: listJobs(jobsDir),
    spendCapHit: loop.spend_cap_hit === true,
    spendCapUsd: Number(loop.spend_cap_usd) || 0,
    spentUsd: loop.spent_usd,
    spendLastNote: String(loop.last_note || ""),
    backup: backup ? { present: true, ok: backup.ok === true } : { present: false, ok: null },
  };
}

export function phoneAlertStatePath(home) {
  return path.join(home, "rick-phone-alerts", "state.json");
}

export function loadPhoneAlertState(home) {
  return readJson(phoneAlertStatePath(home)) || emptyPhoneAlertState();
}

export function savePhoneAlertState(home, state) {
  const file = phoneAlertStatePath(home);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(state)}\n`, "utf8");
}

/** The row goes to the app's Alerts list. A failed write is reported, never counted as posted. */
export function postAppAlert({ key, text, home, env = process.env, now = new Date(), dryRun = false }) {
  if (dryRun) return { ok: false, reason: "DRY_RUN" };
  try {
    const inbox = applyAppAlerts(readAppAlertInbox(home, env), [{ kind: "alert", key: `phone-${key}`, title: "Rick", message: text }], now);
    writeAppAlertInbox(home, inbox, env);
    return { ok: true, reason: "POSTED" };
  } catch {
    return { ok: false, reason: "APP_INBOX_WRITE_FAILED" };
  }
}

function lockFile(home) {
  return path.join(home, "rick-phone-alerts", "lock");
}

function acquireLock(home) {
  const file = lockFile(home);
  mkdirSync(path.dirname(file), { recursive: true });
  try {
    return openSync(file, "wx");
  } catch (err) {
    if (err?.code !== "EEXIST") throw err;
    try {
      const age = Date.now() - statSync(file).mtimeMs;
      if (age > LOCK_STALE_MS) {
        unlinkSync(file);
        return openSync(file, "wx");
      }
    } catch {
      return null;
    }
    return null;
  }
}

function releaseLock(fd, home) {
  try {
    closeSync(fd);
  } catch {
    /* ignore */
  }
  try {
    unlinkSync(lockFile(home));
  } catch {
    /* ignore */
  }
}

export async function runPhoneAlertWatch(opts = {}) {
  const env = opts.env || process.env;
  const home = opts.home || hermesHome(env);
  const now = opts.now || new Date();
  const dryRun = opts.dryRun === true || env.RICK_PHONE_ALERT_DRY_RUN === "1";
  const fd = opts.skipLock ? null : acquireLock(home);
  if (fd === null && !opts.skipLock) {
    console.log("PHONE_ALERT_WATCH=BUSY");
    return { posted: 0, busy: true };
  }
  try {
    const snapshot = opts.snapshot || loadPhoneAlertSnapshot(home, env);
    const planned = planPhoneAlerts(snapshot, loadPhoneAlertState(home), now);
    let state = planned.state;
    let posted = 0;
    for (const send of planned.sends) {
      const result = postAppAlert({ key: send.key, text: send.content, home, env, now, dryRun });
      if (result.ok) {
        state = markPhoneAlertPosted(state, send.key, now);
        posted += 1;
        savePhoneAlertState(home, state);
        console.log(`PHONE_ALERT=POSTED key=${send.key}`);
      } else {
        console.log(`PHONE_ALERT=${result.reason} key=${send.key}`);
        if (result.reason === "DRY_RUN") console.log(send.content);
      }
    }
    savePhoneAlertState(home, state);
    console.log(`PHONE_ALERT_WATCH=PASS posted=${posted}`);
    const morning = await runMorningSummaryWatch({
      env,
      home,
      now,
      dryRun,
      skipLock: true,
    });
    return { posted, busy: false, state, morningPosted: morning.posted ?? 0 };
  } finally {
    if (fd != null) releaseLock(fd, home);
  }
}

const isDirect = process.argv[1] && process.argv[1].endsWith("rick-phone-alert-watch.mjs");
if (isDirect) {
  runPhoneAlertWatch().catch(() => {
    console.log("PHONE_ALERT_WATCH=ERROR");
    process.exit(0);
  });
}
