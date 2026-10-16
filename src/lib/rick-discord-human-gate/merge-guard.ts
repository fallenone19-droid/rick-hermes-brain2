/**
 * One merge guard for every merge path (phone/Discord land and ordinary auto-merge).
 * A pull request merges only when its Hermes gate is APPROVED, approved_by=michael,
 * and the gate's bound_head is the pull request's live head.
 */
import { listApprovedUnconsumedGates } from "./gate-store";
import { runOrigin } from "./origin-bin";
import {
  michaelMergeGuard,
  type MergeGuardGate,
  type MergeGuardResult,
} from "@/lib/rick-security/gate-bind";

export type { MergeGuardGate, MergeGuardResult };
export { michaelMergeGuard };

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
