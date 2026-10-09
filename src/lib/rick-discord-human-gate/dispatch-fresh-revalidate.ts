/**
 * Fresh live-dispatch revalidation — THREE STATE:
 *   MATCH | MISMATCH | UNAVAILABLE
 *
 * ORIGIN_PR_VIEW_UNAVAILABLE is observability failure, NOT remote drift.
 * On UNAVAILABLE: attempt STRICT git-remote exact fallback (fetch + prove).
 * On MISMATCH: fail closed, no fallback.
 * On UNAVAILABLE without complete git proof: fail closed WITHOUT marking stale.
 *
 * DISPATCH_BASE_AUTHORITY=DURABLE_GATE — expect pins come from the durable gate.
 * CLI values must not manufacture authority.
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { PRODUCTION_MERGE_SCOPE, TEST_ONLY_SCOPE } from "./runtime-materialize";
import { ALLOWED_GATED_ACTION_MERGE } from "./types";

export type RevalidationState = "MATCH" | "MISMATCH" | "UNAVAILABLE";

export type DispatchFreshRevalidateExpect = {
  prNumber: number;
  /** Durable-gate pins (authority). */
  boundHead: string;
  boundDiffSha256: string;
  boundBaseRef: string;
  boundBaseSha: string;
  boundBranch: string;
  supervisorReviewId: string;
  /** Gate status / walls — authority identity. */
  status: string;
  consumedAt: string | null | undefined;
  scope: string;
  requestedAction: string;
  gateType?: string;
};

export type DispatchFreshRevalidateResult = {
  ok: boolean;
  revalidation: RevalidationState;
  reason: string;
  detail?: string;
  source?:
    | "origin-pr-view"
    | "GIT_REMOTE_EXACT_FALLBACK"
    | "none";
  markGateStale: boolean;
  dispatchAllowed: boolean;
  live_base_ref?: string;
  live_base_sha?: string;
  live_head?: string;
  live_branch?: string;
  live_complete_diff_sha256?: string;
  proofLayer: "POST_GATE_MINT_LIVE_DISPATCH_REVALIDATION";
};

type ProviderMeta = {
  prNumber: number;
  baseRef: string;
  baseSha: string;
  headSha: string;
  headRef: string;
};

function sha40(s: string): string | null {
  const t = String(s || "")
    .trim()
    .toLowerCase();
  return /^[0-9a-f]{40}$/.test(t) ? t : null;
}

function sha64(s: string): string | null {
  const t = String(s || "")
    .trim()
    .toLowerCase();
  return /^[0-9a-f]{64}$/.test(t) ? t : null;
}

