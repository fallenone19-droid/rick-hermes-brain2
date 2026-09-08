/**
 * Scene-level memory shells — plans/state only. No prose.
 */
import type { BookBlueprint } from "./stage2-contracts";
import type { SceneState } from "./stage3-contracts";
import { baseMeta } from "./continuity";

export function buildSceneStates(
  bp: BookBlueprint,
  bookId: string,
): SceneState[] {
  const scenes: SceneState[] = [];
  for (const ch of bp.chapters || []) {
    scenes.push({
      ...baseMeta({
        prefix: "bscene",
        bookId,
        blueprintId: bp.id,
        source: bp.source,
        affectedChapters: [ch.chapterNumber],
      }),
      sceneId: `${ch.id}_s1`,
      chapterId: ch.id,
      chapterNumber: ch.chapterNumber,
      pov: ch.pov,
      location: ch.timePlace,
      startTime: ch.timePlace,
      endTime: ch.endingHook || ch.timePlace,
      participants: [ch.pov],
      sceneGoal: ch.goal,
      conflict: ch.conflict,
      turn: ch.turnChange,
      newFacts: ch.informationRevealed || [],
      characterChanges: [ch.characterMovement].filter(Boolean),
      relationshipChanges: [],
      knowledgeChanges: ch.informationRevealed || [],
      threadChanges: [ch.subplotMovement].filter(Boolean),
      setupChanges: ch.setupPayoff || [],
      payoffChanges: [],
      objectsMoved: [],
      openQuestions: [],
      continuityRisks: ch.continuityNotes || [],
      prose: "DISABLED",
    });
  }
  return scenes;
}
