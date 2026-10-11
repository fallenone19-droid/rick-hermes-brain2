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

export type SecretFinding = { name: string };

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
