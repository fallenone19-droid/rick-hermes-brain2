/**
 * Deterministic scene plan from bible + drafting context (no LLM).
 */
import type { BookBible, DraftingContextPackage } from "./stage3-contracts";
import type { ScenePlan } from "./stage4-contracts";
import { newBookId, nowIso } from "./ids";
import { makeProvenance } from "./scoring";

export function buildScenePlan(opts: {
  bible: BookBible;
  context: DraftingContextPackage;
  chapterNumber: number;
  sceneId?: string;
}): ScenePlan {
  const { bible, context, chapterNumber } = opts;
  const scene =
    (opts.sceneId
      ? bible.scenes.find((s) => s.sceneId === opts.sceneId)
      : bible.scenes.find((s) => s.chapterNumber === chapterNumber)) ||
    undefined;
  const sceneId =
    scene?.sceneId ||
    opts.sceneId ||
    context.sceneId ||
    `ch${chapterNumber}_s1`;
  const mustConstraints = [
    ...context.characterStates,
    ...context.location,
    ...context.threads,
    ...context.setupsPayoffs,
    ...context.styleRules,
    ...context.continuityWarnings,
    ...context.relevantCanon,
  ]
    .filter((c) => c.priority === "MUST_INCLUDE")
    .map((c) => c.summary);

  const characters =
    scene?.participants?.length
      ? [...scene.participants]
      : bible.characters.slice(0, 3).map((c) => c.workingName);
  const location =
    scene?.location ||
    context.location[0]?.summary.split(":")[0]?.trim() ||
    bible.locations[0]?.name ||
    "unspecified location";
  const pov =
    scene?.pov ||
    bible.characters.find((c) => c.role === "protagonist")?.workingName ||
    characters[0] ||
    "narrator";
  const objective =
    scene?.sceneGoal ||
    context.chapterPlan ||
    `Advance chapter ${chapterNumber} objective`;
  const beats = [
    scene?.conflict ? `Conflict: ${scene.conflict}` : "Establish situation",
    scene?.turn ? `Turn: ${scene.turn}` : "Raise pressure",
    "Land on chapter-forwarding beat",
  ];
  const now = nowIso();
  return {
    id: newBookId("splan"),
    bibleId: bible.id,
    bookId: bible.bookId,
    chapterNumber,
    sceneId,
    objective,
    beats,
    characters,
    location,
    pov,
    constraints: mustConstraints,
    version: 1,
    createdAt: now,
    updatedAt: now,
    provenance: [makeProvenance("stage4-scene-plan", "DERIVED")],
  };
}
