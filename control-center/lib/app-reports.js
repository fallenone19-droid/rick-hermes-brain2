/**
 * Phone app reports: crash reports and "Report a problem" notes sent by the Rick phone app, the phone's last
 * check-in, and the "send test notification" alert.
 *
 * Everything here is whitelisted and scrubbed. A report never keeps a token, a password or a long secret-looking
 * string. Crash reports are saved as small files, one line goes into the loop doctor log so the doctor log and the
 * Command Center Health page both show them.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { appAlertInboxPath } from "./app-alerts.js";

const REPORT_MAX_CHARS = 20000;
const KEEP_REPORTS = 40;
const KEEP_TEST_ALERTS = 3;
const KEEP_JOB_DONE_ALERTS = 10;

function hermesHome(env) {
  return env.HERMES_HOME || (env.LOCALAPPDATA ? path.join(env.LOCALAPPDATA, "hermes") : "");
}

export function appReportsDir(env = process.env) {
  if (env.RICK_APP_REPORTS_DIR) return path.resolve(env.RICK_APP_REPORTS_DIR);
  const home = hermesHome(env);
  return home ? path.join(home, "rick-app-reports") : "";
}

function doctorLogFile(env) {
  if (env.RICK_APP_REPORT_LOG_FILE) return path.resolve(env.RICK_APP_REPORT_LOG_FILE);
  const home = hermesHome(env);
  return home ? path.join(home, "rick-loop-doctor", "LOG.txt") : "";
}

/** Removes anything that looks like a secret. Pure. */
export function scrubReportText(value) {
  return String(value ?? "")
    .replace(/bearer\s+[A-Za-z0-9._~+/=-]{6,}/gi, "Bearer <hidden>")
    .replace(/authorization\s*[:=]\s*\S+/gi, "authorization <hidden>")
    .replace(/(token|password|passwd|secret|api[_-]?key)\s*[:=]\s*\S+/gi, "$1 <hidden>")
    .replace(/sk-[A-Za-z0-9_-]{8,}/g, "<hidden>")
    .replace(/\b[A-Fa-f0-9]{32,}\b/g, "<hidden>")
    .replace(/\b[A-Za-z0-9+/_-]{40,}={0,2}/g, "<hidden>")
    .replace(/[^\S\n]+/g, " ");
}

function clip(value, max) {
  return scrubReportText(value).trim().slice(0, max);
}

function parseIncoming(raw) {
  if (raw && typeof raw === "object") return raw;
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") return parsed;
    } catch {
      /* a plain text report */
    }
    return { error: { message: raw } };
  }
  return {};
}

/** Pure: the whitelisted shape that is stored. */
export function shapeAppReport(raw, now = new Date()) {
  const r = parseIncoming(raw);
  const err = r.error && typeof r.error === "object" ? r.error : { message: r.error };
  const kind = String(r.kind || "crash").toLowerCase() === "problem" ? "problem" : "crash";
  const type = clip(err.type || err.class || "", 120);
  const message = clip(err.message || "", 400);
  const screen = clip(r.screen || "unknown", 40);
  const action = clip(r.action || "", 120);
  const note = clip(r.note || "", 600);
  const reason = [type, message].filter(Boolean).join(": ") || note || "no reason recorded";
  const stack = String(r.stack || "")
    .split("\n")
    .slice(0, 40)
    .map((line) => clip(line, 220))
    .join("\n");
  const recent = Array.isArray(r.recent) ? r.recent.slice(0, 20).map((line) => clip(line, 220)) : [];
  const health = r.health && typeof r.health === "object"
    ? Object.fromEntries(Object.entries(r.health).slice(0, 16).map(([k, v]) => [clip(k, 40), clip(v, 120)]))
    : {};
  return {
    kind,
    reason: reason.slice(0, 400),
    summary: `${kind === "crash" ? "Phone app crashed" : "Phone app problem"}: ${reason}`.slice(0, 300),
    screen,
    action,
    note,
    thread: clip(r.thread || "", 60),
    appVersion: clip(r.appVersion || "", 20),
    android: clip(r.android || "", 40),
    device: clip(r.device || "", 80),
    crashedAt: typeof r.time === "string" && /^\d{4}-\d{2}-\d{2}T/.test(r.time) ? r.time.slice(0, 30) : null,
    receivedAt: now.toISOString(),
    stack,
    recent,
    health,
  };
}

