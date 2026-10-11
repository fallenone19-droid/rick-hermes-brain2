import { getDbInternal, settingGet, settingSet, getSchemaVersion, assertWritableBindingPair, useTenantBindingWrites } from "./db.js";
import {
  verifyPassword,
  timingSafeEqualStr,
  signSession,
  verifySession,
  csrfToken,
  randomSecret,
  hashPassword,
} from "./security.js";
import { parseCookies, setCookie, clientIp, wantsHttps } from "./http.js";
import { writeAudit } from "./audit.js";
import {
  resolveCcWriteBinding,
  defaultLegacyCcBinding,
} from "./c2b-binding.js";

const SESSION_COOKIE = "cc_session";
const MAX_FAILURES = 8;
const LOCK_MS = 15 * 60 * 1000;
/** The phone app keeps a device session for 14 days, then asks again. */
export const APP_SESSION_MS = 14 * 24 * 60 * 60 * 1000;

/**
 * Identity Boundary Stage 1 — server-side OWNER principal id.
 * Opaque namespaced id — NEVER use display labels ("michael"/"owner") as security ids.
 * Bound only after successful password authentication on the server.
 */
export const CANONICAL_OWNER_PRINCIPAL_ID =
  "prin:rick/owner/canonical-owner-cc-stage1";

/** Reject client-supplied role/sub/principalId/actor escalation attempts. */
export function rejectClientRoleEscalation(body) {
  const fields = [body?.role, body?.sub, body?.principalId, body?.actor, body?.principal_type]
    .filter((v) => v != null && String(v).length > 0)
    .map((v) => String(v));
  for (const f of fields) {
    if (/owner|admin|michael|prin:rick\/owner/i.test(f)) {
      return { ok: false, reason: "client_role_escalation_rejected" };
    }
  }
  return { ok: true, reason: "ok" };
}

/**
 * TI-C2A — reject client tenant/context/tenancyMode forge attempts.
 * Sealed context is constructed only after authentication via trusted binder (TS path).
 * Cookie claims never become sealed context merely because they are signed.
 */
export function rejectClientTenantForge(body) {
  if (!body || typeof body !== "object") return { ok: true, reason: "ok" };
  const keys = [
    "tenantId",
    "tenant_id",
    "contextId",
    "context_id",
    "tenancyMode",
    "tenancy_mode",
    "parentContextId",
    "authorityContext",
    "__brand",
  ];
  for (const key of keys) {
    if (
      Object.prototype.hasOwnProperty.call(body, key) &&
      body[key] != null &&
      String(body[key]).length > 0
    ) {
      return { ok: false, reason: `client_tenant_forge_rejected:${key}` };
    }
  }
  return { ok: true, reason: "ok" };
}

/**
 * Ephemeral ingress metadata after auth — NOT a sealed C1 context.
 * Sealed bind happens in TS C2A binder (bindAuthenticatedIngress) when entering
 * in-memory orchestration. Durable session rows remain LEGACY_UNBOUND (C2B/TI-D).
 */
export function buildAuthenticatedIngressIdentity(req) {
  const s = getSession(req);
  if (!s || s.sub !== "owner") return null;
  return {
    authenticated: true,
    principalId: s.principalId || CANONICAL_OWNER_PRINCIPAL_ID,
    userId: "rick-owner",
    sessionId: s.sid,
    sealedContext: false,
    notes: "UNTRUSTED_UNTIL_C2A_BINDER",
  };
}

export function setupState() {
  const hash = settingGet("dashboard_password_hash");
  const secret = settingGet("session_secret") || process.env.SESSION_SECRET;
  if (!hash || !secret) return "UNCONFIGURED";
  return settingGet("setup_state", "READY");
}

export function isConfigured() {
  return setupState() !== "UNCONFIGURED";
}

export function sessionSecret() {
  return settingGet("session_secret") || process.env.SESSION_SECRET || "";
}

export function getSession(req) {
  const cookies = parseCookies(req);
  const payload = verifySession(cookies[SESSION_COOKIE], sessionSecret());
  if (!payload) return null;
  const row = getDbInternal()
    .prepare("SELECT sid, revoked_at FROM sessions WHERE sid = ?")
    .get(payload.sid);
  if (!row || row.revoked_at) return null;
  getDbInternal()
    .prepare("UPDATE sessions SET last_seen_at = ? WHERE sid = ?")
    .run(new Date().toISOString(), payload.sid);
  return payload;
}

