/**
 * High-confidence secret markers. Findings name the pattern only.
 * The matched text is never returned.
 */

const SECRET_RULES: Array<{ name: string; re: RegExp }> = [
  { name: "private_key", re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { name: "openai_key", re: /\bsk-[A-Za-z0-9]{20,}\b/ },
  { name: "aws_access_key", re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: "github_token", re: /\bghp_[A-Za-z0-9]{20,}\b/ },
  { name: "slack_token", re: /\bxox[baprs]-[A-Za-z0-9-]{10,}/ },
];

export const SECRET_LIKE_REPO_PATH_RE =
  /(^|\/)(\.env|\.env\..*|.*credentials.*|.*secret.*|.*\.pem|.*\.key|id_rsa)($|\/)/i;

const SECRET_CONTENT_HINT =
  /(api[_-]?key|secret[_-]?key|BEGIN (RSA |OPENSSH )?PRIVATE KEY|aws_secret|password\s*=\s*['"][^'"]+['"])/i;

export type SecretFinding = { name: string };

export function isSecretLikeRepoPath(relPath: string): boolean {
  return SECRET_LIKE_REPO_PATH_RE.test(String(relPath || ""));
}

export function scanForSecrets(text: string): { ok: boolean; findings: SecretFinding[] } {
  const findings: SecretFinding[] = [];
  const seen = new Set<string>();
  for (const rule of SECRET_RULES) {
    if (rule.re.test(String(text || "")) && !seen.has(rule.name)) {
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
