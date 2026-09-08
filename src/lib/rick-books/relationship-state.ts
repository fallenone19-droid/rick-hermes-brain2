/**
 * Relationship state from blueprint plans.
 */
import type { BookBlueprint } from "./stage2-contracts";
import type { QualitativeBand, RelationshipState } from "./stage3-contracts";
import { baseMeta } from "./continuity";

function bandFromText(t: string): QualitativeBand {
  if (/high|intense|deep/i.test(t)) return "HIGH";
  if (/none|no\b/i.test(t)) return "NONE";
  if (/low|mild/i.test(t)) return "LOW";
  if (/moderate|some/i.test(t)) return "MODERATE";
  return "UNKNOWN";
}

export function buildRelationshipStates(
  bp: BookBlueprint,
  bookId: string,
): RelationshipState[] {
  return (bp.relationships || []).map((r) => ({
    ...baseMeta({
      prefix: "brel",
      bookId,
      blueprintId: bp.id,
      source: bp.source,
    }),
    participantA: r.characterA,
    participantB: r.characterB,
    relationshipType: r.relationshipType,
    trust: bandFromText(r.initialState),
    conflict: bandFromText(r.conflict),
    attraction: /romance|attraction|love/i.test(r.relationshipType)
      ? "MODERATE"
      : "NONE",
    powerBalance: "UNKNOWN",
    sharedHistory: [r.initialState].filter(Boolean),
    currentState: r.initialState,
    lastChange: "Initialized from blueprint",
    futurePlannedBeats: r.keyBeats || [],
  }));
}
