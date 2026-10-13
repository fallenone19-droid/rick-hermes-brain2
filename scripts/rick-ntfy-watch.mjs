/**
 * One pass: record approvals, reminders, and urgent alerts in the Rick app inbox.
 * Does not call ntfy. Prints status lines only. Never prints a topic or token.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { planNtfy, emptyNtfyState, resolveWorkerJobsDir } from "./ntfy-push.mjs";
import { applyAppAlerts, readAppAlertInbox, writeAppAlertInbox } from "./rick-app-alerts.mjs";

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
  const jobs = rows(resolveWorkerJobsDir(env));
  let cc = {};
  try {
    cc = readJson(path.join(home, "control-center-keepalive", "STATUS.json"));
  } catch {
    cc = {};
  }
  const activity = [];
  for (const gate of gates) activity.push(gate.created_at, gate.approved_at, gate.consumed_at);
  for (const job of jobs) activity.push(job.started_at, job.updated_at, job.finished_at);
  // Night shift (switched off by default): quiet until the report hour, then one report.
  let nightShift = {};
  try {
    nightShift = readJson(path.join(home, "RICK_NIGHT_SHIFT.json"));
  } catch {
    nightShift = {};
  }
  const nsOn = nightShift && nightShift.enabled === true;
  const hourOr = (v, d) => (Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) <= 23 ? Number(v) : d);
  return {
    nightShift: nsOn,
    quietEndHour: nsOn ? hourOr(nightShift.report_hour, 8) : 7,
    quietStartHour: nsOn ? hourOr(nightShift.quiet_start_hour, 22) : 22,
    identityState: identity.activationState || "",
    identityUpdatedAt: identity.updatedAt || identity.verifiedAt || "",
    gates,
    jobs,
    lastActivityAt: latestIso(activity),
    ccListening: Boolean(cc.listening),
    ccUpdatedAt: cc.updatedAt || "",
    guildId: "",
    phoneOrigin: "",
    publishToken: "",
    inApp: true,
    timeZone: nsOn && typeof nightShift.timezone === "string" && nightShift.timezone ? nightShift.timezone : "America/New_York",
  };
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

function queueTestAlert(home) {
  const inbox = applyAppAlerts(readAppAlertInbox(home), [
    {
      kind: "alert",
      key: "test",
      title: "Rick test",
      message: "Rick test: phone alerts are working. No approval is attached.",
    },
  ]);
  writeAppAlertInbox(home, inbox);
}

async function main() {
  const home = hermesHome();
  const fileEnv = loadEnvFile(path.join(home, ".env"));
  const env = { ...fileEnv, ...process.env };
  if (process.argv.includes("--test-push")) {
    queueTestAlert(home);
    console.log("APP_ALERT_TEST=QUEUED");
    console.log("NTFY_PUBLISH=SKIPPED");
    return;
  }
  const snapshot = loadSnapshot(home, env);
  const now = new Date();
  const planned = planNtfy(snapshot, loadState(home), now);
  const inbox = applyAppAlerts(readAppAlertInbox(home), planned.sends, now);
  writeAppAlertInbox(home, inbox);
  saveState(home, planned.state);
  console.log(`APP_ALERT_WATCH=PASS wrote=${planned.sends.length}`);
  console.log("NTFY_PUBLISH=SKIPPED");
}

const isDirect = process.argv[1] && process.argv[1].endsWith("rick-ntfy-watch.mjs");
if (isDirect) {
  main().catch(() => {
    console.log("NTFY_WATCH=SKIP_ERROR");
    process.exit(0);
  });
}
