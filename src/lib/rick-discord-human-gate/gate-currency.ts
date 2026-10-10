/**
 * Currency checks for PR_MERGE gates before materialize / auto-dispatch.
 * Skip + mark SUPERSEDED (status STALE) when:
 *   - PR is merged or closed
 *   - bound_head != current PR tip
 *   - bound_base_sha != current origin/main
 *
 * HOURLY_UNATTENDED_POLLING=OFF. Never posts superseded gates.
 */
import { runOrigin } from "./origin-bin";
import { resolveOriginMainSha } from "./stale-base-reconciliation";
import type { DiscordHumanGate } from "./types";

export const GATE_SUPERSEDED_PR_MERGED = "GATE_SUPERSEDED_PR_MERGED" as const;
export const GATE_SUPERSEDED_PR_CLOSED = "GATE_SUPERSEDED_PR_CLOSED" as const;
export const GATE_SUPERSEDED_HEAD_NOT_PR_TIP =
  "GATE_SUPERSEDED_HEAD_NOT_PR_TIP" as const;
export const GATE_SUPERSEDED_BASE_NOT_ORIGIN_MAIN =
  "GATE_SUPERSEDED_BASE_NOT_ORIGIN_MAIN" as const;

export const APPROVED_HEAD_ON_ORIGIN_MAIN = "APPROVED_HEAD_ON_ORIGIN_MAIN" as const;
export const APPROVED_MERGE_IN_FLIGHT = "APPROVED_MERGE_IN_FLIGHT" as const;

export type GateCurrencyFailReason =
  | typeof GATE_SUPERSEDED_PR_MERGED
  | typeof GATE_SUPERSEDED_PR_CLOSED
  | typeof GATE_SUPERSEDED_HEAD_NOT_PR_TIP
  | typeof GATE_SUPERSEDED_BASE_NOT_ORIGIN_MAIN
  | typeof APPROVED_HEAD_ON_ORIGIN_MAIN
  | typeof APPROVED_MERGE_IN_FLIGHT
  | "ORIGIN_MAIN_UNRESOLVED"
  | "ORIGIN_PR_VIEW_UNAVAILABLE"
  | "PR_NUMBER_REQUIRED"
  | "NOT_PR_MERGE_GATE"
  | "STALE_NOT_ON_MAIN";

export type GateCurrencyResult =
  | {
      ok: true;
      origin_main_sha: string;
      pr_status: string;
      pr_head_sha: string;
    }
  | {
      ok: false;
      supersede: boolean;
      /** Bound head is the merged PR tip. Consume and post-land sync. Do not STALE. */
      reconcileConsumed?: boolean;
      reason: GateCurrencyFailReason;
      detail?: string;
      origin_main_sha?: string | null;
      pr_status?: string | null;
      pr_head_sha?: string | null;
    };

export type PrCurrencySnapshot = {
  status: string;
  headSha: string;
  baseSha: string;
  baseRef: string;
};

export function isSupersedeCurrencyReason(reason: string): boolean {
  return (
    reason === GATE_SUPERSEDED_PR_MERGED ||
    reason === GATE_SUPERSEDED_PR_CLOSED ||
    reason === GATE_SUPERSEDED_HEAD_NOT_PR_TIP ||
    reason === GATE_SUPERSEDED_BASE_NOT_ORIGIN_MAIN
  );
}

export function fetchPrCurrencySnapshot(opts: {
  repoDir: string;
  prNumber: number;
}):
  | { ok: true; snap: PrCurrencySnapshot }
  | { ok: false; reason: "ORIGIN_PR_VIEW_UNAVAILABLE"; detail?: string } {
  if (!Number.isInteger(opts.prNumber) || opts.prNumber <= 0) {
    return {
      ok: false,
      reason: "ORIGIN_PR_VIEW_UNAVAILABLE",
      detail: "PR_NUMBER_REQUIRED",
    };
  }
  const view = runOrigin(
    [
      "pr",
      "view",
      String(opts.prNumber),
      "--json",
      "number,status,headSha,baseSha,baseRef",
    ],
    { cwd: opts.repoDir },
  );
  if (view.code !== 0) {
    return {
      ok: false,
      reason: "ORIGIN_PR_VIEW_UNAVAILABLE",
      detail: `exit=${view.code} ${(view.stderr || view.stdout).slice(0, 300)}`,
    };
  }
  try {
    const j = JSON.parse(view.stdout) as Record<string, unknown>;
    const status = String(j.status || "")
      .trim()
      .toLowerCase();
    const headSha = String(j.headSha || "")
      .trim()
      .toLowerCase();
    const baseSha = String(j.baseSha || "")
      .trim()
      .toLowerCase();
    const baseRef = String(j.baseRef || "").trim();
    if (!status || !/^[0-9a-f]{40}$/.test(headSha)) {
      return {
        ok: false,
        reason: "ORIGIN_PR_VIEW_UNAVAILABLE",
        detail: `status=${status || "?"} head=${headSha || "?"}`,
      };
    }
    return {
      ok: true,
      snap: { status, headSha, baseSha, baseRef },
    };
  } catch (e) {
    return {
      ok: false,
      reason: "ORIGIN_PR_VIEW_UNAVAILABLE",
      detail: e instanceof Error ? e.message : String(e),
    };
  }
}

