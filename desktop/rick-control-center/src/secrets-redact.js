/**
 * Secret redaction for logs + diagnostics copy.
 */
"use strict";

const SECRET_PATTERNS = [
  /\bsk-[A-Za-z0-9_-]{10,}\b/g,
  /\bOPENAI_API_KEY\s*[:=]\s*\S+/gi,
  /\bOLLAMA_API_KEY\s*[:=]\s*\S+/gi,
  /\bBearer\s+[A-Za-z0-9._\-]+\b/gi,
  /\b(password|passwd|secret|token|api[_-]?key)\s*[:=]\s*\S+/gi,
  /\bcc_session=[^;\s]+/gi,
  /\bcsrf=[A-Fa-f0-9]{16,}/gi,
];

function redactSecrets(text) {
  let out = String(text ?? "");
  for (const re of SECRET_PATTERNS) {
    out = out.replace(re, "[REDACTED]");
  }
  return out;
}

function redactDiagnosticsObject(obj) {
  return JSON.parse(redactSecrets(JSON.stringify(obj ?? {})));
}

module.exports = { redactSecrets, redactDiagnosticsObject };
