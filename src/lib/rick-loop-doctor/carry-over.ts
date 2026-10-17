/**
 * What the doctor says when a stale gate is replaced because main moved, and when a "blocked by the Supervisor" note
 * stops applying.
 *
 * A gate that went stale only because main moved is replaced by a new gate on the new main. If the change itself is the
 * same (same `git patch-id --stable`), Michael's approval is carried over; if the change differs, or the card's risk
 * colour went up, he approves again. Either way the log names the old and the new gate.
 */

export type CarryGateRow = {
  gate_id?: string;
  status?: string;
  pr_number?: number | null;
  bound_patch_id?: string | null;
  risk_color?: string | null;
  approval_carried_from?: string | null;
  approved_by?: string | null;
};

const RISK_RANK: Record<string, number> = { GREEN: 1, AMBER: 2, RED: 3 };
const rank = (v: string | null | undefined) => RISK_RANK[String(v || "").toUpperCase()] || 0;

/** One plain log line for a refreshed gate: old id, new id, whether approval was kept, and why not if it was not. */
export function describeCarryOver(pr: number, oldGate: CarryGateRow | null | undefined, newGate: CarryGateRow | null | undefined): string {
  const oldId = oldGate?.gate_id || "unknown";
  const newId = newGate?.gate_id || "unknown";
  if (!newGate?.gate_id) return `Re-posted the stale gate for pull request ${pr} (old gate ${oldId}); the new gate could not be read.`;
  const oldPatch = (oldGate?.bound_patch_id || "").toLowerCase();
  const newPatch = (newGate.bound_patch_id || "").toLowerCase();
  const samePatch = Boolean(oldPatch && newPatch && oldPatch === newPatch);
  const raised = rank(newGate.risk_color) > rank(oldGate?.risk_color) && rank(oldGate?.risk_color) > 0;
  const approvedBefore = String(oldGate?.approved_by || "").toLowerCase() === "michael";
  if (newGate.status === "APPROVED" && newGate.approval_carried_from) {
    return `Carried over pull request ${pr}: old gate ${oldId} -> new gate ${newId}. Michael's approval was kept (same change, patch-id ${newPatch.slice(0, 10) || "same diff"}, risk ${newGate.risk_color || "unchanged"}).`;
  }
  const differs = !samePatch && Boolean(oldPatch && newPatch);
  const why = raised ? `the risk colour went up (${oldGate?.risk_color} -> ${newGate.risk_color})` : differs ? "the change itself differs from the one he saw" : approvedBefore ? "the approval could not be carried" : "nothing was approved yet";
  const same = samePatch ? "Same change after main moved" : differs ? "The change differs after main moved" : "Main moved";
  return `Refreshed pull request ${pr}: old gate ${oldId} -> new gate ${newId}. ${same}; ${approvedBefore ? `Michael needs to approve again because ${why}` : `it waits for Michael (${why})`}.`;
}

/**
 * The doctor stops publishing a PR's gate after the Supervisor gave a real verdict that needs Michael (the
 * "supervisor-blocked" note). That note must stop applying once a gate exists for the PR: the verdict was overridden
 * (a corrected description, a new scope rule, a manual gate), and later refreshes must go through. Without this, a PR that
 * was blocked once could never be refreshed after main moved (PRs 591, 592, 593 sat stale for hours).
 */
export function supervisorBlockStands(blockedNote: boolean | undefined, prHasGate: boolean): boolean {
  return Boolean(blockedNote) && !prHasGate;
}

export type OpenGateRow = { gate_id?: string; status?: string; pr_number?: number | null; bound_head?: string | null; bound_base_sha?: string | null };

/**
 * A second gate for exactly the same change (same pull request, same head, same main) must not be published while one
 * is still open: Michael would see two cards for one change and the second goes stale when the first lands (PR 764,
 * 22:32: a hand-run gate was published 12 seconds before the approved one landed). A changed head or a moved main is
 * a different change and may be gated.
 */
export function findDuplicateOpenGate(rows: OpenGateRow[], pr: number, head: string, base: string): OpenGateRow | undefined {
  const h = head.toLowerCase();
  const b = base.toLowerCase();
  return rows.find(
    (g) =>
      Number(g.pr_number) === pr &&
      (g.status === "PENDING" || g.status === "APPROVED") &&
      String(g.bound_head || "").toLowerCase() === h &&
      String(g.bound_base_sha || "").toLowerCase() === b,
  );
}
