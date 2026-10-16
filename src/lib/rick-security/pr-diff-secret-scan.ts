/**
 * PR / git diff secret gate — findings name patterns only; matched text is never returned.
 */
import { isSecretLikeRepoPath, scanForSecrets, type SecretFinding } from "./secret-scan";

export type PrSecretScanResult = {
  ok: boolean;
  findings: SecretFinding[];
  secretLikePaths: string[];
};

/** Scan only added lines in a unified diff (skips file headers and removals). */
export function extractAddedDiffLines(unifiedDiff: string): string {
  const lines: string[] = [];
  for (const line of String(unifiedDiff || "").split(/\r?\n/)) {
    if (!line.startsWith("+") || line.startsWith("+++")) continue;
    lines.push(line.slice(1));
  }
  return lines.join("\n");
}

export function scanUnifiedDiffForSecrets(unifiedDiff: string): PrSecretScanResult {
  const added = extractAddedDiffLines(unifiedDiff);
  const contentScan = scanForSecrets(added);
  const secretLikePaths: string[] = [];
  for (const line of String(unifiedDiff || "").split(/\r?\n/)) {
    if (!line.startsWith("+++ b/")) continue;
    const rel = line.slice("+++ b/".length).trim();
    if (rel && isSecretLikeRepoPath(rel)) secretLikePaths.push(rel);
  }
  const findings = [...contentScan.findings];
  const seen = new Set(findings.map((f) => f.name));
  if (secretLikePaths.length > 0 && !seen.has("secret_like_path")) {
    findings.push({ name: "secret_like_path" });
  }
  return {
    ok: findings.length === 0,
    findings,
    secretLikePaths: [...new Set(secretLikePaths)],
  };
}

export function scanChangedPathsForSecrets(paths: string[]): PrSecretScanResult {
  const secretLikePaths = paths.filter((p) => isSecretLikeRepoPath(p));
  const findings: SecretFinding[] = secretLikePaths.length
    ? [{ name: "secret_like_path" }]
    : [];
  return { ok: findings.length === 0, findings, secretLikePaths };
}

/** Gate contract shared with Hermes COMPLETE auto-submit (SECRET_IN_DIFF). */
export function formatSecretGateError(result: PrSecretScanResult): string {
  const names = result.findings.map((row) => row.name).join(",");
  return `SECRET_IN_DIFF:${names}`;
}