function runGit(
  args: string[],
  cwd: string,
  opts?: { allowFail?: boolean },
): { ok: boolean; out: string; err: string } {
  try {
    const out = execFileSync("git", args, {
      cwd,
      encoding: "utf8",
      timeout: 120_000,
      maxBuffer: 64 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { ok: true, out: String(out), err: "" };
  } catch (e) {
    const err =
      e && typeof e === "object" && "stderr" in e
        ? String((e as { stderr?: Buffer | string }).stderr || "")
        : e instanceof Error
          ? e.message
          : String(e);
    if (opts?.allowFail) return { ok: false, out: "", err };
    return { ok: false, out: "", err };
  }
}

function recomputeDiffSha(repoDir: string, base: string, head: string): string {
  const diff = execFileSync(
    "git",
    [
      "-c",
      "diff.renames=true",
      "-c",
      "diff.noprefix=false",
      "-c",
      "core.autocrlf=false",
      "-c",
      "core.eol=lf",
      "diff",
      "--binary",
      "--full-index",
      `${base}..${head}`,
    ],
    { cwd: repoDir, maxBuffer: 64 * 1024 * 1024 },
  );
  return createHash("sha256").update(diff).digest("hex");
}

function gateAuthorityWalls(
  expect: DispatchFreshRevalidateExpect,
): DispatchFreshRevalidateResult | null {
  const layer = "POST_GATE_MINT_LIVE_DISPATCH_REVALIDATION" as const;
  if (String(expect.status) !== "PENDING") {
    return {
      ok: false,
      revalidation: "MISMATCH",
      reason: "GATE_STATUS_NOT_PENDING",
      markGateStale: true,
      dispatchAllowed: false,
      source: "none",
      proofLayer: layer,
    };
  }
  if (expect.consumedAt != null && String(expect.consumedAt) !== "") {
    return {
      ok: false,
      revalidation: "MISMATCH",
      reason: "CONSUMED_GATE_REJECTED",
      markGateStale: true,
      dispatchAllowed: false,
      source: "none",
      proofLayer: layer,
    };
  }
  const scope = String(expect.scope || "");
  if (scope === TEST_ONLY_SCOPE || /TEST_ONLY/i.test(scope)) {
    return {
      ok: false,
      revalidation: "MISMATCH",
      reason: "TEST_ONLY_GATE_REJECTED",
      markGateStale: true,
      dispatchAllowed: false,
      source: "none",
      proofLayer: layer,
    };
  }
  if (scope !== PRODUCTION_MERGE_SCOPE) {
    return {
      ok: false,
      revalidation: "MISMATCH",
      reason: "GATE_SCOPE_UNSUPPORTED",
      markGateStale: true,
      dispatchAllowed: false,
      source: "none",
      proofLayer: layer,
    };
  }
  if (String(expect.requestedAction) !== ALLOWED_GATED_ACTION_MERGE) {
    return {
      ok: false,
      revalidation: "MISMATCH",
      reason: "GATE_ACTION_NOT_MERGE",
      markGateStale: true,
      dispatchAllowed: false,
      source: "none",
      proofLayer: layer,
    };
  }
  if (
    expect.gateType != null &&
    String(expect.gateType) !== "" &&
    String(expect.gateType) !== "PR_MERGE"
  ) {
    return {
      ok: false,
      revalidation: "MISMATCH",
      reason: "GATE_TYPE_NOT_PR_MERGE",
      markGateStale: true,
      dispatchAllowed: false,
      source: "none",
      proofLayer: layer,
    };
  }
  if (String(expect.boundBaseRef).trim() !== "main") {
    return {
      ok: false,
      revalidation: "MISMATCH",
      reason: "PR_BASE_REF_NOT_MAIN",
      markGateStale: true,
      dispatchAllowed: false,
      source: "none",
      proofLayer: layer,
    };
  }
  if (!sha40(expect.boundBaseSha) || !sha40(expect.boundHead)) {
    return {
      ok: false,
      revalidation: "MISMATCH",
      reason: "GATE_BOUND_SHA_MALFORMED",
      markGateStale: true,
      dispatchAllowed: false,
      source: "none",
      proofLayer: layer,
    };
  }
  if (!sha64(expect.boundDiffSha256)) {
    return {
      ok: false,
      revalidation: "MISMATCH",
      reason: "GATE_BOUND_DIFF_MALFORMED",
      markGateStale: true,
      dispatchAllowed: false,
      source: "none",
      proofLayer: layer,
    };
  }
  if (!String(expect.supervisorReviewId || "").trim()) {
    return {
      ok: false,
      revalidation: "MISMATCH",
      reason: "GATE_SUPERVISOR_BIND_MISSING",
      markGateStale: true,
      dispatchAllowed: false,
      source: "none",
      proofLayer: layer,
    };
  }
  if (!String(expect.boundBranch || "").trim()) {
    return {
      ok: false,
      revalidation: "MISMATCH",
      reason: "GATE_BOUND_BRANCH_MISSING",
      markGateStale: true,
      dispatchAllowed: false,
      source: "none",
      proofLayer: layer,
    };
  }
  return null;
}

function fetchProviderPrView(opts: {
  repoDir: string;
  prNumber: number;
}):
  | { ok: true; meta: ProviderMeta }
  | { ok: false; unavailable: true; detail: string }
  | { ok: false; unavailable: false; reason: string; detail?: string } {
  try {
    const raw = execFileSync(
      "origin",
      [
        "pr",
        "view",
        String(opts.prNumber),
        "--json",
        "number,baseRef,baseSha,headSha,headRef",
      ],
      {
        cwd: opts.repoDir,
        encoding: "utf8",
        timeout: 30_000,
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    const line = String(raw)
      .split("\n")
      .map((l) => l.trim())
      .find((l) => l.startsWith("{"));
    if (!line) {
      return {
        ok: false,
        unavailable: true,
        detail: "empty_or_non_json",
      };
    }
    const parsed = JSON.parse(line) as {
      number?: number;
      baseRef?: string;
      baseSha?: string;
      headSha?: string;
      headRef?: string;
    };
    const baseRef = String(parsed.baseRef || "").trim();
    const baseSha = sha40(String(parsed.baseSha || ""));
    const headSha = sha40(String(parsed.headSha || ""));
    const headRef = String(parsed.headRef || "").trim();
    if (!baseRef || !baseSha || !headSha) {
      // Partial provider payload that cannot prove exact bind → UNAVAILABLE
      // (not enough evidence); do not invent MISMATCH from missing fields.
      return {
        ok: false,
        unavailable: true,
        detail: "provider_fields_incomplete",
      };
    }
    return {
      ok: true,
      meta: {
        prNumber:
          typeof parsed.number === "number" ? parsed.number : opts.prNumber,
        baseRef,
        baseSha,
        headSha,
        headRef,
      },
    };
  } catch (e) {
    return {
      ok: false,
      unavailable: true,
      detail: e instanceof Error ? e.message : String(e),
    };
  }
}

function compareProviderToGate(
  meta: ProviderMeta,
  expect: DispatchFreshRevalidateExpect,
  repoDir: string,
): DispatchFreshRevalidateResult {
  const layer = "POST_GATE_MINT_LIVE_DISPATCH_REVALIDATION" as const;
  const pinnedHead = sha40(expect.boundHead)!;
  const pinnedBase = sha40(expect.boundBaseSha)!;
  const pinnedDiff = sha64(expect.boundDiffSha256)!;
  const branch = String(expect.boundBranch).trim();

  if (meta.prNumber !== expect.prNumber) {
    return {
      ok: false,
      revalidation: "MISMATCH",
      reason: "PR_NUMBER_MISMATCH",
      detail: `${meta.prNumber}!=${expect.prNumber}`,
      markGateStale: true,
      dispatchAllowed: false,
      source: "origin-pr-view",
      live_base_ref: meta.baseRef,
      live_base_sha: meta.baseSha,
      live_head: meta.headSha,
      live_branch: meta.headRef || undefined,
      proofLayer: layer,
    };
  }
  if (meta.baseRef !== expect.boundBaseRef) {
    return {
      ok: false,
      revalidation: "MISMATCH",
      reason: "PR_BASE_REF_MISMATCH",
      detail: `${meta.baseRef}!=${expect.boundBaseRef}`,
      markGateStale: true,
      dispatchAllowed: false,
      source: "origin-pr-view",
      live_base_ref: meta.baseRef,
      live_base_sha: meta.baseSha,
      live_head: meta.headSha,
      proofLayer: layer,
    };
  }
  if (meta.baseSha !== pinnedBase) {
    return {
      ok: false,
      revalidation: "MISMATCH",
      reason: "PR_BASE_SHA_MISMATCH",
      detail: `pinned=${pinnedBase} live=${meta.baseSha}`,
      markGateStale: true,
      dispatchAllowed: false,
      source: "origin-pr-view",
      live_base_ref: meta.baseRef,
      live_base_sha: meta.baseSha,
      live_head: meta.headSha,
      proofLayer: layer,
    };
  }
  if (meta.headRef && meta.headRef !== branch) {
    return {
      ok: false,
      revalidation: "MISMATCH",
      reason: "REMOTE_BRANCH_MISMATCH",
      detail: `${meta.headRef}!=${branch}`,
      markGateStale: true,
      dispatchAllowed: false,
      source: "origin-pr-view",
      live_base_ref: meta.baseRef,
      live_base_sha: meta.baseSha,
      live_head: meta.headSha,
      live_branch: meta.headRef,
      proofLayer: layer,
    };
  }
  if (meta.headSha !== pinnedHead) {
    return {
      ok: false,
      revalidation: "MISMATCH",
      reason: "REMOTE_HEAD_MISMATCH",
      detail: `pinned=${pinnedHead} live=${meta.headSha}`,
      markGateStale: true,
      dispatchAllowed: false,
      source: "origin-pr-view",
      live_base_ref: meta.baseRef,
      live_base_sha: meta.baseSha,
      live_head: meta.headSha,
      live_branch: meta.headRef || undefined,
      proofLayer: layer,
    };
  }

  let liveDiff: string;
  try {
    // Fetch tip into object DB if needed, then recompute
    runGit(["fetch", "origin", pinnedBase], repoDir, { allowFail: true });
    runGit(["fetch", "origin", pinnedHead], repoDir, { allowFail: true });
    liveDiff = recomputeDiffSha(repoDir, pinnedBase, pinnedHead);
  } catch (e) {
    // Provider matched identity fields but COMPLETE cannot be proven → UNAVAILABLE
    return {
      ok: false,
      revalidation: "UNAVAILABLE",
      reason: "REVALIDATION_UNAVAILABLE",
      detail:
        "provider_matched_but_complete_recompute_failed:" +
        (e instanceof Error ? e.message : String(e)),
      markGateStale: false,
      dispatchAllowed: false,
      source: "origin-pr-view",
      live_base_ref: meta.baseRef,
      live_base_sha: meta.baseSha,
      live_head: meta.headSha,
      proofLayer: layer,
    };
  }
  if (liveDiff !== pinnedDiff) {
    return {
      ok: false,
      revalidation: "MISMATCH",
      reason: "COMPLETE_DIFF_MISMATCH",
      detail: `${pinnedDiff}!=${liveDiff}`,
      markGateStale: true,
      dispatchAllowed: false,
      source: "origin-pr-view",
      live_base_ref: meta.baseRef,
      live_base_sha: meta.baseSha,
      live_head: meta.headSha,
      live_complete_diff_sha256: liveDiff,
      proofLayer: layer,
    };
  }

  return {
    ok: true,
    revalidation: "MATCH",
    reason: "OK",
    markGateStale: false,
    dispatchAllowed: true,
    source: "origin-pr-view",
    live_base_ref: meta.baseRef,
    live_base_sha: meta.baseSha,
    live_head: meta.headSha,
    live_branch: meta.headRef || branch,
    live_complete_diff_sha256: liveDiff,
    proofLayer: layer,
  };
}

/**
 * Strict git-remote exact fallback. Must fetch/inspect actual remote refs.
 * Never uses cached local branch tips as sufficiency without fetch.
 */
export function gitRemoteExactFallback(opts: {
  repoDir: string;
  expect: DispatchFreshRevalidateExpect;
}): DispatchFreshRevalidateResult {
  const layer = "POST_GATE_MINT_LIVE_DISPATCH_REVALIDATION" as const;
  const pinnedHead = sha40(opts.expect.boundHead)!;
  const pinnedBase = sha40(opts.expect.boundBaseSha)!;
  const pinnedDiff = sha64(opts.expect.boundDiffSha256)!;
  const branch = String(opts.expect.boundBranch).trim();
  const reviewId = String(opts.expect.supervisorReviewId).trim();

  // Supervisor bind remains exact (gate already carries it; required non-empty)
  if (!reviewId) {
    return {
      ok: false,
      revalidation: "UNAVAILABLE",
      reason: "REVALIDATION_UNAVAILABLE",
      detail: "supervisor_bind_missing",
      markGateStale: false,
      dispatchAllowed: false,
      source: "none",
      proofLayer: layer,
    };
  }

  const fetchMain = runGit(["fetch", "origin", "main"], opts.repoDir, {
    allowFail: true,
  });
  if (!fetchMain.ok) {
    return {
      ok: false,
      revalidation: "UNAVAILABLE",
      reason: "REVALIDATION_UNAVAILABLE",
      detail: "git_fetch_origin_main_failed:" + fetchMain.err,
      markGateStale: false,
      dispatchAllowed: false,
      source: "none",
      proofLayer: layer,
    };
  }

  const fetchBranch = runGit(["fetch", "origin", branch], opts.repoDir, {
    allowFail: true,
  });
  if (!fetchBranch.ok) {
    return {
      ok: false,
      revalidation: "UNAVAILABLE",
      reason: "REVALIDATION_UNAVAILABLE",
      detail: "git_fetch_origin_branch_failed:" + fetchBranch.err,
      markGateStale: false,
      dispatchAllowed: false,
      source: "none",
      proofLayer: layer,
    };
  }

  const mainTip = runGit(["rev-parse", "origin/main"], opts.repoDir, {
    allowFail: true,
  });
  if (!mainTip.ok) {
    return {
      ok: false,
      revalidation: "UNAVAILABLE",
      reason: "REVALIDATION_UNAVAILABLE",
      detail: "origin_main_missing",
      markGateStale: false,
      dispatchAllowed: false,
      source: "none",
      proofLayer: layer,
    };
  }
  const liveMain = sha40(mainTip.out);
  if (!liveMain) {
    return {
      ok: false,
      revalidation: "UNAVAILABLE",
      reason: "REVALIDATION_UNAVAILABLE",
      detail: "origin_main_sha_unresolved",
      markGateStale: false,
      dispatchAllowed: false,
      source: "none",
      proofLayer: layer,
    };
  }
  if (liveMain !== pinnedBase) {
    return {
      ok: false,
      revalidation: "MISMATCH",
      reason: "GIT_FALLBACK_BASE_SHA_MISMATCH",
      detail: `pinned=${pinnedBase} origin/main=${liveMain}`,
      markGateStale: true,
      dispatchAllowed: false,
      source: "GIT_REMOTE_EXACT_FALLBACK",
      live_base_ref: "main",
      live_base_sha: liveMain,
      proofLayer: layer,
    };
  }

  const branchTip = runGit(["rev-parse", `origin/${branch}`], opts.repoDir, {
    allowFail: true,
  });
  if (!branchTip.ok) {
    return {
      ok: false,
      revalidation: "MISMATCH",
      reason: "GIT_FALLBACK_BRANCH_MISSING",
      detail: `origin/${branch}`,
      markGateStale: true,
      dispatchAllowed: false,
      source: "GIT_REMOTE_EXACT_FALLBACK",
      live_base_sha: liveMain,
      proofLayer: layer,
    };
  }
  const liveHead = sha40(branchTip.out);
  if (!liveHead) {
    return {
      ok: false,
      revalidation: "UNAVAILABLE",
      reason: "REVALIDATION_UNAVAILABLE",
      detail: "origin_branch_sha_unresolved",
      markGateStale: false,
      dispatchAllowed: false,
      source: "none",
      proofLayer: layer,
    };
  }
  if (liveHead !== pinnedHead) {
    return {
      ok: false,
      revalidation: "MISMATCH",
      reason: "GIT_FALLBACK_HEAD_MISMATCH",
      detail: `pinned=${pinnedHead} origin/${branch}=${liveHead}`,
      markGateStale: true,
      dispatchAllowed: false,
      source: "GIT_REMOTE_EXACT_FALLBACK",
      live_base_ref: "main",
      live_base_sha: liveMain,
      live_head: liveHead,
      live_branch: branch,
      proofLayer: layer,
    };
  }

  let liveDiff: string;
  try {
    liveDiff = recomputeDiffSha(opts.repoDir, pinnedBase, pinnedHead);
  } catch (e) {
    return {
      ok: false,
      revalidation: "UNAVAILABLE",
      reason: "REVALIDATION_UNAVAILABLE",
      detail:
        "git_diff_recompute_failed:" +
        (e instanceof Error ? e.message : String(e)),
      markGateStale: false,
      dispatchAllowed: false,
      source: "none",
      proofLayer: layer,
    };
  }
  if (liveDiff !== pinnedDiff) {
    return {
      ok: false,
      revalidation: "MISMATCH",
      reason: "GIT_FALLBACK_DIFF_MISMATCH",
      detail: `${pinnedDiff}!=${liveDiff}`,
      markGateStale: true,
      dispatchAllowed: false,
      source: "GIT_REMOTE_EXACT_FALLBACK",
      live_base_ref: "main",
      live_base_sha: liveMain,
      live_head: liveHead,
      live_branch: branch,
      live_complete_diff_sha256: liveDiff,
      proofLayer: layer,
    };
  }

  return {
    ok: true,
    revalidation: "MATCH",
    reason: "OK",
    markGateStale: false,
    dispatchAllowed: true,
    source: "GIT_REMOTE_EXACT_FALLBACK",
    live_base_ref: "main",
    live_base_sha: liveMain,
    live_head: liveHead,
    live_branch: branch,
    live_complete_diff_sha256: liveDiff,
    proofLayer: layer,
  };
}

/**
 * Optional injectable provider for tests. Production uses origin pr view.
 */
export type ProviderFetcher = (opts: {
  repoDir: string;
  prNumber: number;
}) =>
  | { ok: true; meta: ProviderMeta }
  | { ok: false; unavailable: true; detail: string }
  | { ok: false; unavailable: false; reason: string; detail?: string };

export type GitFallbackFn = (opts: {
  repoDir: string;
  expect: DispatchFreshRevalidateExpect;
}) => DispatchFreshRevalidateResult;

/**
 * Main entry: provider first; UNAVAILABLE → git fallback; MISMATCH → no fallback.
 */
export function freshDispatchRevalidate(opts: {
  repoDir: string;
  expect: DispatchFreshRevalidateExpect;
  /** Diagnostic-only supervisor id corroboration (must equal gate). */
  diagnosticSupervisorReviewId?: string | null;
  fetchProvider?: ProviderFetcher;
  gitFallback?: GitFallbackFn;
}): DispatchFreshRevalidateResult {
  const layer = "POST_GATE_MINT_LIVE_DISPATCH_REVALIDATION" as const;
  const wall = gateAuthorityWalls(opts.expect);
  if (wall) return wall;

  // CLI diagnostic cannot redefine supervisor bind
  if (
    opts.diagnosticSupervisorReviewId != null &&
    String(opts.diagnosticSupervisorReviewId).trim() !== "" &&
    String(opts.diagnosticSupervisorReviewId).trim() !==
      String(opts.expect.supervisorReviewId).trim()
  ) {
    return {
      ok: false,
      revalidation: "MISMATCH",
      reason: "GIT_FALLBACK_SUPERVISOR_BIND_MISMATCH",
      detail: "CLI_DIAGNOSTIC_NE_GATE_SUPERVISOR",
      markGateStale: true,
      dispatchAllowed: false,
      source: "none",
      proofLayer: layer,
    };
  }

  const fetch = opts.fetchProvider || fetchProviderPrView;
  const provider = fetch({
    repoDir: opts.repoDir,
    prNumber: opts.expect.prNumber,
  });

  if (provider.ok) {
    return compareProviderToGate(provider.meta, opts.expect, opts.repoDir);
  }

  // Real provider MISMATCH path is only via ok:true + compare. If provider
  // returns unavailable:false that means a hard parse that is still treated
  // as unavailable observability unless explicitly a mismatch signal.
  if (!provider.unavailable) {
    // Should not use fallback after a demonstrated provider-side mismatch signal
    return {
      ok: false,
      revalidation: "MISMATCH",
      reason: provider.reason || "PROVIDER_MISMATCH",
      detail: provider.detail,
      markGateStale: true,
      dispatchAllowed: false,
      source: "origin-pr-view",
      proofLayer: layer,
    };
  }

  // UNAVAILABLE → strict git-remote exact fallback (never auto-stale here)
  const fallback = opts.gitFallback || gitRemoteExactFallback;
  return fallback({ repoDir: opts.repoDir, expect: opts.expect });
}

/** CLI entry for PowerShell live-dispatch. */
export function runFreshDispatchRevalidateCli(argv: string[]): number {
  function arg(name: string): string {
    const i = argv.indexOf(name);
    if (i < 0 || !argv[i + 1]) throw new Error(`MISSING_ARG ${name}`);
    return argv[i + 1];
  }
  function opt(name: string): string | undefined {
    const i = argv.indexOf(name);
    if (i < 0 || !argv[i + 1]) return undefined;
    return argv[i + 1];
  }

  const expect: DispatchFreshRevalidateExpect = {
    prNumber: Number(arg("--pr")),
    boundHead: arg("--bound-head"),
    boundDiffSha256: arg("--bound-diff"),
    boundBaseRef: arg("--bound-base-ref"),
    boundBaseSha: arg("--bound-base-sha"),
    boundBranch: arg("--bound-branch"),
    supervisorReviewId: arg("--supervisor-review-id"),
    status: arg("--status"),
    consumedAt: opt("--consumed-at") === "null" ? null : opt("--consumed-at"),
    scope: arg("--scope"),
    requestedAction: arg("--requested-action"),
    gateType: opt("--gate-type") || "PR_MERGE",
  };

  const result = freshDispatchRevalidate({
    repoDir: arg("--repo"),
    expect,
    diagnosticSupervisorReviewId: opt("--diagnostic-supervisor-review-id"),
  });

  // Stable JSON for PS ConvertFrom-Json
  const receipt = {
    schemaVersion: 1,
    kind: "discord_live_dispatch_revalidation_receipt_v1",
    proofLayer: result.proofLayer,
    ok: result.ok,
    revalidation: result.revalidation,
    reason: result.reason,
    detail: result.detail || null,
    source: result.source || null,
    markGateStale: result.markGateStale,
    dispatchAllowed: result.dispatchAllowed,
    live_base_ref: result.live_base_ref || null,
    live_base_sha: result.live_base_sha || null,
    live_head: result.live_head || null,
    live_branch: result.live_branch || null,
    live_complete_diff_sha256: result.live_complete_diff_sha256 || null,
    REVALIDATION: result.revalidation,
    REVALIDATION_SOURCE:
      result.source === "GIT_REMOTE_EXACT_FALLBACK"
        ? "GIT_REMOTE_EXACT_FALLBACK"
        : result.source === "origin-pr-view"
          ? "ORIGIN_PR_VIEW"
          : "NONE",
    DISPATCH_ALLOWED: result.dispatchAllowed ? "YES" : "NO",
    GATE_MARK_STALE: result.markGateStale ? "YES" : "NO",
  };
  process.stdout.write(JSON.stringify(receipt) + "\n");
  return result.ok ? 0 : 2;
}

// Allow: npx tsx src/lib/rick-discord-human-gate/dispatch-fresh-revalidate.ts ...
const isDirect =
  typeof process !== "undefined" &&
  process.argv[1] &&
  /dispatch-fresh-revalidate\.(ts|js|mjs|cjs)$/.test(process.argv[1]);
if (isDirect) {
  try {
    process.exitCode = runFreshDispatchRevalidateCli(process.argv.slice(2));
  } catch (e) {
    process.stderr.write(
      (e instanceof Error ? e.message : String(e)) + "\n",
    );
    process.exitCode = 2;
  }
}
