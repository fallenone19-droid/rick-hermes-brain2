/**
 * Stage 5 — reject an edit proposal. Preserves the rejected proposal; never
 * mutates canon.
 */
import { getBible } from "./continuity-persistence";
import { getEditProposal, saveEditorialRun, saveEditProposal, getEditorialRun } from "./editorial-persistence";
import { nowIso } from "./ids";
import type { EditProposal } from "./stage5-contracts";

export async function rejectEdit(opts: {
  proposalId: string;
  reason: string;
}): Promise<{ ok: boolean; text: string; proposal?: EditProposal }> {
  const proposal = await getEditProposal(opts.proposalId);
  if (!proposal) {
    return { ok: false, text: `EditProposal ${opts.proposalId} not found` };
  }

  if (proposal.lifecycle === "REJECTED") {
    return { ok: true, text: "Idempotent: already REJECTED", proposal };
  }
  if (proposal.lifecycle === "ACCEPTED") {
    return {
      ok: false,
      text: "BLOCKED: cannot reject an already ACCEPTED proposal",
    };
  }

  const bibleBefore = await getBible(proposal.bibleId);
  const factCountBefore = bibleBefore?.canonFacts.length ?? 0;

  const now = nowIso();
  const next: EditProposal = {
    ...proposal,
    lifecycle: "REJECTED",
    decision: {
      decision: "REJECTED",
      reason: opts.reason || "Rejected by Michael/operator",
      at: now,
      actor: "michael_or_operator",
    },
    updatedAt: now,
  };
  await saveEditProposal(next);

  const bibleAfter = await getBible(proposal.bibleId);
  const factCountAfter = bibleAfter?.canonFacts.length ?? 0;
  if (factCountAfter !== factCountBefore) {
    return { ok: false, text: "ERROR: reject mutated canon unexpectedly" };
  }

  const run = await getEditorialRun(proposal.runId);
  if (run) {
    await saveEditorialRun({
      ...run,
      rejectedCount: run.rejectedCount + 1,
      updatedAt: now,
    });
  }

  return {
    ok: true,
    text: `EditProposal ${next.id} → REJECTED (canon unchanged, facts=${factCountAfter})`,
    proposal: next,
  };
}
