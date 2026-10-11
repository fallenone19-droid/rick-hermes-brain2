/**
 * Health page poll status, log tail, and loop-doctor status.
 * Allowlisted files only. Secret lines are dropped.
 */
import {
  closeSync,
  existsSync,
  openSync,
  readFileSync,
  readSync,
  realpathSync,
  statSync,
} from "node:fs";
import path from "node:path";

const SECRET_LINE = /API_KEY|TOKEN|SECRET|PASSWORD|sk-|Bearer /i;
const TAIL_BYTES = 64 * 1024;
const TAIL_LINES = 8;
const LINE_MAX = 180;

export const POLL_FRESH_MS = 3 * 60 * 1000;

export function hermesHome(env = process.env) {
  if (env.HERMES_HOME && String(env.HERMES_HOME).trim()) {
    return path.resolve(String(env.HERMES_HOME).trim());
  }
  if (env.LOCALAPPDATA && String(env.LOCALAPPDATA).trim()) {
    return path.resolve(path.join(String(env.LOCALAPPDATA).trim(), "hermes"));
  }
  return "/mnt/c/Users/falle/AppData/Local/hermes";
}

function readJson(file) {
  try {
    if (!existsSync(file)) return null;
    return JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  } catch {
    return null;
  }
}

function isoStamp(value) {
  const text = String(value || "");
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(text)) return "";
  return text.slice(0, 24);
}

export function readPollStatus(env = process.env, now = new Date()) {
  const home = hermesHome(env);
  const heartbeatPath = path.join(home, "rick-gates-ref-poll", "HEARTBEAT.json");
  const launchPath = path.join(home, "rick-gates-ref-poll-launch.cmd");
  const heartbeat = readJson(heartbeatPath) || {};
  const at = isoStamp(heartbeat.at);
  const atMs = at ? Date.parse(heartbeat.at) : NaN;
  const fresh =
    heartbeat.ok !== false &&
    Number.isFinite(atMs) &&
    now.getTime() - atMs >= 0 &&
    now.getTime() - atMs < POLL_FRESH_MS;
  const installed = existsSync(launchPath);
  let label = "NOT_INSTALLED";
  if (fresh) label = at ? `FRESH ${at}` : "FRESH";
  else if (at) label = `STALE ${at}`;
  else if (installed) label = "NO_HEARTBEAT";
  return {
    installed,
    fresh,
    at,
    ok: heartbeat.ok === true,
    label,
    path: heartbeatPath,
  };
}

const LOG_FILES = Object.freeze([
  { source: "poll", rel: path.join("rick-gates-ref-poll-logs", "LATEST.log") },
  { source: "loop-doctor", rel: path.join("rick-loop-doctor", "LOG.txt") },
  { source: "loop-doctor", rel: path.join("rick-loop-doctor", "LATEST.log") },
  { source: "keepalive", rel: path.join("control-center-keepalive-logs", "LATEST.log") },
]);

function insideHome(homeReal, fileReal) {
  return fileReal === homeReal || fileReal.startsWith(homeReal + path.sep);
}

function tailText(file) {
  const size = statSync(file).size;
  if (!Number.isFinite(size) || size < 0) return "";
  const readBytes = Math.min(size, TAIL_BYTES);
  const fd = openSync(file, "r");
  try {
    const buf = Buffer.alloc(readBytes);
    readSync(fd, buf, 0, readBytes, Math.max(0, size - readBytes));
    return buf.toString("utf8");
  } finally {
    closeSync(fd);
  }
}

function cleanLine(line) {
  const text = String(line || "").replace(/\s+/g, " ").trim();
  if (!text || SECRET_LINE.test(text)) return "";
  return text.slice(0, LINE_MAX);
}

export function readLogTail(env = process.env) {
  const home = hermesHome(env);
  const lines = [];
  if (!existsSync(home)) return { lines };
  let homeReal = "";
  try {
    homeReal = realpathSync(home);
  } catch {
    return { lines };
  }
  const seen = new Set();
  for (const row of LOG_FILES) {
    const file = path.resolve(home, row.rel);
    if (!existsSync(file)) continue;
    let real = "";
    try {
      real = realpathSync(file);
    } catch {
      continue;
    }
    if (!insideHome(homeReal, real) || seen.has(real)) continue;
    seen.add(real);
    let text = "";
    try {
      text = tailText(real);
    } catch {
      continue;
    }
    const kept = [];
    for (const line of text.split(/\r?\n/)) {
      const clean = cleanLine(line);
      if (clean) kept.push(clean);
    }
    for (const textLine of kept.slice(-TAIL_LINES)) {
      lines.push({ source: row.source, text: textLine });
    }
  }
  return { lines };
}

export function readLoopDoctorStatus(env = process.env) {
  const home = hermesHome(env);
  const statePath = path.join(home, "rick-loop-doctor", "state.json");
  const launchPath = path.join(home, "rick-loop-doctor-launch.cmd");
  const state = readJson(statePath) || {};
  const lastProgressAt = isoStamp(state.lastProgressAt);
  const idleAlertOpen = state.idleAlertOpen === true;
  const installed = existsSync(launchPath) || existsSync(statePath);
  const tail = readLogTail(env).lines.filter((line) => line.source === "loop-doctor");
  const lastLine = tail.length ? tail[tail.length - 1].text : "";
  let label = "NOT_RUN";
  if (idleAlertOpen) label = "IDLE_ALERT";
  else if (lastProgressAt) label = `LAST ${lastProgressAt}`;
  else if (installed) label = "INSTALLED";
  return {
    installed,
    lastProgressAt,
    idleAlertOpen,
    lastLine,
    label,
    path: statePath,
  };
}
