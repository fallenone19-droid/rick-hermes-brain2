/**
 * Location / setting state.
 */
import type { BookBlueprint } from "./stage2-contracts";
import type { LocationState } from "./stage3-contracts";
import { baseMeta } from "./continuity";

export function buildLocationStates(
  bp: BookBlueprint,
  bookId: string,
): LocationState[] {
  return (bp.settings || []).map((s) => ({
    ...baseMeta({
      prefix: "bloc",
      bookId,
      blueprintId: bp.id,
      source: bp.source,
    }),
    name: s.location,
    locationType: s.importance || "setting",
    descriptionCanon: s.sensoryIdentity || s.location,
    geography: s.timePeriod || "UNKNOWN",
    travelConstraints: s.constraints || [],
    accessWho: [],
    objectsPresent: [],
    storySignificance: s.storyFunction,
    knownChanges: s.continuityFacts || [],
    firstAppearanceChapter: 1,
    lastAppearanceChapter: undefined,
  }));
}
