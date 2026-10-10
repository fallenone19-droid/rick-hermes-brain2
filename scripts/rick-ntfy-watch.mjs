/**
 * One pass: push a posted approval, reminders, and urgent alerts.
 * Prints status lines only. Never prints the topic, token, or Discord bot token.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { planNtfy, publishNtfy, buildTestPush, emptyNtfyState } from "./ntfy-push.mjs";

function hermesHome() {
  if (process.env.HERMES_HOME) return process.env.HERMES_HOME;
  if (process.env.LOCALAPPDATA) return path.join(process.env.LOCALAPPDATA, "hermes");
  return "/mnt/c/Users/falle/AppData/Local/hermes";
}

function readJson(file) {
  const raw = readFileSync(file, "utf8").replace(/^\uFEFF/, "");
  return JSON.parse(raw);
}

function loadEnvFile(file) {
  const env = {};
  if (!existsSync(file)) return env;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return env;
}

function rows(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const name of readdirSync(dir)) {
    if (!name.endsWith(".json")) continue;
    try {
      out.push(readJson(path.join(dir, name)));
    } catch {
      /* skip */
    }
  }
  return out;
}

function latestIso(values) {
  let best = "";
  for (const value of values) {
    const text = String(value || "");
    if (text && text > best) best = text;
  }
  return best;
}

function loadSnapshot(home, env) {
  const identityPath = path.join(home, "DISCORD_RICK_IDENTITY.json");
  let identity = {};
  try {
    identity = readJson(identityPath);
  } catch {
    identity = {};
  }
  const gates = rows(path.join(home, "rick-discord-human-gates"));
  const jobs = rows(env.RICK_WORKER_JOBS_DIR || "/home/omni/rick-hermes-brain2/.hermes/development/worker-jobs");
  let cc = {};
  try {
    cc = readJson(path.join(home, "control-center-keepalive", "STATUS.json"));
  } catch {
    cc = {};
  }
  const activity = [];
  for (const gate of gates) activity.push(gate.created_at, gate.approved_at, gate.consumed_at);
  for (const job of jobs) activity.push(job.started_at, job.updated_at, job.finished_at);
  return {
    identityState: identity.activationState || "",
    identityUpdatedAt: identity.updatedAt || identity.verifiedAt || "",
    gates,
    jobs,
    lastActivityAt: latestIso(activity),
    ccListening: Boolean(cc.listening),
    ccUpdatedAt: cc.updatedAt || "",
    guildId: env.RICK_DISCORD_GUILD_ID || "",
    phoneOrigin: env.RICK_PHONE_APP_ORIGIN || "",
    publishToken: env.RICK_NTFY_TOKEN || "",
    timeZone: "America/New_York",
  };
}

async function resolveGuild(home, env, snapshot) {
  if (snapshot.guildId) return snapshot.guildId;
  const cache = path.join(home, "rick-ntfy", "guild-id.txt");
  if (existsSync(cache)) {
    const cached = readFileSync(cache, "utf8").trim();
    if (/^\d{5,22}$/.test(cached)) return cached;
  }
  const token = env.DISCORD_BOT_TOKEN || "";
  if (!token) return "";
  const res = await fetch("https://discord.com/api/v10/channels/1555002829209600060", {
    headers: { Authorization: `Bot ${token}` },
  });
  if (!res.ok) return "";
  const body = await res.json();
  const guild = String(body.guild_id || "");
  if (!/^\d{5,22}$/.test(guild)) return "";
  mkdirSync(path.dirname(cache), { recursive: true });
  writeFileSync(cache, guild, "utf8");
  return guild;
}

function statePath(home) {
  return path.join(home, "rick-ntfy", "state.json");
}

function loadState(home) {
  try {
    return readJson(statePath(home));
  } catch {
    return emptyNtfyState();
  }
}

function saveState(home, state) {
  const file = statePath(home);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(state));
}

async function main() {
  const home = hermesHome();
  const fileEnv = loadEnvFile(path.join(home, ".env"));
  const env = { ...fileEnv, ...process.env };
  if (process.argv.includes("--test-push")) {
    const sent = await publishNtfy(buildTestPush(env.RICK_NTFY_TOKEN || ""), env);
    console.log(sent.ok ? "NTFY_TEST=SENT" : `NTFY_TEST=FAIL reason=${sent.reason}`);
    process.exit(sent.ok ? 0 : 1);
  }
  const snapshot = loadSnapshot(home, env);
  snapshot.guildId = await resolveGuild(home, env, snapshot);
  const planned = planNtfy(snapshot, loadState(home), new Date());
  let sent = 0;
  for (const notice of planned.sends) {
    const result = await publishNtfy(notice, env);
    if (!result.ok && result.reason === "NTFY_NOT_CONFIGURED") {
      console.log("NTFY_WATCH=SKIP_NOT_CONFIGURED");
      return;
    }
    console.log(`NTFY_${notice.kind.toUpperCase()}=${result.ok ? "SENT" : "FAIL"} key=${notice.key}`);
    if (result.ok) sent += 1;
  }
  saveState(home, planned.state);
  console.log(`NTFY_WATCH=PASS sent=${sent}`);
}

const isDirect = process.argv[1] && process.argv[1].endsWith("rick-ntfy-watch.mjs");
if (isDirect) {
  main().catch(() => {
    console.log("NTFY_WATCH=SKIP_ERROR");
    process.exit(0);
  });
}
