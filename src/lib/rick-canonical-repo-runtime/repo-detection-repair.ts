/**
 * Slice A2 — canonical repo detection false-negative repair.
 * Authorization: APPROVE_CANONICAL_REPO_RUNTIME_SLICE_A2_ANTI_STALE_CORE
 *
 * ROOT CAUSE (2.0.1-a2): existence probe required ExitCode==0 AND Output=="ok".
 * Magic stdout gate produced CANONICAL_REPO_MISSING despite proven WSL repo.
 * Repair: gate existence on ExitCode only; distinct phase failure codes;
 * worktree HEAD may lag origin/main (EXPORT_SOURCE = VERIFIED_ORIGIN_MAIN_SHA).
 */

export const SYNC_TOOL_VERSION_A2_REPO_DETECTION = "2.0.2-a2";

export const REPO_DETECTION_FAILURE_CODES = [
  "CANONICAL_REPO_MISSING",
  "CANONICAL_REPO_NOT_GIT",
  "CANONICAL_REMOTE_INVALID",
  "CANONICAL_FETCH_FAILED",
  "CANONICAL_COMMIT_INVALID",
  "CANONICAL_EXPORT_FAILED",
] as const;

export type RepoDetectionFailureCode =
  (typeof REPO_DETECTION_FAILURE_CODES)[number];

export type ProbePhase =
  | "PATH_EXISTS"
  | "GIT_REPO"
  | "REMOTE_IDENTITY"
  | "FETCH_ORIGIN_MAIN"
  | "ORIGIN_MAIN_SHA"
  | "EXPORT_ARCHIVE";

/** Exit-code-only probe decision (stdout ignored for pass/fail). */
export function decideExitCodeProbe(opts: {
  exitCode: number | null | undefined;
  stdout?: string | null;
  phase: ProbePhase;
}): {
  ok: boolean;
  reason?: RepoDetectionFailureCode;
  ignoredStdout: string;
} {
  const code =
    opts.exitCode === null || opts.exitCode === undefined
      ? -1
      : Number(opts.exitCode);
  const ignoredStdout = String(opts.stdout ?? "");
  if (code === 0) {
    return { ok: true, ignoredStdout };
  }
  const reasonByPhase: Record<ProbePhase, RepoDetectionFailureCode> = {
    PATH_EXISTS: "CANONICAL_REPO_MISSING",
    GIT_REPO: "CANONICAL_REPO_NOT_GIT",
    REMOTE_IDENTITY: "CANONICAL_REMOTE_INVALID",
    FETCH_ORIGIN_MAIN: "CANONICAL_FETCH_FAILED",
    ORIGIN_MAIN_SHA: "CANONICAL_COMMIT_INVALID",
    EXPORT_ARCHIVE: "CANONICAL_EXPORT_FAILED",
  };
  return { ok: false, reason: reasonByPhase[opts.phase], ignoredStdout };
}

/**
 * Reproduce the 2.0.1-a2 false-negative gate: Output -ne "ok" blocks even when exit 0.
 */
export function legacyMagicStdoutWouldFalseNegative(opts: {
  exitCode: number;
  stdout: string;
}): boolean {
  // Simulate PS 5.1 .Trim() + -ne "ok" (legacy 2.0.1-a2 gate)
  const output = String(opts.stdout ?? "").replace(/^\s+|\s+$/g, "");
  return opts.exitCode === 0 && output !== "ok";
}

/** Stale worktree HEAD behind origin/main must NOT fail verification. */
export function worktreeHeadMismatchAllowed(opts: {
  worktreeHead: string;
  originMain: string;
}): {
  allowed: boolean;
  exportSource: "VERIFIED_ORIGIN_MAIN_SHA";
  worktreeHeadRequiredToMatchOriginMain: false;
} {
  const a = (opts.worktreeHead || "").toLowerCase();
  const b = (opts.originMain || "").toLowerCase();
  return {
    allowed: a !== b || a === b, // always allowed for verification
    exportSource: "VERIFIED_ORIGIN_MAIN_SHA",
    worktreeHeadRequiredToMatchOriginMain: false,
  };
}

