/**
 * Stage 5 — independent verification of an edit proposal. Never mutates canon.
 * No self-approve: verifierWorkerId must differ from editorWorkerId.
 */
import { runEditorialDetectors } from "./editorial-detectors";
import { assertVerifiedDoesNotMutateCanon, assertWorkerSeparation } from "./editorial-gates";
import { getEditProposal, saveEditProposal } from "./editorial-persistence";
import { newBookId, nowIso } from "./ids";
import type { EditProposal, EditorialVerification } from "./stage5-contracts";

export async function verifyEdit(opts: {
  proposalId: string;
  verifierWorkerId: string;
}): Promise<{ ok: boolean; text: string; proposal?: EditProposal }> {
  assertVerifiedDoesNotMutateCanon();

  const proposal = await getEditProposal(opts.proposalId);
  if (!proposal) {
    return { ok: false, text: `EditProposal ${opts.proposalId} not found` };
  }

  if (proposal.lifecycle === "ACCEPTED" || proposal.lifecycle === "REJECTED") {
    return {
      ok: true,
      text: `Idempotent: already ${proposal.lifecycle}`,
      proposal,
    };
  }

  const separation = assertWorkerSeparation(
    proposal.editorWorkerId,
    opts.verifierWorkerId,
  );
  if (!separation.ok) {
    const now = nowIso();
    const selfApprovalIssue = {
      id: newBookId("eissue"),
      code: "SELF_APPROVAL_FORBIDDEN" as const,
      severity: "CRITICAL" as const,
      blocking: true,
      status: "OPEN" as const,
      detail: separation.reason,
      evidence: [],
    };
    const next: EditProposal = {
      ...proposal,
      lifecycle: "REPAIR_REQUIRED",
      issues: [selfApprovalIssue],
      verifierWorkerId: opts.verifierWorkerId,
      verification: {
        id: newBookId("ever"),
        proposalId: proposal.id,
        pass: { continuity: false, style: false, factual: false },
        issues: [selfApprovalIssue],
        verifiedAt: now,
        verifierWorkerId: opts.verifierWorkerId,
      },
      updatedAt: now,
    };
    await saveEditProposal(next);
    return { ok: false, text: "BLOCKED: SELF_APPROVAL_FORBIDDEN", proposal: next };
  }

  const now = nowIso();
  let working: EditProposal = {
    ...proposal,
    lifecycle: "VERIFYING",
    verifierWorkerId: opts.verifierWorkerId,
    updatedAt: now,
  };
  await saveEditProposal(working);

  const issues = runEditorialDetectors({
    beforeText: proposal.beforeText,
    afterText: proposal.afterText,
  });

  const blocking = issues.some((i) => i.blocking && i.status === "OPEN");
  const lifecycle = blocking ? "REPAIR_REQUIRED" : "VERIFIED";

  const verification: EditorialVerification = {
    id: newBookId("ever"),
    proposalId: proposal.id,
    pass: {
      continuity: !issues.some((i) =>
        ["TIMELINE_CONTRADICTION", "WORLD_RULE_VIOLATION", "KNOWLEDGE_LEAK", "POV_SHIFT", "DROPPED_THREAD", "UNRESOLVED_SETUP_PAYOFF"].includes(
          i.code,
        ),
      ),
      style: !issues.some((i) =>
        ["VOICE_DRIFT", "STYLE_HOMOGENIZATION", "DIALOGUE_SAMENESS", "REPEATED_EXPOSITION", "REPEATED_EMOTIONAL_BEAT", "REPEATED_DESCRIPTION"].includes(
          i.code,
        ),
      ),
      factual: !issues.some((i) => i.code === "HIGH_STAKES_UNSUPPORTED_CLAIM"),
    },
    issues,
    verifiedAt: now,
    verifierWorkerId: opts.verifierWorkerId,
  };

  working = {
    ...working,
    lifecycle,
    issues,
    verification,
    updatedAt: now,
  };
  await saveEditProposal(working);

  return {
    ok: !blocking,
    text: [
      `EditProposal ${working.id} → ${lifecycle}`,
      `Independent verifier: ${opts.verifierWorkerId} (editor: ${proposal.editorWorkerId})`,
      `Issues: ${issues.length} blocking=${blocking}`,
      "Canon untouched (verifiedMutatesCanon=false)",
    ].join("\n"),
    proposal: working,
  };
}
