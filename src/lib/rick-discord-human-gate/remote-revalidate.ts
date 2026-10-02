/**
 * Authoritative post-Supervisor remote HEAD / COMPLETE diff / PR base revalidation.
 * Used before gate mint, Discord dispatch, and merge. Never trusts caller-only strings
 * when a repoDir is available — prefers git/origin facts.
 */
import { execFileSync } from "node:child_process";
import {
  assertBranchUnchangedAfterReview,
  assertPrBaseIsMain,
  parsePrBaseFromOriginView,
  REQUIRED_PR_BASE_REF,
} from "./freeze-gates";

export type RemoteBindExpect = {
  prNumber: number | null;
  pinnedRemoteHead: string;
  pinnedCompleteDiffSha256: string;
  pinnedPrBaseRef: string;
  supervisorReviewId?: string | null;
};

export type RemoteRevalidateResult =
  | {
      ok: true;
      remoteHead: string;
      prBaseRef: string;
      completeDiffSha256: string;
      source: "git" | "origin-pr-view" | "caller-verified";
    }
  | {
      ok: false;
      reason:
        | "PR_BASE_REF_REQUIRED"
        | "PR_BASE_REF_NOT_MAIN"
        | "REMOTE_HEAD_MISMATCH"
        | "COMPLETE_DIFF_MISMATCH"
        | "FREEZE_MUTATION_REJECTED"
        | "ORIGIN_PR_VIEW_UNAVAILABLE"
        | "REMOTE_REVALIDATE_FAILED";
      detail?: string;
    };

/** Fail closed: never default missing base to main. */
export function requireExplicitPrBaseRef(
  baseRef: string | null | undefined,
): { ok: true; baseRef: string } | { ok: false; reason: "PR_BASE_REF_REQUIRED" | "PR_BASE_REF_NOT_MAIN"; baseRef: string } {
  if (baseRef == null || String(baseRef).trim() === "") {
    return { ok: false, reason: "PR_BASE_REF_REQUIRED", baseRef: "(empty)" };
  }
  const check = assertPrBaseIsMain(baseRef);
  if (!check.ok) {
    return { ok: false, reason: "PR_BASE_REF_NOT_MAIN", baseRef: check.baseRef };
  }
  return { ok: true, baseRef: check.baseRef };
}

function gitRev(repoDir: string, ref: string): string | null {
  try {
    return execFileSync("git", ["rev-parse", ref], {
      cwd: repoDir,
      encoding: "utf8",
    })
      .trim()
      .toLowerCase();
  } catch {
    return null;
  }
}

function tryOriginPrBase(repoDir: string, prNumber: number): string | null {
  try {
    const out = execFileSync("origin", ["pr", "view", String(prNumber)], {
      cwd: repoDir,
      encoding: "utf8",
      timeout: 30_000,
    });
    return parsePrBaseFromOriginView(out);
  } catch {
    return null;
  }
}

/**
 * Revalidate that the live tip / COMPLETE / PR base still match the Supervisor bind.
 * `currentCompleteDiffSha256` must be computed by the caller from authoritative COMPLETE
 * (or live `git diff --binary --full-index base...HEAD` SHA) — this function compares it.
 */
export function revalidatePostSupervisorRemoteBind(opts: {
  repoDir?: string | null;
  expect: RemoteBindExpect;
  /** Caller-supplied live COMPLETE sha (authoritative artifact or recomputed). */
  currentCompleteDiffSha256: string;
  /** Optional override when git tip is unavailable (tests). */
  currentRemoteHead?: string | null;
  /** Optional override for base when origin view unavailable (tests) — still must be explicit. */
  currentPrBaseRef?: string | null;
  requireOriginPrView?: boolean;
}): RemoteRevalidateResult {
  const baseIn = requireExplicitPrBaseRef(opts.expect.pinnedPrBaseRef);
  if (!baseIn.ok) {
    return { ok: false, reason: baseIn.reason, detail: baseIn.baseRef };
  }

  let liveBase = opts.currentPrBaseRef ?? null;
  let source: "git" | "origin-pr-view" | "caller-verified" = "caller-verified";

  if (opts.repoDir && opts.expect.prNumber != null) {
    const fromOrigin = tryOriginPrBase(opts.repoDir, opts.expect.prNumber);
    if (fromOrigin) {
      liveBase = fromOrigin;
      source = "origin-pr-view";
    } else if (opts.requireOriginPrView) {
      return { ok: false, reason: "ORIGIN_PR_VIEW_UNAVAILABLE" };
    }
  }

  const baseLive = requireExplicitPrBaseRef(liveBase ?? opts.expect.pinnedPrBaseRef);
  if (!baseLive.ok) {
    return { ok: false, reason: baseLive.reason, detail: baseLive.baseRef };
  }
  if (baseLive.baseRef !== REQUIRED_PR_BASE_REF) {
    return { ok: false, reason: "PR_BASE_REF_NOT_MAIN", detail: baseLive.baseRef };
  }
  if (baseLive.baseRef !== baseIn.baseRef) {
    return {
      ok: false,
      reason: "PR_BASE_REF_NOT_MAIN",
      detail: `pinned=${baseIn.baseRef} live=${baseLive.baseRef}`,
    };
  }

  let liveHead = (opts.currentRemoteHead || "").trim().toLowerCase();
  if (opts.repoDir) {
    const tip = gitRev(opts.repoDir, "HEAD");
    if (tip) {
      liveHead = tip;
      if (source !== "origin-pr-view") source = "git";
    }
  }
  if (!liveHead) {
    return {
      ok: false,
      reason: "REMOTE_REVALIDATE_FAILED",
      detail: "currentRemoteHead unavailable",
    };
  }

  const tipCheck = assertBranchUnchangedAfterReview({
    pinnedRemoteHead: opts.expect.pinnedRemoteHead,
    currentRemoteHead: liveHead,
  });
  if (!tipCheck.ok) {
    return {
      ok: false,
      reason: "FREEZE_MUTATION_REJECTED",
      detail: `${tipCheck.pinnedHead}!=${tipCheck.currentHead}`,
    };
  }

  const pinnedDiff = opts.expect.pinnedCompleteDiffSha256.trim().toLowerCase();
  const liveDiff = opts.currentCompleteDiffSha256.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(pinnedDiff) || !/^[0-9a-f]{64}$/.test(liveDiff)) {
    return { ok: false, reason: "COMPLETE_DIFF_MISMATCH", detail: "malformed sha" };
  }
  if (pinnedDiff !== liveDiff) {
    return {
      ok: false,
      reason: "COMPLETE_DIFF_MISMATCH",
      detail: `${pinnedDiff}!=${liveDiff}`,
    };
  }

  return {
    ok: true,
    remoteHead: liveHead,
    prBaseRef: baseLive.baseRef,
    completeDiffSha256: liveDiff,
    source,
  };
}
