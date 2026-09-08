/**
 * Timeline state — absolute + relative time support.
 */
import type { BookBlueprint } from "./stage2-contracts";
import type { RelativeTime, TimelineEventState } from "./stage3-contracts";
import { baseMeta } from "./continuity";

export function parseRelativeTime(when: string): RelativeTime {
  const day = when.match(/day\s*(\d+)/i);
  if (day) return { kind: "STORY_DAY", day: Number(day[1]) };
  if (
    /later|before|earlier|after|weeks?|days?|months?|years?/i.test(when) &&
    !/^\d{4}-\d{2}-\d{2}/.test(when)
  ) {
    return { kind: "RELATIVE", anchor: "story-start", offset: when };
  }
  if (/^\d{4}/.test(when) || /january|monday|noon/i.test(when)) {
    return { kind: "ABSOLUTE", value: when };
  }
  return { kind: "LABEL", label: when };
}

/** Rough hours estimate for conflict detection (NYC↔LA etc.) */
export function travelHoursEstimate(from: string, to: string): number | null {
  const a = from.toLowerCase();
  const b = to.toLowerCase();
  const pair = (x: string, y: string) =>
    (a.includes(x) && b.includes(y)) || (a.includes(y) && b.includes(x));
  if (pair("nyc", "la") || pair("new york", "los angeles") || pair("nyc", "los angeles"))
    return 5;
  if (pair("london", "tokyo")) return 12;
  if (pair("nyc", "london") || pair("new york", "london")) return 7;
  return null;
}

export function buildTimelineStates(
  bp: BookBlueprint,
  bookId: string,
): TimelineEventState[] {
  const events: TimelineEventState[] = [];
  events.push({
    ...baseMeta({
      prefix: "btl",
      bookId,
      blueprintId: bp.id,
      source: bp.source,
    }),
    event: "Story start",
    when: parseRelativeTime(bp.timeline.storyStart || "Day 1"),
    participants: bp.characters.map((c) => c.workingName),
    preconditions: [],
    consequences: ["Narrative clock starts"],
    chapter: 1,
  });
  for (const e of bp.timeline.majorEvents || []) {
    events.push({
      ...baseMeta({
        prefix: "btl",
        bookId,
        blueprintId: bp.id,
        source: bp.source,
      }),
      event: e.label,
      when: parseRelativeTime(e.when || e.label),
      participants: [],
      preconditions: [],
      consequences: [],
      location: undefined,
    });
  }
  return events;
}
