/**
 * Authoritative post-Supervisor PR/remote revalidation.
 *
 * Live path MUST obtain CURRENT_PR / CURRENT_PR_BASE / CURRENT_REMOTE_PR_HEAD
 * from the PR provider (origin pr view), then recompute COMPLETE from:
 *   git diff --binary --full-index <baseCommit>..<fresh-remote-head>
 *
 * Caller strings saying "main" / echoing the pinned COMPLETE never substitute.
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import {
  assertBranchUnchangedAfterReview,
  assertPrBaseIsMain,
  parsePrBaseFromOriginView,
  REQUIRED_PR_BASE_REF,
} from "./freeze-gates";

export type RemoteBindExpect = {
  prNumber: number;
  pinnedRemoteHead: string;
  pinnedCompleteDiffSha256: string;
  pinnedPrBaseRef: string;
  supervisorReviewId?: string | null;
  /** Merge-base / origin main tip used for COMPLETE recomputation. */
  authoritativeBaseCommit: string;
};

export type AuthoritativePrMetadata = {
  prNumber: number;
  baseRef: string;
  remoteHead: string;
  source: "origin-pr-view" | "test-fixture";
};

export type RemoteRevalidateResult =
  | {
      ok: true;
      remoteHead: string;
      prBaseRef: string;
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
        | "REMOTE_HEAD_MISMATCH"
        | "COMPLETE_DIFF_MISMATCH"
        | "FREEZE_MUTATION_REJECTED"
        | "ORIGIN_PR_VIEW_UNAVAILABLE"
        | "REMOTE_REVALIDATE_FAILED"
        | "CURRENT_PR_MISMATCH";
      detail?: string;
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

export function parsePrHeadFromOriginView(text: string): string | null {
  // "Version N of N • <shortSha> ← <base>" or full 40-char
  const m1 = text.match(
    /Version\s+\d+\s+of\s+\d+\s+•\s+([0-9a-f]{7,40})\s*←/i,
  );
  if (m1) return m1[1].toLowerCase();
  const m2 = text.match(/\b([0-9a-f]{40})\b/);
  if (m2) return m2[1].toLowerCase();
  return null;
}

export function fetchAuthoritativePrMetadata(opts: {
  repoDir: string;
  prNumber: number;
}):
  | { ok: true; meta: AuthoritativePrMetadata }
  | { ok: false; reason: "ORIGIN_PR_VIEW_UNAVAILABLE" | "PR_NUMBER_REQUIRED"; detail?: string } {
  if (!Number.isInteger(opts.prNumber) || opts.prNumber <= 0) {
    return { ok: false, reason: "PR_NUMBER_REQUIRED" };
  }
  try {
    // Fresh observation — fetch PR tip ref when present
    try {
      execFileSync("git", ["fetch", "origin", `pull/${opts.prNumber}/head`], {
        cwd: opts.repoDir,
        encoding: "utf8",
        timeout: 60_000,
        stdio: ["ignore", "pipe", "pipe"],
      });
    } catch {
      // fetch may fail on Origin forge; still parse pr view
    }
    const out = execFileSync("origin", ["pr", "view", String(opts.prNumber)], {
      cwd: opts.repoDir,
      encoding: "utf8",
      timeout: 30_000,
    });
    const baseRef = parsePrBaseFromOriginView(out);
    let remoteHead = parsePrHeadFromOriginView(out);
    // Prefer full SHA from fetched pull ref when short SHA from view
    if (remoteHead && remoteHead.length < 40) {
      try {
        const full = execFileSync(
          "git",
          ["rev-parse", `origin/pull/${opts.prNumber}/head`],
          { cwd: opts.repoDir, encoding: "utf8" },
        )
          .trim()
          .toLowerCase();
        if (full.startsWith(remoteHead)) remoteHead = full;
      } catch {
        try {
          const full = execFileSync("git", ["rev-parse", remoteHead], {
            cwd: opts.repoDir,
            encoding: "utf8",
          })
            .trim()
            .toLowerCase();
          if (/^[0-9a-f]{40}$/.test(full)) remoteHead = full;
        } catch {
          /* keep short — caller may expand */
        }
      }
    }
    // Also try branch tip from PR head ref name in view
    const branchMatch = out.match(
      /•\s+(cursor\/[A-Za-z0-9._\/-]+)\s*→/i,
    );
    if ((!remoteHead || remoteHead.length < 40) && branchMatch) {
      try {
        execFileSync("git", ["fetch", "origin", branchMatch[1]], {
          cwd: opts.repoDir,
          encoding: "utf8",
          timeout: 60_000,
          stdio: ["ignore", "pipe", "pipe"],
        });
        remoteHead = execFileSync(
          "git",
          ["rev-parse", `origin/${branchMatch[1]}`],
          { cwd: opts.repoDir, encoding: "utf8" },
        )
          .trim()
          .toLowerCase();
      } catch {
        /* ignore */
      }
    }
    if (!baseRef || !remoteHead) {
      return {
        ok: false,
        reason: "ORIGIN_PR_VIEW_UNAVAILABLE",
        detail: `base=${baseRef || "?"} head=${remoteHead || "?"}`,
      };
    }
    return {
      ok: true,
      meta: {
        prNumber: opts.prNumber,
        baseRef,
        remoteHead,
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
}): string {
  const diff = execFileSync(
    "git",
    [
      "diff",
      "--binary",
      "--full-index",
      `${opts.baseCommit}..${opts.remoteHead}`,
    ],
    { cwd: opts.repoDir, maxBuffer: 64 * 1024 * 1024 },
  );
  return createHash("sha256").update(diff).digest("hex");
}

/**
 * Live revalidation — authoritative metadata required.
 * `authoritative` must come from fetchAuthoritativePrMetadata (or test-fixture).
 * COMPLETE is recomputed here — never accept caller echo of pinned hash as "current".
 */
export function revalidatePostSupervisorRemoteBind(opts: {
  repoDir: string;
  expect: RemoteBindExpect;
  /** Authoritative observation — NOT caller-asserted strings. */
  authoritative: AuthoritativePrMetadata;
  /** Optional caller claim; if present and differs from authoritative base → reject. */
  callerClaimedPrBaseRef?: string | null;
}): RemoteRevalidateResult {
  const layer = "POST_APPROVAL_REMOTE_REVALIDATION" as const;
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
  if (opts.authoritative.source === "origin-pr-view" || opts.authoritative.source === "test-fixture") {
    /* ok */
  } else {
    return {
      ok: false,
      reason: "ORIGIN_PR_VIEW_UNAVAILABLE",
      detail: "authoritative source missing",
      proofLayer: layer,
    };
  }

  const authBase = requireExplicitPrBaseRef(opts.authoritative.baseRef);
  if (!authBase.ok) {
    return { ok: false, reason: authBase.reason, detail: authBase.baseRef, proofLayer: layer };
  }
  if (authBase.baseRef !== REQUIRED_PR_BASE_REF) {
    return {
      ok: false,
      reason: "PR_BASE_REF_NOT_MAIN",
      detail: authBase.baseRef,
      proofLayer: layer,
    };
  }

  // Caller saying "main" cannot override authoritative non-main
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
    return { ok: false, reason: pinnedBase.reason, detail: pinnedBase.baseRef, proofLayer: layer };
  }
  if (pinnedBase.baseRef !== authBase.baseRef) {
    return {
      ok: false,
      reason: "PR_BASE_REF_NOT_MAIN",
      detail: `pinned=${pinnedBase.baseRef} live=${authBase.baseRef}`,
      proofLayer: layer,
    };
  }

  let remoteHead = opts.authoritative.remoteHead.trim().toLowerCase();
  if (!/^[0-9a-f]{40}$/.test(remoteHead)) {
    // expand short SHA via git
    try {
      remoteHead = execFileSync("git", ["rev-parse", remoteHead], {
        cwd: opts.repoDir,
        encoding: "utf8",
      })
        .trim()
        .toLowerCase();
    } catch {
      return {
        ok: false,
        reason: "REMOTE_REVALIDATE_FAILED",
        detail: `remote head not full sha: ${remoteHead}`,
        proofLayer: layer,
      };
    }
  }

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

  // Independently recompute — NEVER echo pinned COMPLETE as current
  let liveDiff: string;
  try {
    liveDiff = recomputeCompleteDiffSha256({
      repoDir: opts.repoDir,
      baseCommit: opts.expect.authoritativeBaseCommit,
      remoteHead,
    });
  } catch (e) {
    return {
      ok: false,
      reason: "REMOTE_REVALIDATE_FAILED",
      detail: e instanceof Error ? e.message : "recompute failed",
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

  return {
    ok: true,
    remoteHead,
    prBaseRef: authBase.baseRef,
    completeDiffSha256: liveDiff,
    prNumber: opts.authoritative.prNumber,
    source: opts.authoritative.source,
    proofLayer: layer,
  };
}
