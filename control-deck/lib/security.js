/**
 * Security helpers — hashing, timing-safe compare, headers, redaction.
 */
import {
  createHash,
  createHmac,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";

export function randomSecret(bytes = 32) {
  return randomBytes(bytes).toString("hex");
}

/** scrypt password hash: scrypt$N$r$p$salt$hash */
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
    timingSafeEqual(ba, ba); // constant-ish sink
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
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  );
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader(
    "Permissions-Policy",
    "geolocation=(), microphone=(), camera=()",
  );
  if (https) {
    res.setHeader(
      "Strict-Transport-Security",
      "max-age=31536000; includeSubDomains",
    );
  }
}

export function redactSecretsInText(input) {
  if (!input) return input;
  let out = String(input);
  out = out.replace(/\b(Bearer\s+)[A-Za-z0-9._\-+=\/]{8,}/gi, "$1[REDACTED]");
  out = out.replace(
    /\b((?:CONTROL_DECK_ANALYTICS_TOKEN|RICK_API_KEY|SESSION_SECRET|DASHBOARD_PASSWORD|password|token|secret)\s*[=:]\s*)([^\s"',;]+)/gi,
    "$1[REDACTED]",
  );
  return out;
}

export function sha256(s) {
  return createHash("sha256").update(s).digest("hex");
}
