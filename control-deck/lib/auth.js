/**
 * Browser session + Bearer analytics token + legacy X-Api-Key.
 */
import { getDb, insertSecurityEvent, settingGet } from "./db.js";
import {
  verifyPassword,
  timingSafeEqualStr,
  signSession,
  verifySession,
  csrfToken,
} from "./security.js";
import { parseCookies, setCookie, clientIp } from "./http.js";

const SESSION_COOKIE = "cd_session";
const MAX_FAILURES = 8;
const LOCK_MS = 15 * 60 * 1000;

export function setupState() {
  const hash = settingGet("dashboard_password_hash");
  const secret = settingGet("session_secret") || process.env.SESSION_SECRET;
  const token =
    settingGet("analytics_bearer_token") ||
    process.env.CONTROL_DECK_ANALYTICS_TOKEN;
  if (!hash || !secret || !token) return "UNCONFIGURED";
  return settingGet("setup_state", "READY");
}

export function isConfigured() {
  return setupState() !== "UNCONFIGURED";
}

export function sessionSecret() {
  return settingGet("session_secret") || process.env.SESSION_SECRET || "";
}

export function analyticsToken() {
  return (
    settingGet("analytics_bearer_token") ||
    process.env.CONTROL_DECK_ANALYTICS_TOKEN ||
    ""
  );
}

/** Legacy alias */
export function rickApiKey() {
  return (
    settingGet("rick_api_key") ||
    process.env.RICK_API_KEY ||
    analyticsToken()
  );
}

export function getSession(req) {
  const cookies = parseCookies(req);
  return verifySession(cookies[SESSION_COOKIE], sessionSecret());
}

export function isBrowserAuthed(req) {
  const s = getSession(req);
  return Boolean(s && s.sub === "owner");
}

export function issueSession(res, req) {
  const sid = `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  const exp = Date.now() + 12 * 60 * 60 * 1000;
  const token = signSession({ sub: "owner", sid, exp }, sessionSecret());
  const https =
    req.headers["x-forwarded-proto"] === "https" ||
    process.env.FORCE_HTTPS === "1";
  setCookie(res, SESSION_COOKIE, token, {
    httpOnly: true,
    secure: https,
    sameSite: "Lax",
    maxAge: 12 * 60 * 60,
  });
  return { sid, csrf: csrfToken(sid, sessionSecret()) };
}

export function clearSession(res) {
  setCookie(res, SESSION_COOKIE, "", { maxAge: 0 });
}

export function getCsrf(req) {
  const s = getSession(req);
  if (!s?.sid) return "";
  return csrfToken(s.sid, sessionSecret());
}

export function requireCsrf(req, body) {
  const expected = getCsrf(req);
  const got = body?.csrf || req.headers["x-csrf-token"];
  if (!expected || !timingSafeEqualStr(String(got || ""), expected)) {
    insertSecurityEvent("CSRF_REJECTED", clientIp(req));
    return false;
  }
  return true;
}

export function checkLoginAllowed(ip) {
  const row = getDb()
    .prepare("SELECT failures, locked_until FROM login_attempts WHERE ip = ?")
    .get(ip);
  if (!row) return { ok: true };
  if (row.locked_until && Date.now() < Date.parse(row.locked_until)) {
    return { ok: false, reason: "LOCKED" };
  }
  return { ok: true };
}

export function recordLoginFailure(ip) {
  const d = getDb();
  const row = d
    .prepare("SELECT failures FROM login_attempts WHERE ip = ?")
    .get(ip);
  const failures = (row?.failures || 0) + 1;
  const locked =
    failures >= MAX_FAILURES
      ? new Date(Date.now() + LOCK_MS).toISOString()
      : null;
  d.prepare(
    `INSERT INTO login_attempts (ip, failures, locked_until) VALUES (?, ?, ?)
     ON CONFLICT(ip) DO UPDATE SET failures = excluded.failures, locked_until = excluded.locked_until`,
  ).run(ip, failures, locked);
  if (locked) insertSecurityEvent("LOGIN_LOCKED", ip);
  else insertSecurityEvent("LOGIN_FAILED", ip);
}

export function clearLoginFailures(ip) {
  getDb().prepare("DELETE FROM login_attempts WHERE ip = ?").run(ip);
}

export function tryLogin(password, ip) {
  const gate = checkLoginAllowed(ip);
  if (!gate.ok) return { ok: false, reason: gate.reason };
  const hash = settingGet("dashboard_password_hash");
  if (!verifyPassword(password, hash)) {
    recordLoginFailure(ip);
    return { ok: false, reason: "INVALID" };
  }
  clearLoginFailures(ip);
  return { ok: true };
}

/** Bearer token for /api/analytics/* */
export function isAnalyticsBearerAuthed(req) {
  const hdr = req.headers.authorization || "";
  const m = /^Bearer\s+(.+)$/i.exec(hdr);
  const token = m?.[1]?.trim() || "";
  const expect = analyticsToken();
  if (!expect || !token) {
    insertSecurityEvent("TOKEN_AUTH_FAILED", "missing");
    return false;
  }
  const ok = timingSafeEqualStr(token, expect);
  if (!ok) insertSecurityEvent("TOKEN_AUTH_FAILED", "mismatch");
  return ok;
}

/** Legacy X-Api-Key for /api/ledger/* */
export function isRickApiKeyAuthed(req) {
  const key = req.headers["x-api-key"];
  const expect = rickApiKey();
  if (!expect || typeof key !== "string") {
    insertSecurityEvent("TOKEN_AUTH_FAILED", "x-api-key missing");
    return false;
  }
  const ok = timingSafeEqualStr(key, expect);
  if (!ok) insertSecurityEvent("TOKEN_AUTH_FAILED", "x-api-key mismatch");
  return ok;
}

export function licenseStatus() {
  if (process.env.LICENSE_BYPASS === "true" || settingGet("license_bypass") === "1") {
    return { status: "OWNER", label: "Owner bypass" };
  }
  const row = getDb().prepare("SELECT * FROM licenses WHERE id = 1").get();
  if (!row) return { status: "NOT_CONFIGURED", label: "Not configured" };
  if (row.status === "LICENSED") return { status: "LICENSED", label: "Licensed" };
  if (row.status === "TRIAL") {
    const started = Date.parse(row.trial_started_at || "") || Date.now();
    const days = (Date.now() - started) / 86400000;
    if (days > 30) return { status: "EXPIRED", label: "Trial expired" };
    return { status: "TRIAL", label: `Trial (${Math.ceil(30 - days)}d left)` };
  }
  return { status: row.status || "NOT_CONFIGURED", label: row.status };
}

export function ensureTrialLicense() {
  const row = getDb().prepare("SELECT id FROM licenses WHERE id = 1").get();
  if (row) return;
  getDb()
    .prepare(
      `INSERT INTO licenses (id, status, trial_started_at, updated_at) VALUES (1, 'TRIAL', ?, ?)`,
    )
    .run(new Date().toISOString(), new Date().toISOString());
}
