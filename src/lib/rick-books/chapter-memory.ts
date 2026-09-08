/**
 * Chapter memory — initially from blueprint; Stage 4 updates after acceptance only.
 */
import type { BookBlueprint } from "./stage2-contracts";
import type { ChapterMemory } from "./stage3-contracts";
import { baseMeta } from "./continuity";

export function buildChapterMemories(
  bp: BookBlueprint,
  bookId: string,
): ChapterMemory[] {
  return (bp.chapters || []).map((ch) => ({
    ...baseMeta({
      prefix: "bchmem",
      bookId,
      blueprintId: bp.id,
      source: bp.source,
      affectedChapters: [ch.chapterNumber],
    }),
    chapterNumber: ch.chapterNumber,
    chapterPlanRef: ch.id,
    summary: `${ch.purpose} — ${ch.goal}`,
    acceptedFacts: [],
    characterChanges: [ch.characterMovement].filter(Boolean),
    knowledgeChanges: ch.informationRevealed || [],
    relationshipChanges: [],
    timelineEvents: [ch.timePlace].filter(Boolean),
    threadChanges: [ch.subplotMovement].filter(Boolean),
    setupPayoffChanges: ch.setupPayoff || [],
    newTerminology: [],
    researchFactsUsed: [],
    styleNotes: [],
    unresolvedItems: ch.continuityNotes || [],
    continuityWarnings: ch.flags.includes("FLAG_AS_PADDING")
      ? ["FLAG_AS_PADDING"]
      : [],
    draftGate: "DRAFT_PROPOSAL",
  }));
}
