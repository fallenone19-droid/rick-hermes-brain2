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
  const text = String(value || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(text)) return "";
  const ms = Date.parse(text);
  if (!Number.isFinite(ms)) return "";
  return new Date(ms).toISOString();
}

export function readPollStatus(env = process.env, now = new Date()) {
  const home = hermesHome(env);
  const heartbeatPath = path.join(home, "rick-gates-ref-poll", "HEARTBEAT.json");
  const launchPath = path.join(home, "rick-gates-ref-poll-launch.cmd");
  const heartbeat = readJson(heartbeatPath) || {};
  const at = isoStamp(heartbeat.at);
  const atMs = at ? Date.parse(heartbeat.at) : NaN;
  let fresh =
    heartbeat.ok !== false &&
    Number.isFinite(atMs) &&
    now.getTime() - atMs >= 0 &&
    now.getTime() - atMs < POLL_FRESH_MS;
  const installed = existsSync(launchPath);
  let ok = heartbeat.ok === true;
  let label = "NOT_INSTALLED";
  if (fresh) label = at ? `FRESH ${at}` : "FRESH";
  else if (heartbeat.ok === false) label = at ? `FAIL ${at}` : "FAIL";
  else if (at) label = `STALE ${at}`;
  else if (installed) label = "NO_HEARTBEAT";
  const verdict = lastPollVerdict(env);
  const failedRun =
    verdict.result === "FAIL" &&
    Number.isFinite(verdict.mtimeMs) &&
    (!Number.isFinite(atMs) || verdict.mtimeMs >= atMs - 1000);
  if (failedRun) {
    fresh = false;
    ok = false;
    const failAt = isoStamp(new Date(verdict.mtimeMs).toISOString());
    label = failAt ? `FAIL ${failAt}` : "FAIL";
  }
  return {
    installed,
    fresh,
    at,
    ok,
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

function safeRealFile(home, rel) {
  if (!home || !existsSync(home)) return "";
  let homeReal = "";
  try {
    homeReal = realpathSync(home);
  } catch {
    return "";
  }
  const file = path.resolve(home, rel);
  if (!existsSync(file)) return "";
  let real = "";
  try {
    real = realpathSync(file);
  } catch {
    return "";
  }
  if (!insideHome(homeReal, real)) return "";
  return real;
}

function tailText(file) {
  const size = statSync(file).size;
  if (!Number.isFinite(size) || size < 0) return { text: "", startedMid: false };
  const readBytes = Math.min(size, TAIL_BYTES);
  const fd = openSync(file, "r");
  try {
    const buf = Buffer.alloc(readBytes);
    readSync(fd, buf, 0, readBytes, Math.max(0, size - readBytes));
    return { text: buf.toString("utf8"), startedMid: size > readBytes };
  } finally {
    closeSync(fd);
  }
}

function cleanLine(line) {
  const text = String(line || "")
    .replace(/^\uFEFF/, "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!text || SECRET_LINE.test(text)) return "";
  return text.slice(0, LINE_MAX);
}

function lastPollVerdict(env) {
  const real = safeRealFile(
    hermesHome(env),
    path.join("rick-gates-ref-poll-logs", "LATEST.log"),
  );
  if (!real) return { result: "", mtimeMs: NaN };
  let chunk = { text: "" };
  try {
    chunk = tailText(real);
  } catch {
    return { result: "", mtimeMs: NaN };
  }
  let result = "";
  for (const line of chunk.text.split(/\r?\n/)) {
    const match = String(line || "")
      .trim()
      .match(/^RICK_GATES_REF_POLL=(PASS|FAIL)$/);
    if (match) result = match[1];
  }
  let mtimeMs = NaN;
  try {
    mtimeMs = statSync(real).mtimeMs;
  } catch {
    mtimeMs = NaN;
  }
  return { result, mtimeMs };
}

export function readLogTail(env = process.env) {
  const home = hermesHome(env);
  const lines = [];
  const seenFiles = new Set();
  const seenLines = new Set();
  for (const row of LOG_FILES) {
    const real = safeRealFile(home, row.rel);
    if (!real || seenFiles.has(real)) continue;
    seenFiles.add(real);
    let chunk = { text: "", startedMid: false };
    try {
      chunk = tailText(real);
    } catch {
      continue;
    }
    let parts = chunk.text.split(/\r?\n/);
    if (chunk.startedMid) {
      if (parts.length <= 1) parts = [];
      else parts.shift();
    }
    const kept = [];
    for (const line of parts) {
      const clean = cleanLine(line);
      if (clean) kept.push(clean);
    }
    for (const textLine of kept.slice(-TAIL_LINES)) {
      const key = `${row.source}\0${textLine}`;
      if (seenLines.has(key)) continue;
      seenLines.add(key);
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
