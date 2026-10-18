/**
 * Inbox the Rick app polls. Replaces ntfy delivery.
 * Rows are plain title and body. No topic, token, or Open link is stored.
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

export const APP_ALERT_CAP = 40;

const SECRET = /bearer\s+\S+|sk-[A-Za-z0-9]{8,}|token=[^\s&]+|authorization\s*:/i;

export function emptyAppAlertInbox() {
  return { alerts: [] };
}

export function appAlertInboxPath(home, env = process.env) {
  if (env.RICK_APP_ALERTS_FILE) return env.RICK_APP_ALERTS_FILE;
  return path.join(home, "rick-app-alerts", "inbox.json");
}

function cleanText(value, max) {
  return String(value || "")
    .replace(/[^\S\n]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, max);
}

function screenFor(kind) {
  if (kind === "approval" || kind === "reminder") return "Approvals";
  if (kind === "stopped" || kind === "working" || kind === "gave-up" || kind === "morning") return "Home";
  if (kind === "stop") return "Stop";
  return "Alerts";
}

export function alertFromSend(send, at) {
  const kind = String(send?.kind || "alert").replace(/[^a-z-]/g, "").slice(0, 24) || "alert";
  const key = String(send?.key || "").replace(/[^A-Za-z0-9_.:-]/g, "").slice(0, 80);
  const title = cleanText(send?.title || "Rick", 160);
  const body = cleanText(send?.message || send?.body || "", 600);
  if (!key || !title) return null;
  if (SECRET.test(title) || SECRET.test(body) || SECRET.test(key)) return null;
  return {
    id: `${kind}:${key}`,
    kind,
    title,
    body,
    screen: screenFor(kind),
    at,
    revision: at,
  };
}

export function readAppAlertInbox(home, env = process.env) {
  try {
    const parsed = JSON.parse(readFileSync(appAlertInboxPath(home, env), "utf8").replace(/^\uFEFF/, ""));
    if (Array.isArray(parsed?.alerts)) return { alerts: parsed.alerts };
    if (parsed?.alerts && typeof parsed.alerts === "object") return { alerts: [parsed.alerts] };
    return emptyAppAlertInbox();
  } catch {
    return emptyAppAlertInbox();
  }
}

export function writeAppAlertInbox(home, inbox, env = process.env) {
  const file = appAlertInboxPath(home, env);
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify({ alerts: inbox.alerts || [] })}\n`, "utf8");
  renameSync(tmp, file);
}

export function applyAppAlerts(inbox, sends, now = new Date()) {
  const next = { alerts: [...(inbox?.alerts || [])] };
  const at = now.toISOString();
  for (const send of sends || []) {
    // A problem that cleared leaves no "recovered" row behind: its row just goes.
    if (send?.kind === "resolve") {
      const gone = String(send.id || "").replace(/[^A-Za-z0-9_.:-]/g, "");
      if (gone) next.alerts = next.alerts.filter((item) => !(item && item.id === gone));
      continue;
    }
    const row = alertFromSend(send, at);
    if (!row) continue;
    const index = next.alerts.findIndex((item) => item && item.id === row.id);
    if (index >= 0) next.alerts[index] = row;
    else next.alerts.push(row);
  }
  if (next.alerts.length > APP_ALERT_CAP) {
    next.alerts = next.alerts.slice(next.alerts.length - APP_ALERT_CAP);
  }
  return next;
}
