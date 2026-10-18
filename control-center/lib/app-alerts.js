/**
 * Reads the in-app alert inbox the phone polls.
 * Drops anything that looks like a token. Does not call ntfy.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

const SCREENS = new Set(["Home", "Approvals", "Stop", "Chat", "Alerts"]);
const SECRET = /bearer\s+\S+|sk-[A-Za-z0-9]{8,}|token=[^\s&]+|authorization\s*:/i;

export function appAlertInboxPath(env = process.env) {
  if (env.RICK_APP_ALERTS_FILE) return path.resolve(env.RICK_APP_ALERTS_FILE);
  const home = env.HERMES_HOME || (env.LOCALAPPDATA ? path.join(env.LOCALAPPDATA, "hermes") : "");
  if (!home) return "";
  return path.join(home, "rick-app-alerts", "inbox.json");
}

function cleanText(value, max) {
  return String(value || "")
    .replace(/[^\S\n]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, max);
}

export function shapeAppAlert(row) {
  const id = String(row?.id || "").replace(/[^A-Za-z0-9_.:-]/g, "").slice(0, 120);
  const kind = String(row?.kind || "alert").replace(/[^a-z-]/g, "").slice(0, 24) || "alert";
  const title = cleanText(row?.title || "Rick", 160);
  const body = cleanText(row?.body || row?.message || "", 600);
  // A row id keeps its gate id (it is the key); the words never do.
  if (!id || !title || SECRET.test(id) || SECRET.test(title) || SECRET.test(body)) return null;
  const requested = String(row?.screen || "");
  let screen = "Alerts";
  if (SCREENS.has(requested)) screen = requested;
  else if (kind === "approval" || kind === "reminder") screen = "Approvals";
  else if (kind === "stop") screen = "Stop";
  else if (kind === "stopped" || kind === "working" || kind === "gave-up" || kind === "morning") screen = "Home";
  const at = typeof row?.at === "string" && /^\d{4}-\d{2}-\d{2}T/.test(row.at) ? row.at : null;
  const revision = cleanText(row?.revision || at || id, 80);
  return { id, kind, title, body, screen, at, revision };
}

export function readAppAlertRows(env = process.env) {
  const file = appAlertInboxPath(env);
  if (!file || !existsSync(file)) return [];
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
    if (Array.isArray(parsed?.alerts)) return parsed.alerts;
    if (parsed?.alerts && typeof parsed.alerts === "object") return [parsed.alerts];
    return [];
  } catch {
    return [];
  }
}

export function gateIdInAlert(id) {
  const match = String(id || "").match(/dhg_[a-f0-9]+/);
  return match ? match[0] : "";
}

export function pushStatePath(env = process.env) {
  const file = appAlertInboxPath(env);
  return file ? path.join(path.dirname(file), "push-state.json") : "";
}

/** The saved push decisions, or null when there are none yet (the first run treats every old row as history). */
export function readPushState(env = process.env) {
  try {
    const file = pushStatePath(env);
    if (!file || !existsSync(file)) return null;
    const parsed = JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

export function writePushState(state, env = process.env) {
  const file = pushStatePath(env);
  if (!file) return;
  try {
    mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, `${JSON.stringify(state)}\n`, "utf8");
    renameSync(tmp, file);
  } catch {
    /* a failed save only means the next check decides again */
  }
}
