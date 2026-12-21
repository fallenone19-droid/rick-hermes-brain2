// Blank secret values out of any text before it leaves this PC (a tool result on its way to the model provider).
//
// Rule: a tool result never carries a secret value this module can recognise. Three checks, all applied:
//   1. the value of every environment variable of this server whose name says it is a secret;
//   2. the value on any NAME=value line whose NAME says it is a secret (how hermes.env and .env files look);
//   3. well-known key shapes (provider keys, GitHub tokens, AWS key ids, private key blocks).
// It is a filter, not a wall: a secret printed in another form (base64, split in two) is not recognised.
const SECRET_NAME_RE = /(KEY|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL|WEBHOOK)/i;
const NAME_VALUE_LINE_RE = /^(\s*(?:export\s+|set\s+|\$env:)?["']?([A-Za-z_][A-Za-z0-9_.-]*)["']?\s*[=:]\s*)(["']?)([^\s"'#][^\r\n]*?)\3(\s*(?:#.*)?)$/gm;
export const KEY_SHAPE_RES = [
  /\bsk-[A-Za-z0-9_-]{16,}\b/g,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g,
  /\bAIza[0-9A-Za-z_-]{30,}\b/g,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
];
export const REMOVED = "[secret removed]";

/** True when the path names a secrets file (hermes.env, .env, .env.local, a private key file). */
export function isSecretFilePath(p) {
  return /(^|[\\/])(hermes\.env|\.env(\.[a-z0-9_-]+)?|id_(rsa|ed25519|ecdsa|dsa)|[^\\/]+\.(pem|key))$/i.test(String(p || ""));
}

/** True when the text holds something shaped like a real key (used to refuse keys pasted into chat). */
export function looksLikeKeyMaterial(text) {
  const s = String(text || "");
  return KEY_SHAPE_RES.some((re) => new RegExp(re.source, re.flags.replace("g", "")).test(s));
}

export function scrubSecrets(text, env = process.env) {
  let s = String(text ?? "");
  const values = [];
  for (const [name, value] of Object.entries(env)) {
    if (SECRET_NAME_RE.test(name) && typeof value === "string" && value.trim().length >= 8) values.push(value.trim());
  }
  values.sort((a, b) => b.length - a.length);
  for (const v of values) s = s.split(v).join(REMOVED);
  s = s.replace(NAME_VALUE_LINE_RE, (m, head, name, q, _value, tail) => (SECRET_NAME_RE.test(name) ? `${head}${q}${REMOVED}${q}${tail}` : m));
  for (const re of KEY_SHAPE_RES) s = s.replace(re, REMOVED);
  return s;
}