function atomicWrite(file, text) {
  const tmp = `${file}.${randomBytes(4).toString("hex")}.tmp`;
  writeFileSync(tmp, text, "utf8");
  renameSync(tmp, file);
}

export function saveAppReport(rawReport, env = process.env, now = new Date()) {
  const dir = appReportsDir(env);
  if (!dir) return { ok: false, reason: "no home folder" };
  const text = typeof rawReport === "string" ? rawReport.slice(0, REPORT_MAX_CHARS) : rawReport;
  const shaped = shapeAppReport(text, now);
  const id = `${now.toISOString().replace(/[-:.]/g, "").slice(0, 15)}-${shaped.kind}-${randomBytes(2).toString("hex")}`;
  mkdirSync(dir, { recursive: true });
  atomicWrite(path.join(dir, `${id}.json`), `${JSON.stringify({ id, ...shaped }, null, 2)}\n`);
  const names = readdirSync(dir).filter((n) => n.endsWith(".json") && n !== "phone-seen.json").sort();
  for (const old of names.slice(0, Math.max(0, names.length - KEEP_REPORTS))) {
    try {
      renameSync(path.join(dir, old), path.join(dir, `${old}.old`));
    } catch {
      /* best effort */
    }
  }
  const log = doctorLogFile(env);
  if (log && existsSync(path.dirname(log))) {
    try {
      appendFileSync(log, `${now.toISOString()} ${shaped.summary} (screen ${shaped.screen}, app ${shaped.appVersion || "?"}, report ${id})\n`, "utf8");
    } catch {
      /* the report file is the record */
    }
  }
  return { ok: true, id, summary: shaped.summary };
}

export function listAppReports(env = process.env, limit = 10) {
  const dir = appReportsDir(env);
  if (!dir || !existsSync(dir)) return [];
  const out = [];
  for (const name of readdirSync(dir).filter((n) => n.endsWith(".json") && n !== "phone-seen.json").sort().reverse()) {
    if (out.length >= limit) break;
    try {
      out.push(JSON.parse(readFileSync(path.join(dir, name), "utf8")));
    } catch {
      /* skip unreadable */
    }
  }
  return out;
}

/** The phone calls this on every alert check. It is the heartbeat shown on the Health page. */
export function recordPhoneSeen(info = {}, env = process.env, now = new Date()) {
  const dir = appReportsDir(env);
  if (!dir) return;
  try {
    mkdirSync(dir, { recursive: true });
    const file = path.join(dir, "phone-seen.json");
    let prev = {};
    try {
      prev = JSON.parse(readFileSync(file, "utf8"));
    } catch {
      /* first check-in */
    }
    const next = {
      lastSeenAt: now.toISOString(),
      appVersion: clip(info.appVersion || prev.appVersion || "", 20),
      via: clip(info.via || "", 20),
      notifications: info.notifications === "off" ? "off" : info.notifications === "on" ? "on" : prev.notifications || "unknown",
      lastTestAt: prev.lastTestAt || null,
    };
    atomicWrite(file, `${JSON.stringify(next)}\n`);
  } catch {
    /* a heartbeat must never break the alerts call */
  }
}

export function readPhoneStatus(env = process.env, now = new Date()) {
  const dir = appReportsDir(env);
  let seen = null;
  try {
    seen = JSON.parse(readFileSync(path.join(dir, "phone-seen.json"), "utf8"));
  } catch {
    /* never seen */
  }
  const minutes = seen?.lastSeenAt ? Math.max(0, Math.round((now.getTime() - Date.parse(seen.lastSeenAt)) / 60000)) : null;
  return {
    lastSeenAt: seen?.lastSeenAt || null,
    minutesAgo: minutes,
    appVersion: seen?.appVersion || null,
    notifications: seen?.notifications || "unknown",
    label: minutes == null ? "The phone has not checked in yet." : minutes <= 5 ? `The phone checked in ${minutes} min ago.` : `The phone last checked in ${minutes} min ago. If the app is closed, alerts may be late.`,
    recent: listAppReports(env, 5).map((r) => ({ id: r.id, kind: r.kind, summary: r.summary, screen: r.screen, receivedAt: r.receivedAt, appVersion: r.appVersion })),
  };
}