export function classifyPhasedCanonicalResolve(opts: {
  pathExistsExit: number;
  gitRepoExit: number;
  remoteUrl: string | null | undefined;
  remoteExit: number;
  expectedRemoteSubstrings?: string[];
  fetchExit: number;
  originMainSha: string | null | undefined;
  shaExit: number;
  worktreeHead?: string | null;
}):
  | {
      ok: true;
      canonicalCommit: string;
      remoteUrl: string;
      exportSource: "VERIFIED_ORIGIN_MAIN_SHA";
      worktreeHeadRequiredToMatchOriginMain: false;
    }
  | { ok: false; blocked: true; reason: RepoDetectionFailureCode } {
  const path = decideExitCodeProbe({
    exitCode: opts.pathExistsExit,
    phase: "PATH_EXISTS",
  });
  if (!path.ok) return { ok: false, blocked: true, reason: "CANONICAL_REPO_MISSING" };

  const git = decideExitCodeProbe({
    exitCode: opts.gitRepoExit,
    phase: "GIT_REPO",
  });
  if (!git.ok) return { ok: false, blocked: true, reason: "CANONICAL_REPO_NOT_GIT" };

  if (opts.remoteExit !== 0 || !opts.remoteUrl) {
    return { ok: false, blocked: true, reason: "CANONICAL_REMOTE_INVALID" };
  }
  const expected = opts.expectedRemoteSubstrings || [
    "rick-hermes-brain2",
    "michael-hall",
  ];
  const lower = opts.remoteUrl.toLowerCase();
  if (!expected.some((s) => lower.includes(s.toLowerCase()))) {
    return { ok: false, blocked: true, reason: "CANONICAL_REMOTE_INVALID" };
  }

  if (opts.fetchExit !== 0) {
    return { ok: false, blocked: true, reason: "CANONICAL_FETCH_FAILED" };
  }

  const sha = String(opts.originMainSha || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "");
  if (opts.shaExit !== 0 || !/^[0-9a-f]{40}$/.test(sha)) {
    return { ok: false, blocked: true, reason: "CANONICAL_COMMIT_INVALID" };
  }

  // Explicitly ignore worktree HEAD freshness
  void worktreeHeadMismatchAllowed({
    worktreeHead: opts.worktreeHead || "",
    originMain: sha,
  });

  return {
    ok: true,
    canonicalCommit: sha,
    remoteUrl: opts.remoteUrl,
    exportSource: "VERIFIED_ORIGIN_MAIN_SHA",
    worktreeHeadRequiredToMatchOriginMain: false,
  };
}

export function detectMagicStdoutExistenceGate(scriptSrc: string): {
  hasFragileGate: boolean;
  findings: string[];
} {
  const findings: string[] = [];
  // Fragile pattern: existence check ANDs Output -ne "ok"
  if (
    /CANONICAL_REPO_MISSING[\s\S]{0,200}Output\s*-ne\s*"ok"/.test(scriptSrc) ||
    /Output\s*-ne\s*"ok"[\s\S]{0,120}CANONICAL_REPO_MISSING/.test(scriptSrc)
  ) {
    findings.push("MAGIC_OK_GATES_CANONICAL_REPO_MISSING");
  }
  if (
    /test -d "\$REPO\/\.git"[\s\S]{0,80}printf ok/.test(scriptSrc) &&
    /Output\s*-ne\s*"ok"/.test(scriptSrc)
  ) {
    findings.push("PRINTF_OK_REQUIRED_FOR_EXISTS");
  }
  return { hasFragileGate: findings.length > 0, findings };
}

export function repoDetectionRepairMarkers(src: string): {
  ok: boolean;
  missing: string[];
} {
  const required = [
    "2.0.2-a2",
    "REPO_PROBE_USES_EXIT_CODE = YES",
    "WORKTREE_HEAD_REQUIRED_TO_MATCH_ORIGIN_MAIN = NO",
    "EXPORT_SOURCE = VERIFIED_ORIGIN_MAIN_SHA",
    "CANONICAL_REPO_MISSING",
    "CANONICAL_REPO_NOT_GIT",
    "CANONICAL_REMOTE_INVALID",
    "CANONICAL_FETCH_FAILED",
    "CANONICAL_COMMIT_INVALID",
    "CANONICAL_EXPORT_FAILED",
    "git rev-parse --is-inside-work-tree",
    "git rev-parse origin/main",
    "Test-RickExactCommitSha",
    "Invoke-WslText",
    "RedirectStandardOutput",
    "git -c core.quotepath=false archive",
  ];
  const missing = required.filter((m) => !src.includes(m));
  return { ok: missing.length === 0, missing };
}

/** Script must not require magic stdout for PATH/GIT existence. */
export function existenceProbeIsExitCodeOnly(src: string): boolean {
  const pathBlock =
    /CANONICAL_REPO_MISSING[\s\S]{0,400}?CANONICAL_REPO_NOT_GIT/.test(src) ||
    (src.includes("CANONICAL_REPO_MISSING") &&
      src.includes("CANONICAL_REPO_NOT_GIT"));
  const noMagicOnExists =
    !/test -e "\$REPO"[\s\S]{0,200}printf ok/.test(src) &&
    !/Output\s*-ne\s*"ok"[\s\S]{0,80}CANONICAL_REPO_MISSING/.test(src) &&
    !/CANONICAL_REPO_MISSING[\s\S]{0,80}Output\s*-ne\s*"ok"/.test(src);
  const exitGate =
    /pathProbe\.ExitCode\s*-ne\s*0/.test(src) ||
    /\$pathProbe\.ExitCode\s*-ne\s*0/.test(src);
  const gitExitGate =
    /gitProbe\.ExitCode\s*-ne\s*0/.test(src) ||
    /\$gitProbe\.ExitCode\s*-ne\s*0/.test(src);
  return pathBlock && noMagicOnExists && exitGate && gitExitGate;
}

export function distinctFailureCodesPresent(src: string): boolean {
  return REPO_DETECTION_FAILURE_CODES.every((c) => src.includes(c));
}
