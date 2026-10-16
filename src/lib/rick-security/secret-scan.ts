/**
 * High-confidence secret markers. Findings name the pattern only.
 * The matched text is never returned.
 */

const NOT_IN_WORD = "(?<![A-Za-z0-9_-])";

const SECRET_RULES: Array<{ name: string; re: RegExp }> = [
  // PEM, OpenSSH, PGP ("PRIVATE KEY BLOCK") private keys.
  { name: "private_key", re: /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----/ },
  // sk-..., sk-proj-..., sk-ant-api03-..., sk-or-v1-..., sk-svcacct-... (hyphens and underscores are part of the key).
  // Not preceded by a word character, so a slug like "task-sk-1234..." is not a key.
  { name: "openai_key", re: new RegExp(`${NOT_IN_WORD}sk-[A-Za-z0-9_-]{20,}`) },
  { name: "aws_access_key", re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/ },
  { name: "github_token", re: /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/ },
  { name: "slack_token", re: /\b(?:xox[baprs]-[A-Za-z0-9-]{10,}|xapp-\d-[A-Za-z0-9-]{10,})/ },
  { name: "discord_webhook", re: /https?:\/\/(?:[a-z0-9-]+\.)?discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/\d{15,22}\/[A-Za-z0-9_-]{20,}/i },
  { name: "discord_bot_token", re: /\b[MNO][A-Za-z0-9_-]{23,27}\.[A-Za-z0-9_-]{6}\.[A-Za-z0-9_-]{27,45}\b/ },
  { name: "jwt", re: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/ },
  { name: "cursor_key", re: new RegExp(`${NOT_IN_WORD}key_[0-9a-f]{40,}\\b`) },
  { name: "stripe_key", re: /\b[rs]k_live_[A-Za-z0-9]{16,}/ },
  { name: "google_api_key", re: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { name: "npm_token", re: /\bnpm_[A-Za-z0-9]{36}\b/ },
  { name: "huggingface_token", re: /\bhf_[A-Za-z0-9]{30,}\b/ },
  { name: "gitlab_token", re: /\bglpat-[A-Za-z0-9_-]{20,}/ },
  { name: "telegram_bot_token", re: /\b\d{8,10}:AA[A-Za-z0-9_-]{33}\b/ },
  { name: "sendgrid_key", re: /\bSG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}/ },
  // NAME_API_KEY=value, export TOKEN="value", password: value ... The value must look like a real secret:
  // 16+ token characters with at least one digit (so <placeholder>, process.env.X and ${VAR} do not match).
  {
    name: "secret_env_line",
    re: /^\s*(?:export\s+)?[A-Za-z][A-Za-z0-9_]*(?:API_?KEY|SECRET|TOKEN|PASSWORD|PASSWD|PRIVATE_?KEY|ACCESS_?KEY)[A-Za-z0-9_]*\s*[=:]\s*["']?(?=[A-Za-z0-9_\-/+=]*\d)[A-Za-z0-9_\-/+=]{16,}["']?\s*$/im,
  },
];

/** Secret-bearing FILES (not source files that merely talk about secrets). */
export const SECRET_LIKE_REPO_PATH_RE =
  /(^|\/)(\.env|\.env\.[^/]*|id_rsa|id_ed25519|[^/]*\.(pem|key|p12|pfx)|credentials(\.[a-z]+)?|[^/]*[-_.]?secrets?\.(json|ya?ml|txt|env|ini|toml))($|\/)/i;

const SECRET_CONTENT_HINT =
  /(api[_-]?key|secret[_-]?key|BEGIN (RSA |OPENSSH )?PRIVATE KEY|aws_secret|password\s*=\s*['"][^'"]+['"])/i;

/**
 * What a scanner can be fooled by, undone before matching: "sk-" + "..." string splits, backslash line
 * continuations, and base64-wrapped keys (decoded copies of long base64 words are scanned too).
 */
export function expandForScan(text: string): string {
  const raw = String(text || "");
  const joined = raw
    .replace(/["'`]\s*\+\s*["'`]/g, "")
    .replace(/\\\r?\n\s*/g, "")
    .replace(/["'`]\s*,\s*["'`]/g, "");
  const decoded: string[] = [];
  for (const m of joined.matchAll(/[A-Za-z0-9+/_-]{40,}={0,2}/g)) {
    try {
      const t = Buffer.from(m[0].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
      if (/^[\x20-\x7e\n\r\t]{20,}$/.test(t)) decoded.push(t);
    } catch {
      /* not base64 */
    }
    if (decoded.length >= 50) break;
  }
  return decoded.length ? `${raw}\n${joined}\n${decoded.join("\n")}` : `${raw}\n${joined}`;
}

export type SecretFinding = { name: string };

export function isSecretLikeRepoPath(relPath: string): boolean {
  return SECRET_LIKE_REPO_PATH_RE.test(String(relPath || ""));
}

export function scanForSecrets(text: string): { ok: boolean; findings: SecretFinding[] } {
  const findings: SecretFinding[] = [];
  const seen = new Set<string>();
  const haystack = expandForScan(text);
  for (const rule of SECRET_RULES) {
    if (rule.re.test(haystack) && !seen.has(rule.name)) {
      seen.add(rule.name);
      findings.push({ name: rule.name });
    }
  }
  return { ok: findings.length === 0, findings };
}

/** Path + high-confidence content markers (snippets only — never returns matched secret text). */
export function scanFileSnippetForSecrets(
  relPath: string,
  content: string,
): { ok: boolean; findings: SecretFinding[] } {
  const findings: SecretFinding[] = [];
  const seen = new Set<string>();
  if (isSecretLikeRepoPath(relPath)) {
    seen.add("secret_like_path");
    findings.push({ name: "secret_like_path" });
  }
  const contentScan = scanForSecrets(content);
  for (const row of contentScan.findings) {
    if (!seen.has(row.name)) {
      seen.add(row.name);
      findings.push(row);
    }
  }
  if (SECRET_CONTENT_HINT.test(content) && !seen.has("secret_content_hint")) {
    const alreadyContentFinding = contentScan.findings.length > 0;
    if (!alreadyContentFinding) {
      findings.push({ name: "secret_content_hint" });
    }
  }
  return { ok: findings.length === 0, findings };
}