/**
 * "Send test notification": adds a test alert to the same inbox the phone polls, so the whole path
 * (PC -> private network -> phone watcher -> notification) is exercised. Keeps the last few only.
 */
export function queueTestAlert(env = process.env, now = new Date()) {
  const file = appAlertInboxPath(env);
  if (!file) return { ok: false, reason: "no home folder" };
  mkdirSync(path.dirname(file), { recursive: true });
  let alerts = [];
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8").replace(/^﻿/, ""));
    alerts = Array.isArray(parsed?.alerts) ? parsed.alerts : [];
  } catch {
    alerts = [];
  }
  const stamp = now.toISOString();
  const id = `test:${stamp.replace(/[-:.]/g, "").slice(0, 15)}`;
  const tests = alerts.filter((a) => String(a?.id || "").startsWith("test:"));
  const others = alerts.filter((a) => !String(a?.id || "").startsWith("test:"));
  const kept = [...tests.slice(-(KEEP_TEST_ALERTS - 1)), {
    id,
    kind: "test",
    title: "Rick test notification",
    body: "If you can read this on your lock screen, Rick can reach your phone.",
    screen: "Alerts",
    at: stamp,
    revision: id,
  }];
  atomicWrite(file, `${JSON.stringify({ alerts: [...others, ...kept] }, null, 2)}\n`);
  const dir = appReportsDir(env);
  if (dir) {
    try {
      const seenFile = path.join(dir, "phone-seen.json");
      const prev = existsSync(seenFile) ? JSON.parse(readFileSync(seenFile, "utf8")) : {};
      mkdirSync(dir, { recursive: true });
      atomicWrite(seenFile, `${JSON.stringify({ ...prev, lastTestAt: stamp })}\n`);
    } catch {
      /* the alert itself is queued */
    }
  }
  return { ok: true, id };
}

/**
 * A finished build was delivered: add a row to the same inbox the phone polls, so the Command Center app
 * can buzz Michael ("Rick finished a job"). Merged in like every other alert (the doctor's rows are kept),
 * and the push policy (phone-push.js: the "job-done" class) decides the buzz. Keeps only the last few.
 */
export function queueJobDoneAlert(info = {}, env = process.env, now = new Date()) {
  const file = appAlertInboxPath(env);
  if (!file) return { ok: false, reason: "no home folder" };
  mkdirSync(path.dirname(file), { recursive: true });
  let alerts = [];
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
    alerts = Array.isArray(parsed?.alerts) ? parsed.alerts : [];
  } catch {
    alerts = [];
  }
  const stamp = now.toISOString();
  const deliveryId = String(info.id || stamp.replace(/[-:.]/g, "").slice(0, 15)).replace(/[^A-Za-z0-9_.:-]/g, "").slice(0, 100) || "job";
  const id = `job-done:${deliveryId}`;
  const jobTitle = String(info.title || "a job").replace(/\s+/g, " ").trim().slice(0, 100) || "a job";
  const version = info.version ? ` (${String(info.version).replace(/\s+/g, " ").trim().slice(0, 24)})` : "";
  const dones = alerts.filter((a) => String(a?.id || "").startsWith("job-done:") && String(a?.id || "") !== id);
  const others = alerts.filter((a) => !String(a?.id || "").startsWith("job-done:"));
  const kept = [...dones.slice(-(KEEP_JOB_DONE_ALERTS - 1)), {
    id,
    kind: "job-done",
    title: "Rick finished a job",
    body: `${jobTitle}${version} is built and delivered. Open Chat to see it and try it.`,
    screen: "Chat",
    at: stamp,
    revision: id,
  }];
  atomicWrite(file, `${JSON.stringify({ alerts: [...others, ...kept] }, null, 2)}\n`);
  return { ok: true, id };
}
