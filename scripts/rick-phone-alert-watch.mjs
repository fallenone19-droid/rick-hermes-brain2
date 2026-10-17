/**
 * One pass of the phone-alert watch.
 * Posts at most one plain-English Discord message per open problem.
 * Prints status lines only. Never prints the bot token.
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
import {
  PHONE_ALERT_CHANNEL_ID,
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

function loadEnvFile(file) {
  const env = {};
  if (!existsSync(file)) return env;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    env[match[1]] = match[2].replace(/^["']|["']$/g, "");
  }
  return env;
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
  const identityPath = path.join(home, "DISCORD_RICK_IDENTITY.json");
  const identity = readJson(identityPath) || {};
  const heartbeat = readJson(path.join(home, "rick-gates-ref-poll", "HEARTBEAT.json")) || {};
  const loop = readJson(path.join(home, "rick-cursor-loop", "STATUS.json")) || {};
  const backup = readJson(path.join(home, "rick-nightly-backup", "LAST_STATUS.json"));
  const blocker = existsSync(path.join(home, "rick-discord-status", "heal-blocker.json"));
  const jobsDir = env.RICK_WORKER_JOBS_DIR || path.join(home, "rick-worker-jobs");
  const pollExpected =
    env.RICK_POLL_EXPECTED === "1" || existsSync(path.join(home, "rick-gates-ref-poll-launch.cmd"));
  return {
    identityState: String(identity.activationState || ""),
    discordIdentityMissing: !existsSync(identityPath),
    discordHealBlocked: blocker,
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

export function readDiscordBotToken(home, env = process.env) {
  if (env.DISCORD_BOT_TOKEN) return String(env.DISCORD_BOT_TOKEN);
  const fileEnv = loadEnvFile(path.join(home, ".env"));
  return String(fileEnv.DISCORD_BOT_TOKEN || "");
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

export async function postDiscordAlert({
  content,
  token,
  channelId = PHONE_ALERT_CHANNEL_ID,
  fetchImpl = globalThis.fetch,
  dryRun = false,
}) {
  if (dryRun) return { ok: false, reason: "DRY_RUN" };
  if (!token) return { ok: false, reason: "NO_TOKEN" };
  if (!/^\d{5,22}$/.test(String(channelId || ""))) return { ok: false, reason: "BAD_CHANNEL" };
  // Discord is retired: the real network send needs RICK_DISCORD_ENABLED=1 (tests inject their own fetch).
  if (fetchImpl === globalThis.fetch && process.env.RICK_DISCORD_ENABLED !== "1") return { ok: false, reason: "DISCORD_RETIRED" };
  const res = await fetchImpl(`https://discord.com/api/v10/channels/${channelId}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bot ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ content }),
  });
  return { ok: Boolean(res.ok), reason: res.ok ? "POSTED" : `HTTP_${res.status}` };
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
    const token = dryRun ? "" : opts.token ?? readDiscordBotToken(home, env);
    let posted = 0;
    for (const send of planned.sends) {
      const result = await postDiscordAlert({
        content: send.content,
        token,
        fetchImpl: opts.fetchImpl,
        dryRun,
      });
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
      fetchImpl: opts.fetchImpl,
      token: opts.token,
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
