/**
 * World rule state.
 */
import type { BookBlueprint } from "./stage2-contracts";
import type { WorldRuleState } from "./stage3-contracts";
import { baseMeta } from "./continuity";

export function buildWorldRuleStates(
  bp: BookBlueprint,
  bookId: string,
): WorldRuleState[] {
  return (bp.worldRules || []).map((r) => ({
    ...baseMeta({
      prefix: "bwrule",
      bookId,
      blueprintId: bp.id,
      source: bp.source,
      confidence: "HIGH",
    }),
    rule: r.rule,
    scope: r.domain,
    exceptions: r.exceptions || [],
    cost: r.cost,
    confirmed: true,
    knownViolations: [],
  }));
}
