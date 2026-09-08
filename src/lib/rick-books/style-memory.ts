/**
 * Style + character voice memory.
 */
import type { BookBlueprint } from "./stage2-contracts";
import type { StyleMemory } from "./stage3-contracts";
import { baseMeta } from "./continuity";

export function buildStyleMemory(
  bp: BookBlueprint,
  bookId: string,
): StyleMemory {
  return {
    ...baseMeta({
      prefix: "bstyle",
      bookId,
      blueprintId: bp.id,
      source: bp.source,
      confidence: "HIGH",
    }),
    narrativeVoice: bp.voice.narrativeVoice,
    povRules: [
      bp.pov,
      ...(bp.voice.povDifferences || []),
    ],
    tense: bp.tense,
    tone: bp.style.tone || bp.tone,
    sentenceTendencies: bp.style.sentenceTendencies,
    dialogueRules: [bp.style.dialogueStyle],
    descriptionDensity: bp.style.descriptionDensity,
    humorLevel: bp.style.humor,
    violenceLevel: bp.style.violenceLevel,
    romanceLevel: bp.style.romanceLevel,
    profanity: bp.style.profanityLevel,
    readingLevel: bp.style.readingLevel,
    characterVoices: (bp.characters || []).map((c) => ({
      characterKey: c.id,
      cadence: c.voiceMarkers[0] || "distinct",
      vocabulary: c.voiceMarkers[1] || "character-specific",
      formality: /formal/i.test(c.voiceMarkers.join(" "))
        ? "formal"
        : "natural",
      slang: /slang|colloquial/i.test(c.voiceMarkers.join(" "))
        ? "present"
        : "minimal",
      sentenceLength: "varied",
      verbalHabits: c.voiceMarkers || [],
      topicsAvoided: [],
      humor: bp.style.humor,
      emotionalExpression: c.arc.startingState || "baseline",
    })),
    forbiddenHabits: bp.style.thingsToAvoid || [],
    antiAiRules: bp.style.antiAiRules || [],
  };
}
