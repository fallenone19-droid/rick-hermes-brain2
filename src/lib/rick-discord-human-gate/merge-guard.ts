/**
 * One merge guard for every merge path (phone/Discord land and ordinary auto-merge).
 * A pull request merges only when its Hermes gate is APPROVED, approved_by=michael,
 * and the gate's bound_head is the pull request's live head.
 */
import { listApprovedUnconsumedGates } from "./gate-store";
import { runOrigin } from "./origin-bin";

export type MergeGuardGate = {
  gate_id?: string | null;
  status?: string | null;
  approved_by?: string | null;
  bound_head?: string | null;
  pr_number?: number | null;
};

export type MergeGuardResult = { ok: true } | { ok: false; reason: string };

export function michaelMergeGuard(
  gate: MergeGuardGate | null,
  livePrHead: string | null | undefined,
): MergeGuardResult {
  if (!gate) return { ok: false, reason: "MERGE_REFUSED_NO_GATE" };
  if (gate.status !== "APPROVED") {
    return { ok: false, reason: `MERGE_REFUSED_GATE_${gate.status || "UNKNOWN"}` };
  }
  if ((gate.approved_by || "").trim().toLowerCase() !== "michael") {
    return { ok: false, reason: "MERGE_REFUSED_APPROVED_BY" };
  }
  const bound = (gate.bound_head || "").trim().toLowerCase();
  const live = (livePrHead || "").trim().toLowerCase();
  if (!/^[0-9a-f]{40}$/.test(live)) return { ok: false, reason: "MERGE_REFUSED_NO_LIVE_HEAD" };
  if (bound !== live) {
    return { ok: false, reason: `MERGE_REFUSED_HEAD_MISMATCH bound=${bound || "none"} live=${live}` };
  }
  return { ok: true };
}

/** Re-read the gate store (Hermes first) and the live PR head, then apply the guard. */
export async function guardPrMerge(opts: {
  prNumber: number;
  repoDir: string;
}): Promise<MergeGuardResult & { gate_id?: string }> {
  const view = runOrigin(["pr", "view", String(opts.prNumber), "--json", "headSha"], {
    cwd: opts.repoDir,
  });
  if (view.code !== 0) return { ok: false, reason: "MERGE_REFUSED_PR_VIEW_FAILED" };
  let liveHead = "";
  try {
    liveHead = String((JSON.parse(view.stdout) as { headSha?: string }).headSha || "");
  } catch {
    return { ok: false, reason: "MERGE_REFUSED_PR_VIEW_FAILED" };
  }
  const rows = await listApprovedUnconsumedGates();
  const gate =
    rows.find(
      (row) =>
        row.gate.pr_number === opts.prNumber &&
        (row.gate.bound_head || "").toLowerCase() === liveHead.toLowerCase(),
    )?.gate || null;
  const result = michaelMergeGuard(gate, liveHead);
  return gate ? { ...result, gate_id: gate.gate_id } : result;
}
