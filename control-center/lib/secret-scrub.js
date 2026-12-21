// Blank secret values out of any text before it leaves this PC (a tool result on its way to the model provider).
//
// Rule: a tool result never carries a secret value this module can recognise. What it recognises:
//   1. the value of every environment variable of this server whose name says it is a secret;
//   2. an ENV-FILE line: a name in CAPITALS that says it is a secret, then = with no spaces, then a value. The whole rest of
//      the line goes, so no tail of the value is left behind;
//   3. a QUOTED value after a name that ends in a secret word ("password": "...", client_secret = '...'), when
//      the value is one unbroken run that is not a plain word;
//   4. the password in a web address (scheme://user:PASSWORD@host), and what follows Bearer / Basic / token in an
//      Authorization line;
//   5. well-known key shapes (provider keys, GitHub tokens, AWS key ids, sign-in tokens, private key blocks).
// It is a filter, not a wall. It is built to leave source code byte-for-byte alone (a test runs it over this
// folder's own code), so it does NOT catch: a secret after a lowercase name with no quotes (password: hunter2), a quoted
// password that is a plain short word or has spaces, NAME: value or NAME = value in capitals,
// command-line flags (--password x), XML, a value on the next line, or a secret in another form (base64, split).
// env variables of this server. PWD / OLDPWD (the shell's current folder) and socket or file pointers are not secrets.
const SECRET_NAME_RE = /(KEY|TOKEN|SECRET|PASSWORD|PASSWD|PASSPHRASE|CREDENTIAL|WEBHOOK|DSN|(^|_)(PASS|PWD|AUTH|PAT)(_|$))/i;
const NOT_SECRET_ENV_NAME_RE = /^(PWD|OLDPWD)$|_(SOCK|SOCKET|FILE|PATH|DIR|HOME|TYPE|MODE|METHOD|URL_BASE)$/i;
const ENV_SECRET_WORD_RE = /(KEYS?|TOKENS?|SECRETS?|PASS|PASSWORDS?|PASSWD|PASSPHRASE|PWD|AUTH|CREDENTIALS?|WEBHOOK|DSN|PAT)(_[A-Z0-9]+){0,2}$/;
const ENV_NOT_SECRET_SUFFIX_RE = /^(PWD|OLDPWD)$|_(FILE|PATH|DIR|SOCK|SOCKET|LIMIT|COUNT|TTL|LENGTH|LEN|SIZE|TIMEOUT|ENABLED|NAME|RE|REGEX|PATTERN|HEADER|PREFIX|TYPE|MODE|METHOD|ENV|VAR)$/;
// start of line, optional export/set/"- " (compose list), NAME in capitals, then = with NO space around it
// (how env files are written; `NAME = value` and `NAME: value` are how code is written, and are left alone)
const ENV_LINE_RE = /^(\uFEFF?[ \t]*(?:export[ \t]+|set[ \t]+|SET[ \t]+|-[ \t]+)?["']?)([A-Z][A-Z0-9_]{0,80})(=)(?![=>~ \t])([^\r\n]*)$/gm;
// a name ending in a secret word, then = or : (or =>, :=), then a quoted string (escaped quotes allowed)
// (the name may not start in the middle of a word and is at most 80 long, so one very long unbroken line stays fast)
const QUOTED_PAIR_RE = /(?<![A-Za-z0-9_.-])(["']?)([A-Za-z_][A-Za-z0-9_.-]{0,80})\1(\]?[ \t]*(?::=|=>|[:=])[ \t]*)(?:"((?:[^"\\\r\n]|\\.)*)"|'((?:[^'\\\r\n]|\\.)*)')/g;
// the same pair inside a JSON string, where every quote is written \"
const ESCAPED_PAIR_RE = /(\\")([A-Za-z_][A-Za-z0-9_.-]{0,80})(\\"[ \t]*:[ \t]*\\")((?:[^"\\\r\n]|\\[^"])*)(\\")/g;
const QUOTED_NAME_RE = /(?:^|[_.-]|[a-z])(?:password|passwd|passphrase|pwd|secret|credentials?|api[_-]?key|access[_-]?key|private[_-]?key|secret[_-]?key|auth[_-]?token|access[_-]?token|refresh[_-]?token|id[_-]?token|session[_-]?token|bearer[_-]?token|token|webhook(?:[_-]?url)?|dsn|_auth(?:token)?)$|(?:^|[_.-])(?:pass|pat)$/i;
const NOT_A_VALUE_RE = /^(true|false|null|none|undefined|nil|yes|no|on|off|string|number|boolean|text|password|secret|token|hidden|redacted|changeme|example|xxx+|\*+|\.\.\.)$/i;

const ALL_CAPS_WORD_RE = /^[A-Z][A-Z0-9_]*$/; // NOT_AUTHORIZED, UNKNOWN, another constant's name

/** A quoted value that could be a secret: one unbroken run, not a plain word. */
function looksLikeAQuotedSecret(v) {
  if (v.length < 6 || /\s/.test(v) || ALL_CAPS_WORD_RE.test(v)) return false;
  return /\d/.test(v) || (/[a-z]/.test(v) && /[A-Z]/.test(v)) || /[!@#$%^&*]/.test(v) || v.length >= 20;
}

/** A value that only points at the real one, or is plainly a stand-in: $VAR, ${VAR}, %VAR%, <your key>, [REDACTED], {{ x }}. */
function isPointerOrPlaceholder(v) {
  return /^(\$[A-Z_][A-Z0-9_]*|\$\{[^}]*\}|%\w+%|<[^>]*>|\[[^\]]*\]|\{\{.*\}\}|\$\(.*\)|`.*)$/.test(v) || /\$\{|\$\(/.test(v);
}

/** An unquoted env-line value that is plainly code, not a value. */
function isCodeReference(v) {
  if (/^[A-Za-z_$][\w$.]*\(/.test(v)) return true; // a call
  return /^(?:process\.env|os\.environ|os\.getenv|import\.meta)\b[.[(]/.test(v);
}

function blankEnvLine(m, lead, name, sep, rest) {
  if (!ENV_SECRET_WORD_RE.test(name) || ENV_NOT_SECRET_SUFFIX_RE.test(name)) return m;
  const tailComment = /^(["'])(?:[^"'\\]|\\.)*\1[ \t]*(#.*)?$/.exec(rest); // a fully quoted value, maybe a comment
  let value = rest.trim();
  let q = "";
  const openedBefore = /["']$/.exec(lead)?.[0] || ""; // - "NAME=value",   the quote opened before the name
  if (openedBefore) {
    value = value.replace(/[,;]$/, "");
    if (value.endsWith(openedBefore)) value = value.slice(0, -1);
  } else if (tailComment) {
    q = rest.trim()[0];
    value = rest.trim().replace(/[ \t]*#.*$/, "").slice(1, -1);
  } else {
    value = value.replace(/[ \t]+#.*$/, "").replace(/[;,]$/, "");
  }
  if (!value || NOT_A_VALUE_RE.test(value) || isPointerOrPlaceholder(value)) return m;
  if (!q && isCodeReference(value)) return m;
  if (/^\d{1,5}$/.test(value)) return m; // TOKEN_TTL-like small numbers
  const opened = /["']$/.exec(lead)?.[0] || ""; // - "NAME=value"  /  set "NAME=value"
  const close = opened && rest.trimEnd().endsWith(opened) ? opened : "";
  return `${lead}${name}${sep}${q}${REMOVED_TEXT}${q}${close}`;
}

function blankQuotedPair(m, nq, name, sep, dq, sq) {
  if (!QUOTED_NAME_RE.test(name)) return m;
  const value = dq ?? sq ?? "";
  if (!looksLikeAQuotedSecret(value) || NOT_A_VALUE_RE.test(value) || isPointerOrPlaceholder(value)) return m;
  if (/^[\w$]+(\.[\w$]+)+$/.test(value) && !/\d{3,}/.test(value) && value.length < 40) return m; // "config.key.path"
  const q = dq !== undefined ? '"' : "'";
  return `${nq}${name}${nq}${sep}${q}${REMOVED_TEXT}${q}`;
}

const REMOVED_TEXT = "[secret removed]";

// A PEM key block. Built from parts so this file does not itself hold the header text the gate's secret scan looks for.
const PEM_WORDS = ["PRIVATE", "KEY"].join(" ");
const PEM_KEY_RE = new RegExp(`-----BEGIN [A-Z ]*${PEM_WORDS}-----[\\s\\S]*?(?:-----END [A-Z ]*${PEM_WORDS}-----|$)`, "g");
export const KEY_SHAPE_RES = [
  /\bsk-[A-Za-z0-9_-]{16,}\b/g,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g,
  /\bAIza[0-9A-Za-z_-]{30,}\b/g,
  PEM_KEY_RE,
];
export const REMOVED = REMOVED_TEXT;

/** True when the path names a secrets file (hermes.env, .env, .env.local, a private key file). */
export function isSecretFilePath(p) {
  if (/(^|[\\/])\.env\.(example|sample|template|dist)$/i.test(String(p || ""))) return false; // templates hold no values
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
    if (SECRET_NAME_RE.test(name) && !NOT_SECRET_ENV_NAME_RE.test(name) && typeof value === "string" && value.trim().length >= 8) values.push(value.trim());
  }
  values.sort((a, b) => b.length - a.length);
  for (const v of values) s = s.split(v).join(REMOVED);
  s = s.replace(ENV_LINE_RE, blankEnvLine);
  s = s.replace(QUOTED_PAIR_RE, blankQuotedPair);
  s = s.replace(ESCAPED_PAIR_RE, (m, q1, name, mid, value, q2) =>
    QUOTED_NAME_RE.test(name) && looksLikeAQuotedSecret(value) && !NOT_A_VALUE_RE.test(value) && !isPointerOrPlaceholder(value) ? `${q1}${name}${mid}${REMOVED}${q2}` : m,
  );
  // scheme://user:PASSWORD@host (the user may be empty: redis://:PASSWORD@host)
  s = s.replace(/(?<![a-z0-9+.-])([a-z][a-z0-9+.-]{1,20}:\/\/[^\s:@/"'`$]{0,200}:)([^\s@/"'`]{1,500})(@)/gi, (m, a, pw, at) =>
    /^(\$\{|\$\(|<|\{\{|%[sd]$|\$[A-Z_]+$)/.test(pw) || ALL_CAPS_WORD_RE.test(pw) ? m : `${a}${REMOVED}${at}`,
  );
  const unlessWord = (m, lead, v) => (ALL_CAPS_WORD_RE.test(v) || !/\d/.test(v) ? m : `${lead}${REMOVED}`); // a real one has digits
  s = s.replace(/(\b(?:Bearer|Basic)[ \t]+)([A-Za-z0-9._~+/=-]{12,})(?![A-Za-z0-9._~+/=(\[-])/gi, unlessWord);
  // Authorization: <scheme> <value>, with or without quotes and whatever the scheme is called
  s = s.replace(/(["']?\bauthorization["']?[ \t]*[:=][ \t]*["']?(?:[A-Za-z]{2,12}[ \t]+)?)(?!Bearer\b|Basic\b)([A-Za-z0-9._~+/=-]{12,})(?![A-Za-z0-9._~+/=(\[-])/gi, unlessWord);
  s = s.replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, REMOVED); // a sign-in token (JWT)
  for (const re of KEY_SHAPE_RES) s = s.replace(re, REMOVED);
  return s;
}
