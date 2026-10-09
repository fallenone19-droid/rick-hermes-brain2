/**
 * Authoritative post-Supervisor PR/remote revalidation.
 *
 * Live path MUST obtain CURRENT_PR / CURRENT_PR_BASE_REF / CURRENT_PR_BASE_SHA /
 * CURRENT_REMOTE_PR_HEAD from the PR provider (origin pr view --json), then
 * recompute COMPLETE from:
 *   git diff --binary --full-index <pinnedBaseSha>..<fresh-remote-head>
 *
 * Caller strings saying "main" / echoing the pinned COMPLETE never substitute.
 * Short/unresolved SHAs fail closed. Base SHA drift rejects stale approvals.
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import {
  assertBranchUnchangedAfterReview,
  assertPrBaseIsMain,
  parsePrBaseFromOriginView,
  REQUIRED_PR_BASE_REF,
} from "./freeze-gates";
import {
  type AuthoritativePrMetadata,
  type LiveAuthoritativePrMetadata,
  assertFullSha40,
  normalizeAuthoritativeMetadata,
  requireLiveAuthoritativeMetadata,
} from "./authority-source";
import {
  gitRemoteExactFallback,
  type DispatchFreshRevalidateExpect,
  type DispatchFreshRevalidateResult,
} from "./dispatch-fresh-revalidate";
import { PRODUCTION_MERGE_SCOPE } from "./runtime-materialize";
import { ALLOWED_GATED_ACTION_MERGE } from "./types";
import { runOrigin } from "./origin-bin";

export type {
  AuthoritativePrMetadata,
  LiveAuthoritativePrMetadata,
  TestFixtureAuthoritativePrMetadata,
  TestOnlyAuthorityInjection,
} from "./authority-source";

export {
  assertFullSha40,
  requireLiveAuthoritativeMetadata,
  requireTestOnlyAuthoritativeMetadata,
  isTestOnlyAuthorityInjection,
  normalizeAuthoritativeMetadata,
} from "./authority-source";

export type RemoteBindExpect = {
  prNumber: number;
  pinnedRemoteHead: string;
  pinnedCompleteDiffSha256: string;
  pinnedPrBaseRef: string;
  /** Approved/pinned PR base SHA — must equal fresh provider baseSha. */
  pinnedBaseSha: string;
  supervisorReviewId?: string | null;
};

export type RemoteRevalidateResult =
  | {
      ok: true;
      remoteHead: string;
      prBaseRef: string;
      baseSha: string;
      completeDiffSha256: string;
      prNumber: number;
      source: "origin-pr-view" | "test-fixture";
      proofLayer: "POST_APPROVAL_REMOTE_REVALIDATION";
    }
  | {
      ok: false;
      reason:
        | "PR_NUMBER_REQUIRED"
        | "PR_BASE_REF_REQUIRED"
        | "PR_BASE_REF_NOT_MAIN"
        | "PR_BASE_CALLER_MISMATCH"
        | "PR_BASE_SHA_MISMATCH"
        | "PR_BASE_SHA_REQUIRED"
        | "REMOTE_HEAD_MISMATCH"
        | "COMPLETE_DIFF_MISMATCH"
        | "FREEZE_MUTATION_REJECTED"
        | "ORIGIN_PR_VIEW_UNAVAILABLE"
        | "REMOTE_REVALIDATE_FAILED"
        | "REVALIDATE_FETCH_FAILED"
        | "CURRENT_PR_MISMATCH"
        | "AUTHORITATIVE_REMOTE_HEAD_UNRESOLVED"
        | "AUTHORITATIVE_BASE_SHA_UNRESOLVED"
        | "LIVE_AUTHORITY_REJECTS_TEST_FIXTURE"
        | "SUPERVISOR_BIND_MISMATCH";
      detail?: string;
      proofLayer: "POST_APPROVAL_REMOTE_REVALIDATION";
    };

/** Reasons that are fetch/tool/infra — leave gate APPROVED (not STALE). */
export const REVALIDATE_INFRA_UNAVAILABLE_REASONS = new Set<string>([
  "REMOTE_REVALIDATE_FAILED",
  "REVALIDATE_FETCH_FAILED",
  "ORIGIN_PR_VIEW_UNAVAILABLE",
]);

