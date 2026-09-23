/**
 * Secret denylist + redaction for local diagnostics.
 * Reuses Control Center gates.redactValue for JSON field redaction.
 */

import path from "node:path";
import { redactValue, looksLikeSecretKey } from "../gates.js";

const SECRET_BASENAME_EXACT = new Set([
  ".env",
  ".env.local",
  ".env.production",
  ".env.development",
  ".env.test",
  "credentials",
  "credentials.json",
  "secrets.json",
  "id_rsa",
  "id_ed25519",
  "id_ecdsa",
  "id_dsa",
  "known_hosts",
  "Cookies",
  "cookies.sqlite",
  "Login Data",
  "login data",
]);

const SECRET_BASENAME_RE =
  /^(\.env(\..+)?|.*\.(pem|p12|pfx|key)|.*credential.*|.*secret.*|.*token.*|.*api[_-]?key.*)$/i;

const SECRET_PATH_FRAGMENT_RE =
  /(^|\/)(\.ssh|\.gnupg|\.aws|\.azure|Browser|Chrome|Firefox|Cookies)(\/|$)/i;

/**
 * @param {string} filePath
 * @returns {boolean}
 */
export function isSecretPath(filePath) {
  const norm = String(filePath || "").replace(/\\/g, "/");
  const base = path.basename(norm);
  if (SECRET_BASENAME_EXACT.has(base)) return true;
  if (SECRET_BASENAME_RE.test(base)) return true;
  if (SECRET_PATH_FRAGMENT_RE.test(norm)) return true;
  return false;
}

/**
 * Safe metadata only for credential files — never values.
 * @param {boolean} exists
 */
export function secretFileMetadata(exists) {
  return {
    FILE_EXISTS: exists ? "YES" : "NO",
    KEY_PRESENT: exists ? "YES" : "NO",
    content: null,
    redacted: true,
    note: "Secret file contents are denied; metadata only",
  };
}

export function redactDiagnosticsPayload(value) {
  return redactValue(value);
}

export function redactTextSecrets(text) {
  let out = String(text ?? "");
  out = out.replace(/\bsk-[A-Za-z0-9_-]{10,}\b/g, "[REDACTED]");
  out = out.replace(
    /\b(OPENAI_API_KEY|OLLAMA_API_KEY|LINEAR_API_KEY|DISCORD_WEBHOOK|AWS_SECRET_ACCESS_KEY|GITHUB_TOKEN|ORIGIN_TOKEN)\s*[:=]\s*\S+/gi,
    "$1=[REDACTED]",
  );
  out = out.replace(/\bBearer\s+[A-Za-z0-9._\-]+\b/gi, "Bearer [REDACTED]");
  out = out.replace(
    /\b(password|passwd|secret|token|api[_-]?key)\s*[:=]\s*\S+/gi,
    "$1=[REDACTED]",
  );
  return out;
}

export { looksLikeSecretKey, redactValue };
