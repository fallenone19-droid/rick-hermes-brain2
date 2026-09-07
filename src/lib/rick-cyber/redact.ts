/**
 * Secret redaction for logs, errors, URLs, audit records.
 */
const SECRET_HEADER_RE =
  /^(authorization|cookie|set-cookie|x-api-key|x-subscription-token)$/i;

const SECRET_QUERY_KEYS = new Set([
  "key",
  "api_key",
  "apikey",
  "token",
  "access_token",
  "refresh_token",
  "password",
  "secret",
  "client_secret",
  "authorization",
]);

const TOKEN_IN_TEXT_RE =
  /\b(Bearer\s+)[A-Za-z0-9._\-+=\/]{8,}/gi;

const KEYISH_RE =
  /\b((?:OLLAMA_API_KEY|BRAVE_SEARCH_API_KEY|CONTROL_DECK_ANALYTICS_TOKEN|CONTROL_DECK_ANALYTICS_URL|api[_-]?key|token|password)\s*[=:]\s*)([^\s"',;]+)/gi;

const SK_RE = /\bsk-[A-Za-z0-9]{10,}\b/g;

export function redactSecretsInText(input: string): string {
  if (!input) return input;
  let out = input;
  out = out.replace(TOKEN_IN_TEXT_RE, "$1[REDACTED]");
  out = out.replace(KEYISH_RE, "$1[REDACTED]");
  out = out.replace(SK_RE, "[REDACTED]");
  return out;
}

export function redactUrl(raw: string): string {
  try {
    const u = new URL(raw);
    for (const k of [...u.searchParams.keys()]) {
      if (SECRET_QUERY_KEYS.has(k.toLowerCase())) {
        u.searchParams.set(k, "[REDACTED]");
      }
    }
    return redactSecretsInText(u.toString());
  } catch {
    return redactSecretsInText(raw);
  }
}

export function redactHeaders(
  headers: Record<string, string> | Headers | undefined,
): Record<string, string> {
  const out: Record<string, string> = {};
  if (!headers) return out;
  const entries =
    headers instanceof Headers
      ? [...headers.entries()]
      : Object.entries(headers);
  for (const [k, v] of entries) {
    out[k] = SECRET_HEADER_RE.test(k) ? "[REDACTED]" : redactSecretsInText(v);
  }
  return out;
}

export function safeErrorMessage(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  return redactSecretsInText(msg).slice(0, 500);
}

/** Strip known env secret values if present in text. */
export function scrubKnownEnvSecrets(text: string): string {
  let out = text;
  for (const key of [
    "OLLAMA_API_KEY",
    "BRAVE_SEARCH_API_KEY",
    "OPENAI_API_KEY",
  ]) {
    const v = process.env[key];
    if (v && v.length >= 4) {
      out = out.split(v).join("[REDACTED]");
    }
  }
  return redactSecretsInText(out);
}
