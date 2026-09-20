/**
 * Slice A2 bootstrap first-run repair — commit/remote framing + binary-safe archive.
 * Authorization: APPROVE_CANONICAL_REPO_RUNTIME_SLICE_A2_ANTI_STALE_CORE
 */
export const EXACT_COMMIT_SHA_RE = /^[0-9a-f]{40}$/;

export type ParseCommitResult =
  | { ok: true; commit: string }
  | { ok: false; blocked: true; reason: string; raw: string };

export type ParseRemoteResult =
  | { ok: true; remote: string }
  | { ok: false; blocked: true; reason: string; raw: string };

/** Strict: CANONICAL_COMMIT must be exactly 40 lowercase/any hex; reject contamination. */
export function parseStrictCanonicalCommit(raw: string | null | undefined): ParseCommitResult {
  const cleaned = String(raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "");
  if (!EXACT_COMMIT_SHA_RE.test(cleaned)) {
    return {
      ok: false,
      blocked: true,
      reason: "CANONICAL_COMMIT_INVALID",
      raw: String(raw ?? ""),
    };
  }
  // Reject if raw had extra non-hex material before cleaning removed only whitespace
  const onlyHex = String(raw ?? "").trim().toLowerCase();
  if (!EXACT_COMMIT_SHA_RE.test(onlyHex)) {
    return {
      ok: false,
      blocked: true,
      reason: "CANONICAL_COMMIT_INVALID",
      raw: String(raw ?? ""),
    };
  }
  return { ok: true, commit: onlyHex };
}

/**
 * Detect the observed first-run corruption: SHA + literal "n" + URL + "n"
 * (PowerShell/WSL destroyed printf \\n escapes into bare n).
 */
export function isContaminatedCommitRemoteFraming(raw: string): boolean {
  const s = String(raw ?? "");
  if (/https?:\/\//i.test(s) && /[0-9a-f]{7,40}/i.test(s)) return true;
  if (/[0-9a-f]{40}nhttps?/i.test(s)) return true;
  if (/gitn$/i.test(s.trim())) return true;
  return false;
}

export function parseIndependentOriginRemote(
  raw: string | null | undefined,
  expectedSubstrings: string[] = ["rick-hermes-brain2", "michael-hall"],
): ParseRemoteResult {
  const remote = String(raw ?? "")
    .replace(/[\r\n]+/g, "")
    .trim();
  if (!remote) {
    return { ok: false, blocked: true, reason: "CANONICAL_REMOTE_INVALID", raw: String(raw ?? "") };
  }
  if (/^[0-9a-f]{40}/i.test(remote)) {
    return {
      ok: false,
      blocked: true,
      reason: "CANONICAL_REMOTE_INVALID",
      raw: remote,
    };
  }
  const lower = remote.toLowerCase();
  const ok = expectedSubstrings.some((n) => lower.includes(n.toLowerCase()));
  if (!ok) {
    return {
      ok: false,
      blocked: true,
      reason: "CANONICAL_REMOTE_INVALID",
      raw: remote,
    };
  }
  return { ok: true, remote };
}

export function mustNotStartArchive(opts: {
  commitOk: boolean;
  remoteOk: boolean;
}): { mayArchive: boolean; reason?: string } {
  if (!opts.commitOk) return { mayArchive: false, reason: "COMMIT_NOT_VALIDATED" };
  if (!opts.remoteOk) return { mayArchive: false, reason: "REMOTE_NOT_VALIDATED" };
  return { mayArchive: true };
}

export function detectUnsafeArchiveTransport(scriptSrc: string): {
  unsafe: boolean;
  findings: string[];
} {
  const findings: string[] = [];
  if (/Invoke-WslBashLc/.test(scriptSrc) && /git archive/.test(scriptSrc)) {
    findings.push("ARCHIVE_VIA_LEGACY_TEXT_HELPER");
  }
  if (/\$out\s*=\s*&?\s*wsl[\s\S]{0,200}2>&1/.test(scriptSrc) && /git archive/.test(scriptSrc)) {
    findings.push("WSL_2AMP1_TEXT_CAPTURE_NEAR_ARCHIVE");
  }
  if (/git archive[\s\S]{0,120}\|[\s\S]{0,80}Out-String/.test(scriptSrc)) {
    findings.push("ARCHIVE_THROUGH_OUT_STRING");
  }
  const hasOutputFile = /archive[\s\S]{0,200}--output=/.test(scriptSrc);
  const hasInWslPipe =
    /archive[^\n|;]*\|[^\n]*tar\s+-x/.test(scriptSrc) ||
    /archive[^\n|;]*\|[^\n]*tar\s+-xf/.test(scriptSrc);
  const hasSafeStatusCapture =
    (/Invoke-WslNative/.test(scriptSrc) || /Invoke-WslText/.test(scriptSrc)) &&
    (/RedirectStandardOutput/.test(scriptSrc) ||
      (/1>\s*\$stdoutFile/.test(scriptSrc) &&
        /2>\s*\$stderrFile/.test(scriptSrc) &&
        /\$LASTEXITCODE/.test(scriptSrc)));
  if (!hasOutputFile && !hasInWslPipe) {
    findings.push("MISSING_SAFE_ARCHIVE_EXPORT");
  }
  if (hasInWslPipe && !hasOutputFile) {
    // Pipe still acceptable only if status capture is safe; prefer --output
    findings.push("ARCHIVE_USES_SHELL_PIPE");
  }
  if (!hasSafeStatusCapture) findings.push("MISSING_SAFE_STATUS_CAPTURE");
  const unsafe =
    findings.includes("ARCHIVE_VIA_LEGACY_TEXT_HELPER") ||
    findings.includes("ARCHIVE_THROUGH_OUT_STRING") ||
    findings.includes("WSL_2AMP1_TEXT_CAPTURE_NEAR_ARCHIVE") ||
    findings.includes("MISSING_SAFE_ARCHIVE_EXPORT") ||
    !hasSafeStatusCapture ||
    // Prefer --output; shell pipe alone is treated unsafe for 2.0.3+
    (hasInWslPipe && !hasOutputFile);
  return { unsafe, findings };
}

export function bootstrapRepairMarkers(src: string): {
  ok: boolean;
  missing: string[];
} {
  const required = [
    "CANONICAL_COMMIT_INVALID",
    "CANONICAL_REMOTE_INVALID",
    "Test-RickExactCommitSha",
    "Invoke-WslNative",
    "NativeArgs",
    "$LASTEXITCODE",
    "archive",
    "--output=",
    "CANONICAL_COMMIT =",
    "ORIGIN_REMOTE",
    "2.0.4-a2",
    "BLOCKED",
  ];
  const missing = required.filter((m) => !src.includes(m));
  return { ok: missing.length === 0, missing };
}

export function separateMetadataCallsPresent(src: string): boolean {
  // Must not rely on single printf SHA\\nREMOTE framing
  const hasCombinedPrintf =
    /printf\s+"%s\\n%s\\n"/.test(src) || /printf\s+'%s\\n%s\\n'/.test(src);
  const hasSeparateShaAndRemote =
    src.includes("CANONICAL_COMMIT_INVALID") &&
    src.includes("CANONICAL_REMOTE_INVALID") &&
    src.includes("rev-parse") &&
    src.includes("get-url") &&
    (src.match(/Invoke-WslNative/g) || []).length >= 3;
  return hasSeparateShaAndRemote && !hasCombinedPrintf;
}
