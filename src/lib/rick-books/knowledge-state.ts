/**
 * Character knowledge state + leak helpers (mystery/thriller mandatory).
 */
import type { BookBlueprint } from "./stage2-contracts";
import type { CharacterKnowledgeState } from "./stage3-contracts";
import { baseMeta } from "./continuity";

export function buildKnowledgeStates(
  bp: BookBlueprint,
  bookId: string,
): CharacterKnowledgeState[] {
  const out: CharacterKnowledgeState[] = [];
  for (const k of bp.knowledgeState || []) {
    for (const fact of k.knows || []) {
      out.push({
        ...baseMeta({
          prefix: "bkknow",
          bookId,
          blueprintId: bp.id,
          source: bp.source,
        }),
        characterKey: k.who,
        factKey: `knows:${fact.slice(0, 40)}`,
        fact,
        knows: true,
        believes: true,
        suspects: false,
        learnedAt: k.learnedWhen || undefined,
        knowledgeConfidence: "MEDIUM",
      });
    }
    for (const fact of k.wronglyBelieves || []) {
      out.push({
        ...baseMeta({
          prefix: "bkknow",
          bookId,
          blueprintId: bp.id,
          source: bp.source,
        }),
        characterKey: k.who,
        factKey: `misbelief:${fact.slice(0, 40)}`,
        fact,
        knows: false,
        believes: true,
        suspects: false,
        learnedAt: k.learnedWhen || undefined,
        knowledgeConfidence: "LOW",
      });
    }
  }
  return out;
}

export function characterKnowsFact(
  states: CharacterKnowledgeState[],
  characterKey: string,
  factNeedle: string,
): CharacterKnowledgeState | undefined {
  const n = factNeedle.toLowerCase();
  return states.find(
    (s) =>
      s.characterKey === characterKey &&
      s.knows &&
      s.fact.toLowerCase().includes(n),
  );
}
