/**
 * Stage 5 — propose an edit. Editor drafts a proposal; never mutates canon.
 * DRAFT -> EDIT PROPOSAL -> VERIFY -> ACCEPT -> CANON UPDATE.
 */
import { createHash } from "node:crypto";
import { getBible } from "./continuity-persistence";
import { assertProposalDoesNotMutateCanon, requireAcceptedDraftSource } from "./editorial-gates";
import { getEditorialRun, getEditProposal, saveEditorialRun, saveEditProposal } from "./editorial-persistence";
import { newBookId, nowIso } from "./ids";
import {
  EDITORIAL_CANON_SEPARATION,
  EDITORIAL_SAFETY_FLAGS,
} from "./stage5-contracts";
import type { CanonImpact, EditProposal, EditType } from "./stage5-contracts";

function hash(text: string): string {
  return createHash("sha256").update(text || "").digest("hex").slice(0, 16);
}

export async function proposeEdit(opts: {
  runId: string;
  type: EditType;
  reason: string;
  beforeText: string;
  afterText: string;
  chapterNumber?: number;
  sceneId?: string;
  sceneDraftId?: string;
  chapterDraftId?: string;
  editorWorkerId: string;
  canonImpact?: CanonImpact;
  confidence?: number;
}): Promise<{ ok: boolean; text: string; proposal?: EditProposal }> {
  assertProposalDoesNotMutateCanon();

  if (!opts.editorWorkerId) {
    return { ok: false, text: "BLOCKED: editorWorkerId required" };
  }
  if (!opts.reason || !opts.reason.trim()) {
    return { ok: false, text: "BLOCKED: reason required for edit proposal" };
  }

  const run = await getEditorialRun(opts.runId);
  if (!run) {
    return { ok: false, text: `BLOCKED: EditorialRun ${opts.runId} not found` };
  }

  const sourceGate = await requireAcceptedDraftSource({
    sceneDraftId: opts.sceneDraftId,
  });
  if (!sourceGate.ok) {
    return { ok: false, text: sourceGate.reason };
  }

  const bible = await getBible(run.bibleId);
  if (!bible) {
    return { ok: false, text: `BLOCKED: Book Bible ${run.bibleId} not found` };
  }

  const now = nowIso();
  const beforeHash = hash(opts.beforeText);
  const afterHash = hash(opts.afterText);
  const proposalId = newBookId("eprop");

  const proposal: EditProposal = {
    id: proposalId,
    runId: run.id,
    bibleId: run.bibleId,
    bookId: run.bookId,
    type: opts.type,
    reason: opts.reason,
    beforeText: opts.beforeText ?? "",
    afterText: opts.afterText ?? "",
    spanRef: opts.sceneId
      ? `scene:${opts.sceneId}`
      : opts.chapterNumber != null
        ? `chapter:${opts.chapterNumber}`
        : "manuscript",
    chapterNumber: opts.chapterNumber,
    sceneId: opts.sceneId,
    sceneDraftId: opts.sceneDraftId,
    chapterDraftId: opts.chapterDraftId,
    canonImpact: opts.canonImpact ?? "NONE",
    confidence: opts.confidence ?? 0.7,
    lifecycle: "PROPOSED",
    editorWorkerId: opts.editorWorkerId,
    issues: [],
    manuscriptVersion: run.manuscriptVersion,
    bibleVersion: bible.version,
    hashes: {
      before: beforeHash,
      after: afterHash,
      proposal: hash(`${beforeHash}:${afterHash}:${opts.editorWorkerId}:${now}`),
    },
    provenance: [
      {
        source: "books-stage5-edit-propose",
        dataKind: "DERIVED",
        note: `Proposed by ${opts.editorWorkerId}`,
      },
    ],
    createdAt: now,
    updatedAt: now,
    repairHistory: [],
    safety: EDITORIAL_SAFETY_FLAGS,
    canonSeparation: EDITORIAL_CANON_SEPARATION,
  };

  await saveEditProposal(proposal);

  const nextRun = {
    ...run,
    proposalIds: [...run.proposalIds, proposal.id],
    status: "AWAITING_VERIFY" as const,
    updatedAt: now,
  };
  await saveEditorialRun(nextRun);

  return {
    ok: true,
    text: [
      `EditProposal ${proposal.id} → PROPOSED (${proposal.type})`,
      `Run ${run.id} status=${nextRun.status}`,
      "Canon untouched (proposalMutatesCanon=false)",
    ].join("\n"),
    proposal,
  };
}

export async function getEditProposalById(
  id: string,
): Promise<EditProposal | null> {
  return getEditProposal(id);
}
