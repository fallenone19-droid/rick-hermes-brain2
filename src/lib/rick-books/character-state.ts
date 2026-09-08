/**
 * Character state builders + history (append-only meaningful changes).
 */
import type { BookBlueprint } from "./stage2-contracts";
import type {
  CharacterState,
  CharacterStateChange,
} from "./stage3-contracts";
import { baseMeta } from "./continuity";
import { nowIso } from "./ids";

export function buildCharacterStates(
  bp: BookBlueprint,
  bookId: string,
): CharacterState[] {
  return bp.characters.map((c) => {
    const meta = baseMeta({
      prefix: "bchar",
      bookId,
      blueprintId: bp.id,
      source: bp.source,
      michaelDecisions: bp.michaelDecisions.map((d) => d.decision),
    });
    const history: CharacterStateChange[] = [
      {
        id: `${meta.id}_h0`,
        before: "(none)",
        event: "Initialized from approved blueprint",
        after: `${c.workingName} as ${c.role}`,
        source: "BLUEPRINT",
        at: nowIso(),
      },
    ];
    return {
      ...meta,
      characterKey: c.id,
      workingName: c.workingName,
      aliases: [],
      age: c.age,
      appearance: c.physicalTraits || "UNKNOWN",
      role: c.role,
      goals: [c.goal].filter(Boolean),
      motivations: [c.motivation].filter(Boolean),
      fears: [c.fear].filter(Boolean),
      needs: [c.need].filter(Boolean),
      wounds: [c.wound].filter(Boolean),
      strengths: [c.strength].filter(Boolean),
      flaws: [c.flaw].filter(Boolean),
      secrets: c.secrets || [],
      relationships: [],
      location: bp.settings[0]?.location,
      physicalCondition: "baseline",
      emotionalState: c.arc.startingState || "unknown",
      resources: [],
      possessions: [],
      knowledge: [],
      beliefs: [],
      misbeliefs: c.arc.falseBelief ? [c.arc.falseBelief] : [],
      alive: "ALIVE",
      arcState: c.arc.startingState,
      voiceMarkers: c.voiceMarkers || [],
      history,
    };
  });
}

/** Append history — never overwrite prior entries */
export function appendCharacterHistory(
  character: CharacterState,
  change: Omit<CharacterStateChange, "id" | "at"> & { at?: string },
): CharacterState {
  const entry: CharacterStateChange = {
    id: `${character.id}_h${character.history.length}`,
    at: change.at || nowIso(),
    before: change.before,
    event: change.event,
    after: change.after,
    chapter: change.chapter,
    sceneId: change.sceneId,
    source: change.source,
  };
  return {
    ...character,
    history: [...character.history, entry],
    updatedAt: nowIso(),
    version: character.version + 1,
  };
}

export function applyCharacterFact(
  character: CharacterState,
  field: keyof CharacterState,
  value: string,
  chapter?: number,
  source: CharacterStateChange["source"] = "DERIVED",
): CharacterState {
  const before = String(character[field] ?? "");
  if (before === value) return character;
  const next = { ...character, [field]: value } as CharacterState;
  return appendCharacterHistory(next, {
    before,
    event: `Set ${String(field)}`,
    after: value,
    chapter,
    source,
  });
}
