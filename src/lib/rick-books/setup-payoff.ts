/**
 * Setup / payoff + foreshadow tracking.
 */
import type { BookBlueprint } from "./stage2-contracts";
import type { SetupPayoffLink } from "./stage3-contracts";
import { baseMeta } from "./continuity";

export function buildSetupPayoffLinks(
  bp: BookBlueprint,
  bookId: string,
): SetupPayoffLink[] {
  return (bp.foreshadow || []).map((f) => ({
    ...baseMeta({
      prefix: "bsp",
      bookId,
      blueprintId: bp.id,
      source: bp.source,
      affectedChapters: [
        f.earliestChapter,
        f.latestPayoffChapter,
      ].filter(Boolean) as number[],
    }),
    setup: f.setup,
    setupChapter: f.earliestChapter,
    intendedPayoff: f.intendedPayoff,
    plannedPayoffChapter: f.latestPayoffChapter,
    subtlety: f.subtlety,
    foreshadowKind: /subtle|quiet/i.test(f.subtlety) ? "SUBTLE" : "EXPLICIT",
    linkStatus: "PLANNED",
  }));
}

export function markMissedPayoffs(
  links: SetupPayoffLink[],
  lastChapter: number,
): SetupPayoffLink[] {
  return links.map((l) => {
    if (
      (l.linkStatus === "PLANNED" || l.linkStatus === "SET_UP") &&
      l.plannedPayoffChapter &&
      l.plannedPayoffChapter <= lastChapter &&
      !l.actualPayoffChapter
    ) {
      return { ...l, linkStatus: "MISSED" as const };
    }
    return l;
  });
}
