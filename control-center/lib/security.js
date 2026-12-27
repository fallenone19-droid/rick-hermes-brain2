import os from "node:os";
import {
  createHmac,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";

export function randomSecret(bytes = 32) {
  return randomBytes(bytes).toString("hex");
}

export function newId(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${randomBytes(6).toString("hex")}`;
}

export function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const N = 16384;
  const r = 8;
  const p = 1;
  const hash = scryptSync(password, salt, 64, { N, r, p }).toString("hex");
  return `scrypt$${N}$${r}$${p}$${salt}$${hash}`;
}

export function verifyPassword(password, stored) {
  if (!stored || !stored.startsWith("scrypt$")) return false;
  const parts = stored.split("$");
  if (parts.length !== 6) return false;
  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const salt = parts[4];
  const expect = parts[5];
  const actual = scryptSync(password, salt, 64, { N, r, p }).toString("hex");
  try {
    return timingSafeEqual(Buffer.from(expect, "hex"), Buffer.from(actual, "hex"));
  } catch {
    return false;
  }
}

export function timingSafeEqualStr(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) {
    timingSafeEqual(ba, ba);
    return false;
  }
  return timingSafeEqual(ba, bb);
}

export function signSession(payload, secret) {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = createHmac("sha256", secret).update(body).digest("base64url");
  return `${body}.${sig}`;
}

export function verifySession(token, secret) {
  if (!token || !secret) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expect = createHmac("sha256", secret).update(body).digest("base64url");
  if (!timingSafeEqualStr(sig, expect)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (payload.exp && Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

export function csrfToken(sessionId, secret) {
  return createHmac("sha256", secret).update(`csrf:${sessionId}`).digest("hex");
}

export function applySecurityHeaders(req, res) {
  const https =
    req.headers["x-forwarded-proto"] === "https" ||
    process.env.FORCE_HTTPS === "1";
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Rick-Control-Center", "stage1");
  if (https) {
    res.setHeader(
      "Strict-Transport-Security",
      "max-age=31536000; includeSubDomains",
    );
  }
  res.setHeader(
    "Content-Security-Policy",
    `default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-src ${frameSources(req)}`,
  );
}

/**
 * Where the chat's preview pane (public/chat-preview.js, 2026-12-27) may frame a page from: this origin (deliveries)
 * and a development server on this PC under any port, by the names this PC answers to: localhost, 127.0.0.1, the host
 * the page was opened on, and the Tailscale address (the phone opens it that way). Nothing from anywhere else.
 */
export function frameSources(req, env = process.env) {
  const hosts = new Set(["localhost", "127.0.0.1"]);
  const reqHost = String(req?.headers?.host || "").replace(/:\d+$/, "").replace(/^\[|\]$/g, "");
  if (/^[a-z0-9.-]+$/i.test(reqHost)) hosts.add(reqHost.toLowerCase());
  const ts = tailscaleIp(env);
  if (ts) hosts.add(ts);
  return ["'self'", ...[...hosts].map((h) => `http://${h}:*`)].join(" ");
}

let tailscaleCache = { at: 0, ip: "" };
export function tailscaleIp(env = process.env) {
  if ("CC_TAILSCALE_IP" in env) return String(env.CC_TAILSCALE_IP || "");
  const now = Date.now();
  if (now - tailscaleCache.at < 60_000) return tailscaleCache.ip;
  let ip = "";
  try {
    for (const list of Object.values(os.networkInterfaces())) for (const i of list || []) if (i.family === "IPv4" && /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(i.address)) { ip = i.address; break; }
  } catch { ip = ""; }
  tailscaleCache = { at: now, ip };
  return ip;
}