/**
 * Assess whether a PENDING PR_MERGE gate is still current for dispatch.
 * Inject originMainSha / prSnap for tests (skip live origin/git).
 */
function isApprovedOrMerging(gate: DiscordHumanGate): boolean {
  return (gate.status || "") === "APPROVED";
}

/** STALE only because a poll saw main move during our own merge. */
export function isPollMergeRaceStale(gate: DiscordHumanGate): boolean {
  if (gate.status !== "STALE") return false;
  return (
    gate.stale_reason === GATE_SUPERSEDED_BASE_NOT_ORIGIN_MAIN ||
    gate.stale_reason === "MERGED_REQUIRES_RECONCILIATION"
  );
}

export function assessPrMergeGateCurrency(opts: {
  gate: DiscordHumanGate;
  repoDir: string;
  originMainSha?: string | null;
  prSnap?: PrCurrencySnapshot | null;
  /** Test/poll injection: bound_head is an ancestor of origin/main. */
  headContainedInOriginMain?: boolean;
}): GateCurrencyResult {
  const g = opts.gate;
  if (g.gate_type !== "PR_MERGE") {
    return {
      ok: false,
      supersede: false,
      reason: "NOT_PR_MERGE_GATE",
    };
  }
  if (g.pr_number == null || g.pr_number <= 0) {
    return {
      ok: false,
      supersede: false,
      reason: "PR_NUMBER_REQUIRED",
    };
  }

  const originMain =
    (opts.originMainSha || "").trim().toLowerCase() ||
    resolveOriginMainSha(opts.repoDir);
  if (!originMain || !/^[0-9a-f]{40}$/.test(originMain)) {
    return {
      ok: false,
      supersede: false,
      reason: "ORIGIN_MAIN_UNRESOLVED",
    };
  }

  const protectedGate = isApprovedOrMerging(g) || isPollMergeRaceStale(g);
  const boundBase = (g.bound_base_sha || "").trim().toLowerCase();
  const baseDrifted = !/^[0-9a-f]{40}$/.test(boundBase) || boundBase !== originMain;
  if (baseDrifted && !protectedGate) {
    return {
      ok: false,
      supersede: true,
      reason: GATE_SUPERSEDED_BASE_NOT_ORIGIN_MAIN,
      detail: `bound_base=${boundBase || "?"} origin_main=${originMain}`,
      origin_main_sha: originMain,
    };
  }

  let snap = opts.prSnap || null;
  if (!snap) {
    const fetched = fetchPrCurrencySnapshot({
      repoDir: opts.repoDir,
      prNumber: g.pr_number,
    });
    if (!fetched.ok) {
      return {
        ok: false,
        supersede: false,
        reason: "ORIGIN_PR_VIEW_UNAVAILABLE",
        detail: fetched.detail,
        origin_main_sha: originMain,
      };
    }
    snap = fetched.snap;
  }

  const boundHead = (g.bound_head || "").trim().toLowerCase();
  if (protectedGate) {
    const headMatches =
      /^[0-9a-f]{40}$/.test(boundHead) && boundHead === snap.headSha;
    const contained =
      opts.headContainedInOriginMain === true || snap.status === "merged";
    if (headMatches && contained) {
      return {
        ok: false,
        supersede: false,
        reconcileConsumed: true,
        reason: APPROVED_HEAD_ON_ORIGIN_MAIN,
        detail: `pr=${g.pr_number} bound_head=${boundHead}`,
        origin_main_sha: originMain,
        pr_status: snap.status,
        pr_head_sha: snap.headSha,
      };
    }
    if (isApprovedOrMerging(g)) {
      return {
        ok: false,
        supersede: false,
        reason: APPROVED_MERGE_IN_FLIGHT,
        detail: `pr=${g.pr_number} status=${g.status}`,
        origin_main_sha: originMain,
        pr_status: snap.status,
        pr_head_sha: snap.headSha,
      };
    }
    return {
      ok: false,
      supersede: false,
      reason: "STALE_NOT_ON_MAIN",
      origin_main_sha: originMain,
      pr_status: snap.status,
      pr_head_sha: snap.headSha,
    };
  }

  if (snap.status === "merged") {
    return {
      ok: false,
      supersede: true,
      reason: GATE_SUPERSEDED_PR_MERGED,
      detail: `pr=${g.pr_number}`,
      origin_main_sha: originMain,
      pr_status: snap.status,
      pr_head_sha: snap.headSha,
    };
  }
  if (snap.status === "closed") {
    return {
      ok: false,
      supersede: true,
      reason: GATE_SUPERSEDED_PR_CLOSED,
      detail: `pr=${g.pr_number}`,
      origin_main_sha: originMain,
      pr_status: snap.status,
      pr_head_sha: snap.headSha,
    };
  }

  if (!/^[0-9a-f]{40}$/.test(boundHead) || boundHead !== snap.headSha) {
    return {
      ok: false,
      supersede: true,
      reason: GATE_SUPERSEDED_HEAD_NOT_PR_TIP,
      detail: `bound_head=${boundHead || "?"} pr_tip=${snap.headSha}`,
      origin_main_sha: originMain,
      pr_status: snap.status,
      pr_head_sha: snap.headSha,
    };
  }

  return {
    ok: true,
    origin_main_sha: originMain,
    pr_status: snap.status,
    pr_head_sha: snap.headSha,
  };
}