export function isRevalidateInfraUnavailableReason(reason: string): boolean {
  const r = String(reason || "");
  if (REVALIDATE_INFRA_UNAVAILABLE_REASONS.has(r)) return true;
  // Prefixed forms from authorized-merge / CC reports.
  if (r.includes("REVALIDATE_FETCH_FAILED")) return true;
  if (r.includes("REMOTE_REVALIDATE_FAILED")) return true;
  if (r.includes("ORIGIN_PR_VIEW_UNAVAILABLE")) return true;
  return false;
}

/** Three-state AFTER-APPROVE / IMMEDIATELY-BEFORE-MERGE revalidation. */
export type PreMergeRevalidationState = "MATCH" | "MISMATCH" | "UNAVAILABLE";

export type PreMergeAuthoritativeResult = {
  ok: boolean;
  revalidation: PreMergeRevalidationState;
  reason: string;
  detail?: string;
  markGateStale: boolean;
  source?:
    | "origin-pr-view"
    | "GIT_REMOTE_EXACT_FALLBACK"
    | "test-fixture"
    | "none";
  remoteHead?: string;
  prBaseRef?: string;
  baseSha?: string;
  completeDiffSha256?: string;
  prNumber?: number;
  proofLayer: "POST_APPROVAL_REMOTE_REVALIDATION";
};

/** Fail closed: never default missing base to main. */
export function requireExplicitPrBaseRef(
  baseRef: string | null | undefined,
):
  | { ok: true; baseRef: string }
  | {
      ok: false;
      reason: "PR_BASE_REF_REQUIRED" | "PR_BASE_REF_NOT_MAIN";
      baseRef: string;
    } {
  if (baseRef == null || String(baseRef).trim() === "") {
    return { ok: false, reason: "PR_BASE_REF_REQUIRED", baseRef: "(empty)" };
  }
  const check = assertPrBaseIsMain(baseRef);
  if (!check.ok) {
    return { ok: false, reason: check.reason, baseRef: check.baseRef };
  }
  return { ok: true, baseRef: check.baseRef };
}

/**
 * Deterministic PR-head parse from text view.
 * Prefer "Version N of N • <sha> ←" line — never arbitrary first 40-char SHA.
 */
export function parsePrHeadFromOriginView(text: string): string | null {
  const m1 = text.match(
    /Version\s+\d+\s+of\s+\d+\s+•\s+([0-9a-f]{7,40})\s*←/i,
  );
  if (m1) return m1[1].toLowerCase();
  return null;
}

type OriginPrJson = {
  number?: number;
  baseRef?: string;
  baseSha?: string;
  headSha?: string;
  headRef?: string | null;
};

function parseOriginPrJson(raw: string): OriginPrJson | null {
  try {
    const obj = JSON.parse(raw) as OriginPrJson;
    if (!obj || typeof obj !== "object") return null;
    return obj;
  } catch {
    return null;
  }
}

