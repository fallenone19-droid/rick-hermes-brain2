/**
 * Stage 5 — accept an edit proposal. Only ACCEPTED mutates Stage 3 canon,
 * via EDITORIAL_ACCEPTANCE gate. Idempotent if already ACCEPTED.
 */
import { mayMutateCanon, upsertCanonFact } from "./canon-store";
import { baseMeta } from "./continuity";
import { getBible, saveBible } from "./continuity-persistence";
import { assertAcceptedMayMutateCanon } from "./editorial-gates";
import {
  getEditorialRun,
  getEditProposal,
  saveEditorialRun,
  saveEditProposal,
} from "./editorial-persistence";
import { nowIso } from "./ids";
import type { CanonFact } from "./stage3-contracts";
import type { EditProposal } from "./stage5-contracts";

export async function acceptEdit(opts: {
  proposalId: string;
  michaelApproval?: boolean;
}): Promise<{ ok: boolean; text: string; proposal?: EditProposal }> {
  assertAcceptedMayMutateCanon();

  if (opts.michaelApproval === false) {
    return { ok: false, text: "BLOCKED: Michael approval required for acceptance" };
  }

  const proposal = await getEditProposal(opts.proposalId);
  if (!proposal) {
    return { ok: false, text: `EditProposal ${opts.proposalId} not found` };
  }

  if (proposal.lifecycle === "ACCEPTED") {
    return { ok: true, text: "Idempotent: already ACCEPTED", proposal };
  }

  if (proposal.lifecycle !== "VERIFIED") {
    return {
      ok: false,
      text: `BLOCKED: acceptance requires VERIFIED (got ${proposal.lifecycle})`,
    };
  }

  const openBlocking = (proposal.verification?.issues || proposal.issues || []).filter(
    (i) => i.blocking && i.status === "OPEN",
  );
  if (openBlocking.length) {
    return {
      ok: false,
      text: `BLOCKED: HIGH/CRITICAL unresolved issues block acceptance (${openBlocking
        .map((b) => b.code)
        .join(",")})`,
    };
  }

  if (!mayMutateCanon("EDITORIAL_ACCEPTANCE")) {
    return { ok: false, text: "BLOCKED: mayMutateCanon(EDITORIAL_ACCEPTANCE) failed" };
  }

  const bible = await getBible(proposal.bibleId);
  if (!bible) return { ok: false, text: "Bible missing" };

  const now = nowIso();
  const fact: CanonFact = {
    ...baseMeta({
      prefix: "bcfact",
      bookId: bible.bookId,
      blueprintId: bible.blueprintId,
      source: "DERIVED",
      status: "CONFIRMED",
      affectedChapters: proposal.chapterNumber != null ? [proposal.chapterNumber] : [],
      affectedScenes: proposal.sceneId ? [proposal.sceneId] : [],
      michaelDecisions: ["Stage 5 editorial acceptance"],
    }),
    entryType: "PLOT_FACT",
    key: `accepted_edit:${proposal.id}`,
    value: `Accepted ${proposal.type} edit ${proposal.id} (${proposal.spanRef}): ${proposal.afterText.slice(0, 160)}`,
    factStatus: "CONFIRMED",
    domain: "STORY_CANON",
    canonProvenance: {
      origin: "EDITORIAL_ACCEPTANCE",
      sourceRef: proposal.id,
      timestamp: now,
    },
  };

  let nextBible = upsertCanonFact(bible, fact);
  nextBible = {
    ...nextBible,
    scenes: proposal.sceneId
      ? nextBible.scenes.map((s) =>
          s.sceneId === proposal.sceneId
            ? {
                ...s,
                proseNote: `EDITORIAL_ACCEPTANCE edit=${proposal.id}`,
                newFacts: [...s.newFacts, `edit_accepted:${proposal.id}`],
                updatedAt: now,
              }
            : s,
        )
      : nextBible.scenes,
    chapterMemories:
      proposal.chapterNumber != null
        ? nextBible.chapterMemories.map((cm) =>
            cm.chapterNumber === proposal.chapterNumber
              ? {
                  ...cm,
                  summary: `${cm.summary} | Editorial edit accepted ${proposal.id}`,
                  acceptedFacts: [...cm.acceptedFacts, fact.id],
                  updatedAt: now,
                }
              : cm,
          )
        : nextBible.chapterMemories,
    updatedAt: now,
    version: nextBible.version + 1,
  };
  await saveBible(nextBible);

  const next: EditProposal = {
    ...proposal,
    lifecycle: "ACCEPTED",
    decision: {
      decision: "ACCEPTED",
      reason: "Verified edit accepted; canon updated via EDITORIAL_ACCEPTANCE",
      at: now,
      actor: "michael_or_operator",
    },
    manuscriptVersion: proposal.manuscriptVersion + 1,
    bibleVersion: nextBible.version,
    updatedAt: now,
  };
  await saveEditProposal(next);

  const run = await getEditorialRun(proposal.runId);
  if (run) {
    await saveEditorialRun({
      ...run,
      acceptedCount: run.acceptedCount + 1,
      manuscriptVersion: run.manuscriptVersion + 1,
      bibleVersion: nextBible.version,
      status: "AWAITING_ACCEPT",
      updatedAt: now,
    });
  }

  try {
    const { recordOutcome } = await import("@/lib/rick-feedback");
    await recordOutcome({
      projectId: proposal.bibleId,
      qualitativeResult: "book_edit_proposal_accepted",
      source: "SYSTEM_RESULT",
      sourceRefs: [proposal.id],
      limitations: ["Stage 5 editorial system feedback"],
      idempotencyKey: `books-stage5:${proposal.id}:ACCEPTED`,
    });
  } catch {
    /* optional */
  }

  return {
    ok: true,
    text: [
      `EditProposal ${next.id} → ACCEPTED`,
      `Canon updated via EDITORIAL_ACCEPTANCE (${fact.id})`,
      "AUTONOMOUS PUBLISHING: DISABLED · KDP: DISABLED",
    ].join("\n"),
    proposal: next,
  };
}