export function isBrowserAuthed(req) {
  const s = getSession(req);
  return Boolean(s && s.sub === "owner");
}

export function getCsrf(req) {
  const s = getSession(req);
  if (!s) return "";
  return csrfToken(s.sid, sessionSecret());
}

export function assertCsrf(req, body) {
  const s = getSession(req);
  if (!s) return false;
  const expect = csrfToken(s.sid, sessionSecret());
  return timingSafeEqualStr(String(body?.csrf || ""), expect);
}

export function issueSession(res, req, opts = {}) {
  const sid = `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  const exp = Date.now() + 12 * 60 * 60 * 1000;
  // Server-side principal binding only — client cannot choose OWNER principalId.
  const token = signSession(
    {
      sub: "owner",
      sid,
      exp,
      principalId: CANONICAL_OWNER_PRINCIPAL_ID,
      principalType: "OWNER",
    },
    sessionSecret(),
  );
  const now = new Date().toISOString();
  const pair =
    useTenantBindingWrites()
      ? resolveCcWriteBinding({
          surface: "sessions",
          context: opts.tenantContext,
          allowLegacyUnbound:
            opts.allowLegacyUnbound === true ||
            (opts.tenantContext == null && opts.allowLegacyUnbound !== false),
          failClosedIfMissing:
            opts.tenantContext == null && opts.allowLegacyUnbound === false,
        })
      : defaultLegacyCcBinding("sessions");
  if (useTenantBindingWrites()) {
    assertWritableBindingPair(pair.tenant_id, pair.tenant_binding_status);
    getDbInternal()
      .prepare(
        `INSERT INTO sessions (sid, user_agent, ip, created_at, last_seen_at, tenant_id, tenant_binding_status)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        sid,
        String(req.headers["user-agent"] || "").slice(0, 240),
        clientIp(req),
        now,
        now,
        pair.tenant_id,
        pair.tenant_binding_status,
      );
  } else {
    getDbInternal()
      .prepare(
        `INSERT INTO sessions (sid, user_agent, ip, created_at, last_seen_at)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(
        sid,
        String(req.headers["user-agent"] || "").slice(0, 240),
        clientIp(req),
        now,
        now,
      );
  }
  setCookie(res, SESSION_COOKIE, token, {
    httpOnly: true,
    secure: wantsHttps(req),
    sameSite: "Lax",
    maxAge: 12 * 60 * 60,
  });
  return {
    sid,
    csrf: csrfToken(sid, sessionSecret()),
    principalId: CANONICAL_OWNER_PRINCIPAL_ID,
    principalType: "OWNER",
    tenant_id: pair.tenant_id,
    tenant_binding_status: pair.tenant_binding_status,
  };
}

function insertOwnerSession(req, sid, opts) {
  const now = new Date().toISOString();
  const pair =
    useTenantBindingWrites()
      ? resolveCcWriteBinding({
          surface: "sessions",
          context: opts.tenantContext,
          allowLegacyUnbound:
            opts.allowLegacyUnbound === true ||
            (opts.tenantContext == null && opts.allowLegacyUnbound !== false),
          failClosedIfMissing:
            opts.tenantContext == null && opts.allowLegacyUnbound === false,
        })
      : defaultLegacyCcBinding("sessions");
  if (useTenantBindingWrites()) {
    assertWritableBindingPair(pair.tenant_id, pair.tenant_binding_status);
    getDbInternal()
      .prepare(
        `INSERT INTO sessions (sid, user_agent, ip, created_at, last_seen_at, tenant_id, tenant_binding_status)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        sid,
        String(req.headers["user-agent"] || "").slice(0, 240),
        clientIp(req),
        now,
        now,
        pair.tenant_id,
        pair.tenant_binding_status,
      );
  } else {
    getDbInternal()
      .prepare(
        `INSERT INTO sessions (sid, user_agent, ip, created_at, last_seen_at)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(sid, String(req.headers["user-agent"] || "").slice(0, 240), clientIp(req), now, now);
  }
  return pair;
}

/** Same owner session as the browser, returned as a bearer token for the phone app. */
export function issueAppToken(req, opts = {}) {
  const sid = `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  const exp = Date.now() + APP_SESSION_MS;
  const token = signSession(
    {
      sub: "owner",
      sid,
      exp,
      principalId: CANONICAL_OWNER_PRINCIPAL_ID,
      principalType: "OWNER",
    },
    sessionSecret(),
  );
  insertOwnerSession(req, sid, opts);
  return { token, expiresAt: new Date(exp).toISOString(), sid };
}

export function sessionFromRequest(req) {
  const header = String(req.headers.authorization || "");
  if (header.startsWith("Bearer ")) {
    const payload = verifySession(header.slice(7).trim(), sessionSecret());
    if (!payload || payload.sub !== "owner") return null;
    const row = getDbInternal()
      .prepare("SELECT sid, revoked_at FROM sessions WHERE sid = ?")
      .get(payload.sid);
    if (!row || row.revoked_at) return null;
    getDbInternal()
      .prepare("UPDATE sessions SET last_seen_at = ? WHERE sid = ?")
      .run(new Date().toISOString(), payload.sid);
    return payload;
  }
  return getSession(req);
}

export function clearSessionCookie(res, req) {
  setCookie(res, SESSION_COOKIE, "", {
    maxAge: 0,
    secure: wantsHttps(req),
  });
}

export function revokeSession(sid) {
  getDbInternal()
    .prepare("UPDATE sessions SET revoked_at = ? WHERE sid = ? AND revoked_at IS NULL")
    .run(new Date().toISOString(), sid);
}

export function revokeAllSessions() {
  getDbInternal()
    .prepare("UPDATE sessions SET revoked_at = ? WHERE revoked_at IS NULL")
    .run(new Date().toISOString());
}

export function listSessions() {
  return getDbInternal()
    .prepare(
      "SELECT sid, user_agent, ip, created_at, last_seen_at, revoked_at FROM sessions ORDER BY created_at DESC",
    )
    .all();
}

export function loginAllowed(ip) {
  const row = getDbInternal().prepare("SELECT * FROM login_attempts WHERE ip = ?").get(ip);
  if (!row) return true;
  if (row.locked_until && Date.parse(row.locked_until) > Date.now()) return false;
  return true;
}

export function recordLoginFailure(ip) {
  const row = getDbInternal().prepare("SELECT * FROM login_attempts WHERE ip = ?").get(ip);
  const failures = (row?.failures || 0) + 1;
  const locked =
    failures >= MAX_FAILURES ? new Date(Date.now() + LOCK_MS).toISOString() : null;
  getDbInternal()
    .prepare(
      `INSERT INTO login_attempts (ip, failures, locked_until) VALUES (?, ?, ?)
       ON CONFLICT(ip) DO UPDATE SET failures = excluded.failures, locked_until = excluded.locked_until`,
    )
    .run(ip, failures, locked);
}

export function clearLoginFailures(ip) {
  getDbInternal().prepare("DELETE FROM login_attempts WHERE ip = ?").run(ip);
}

export function tryLogin(req, res, password, opts = {}) {
  const ip = clientIp(req);
  if (!loginAllowed(ip)) {
    writeAudit({ actor: "anonymous", action: "LOGIN_LOCKED", ip });
    return { ok: false, reason: "LOCKED" };
  }
  const hash = settingGet("dashboard_password_hash");
  if (!verifyPassword(password, hash)) {
    recordLoginFailure(ip);
    writeAudit({ actor: "anonymous", action: "LOGIN_FAIL", ip });
    return { ok: false, reason: "INVALID" };
  }
  clearLoginFailures(ip);
  // TI-C5: tenant bind only via server opts (never body). Default LEGACY_UNBOUND.
  issueSession(res, req, {
    tenantContext: opts.tenantContext,
    allowLegacyUnbound:
      opts.allowLegacyUnbound === true ||
      (opts.tenantContext == null && opts.allowLegacyUnbound !== false),
  });
  writeAudit({ actor: "michael", action: "LOGIN_OK", ip });
  return { ok: true, reason: "OK" };
}

export function completeSetup({ password, password2 }) {
  if (isConfigured() && setupState() === "READY") {
    return { ok: false, reason: "ALREADY_CONFIGURED" };
  }
  if (password !== password2) return { ok: false, reason: "MISMATCH" };
  if (!password || password.length < 12) return { ok: false, reason: "TOO_SHORT" };
  settingSet("dashboard_password_hash", hashPassword(password));
  if (!settingGet("session_secret")) settingSet("session_secret", randomSecret());
  settingSet("setup_state", "READY");
  return { ok: true, reason: "OK" };
}