function commitExistsLocally(repoDir: string, sha: string): boolean {
  try {
    execFileSync("git", ["cat-file", "-e", `${sha}^{commit}`], {
      cwd: repoDir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return true;
  } catch {
    return false;
  }
}

function gitFetchQuiet(
  repoDir: string,
  args: string[],
): { ok: boolean; detail: string } {
  try {
    execFileSync("git", ["fetch", "origin", ...args], {
      cwd: repoDir,
      encoding: "utf8",
      timeout: 120_000,
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { ok: true, detail: `fetched ${args.join(" ")}` };
  } catch (e) {
    const err = e as { stderr?: string; message?: string };
    const detail = String(err.stderr || err.message || e).slice(0, 800);
    return { ok: false, detail };
  }
}

/**
 * Ensure base + PR head commits exist locally before COMPLETE recompute.
 * Origin forge often lacks refs/pull/N/head — fetch headRef / SHA instead.
 * Fetch failure is reported (never silent); caller must not mark STALE for it.
 */
export function ensureRevalidationCommitsFetched(opts: {
  repoDir: string;
  baseSha: string;
  headSha: string;
  baseRef?: string | null;
  headRef?: string | null;
  prNumber?: number | null;
}):
  | { ok: true; fetched: string[] }
  | { ok: false; reason: "REVALIDATE_FETCH_FAILED"; detail: string } {
  const fetched: string[] = [];
  const errors: string[] = [];
  const baseRef = String(opts.baseRef || "main").trim() || "main";
  const headRef = String(opts.headRef || "").trim();

  const tryFetch = (label: string, args: string[]) => {
    const r = gitFetchQuiet(opts.repoDir, args);
    if (r.ok) fetched.push(label);
    else errors.push(`${label}:${r.detail}`);
  };

  // Always refresh base ref (main) first.
  tryFetch(`baseRef:${baseRef}`, [baseRef]);
  // Prefer named PR branch (Origin has refs/heads/<headRef>).
  if (headRef) {
    tryFetch(`headRef:${headRef}`, [headRef]);
  }
  // Fetch by exact tip SHA (works on Origin when pull/*/head is absent).
  if (/^[0-9a-f]{40}$/.test(opts.headSha)) {
    tryFetch(`headSha:${opts.headSha.slice(0, 12)}`, [opts.headSha]);
  }
  if (/^[0-9a-f]{40}$/.test(opts.baseSha)) {
    tryFetch(`baseSha:${opts.baseSha.slice(0, 12)}`, [opts.baseSha]);
  }
  // Best-effort GitHub-style / Origin pull refs (may not exist).
  if (opts.prNumber != null && opts.prNumber > 0) {
    tryFetch(`pull/${opts.prNumber}/head`, [
      `+refs/pull/${opts.prNumber}/head:refs/remotes/origin/pr/${opts.prNumber}/head`,
    ]);
    tryFetch(`pull/${opts.prNumber}/merge`, [
      `+refs/pull/${opts.prNumber}/merge:refs/remotes/origin/pr/${opts.prNumber}/merge`,
    ]);
  }

  const baseOk = commitExistsLocally(opts.repoDir, opts.baseSha);
  const headOk = commitExistsLocally(opts.repoDir, opts.headSha);
  if (!baseOk || !headOk) {
    return {
      ok: false,
      reason: "REVALIDATE_FETCH_FAILED",
      detail: [
        `base_present=${baseOk ? "YES" : "NO"}`,
        `head_present=${headOk ? "YES" : "NO"}`,
        `baseSha=${opts.baseSha}`,
        `headSha=${opts.headSha}`,
        `headRef=${headRef || "(none)"}`,
        `fetched=[${fetched.join(",")}]`,
        `errors=[${errors.slice(0, 6).join(" | ")}]`,
      ].join(" "),
    };
  }
  return { ok: true, fetched };
}

/**
 * Fetch authoritative PR metadata from origin pr view --json.
 * Requires full 40-char headSha + baseSha. Never skips comparison on short SHAs.
 */
export function fetchAuthoritativePrMetadata(opts: {
  repoDir: string;
  prNumber: number;
}):
  | { ok: true; meta: LiveAuthoritativePrMetadata }
  | {
      ok: false;
      reason:
        | "ORIGIN_PR_VIEW_UNAVAILABLE"
        | "PR_NUMBER_REQUIRED"
        | "AUTHORITATIVE_REMOTE_HEAD_UNRESOLVED"
        | "AUTHORITATIVE_BASE_SHA_UNRESOLVED";
      detail?: string;
    } {
  if (!Number.isInteger(opts.prNumber) || opts.prNumber <= 0) {
    return { ok: false, reason: "PR_NUMBER_REQUIRED" };
  }
  try {
    const view = runOrigin(
      [
        "pr",
        "view",
        String(opts.prNumber),
        "--json",
        "number,baseRef,baseSha,headSha,headRef",
      ],
      { cwd: opts.repoDir },
    );
    if (view.code !== 0) {
      return {
        ok: false,
        reason: "ORIGIN_PR_VIEW_UNAVAILABLE",
        detail: `exit=${view.code} stderr=${(view.stderr || "").slice(0, 400)} bin=${view.bin}`,
      };
    }

    const parsed = parseOriginPrJson(view.stdout);
    if (!parsed) {
      // Fallback: text view — still require expandable full SHA
      const textView = runOrigin(["pr", "view", String(opts.prNumber)], {
        cwd: opts.repoDir,
      });
      if (textView.code !== 0) {
        return {
          ok: false,
          reason: "ORIGIN_PR_VIEW_UNAVAILABLE",
          detail: `text_exit=${textView.code} stderr=${(textView.stderr || "").slice(0, 400)}`,
        };
      }
      const textOut = textView.stdout;
      const baseRef = parsePrBaseFromOriginView(textOut);
      const shortHead = parsePrHeadFromOriginView(textOut);
      if (!baseRef || !shortHead) {
        return {
          ok: false,
          reason: "ORIGIN_PR_VIEW_UNAVAILABLE",
          detail: `base=${baseRef || "?"} head=${shortHead || "?"}`,
        };
      }
      let remoteHead = shortHead;
      if (remoteHead.length < 40) {
        try {
          const full = execFileSync("git", ["rev-parse", remoteHead], {
            cwd: opts.repoDir,
            encoding: "utf8",
          })
            .trim()
            .toLowerCase();
          if (/^[0-9a-f]{40}$/.test(full) && full.startsWith(remoteHead)) {
            remoteHead = full;
          }
        } catch {
          return {
            ok: false,
            reason: "AUTHORITATIVE_REMOTE_HEAD_UNRESOLVED",
            detail: shortHead,
          };
        }
      }
      if (!/^[0-9a-f]{40}$/.test(remoteHead)) {
        return {
          ok: false,
          reason: "AUTHORITATIVE_REMOTE_HEAD_UNRESOLVED",
          detail: remoteHead,
        };
      }
      // Text fallback cannot prove baseSha — fail closed
      return {
        ok: false,
        reason: "AUTHORITATIVE_BASE_SHA_UNRESOLVED",
        detail: "origin pr view --json baseSha required",
      };
    }

    const baseRef = String(parsed.baseRef || "").trim();
    if (!baseRef) {
      return {
        ok: false,
        reason: "ORIGIN_PR_VIEW_UNAVAILABLE",
        detail: "baseRef missing from --json",
      };
    }

    const remoteHead = String(parsed.headSha || "")
      .trim()
      .toLowerCase();
    if (!/^[0-9a-f]{40}$/.test(remoteHead)) {
      return {
        ok: false,
        reason: "AUTHORITATIVE_REMOTE_HEAD_UNRESOLVED",
        detail: parsed.headSha || "(empty)",
      };
    }

    const baseSha = String(parsed.baseSha || "")
      .trim()
      .toLowerCase();
    if (!/^[0-9a-f]{40}$/.test(baseSha)) {
      return {
        ok: false,
        reason: "AUTHORITATIVE_BASE_SHA_UNRESOLVED",
        detail: parsed.baseSha || "(empty)",
      };
    }

    const prNumber =
      typeof parsed.number === "number" ? parsed.number : opts.prNumber;
    const headRef = String(parsed.headRef || "").trim() || null;

    // Best-effort: bring commits into the canonical repo before COMPLETE.
    // Failure is not fatal here — revalidatePostSupervisorRemoteBind will
    // hard-require fetch and surface REVALIDATE_FETCH_FAILED (UNAVAILABLE).
    ensureRevalidationCommitsFetched({
      repoDir: opts.repoDir,
      baseSha,
      headSha: remoteHead,
      baseRef,
      headRef,
      prNumber,
    });

    return {
      ok: true,
      meta: {
        prNumber,
        baseRef,
        baseSha,
        remoteHead,
        headRef,
        source: "origin-pr-view",
      },
    };
  } catch (e) {
    return {
      ok: false,
      reason: "ORIGIN_PR_VIEW_UNAVAILABLE",
      detail: e instanceof Error ? e.message : String(e),
    };
  }
}

/** Independently recompute COMPLETE SHA from authoritative base..remoteHead. */
export function recomputeCompleteDiffSha256(opts: {
  repoDir: string;
  baseCommit: string;
  remoteHead: string;
  /** When set, fetch PR branch/base before diff (required on PC wake). */
  ensureFetched?: {
    baseRef?: string | null;
    headRef?: string | null;
    prNumber?: number | null;
  };
}): string {
  if (opts.ensureFetched) {
    const fetched = ensureRevalidationCommitsFetched({
      repoDir: opts.repoDir,
      baseSha: opts.baseCommit,
      headSha: opts.remoteHead,
      baseRef: opts.ensureFetched.baseRef,
      headRef: opts.ensureFetched.headRef,
      prNumber: opts.ensureFetched.prNumber,
    });
    if (!fetched.ok) {
      const err = new Error(
        `REVALIDATE_FETCH_FAILED ${fetched.detail}`,
      ) as Error & { code?: string };
      err.code = "REVALIDATE_FETCH_FAILED";
      throw err;
    }
  }
  try {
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
        `${opts.baseCommit}..${opts.remoteHead}`,
      ],
      { cwd: opts.repoDir, maxBuffer: 64 * 1024 * 1024 },
    );
    return createHash("sha256").update(diff).digest("hex");
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/Invalid revision range|unknown revision|bad object/i.test(msg)) {
      const err = new Error(
        `REVALIDATE_FETCH_FAILED git_diff_missing_objects ${msg.slice(0, 500)}`,
      ) as Error & { code?: string };
      err.code = "REVALIDATE_FETCH_FAILED";
      throw err;
    }
    throw e;
  }
}

export type RevalidateMode = "live" | "test";

/**
 * Live revalidation — authoritative metadata required.
 * LIVE mode rejects source=test-fixture.
 * COMPLETE is recomputed here — never accept caller echo of pinned hash as "current".
 * Fresh provider baseSha MUST equal pinnedBaseSha (stale approval on moved base → reject).
 */
export function revalidatePostSupervisorRemoteBind(opts: {
  repoDir: string;
  expect: RemoteBindExpect;
  /** Authoritative observation — NOT caller-asserted strings. */
  authoritative: AuthoritativePrMetadata;
  /** Optional caller claim; if present and differs from authoritative base → reject. */
  callerClaimedPrBaseRef?: string | null;
  /**
   * live (default): require origin-pr-view; reject test-fixture.
   * test: allow test-fixture only.
   */
  mode?: RevalidateMode;
}): RemoteRevalidateResult {
  const layer = "POST_APPROVAL_REMOTE_REVALIDATION" as const;
  const mode: RevalidateMode = opts.mode ?? "live";

  if (!Number.isInteger(opts.expect.prNumber) || opts.expect.prNumber <= 0) {
    return { ok: false, reason: "PR_NUMBER_REQUIRED", proofLayer: layer };
  }
  if (opts.authoritative.prNumber !== opts.expect.prNumber) {
    return {
      ok: false,
      reason: "CURRENT_PR_MISMATCH",
      detail: `${opts.authoritative.prNumber}!=${opts.expect.prNumber}`,
      proofLayer: layer,
    };
  }

  let authMeta: AuthoritativePrMetadata;
  try {
    if (mode === "live") {
      authMeta = requireLiveAuthoritativeMetadata(opts.authoritative);
    } else {
      if (opts.authoritative.source !== "test-fixture") {
        return {
          ok: false,
          reason: "ORIGIN_PR_VIEW_UNAVAILABLE",
          detail: "test mode requires source=test-fixture",
          proofLayer: layer,
        };
      }
      authMeta = normalizeAuthoritativeMetadata(opts.authoritative);
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg.startsWith("LIVE_AUTHORITY_REJECTS_TEST_FIXTURE")) {
      return {
        ok: false,
        reason: "LIVE_AUTHORITY_REJECTS_TEST_FIXTURE",
        detail: msg,
        proofLayer: layer,
      };
    }
    if (msg.startsWith("AUTHORITATIVE_REMOTE_HEAD_UNRESOLVED")) {
      return {
        ok: false,
        reason: "AUTHORITATIVE_REMOTE_HEAD_UNRESOLVED",
        detail: msg,
        proofLayer: layer,
      };
    }
    if (msg.startsWith("AUTHORITATIVE_BASE_SHA_UNRESOLVED")) {
      return {
        ok: false,
        reason: "AUTHORITATIVE_BASE_SHA_UNRESOLVED",
        detail: msg,
        proofLayer: layer,
      };
    }
    return {
      ok: false,
      reason: "REMOTE_REVALIDATE_FAILED",
      detail: msg,
      proofLayer: layer,
    };
  }

  const authBase = requireExplicitPrBaseRef(authMeta.baseRef);
  if (!authBase.ok) {
    return {
      ok: false,
      reason: authBase.reason,
      detail: authBase.baseRef,
      proofLayer: layer,
    };
  }
  if (authBase.baseRef !== REQUIRED_PR_BASE_REF) {
    return {
      ok: false,
      reason: "PR_BASE_REF_NOT_MAIN",
      detail: authBase.baseRef,
      proofLayer: layer,
    };
  }

  if (
    opts.callerClaimedPrBaseRef != null &&
    String(opts.callerClaimedPrBaseRef).trim() !== "" &&
    String(opts.callerClaimedPrBaseRef).trim() !== authBase.baseRef
  ) {
    return {
      ok: false,
      reason: "PR_BASE_CALLER_MISMATCH",
      detail: `caller=${opts.callerClaimedPrBaseRef} authoritative=${authBase.baseRef}`,
      proofLayer: layer,
    };
  }

  const pinnedBase = requireExplicitPrBaseRef(opts.expect.pinnedPrBaseRef);
  if (!pinnedBase.ok) {
    return {
      ok: false,
      reason: pinnedBase.reason,
      detail: pinnedBase.baseRef,
      proofLayer: layer,
    };
  }
  if (pinnedBase.baseRef !== authBase.baseRef) {
    return {
      ok: false,
      reason: "PR_BASE_REF_NOT_MAIN",
      detail: `pinned=${pinnedBase.baseRef} live=${authBase.baseRef}`,
      proofLayer: layer,
    };
  }

  let pinnedBaseSha: string;
  try {
    pinnedBaseSha = assertFullSha40(
      opts.expect.pinnedBaseSha,
      "PR_BASE_SHA_REQUIRED",
    );
  } catch (e) {
    return {
      ok: false,
      reason: "PR_BASE_SHA_REQUIRED",
      detail: e instanceof Error ? e.message : String(e),
      proofLayer: layer,
    };
  }

  // Exact base authority: CURRENT base must equal the bound base recorded at
  // approval. Main advancement is NOT a silent authority widening.
  // Caller may classify STALE_BASE_ADVANCED and prepare reconciliation separately.
  if (authMeta.baseSha !== pinnedBaseSha) {
    return {
      ok: false,
      reason: "PR_BASE_SHA_MISMATCH",
      detail: `pinned=${pinnedBaseSha} live=${authMeta.baseSha}`,
      proofLayer: layer,
    };
  }

  const remoteHead = authMeta.remoteHead;

  const tipCheck = assertBranchUnchangedAfterReview({
    pinnedRemoteHead: opts.expect.pinnedRemoteHead,
    currentRemoteHead: remoteHead,
  });
  if (!tipCheck.ok) {
    return {
      ok: false,
      reason: "FREEZE_MUTATION_REJECTED",
      detail: `${tipCheck.pinnedHead}!=${tipCheck.currentHead}`,
      proofLayer: layer,
    };
  }

  // Independently recompute against pinned (== live) baseSha — NEVER echo pinned COMPLETE.
  // Must fetch PR branch + base into the canonical repo first (PC wake often lacks tip).
  const headRef =
    opts.authoritative.source === "origin-pr-view"
      ? opts.authoritative.headRef
      : null;
  let liveDiff: string;
  try {
    liveDiff = recomputeCompleteDiffSha256({
      repoDir: opts.repoDir,
      baseCommit: pinnedBaseSha,
      remoteHead,
      ensureFetched: {
        baseRef: authBase.baseRef,
        headRef,
        prNumber: opts.expect.prNumber,
      },
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "recompute failed";
    const code =
      e && typeof e === "object" && "code" in e
        ? String((e as { code?: string }).code || "")
        : "";
    if (
      code === "REVALIDATE_FETCH_FAILED" ||
      msg.includes("REVALIDATE_FETCH_FAILED") ||
      /Invalid revision range/i.test(msg)
    ) {
      return {
        ok: false,
        reason: "REVALIDATE_FETCH_FAILED",
        detail: msg.slice(0, 1200),
        proofLayer: layer,
      };
    }
    return {
      ok: false,
      reason: "REMOTE_REVALIDATE_FAILED",
      detail: msg.slice(0, 1200),
      proofLayer: layer,
    };
  }

  const pinnedDiff = opts.expect.pinnedCompleteDiffSha256.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(pinnedDiff) || !/^[0-9a-f]{64}$/.test(liveDiff)) {
    return {
      ok: false,
      reason: "COMPLETE_DIFF_MISMATCH",
      detail: "malformed sha",
      proofLayer: layer,
    };
  }
  if (pinnedDiff !== liveDiff) {
    return {
      ok: false,
      reason: "COMPLETE_DIFF_MISMATCH",
      detail: `${pinnedDiff}!=${liveDiff}`,
      proofLayer: layer,
    };
  }

  if (
    opts.expect.supervisorReviewId != null &&
    String(opts.expect.supervisorReviewId).trim() !== ""
  ) {
    // Gate supervisor bind is authority; diagnostic/caller must not redefine.
    // When present on expect, require non-empty (caller supplies from gate).
    const sid = String(opts.expect.supervisorReviewId).trim();
    if (!/^sup_[a-f0-9]+$/i.test(sid) && !/^rev_/.test(sid) && sid.length < 8) {
      return {
        ok: false,
        reason: "SUPERVISOR_BIND_MISMATCH",
        detail: "supervisor_review_id_malformed",
        proofLayer: layer,
      };
    }
  }

  return {
    ok: true,
    remoteHead,
    prBaseRef: authBase.baseRef,
    baseSha: authMeta.baseSha,
    completeDiffSha256: liveDiff,
    prNumber: authMeta.prNumber,
    source: authMeta.source,
    proofLayer: layer,
  };
}

/**
 * Canonical AFTER-APPROVE / IMMEDIATELY-BEFORE-MERGE revalidation (three-state).
 * Provider first; UNAVAILABLE → strict git-remote exact fallback; MISMATCH → no fallback.
 * Does NOT mark gates itself — caller decides stale from markGateStale flag.
 */
export function preMergeAuthoritativeRevalidate(opts: {
  repoDir: string;
  expect: RemoteBindExpect & {
    boundBranch: string;
    scope: string;
    requestedAction: string;
  };
  callerClaimedPrBaseRef?: string | null;
  mode?: RevalidateMode;
  /** Injected provider for tests — when omitted uses fetchAuthoritativePrMetadata. */
  fetchProvider?: typeof fetchAuthoritativePrMetadata;
  /** Injected git fallback for tests. */
  gitFallback?: (args: {
    repoDir: string;
    expect: DispatchFreshRevalidateExpect;
  }) => DispatchFreshRevalidateResult;
}): PreMergeAuthoritativeResult {
  const layer = "POST_APPROVAL_REMOTE_REVALIDATION" as const;
  const mode: RevalidateMode = opts.mode ?? "live";

  if (mode === "test") {
    return {
      ok: false,
      revalidation: "UNAVAILABLE",
      reason: "REMOTE_REVALIDATE_FAILED",
      detail:
        "preMergeAuthoritativeRevalidate is live-path; use fixture bind in test mode",
      markGateStale: false,
      source: "none",
      proofLayer: layer,
    };
  }

  if (!opts.expect.supervisorReviewId?.trim()) {
    return {
      ok: false,
      revalidation: "MISMATCH",
      reason: "SUPERVISOR_BIND_MISMATCH",
      detail: "supervisor_review_id_required",
      markGateStale: true,
      source: "none",
      proofLayer: layer,
    };
  }

  const fetch = opts.fetchProvider || fetchAuthoritativePrMetadata;
  const auth = fetch({
    repoDir: opts.repoDir,
    prNumber: opts.expect.prNumber,
  });

  if (auth.ok) {
    const rev = revalidatePostSupervisorRemoteBind({
      repoDir: opts.repoDir,
      expect: opts.expect,
      authoritative: auth.meta,
      callerClaimedPrBaseRef: opts.callerClaimedPrBaseRef,
      mode: "live",
    });
    if (rev.ok) {
      return {
        ok: true,
        revalidation: "MATCH",
        reason: "OK",
        markGateStale: false,
        source: "origin-pr-view",
        remoteHead: rev.remoteHead,
        prBaseRef: rev.prBaseRef,
        baseSha: rev.baseSha,
        completeDiffSha256: rev.completeDiffSha256,
        prNumber: rev.prNumber,
        proofLayer: layer,
      };
    }
    // Fetch/tool/infra → UNAVAILABLE (leave APPROVED). Real bind drift → STALE.
    if (isRevalidateInfraUnavailableReason(rev.reason)) {
      return {
        ok: false,
        revalidation: "UNAVAILABLE",
        reason: rev.reason,
        detail: rev.detail,
        markGateStale: false,
        source: "origin-pr-view",
        proofLayer: layer,
      };
    }
    return {
      ok: false,
      revalidation: "MISMATCH",
      reason: rev.reason,
      detail: rev.detail,
      markGateStale: true,
      source: "origin-pr-view",
      proofLayer: layer,
    };
  }

  if (auth.reason === "ORIGIN_PR_VIEW_UNAVAILABLE") {
    const expectGate: DispatchFreshRevalidateExpect = {
      prNumber: opts.expect.prNumber,
      boundHead: opts.expect.pinnedRemoteHead,
      boundDiffSha256: opts.expect.pinnedCompleteDiffSha256,
      boundBaseRef: opts.expect.pinnedPrBaseRef,
      boundBaseSha: opts.expect.pinnedBaseSha,
      boundBranch: opts.expect.boundBranch,
      supervisorReviewId: String(opts.expect.supervisorReviewId),
      status: "PENDING",
      consumedAt: null,
      scope: opts.expect.scope || PRODUCTION_MERGE_SCOPE,
      requestedAction: opts.expect.requestedAction || ALLOWED_GATED_ACTION_MERGE,
      gateType: "PR_MERGE",
    };
    const fallback = (opts.gitFallback || gitRemoteExactFallback)({
      repoDir: opts.repoDir,
      expect: expectGate,
    });

    if (fallback.ok && fallback.revalidation === "MATCH") {
      return {
        ok: true,
        revalidation: "MATCH",
        reason: "OK",
        markGateStale: false,
        source: "GIT_REMOTE_EXACT_FALLBACK",
        remoteHead: fallback.live_head,
        prBaseRef: fallback.live_base_ref,
        baseSha: fallback.live_base_sha,
        completeDiffSha256: fallback.live_complete_diff_sha256,
        prNumber: opts.expect.prNumber,
        proofLayer: layer,
      };
    }
    if (fallback.revalidation === "MISMATCH") {
      return {
        ok: false,
        revalidation: "MISMATCH",
        reason: fallback.reason,
        detail: fallback.detail,
        markGateStale: true,
        source: "GIT_REMOTE_EXACT_FALLBACK",
        proofLayer: layer,
      };
    }
    return {
      ok: false,
      revalidation: "UNAVAILABLE",
      reason: "ORIGIN_PR_VIEW_UNAVAILABLE",
      detail: fallback.detail || auth.detail || "provider_and_git_unavailable",
      markGateStale: false,
      source: "none",
      proofLayer: layer,
    };
  }

  if (
    auth.reason === "AUTHORITATIVE_REMOTE_HEAD_UNRESOLVED" ||
    auth.reason === "AUTHORITATIVE_BASE_SHA_UNRESOLVED"
  ) {
    return {
      ok: false,
      revalidation: "MISMATCH",
      reason: auth.reason,
      detail: auth.detail,
      markGateStale: true,
      source: "origin-pr-view",
      proofLayer: layer,
    };
  }

  return {
    ok: false,
    revalidation: "UNAVAILABLE",
    reason: auth.reason,
    detail: auth.detail,
    markGateStale: false,
    source: "none",
    proofLayer: layer,
  };
}
