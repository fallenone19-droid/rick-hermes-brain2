/**
 * PR merge gate bind checks — exact head, and an approver the merger trusts: Michael (app/Discord) or the Inspector
 * (grade A or B). Since 2026-12-22 (Michael's decision) the PR gate IS the Inspector: B or better lands, no human step.
 * RICK_HUMAN_PR_GATE=1 restores Michael's approval step.
 */

export type MergeGuardGate = {
  gate_id?: string | null;
  status?: string | null;
  approved_by?: string | null;
  bound_head?: string | null;
  pr_number?: number | null;
  bound_base_sha?: string | null;
  bound_diff_sha256?: string | null;
};

export type MergeGuardResult = { ok: true } | { ok: false; reason: string };

/** The approver written on a gate the Inspector passed. */
export const INSPECTOR_APPROVER = "inspector";
/** Who may approve a merge gate: Michael (app/Discord) or the Inspector. Nobody else, and never a bare status. */
export const MERGE_APPROVERS: ReadonlySet<string> = new Set(["michael", INSPECTOR_APPROVER]);
export function isMergeApprover(approvedBy: string | null | undefined): boolean {
  return MERGE_APPROVERS.has(String(approvedBy || "").trim().toLowerCase());
}
/** True (the default): the Inspector's grade decides and a passed PR is approved and landed with no human step. */
export function inspectorDecides(env: Record<string, string | undefined> = process.env): boolean {
  return env.RICK_HUMAN_PR_GATE !== "1";
}

const SHA40 = /^[0-9a-f]{40}$/;
const SHA64 = /^[0-9a-f]{64}$/;

export function isFortyHexSha(value: string | null | undefined): boolean {
  return SHA40.test(String(value || "").trim().toLowerCase());
}

export function isSixtyFourHexSha(value: string | null | undefined): boolean {
  return SHA64.test(String(value || "").trim().toLowerCase());
}

/** Required durable binds before a merge gate may be approved or merged. */
export function gateMergeBindComplete(gate: MergeGuardGate | null | undefined): MergeGuardResult {
  if (!gate) return { ok: false, reason: "BIND_INCOMPLETE_NO_GATE" };
  if (!gate.pr_number || Number(gate.pr_number) <= 0) {
    return { ok: false, reason: "BIND_INCOMPLETE_PR" };
  }
  if (!isFortyHexSha(gate.bound_head)) {
    return { ok: false, reason: "BIND_INCOMPLETE_HEAD" };
  }
  if (!isFortyHexSha(gate.bound_base_sha)) {
    return { ok: false, reason: "BIND_INCOMPLETE_BASE" };
  }
  if (!isSixtyFourHexSha(gate.bound_diff_sha256)) {
    return { ok: false, reason: "BIND_INCOMPLETE_DIFF" };
  }
  return { ok: true };
}

export function michaelMergeGuard(
  gate: MergeGuardGate | null,
  livePrHead: string | null | undefined,
): MergeGuardResult {
  if (!gate) return { ok: false, reason: "MERGE_REFUSED_NO_GATE" };
  if (gate.status !== "APPROVED") {
    return { ok: false, reason: `MERGE_REFUSED_GATE_${gate.status || "UNKNOWN"}` };
  }
  if (!isMergeApprover(gate.approved_by)) {
    return { ok: false, reason: "MERGE_REFUSED_APPROVED_BY" };
  }
  const bind = gateMergeBindComplete(gate);
  if (!bind.ok) return bind;
  const bound = (gate.bound_head || "").trim().toLowerCase();
  const live = (livePrHead || "").trim().toLowerCase();
  if (!isFortyHexSha(live)) return { ok: false, reason: "MERGE_REFUSED_NO_LIVE_HEAD" };
  if (bound !== live) {
    return {
      ok: false,
      reason: `MERGE_REFUSED_HEAD_MISMATCH bound=${bound || "none"} live=${live}`,
    };
  }
  return { ok: true };
}
