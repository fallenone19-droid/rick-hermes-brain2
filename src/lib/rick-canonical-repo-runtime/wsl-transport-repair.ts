/**
 * Slice A2 — PS5.1 WSL bash -lc argument transport repair.
 * Authorization: APPROVE_CANONICAL_REPO_RUNTIME_SLICE_A2_ANTI_STALE_CORE
 *
 * ROOT_CAUSE = PS51_WSL_BASH_LC_VARIABLE_ARGUMENT_SPLIT
 * Evidence: BASH_EXECUTION_STRING=set; intended tokens in BASH_ARGV;
 * environment dump accepted as "canonical SHA" → CANONICAL_COMMIT_INVALID.
 *
 * Repair (2.0.3-a2): Invoke-WslNative with exe + args array; no bash -lc
 * on the critical sync path; git archive --output (no shell pipe).
 * Follow-on (2.0.4-a2): call-operator splat (no Start-Process ArgumentList).
 */

export const SYNC_TOOL_VERSION_A2_WSL_TRANSPORT = "2.0.4-a2";

export const OBSERVED_BASH_EXECUTION_STRING = "set";

/** Strip PowerShell comments for transport scans. */
function stripPsComments(src: string): string {
  return src
    .split(/\r?\n/)
    .map((line) => {
      const idx = line.indexOf("#");
      if (idx < 0) return line;
      // Keep strings containing # roughly: only strip when # is outside quotes is hard;
      // for our purpose, full-line and trailing # comments in this bootstrapper are fine.
      return line.slice(0, idx);
    })
    .join("\n");
}

/** Detect fragile bash -lc $variable transport in bootstrapper source. */
export function detectBashLcVariableTransport(scriptSrc: string): {
  hasFragileTransport: boolean;
  findings: string[];
} {
  const code = stripPsComments(scriptSrc);
  const findings: string[] = [];
  if (/function\s+Invoke-WslText\b/.test(code)) {
    findings.push("LEGACY_INVOKE_WSL_TEXT");
  }
  if (/ArgumentList[\s\S]{0,120}\bbash\b[\s\S]{0,80}-lc/.test(code)) {
    findings.push("START_PROCESS_BASH_LC");
  }
  if (/"bash"\s*,\s*"-lc"/.test(code) || /'-lc'/.test(code) && /"bash"/.test(code)) {
    findings.push("BASH_LC_ARG_ARRAY");
  }
  if (/\$Lc\b/.test(code) && /bash/.test(code)) {
    findings.push("BASH_LC_VARIABLE_TRANSPORT");
  }
  // Compound set -e shell programs only count when actually passed to bash -lc
  if (
    /set -e;/.test(code) &&
    (/Invoke-WslText/.test(code) || /"-lc"/.test(code) || /bash\s+-lc/.test(code))
  ) {
    findings.push("SET_E_COMPOUND_SHELL_VIA_BASH");
  }
  return { hasFragileTransport: findings.length > 0, findings };
}

/** Critical path must not use arbitrary bash -lc command variables. */
export function criticalPathBashLcRequired(scriptSrc: string): boolean {
  const code = stripPsComments(scriptSrc);
  return (
    /function\s+Invoke-WslText\b/.test(code) ||
    /ArgumentList[\s\S]{0,120}\bbash\b[\s\S]{0,80}-lc/.test(code) ||
    (/"bash"/.test(code) && /"-lc"/.test(code))
  );
}

export function usesDirectWslNativeInvocation(scriptSrc: string): boolean {
  return (
    scriptSrc.includes("function Invoke-WslNative") &&
    scriptSrc.includes("DIRECT_WSL_NATIVE_INVOCATION = YES") &&
    scriptSrc.includes("CRITICAL_PATH_BASH_LC_REQUIRED = NO") &&
    (/("-e",\s*\$Exe)/.test(scriptSrc) ||
      (/& wsl\.exe @wslArgs/.test(scriptSrc) && /\$Exe/.test(scriptSrc)))
  );
}

/** Reject Bash env dumps / oversized non-SHA as canonical commit. */
export function looksLikeBashEnvDump(raw: string | null | undefined): boolean {
  const s = String(raw ?? "");
  if (/BASH_ARGV|BASH_EXECUTION_STRING|BASH_VERSINFO/i.test(s)) return true;
  if (s.length > 80) return true;
  if (/^\s*set\s*$/i.test(s)) return true;
  return false;
}

export function acceptCanonicalCommitOutput(raw: string | null | undefined): {
  ok: boolean;
  commit?: string;
  reason?: string;
  containsEnvDump: boolean;
} {
  const containsEnvDump = looksLikeBashEnvDump(raw);
  if (containsEnvDump) {
    return {
      ok: false,
      reason: "CANONICAL_COMMIT_INVALID",
      containsEnvDump: true,
    };
  }
  const cleaned = String(raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "");
  if (!/^[0-9a-f]{40}$/.test(cleaned)) {
    return {
      ok: false,
      reason: "CANONICAL_COMMIT_INVALID",
      containsEnvDump: false,
    };
  }
  return { ok: true, commit: cleaned, containsEnvDump: false };
}

export function wslTransportRepairMarkers(src: string): {
  ok: boolean;
  missing: string[];
} {
  const required = [
    "2.0.4-a2",
    "Invoke-WslNative",
    "CRITICAL_PATH_BASH_LC_REQUIRED = NO",
    "DIRECT_WSL_NATIVE_INVOCATION = YES",
    "PS51_WSL_BASH_LC_VARIABLE_ARGUMENT_SPLIT",
    "PS51_INVOKE_WSL_NATIVE_START_PROCESS_ARGV_DIVERGENCE",
    "refs/remotes/origin/main",
    "remote",
    "get-url",
    "fetch",
    "origin",
    "main",
    "--output=",
    "tar",
    "-tf",
    "-xf",
    "CANONICAL_COMMIT_INVALID",
    "CANONICAL_EXPORT_FAILED",
    "REPO_PROBE_USES_EXIT_CODE = YES",
    "WORKTREE_HEAD_REQUIRED_TO_MATCH_ORIGIN_MAIN = NO",
    "EXPORT_SOURCE = VERIFIED_ORIGIN_MAIN_SHA",
    "& wsl.exe @wslArgs",
    "$LASTEXITCODE",
    "NativeArgs",
  ];
  const missing = required.filter((m) => !src.includes(m));
  return { ok: missing.length === 0, missing };
}

export function archiveUsesOutputFileNotPipe(src: string): boolean {
  const hasOutput = /archive[\s\S]{0,200}--output=/.test(src);
  const hasPipe =
    /archive[^\n|;]*\|[^\n]*tar\s+-x/.test(src) ||
    /archive[^\n|;]*\|[^\n]*tar\s+-xf/.test(src);
  return hasOutput && !hasPipe;
}

export function stdoutStderrSeparated(src: string): boolean {
  const legacyRedirect =
    src.includes("RedirectStandardOutput") &&
    src.includes("RedirectStandardError");
  const callOpRedirect =
    /1>\s*\$stdoutFile/.test(src) &&
    /2>\s*\$stderrFile/.test(src) &&
    /\$LASTEXITCODE/.test(src);
  return (
    (legacyRedirect || callOpRedirect) &&
    !/\$out\s*=\s*&?\s*wsl[\s\S]{0,80}2>&1/.test(src)
  );
}
