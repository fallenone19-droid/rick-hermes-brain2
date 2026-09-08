/**
 * Plot thread tracking + dropped-thread detection helpers.
 */
import type { BookBlueprint } from "./stage2-contracts";
import type { PlotThread } from "./stage3-contracts";
import { baseMeta } from "./continuity";

export function buildPlotThreads(
  bp: BookBlueprint,
  bookId: string,
): PlotThread[] {
  const threads: PlotThread[] = [];
  threads.push({
    ...baseMeta({
      prefix: "bthr",
      bookId,
      blueprintId: bp.id,
      source: bp.source,
    }),
    threadId: "main_dramatic_question",
    description: bp.centralDramaticQuestion,
    threadType: "MAJOR",
    openedAtChapter: 1,
    currentState: "OPEN",
    lastAdvancedChapter: 1,
    requiredResolution: bp.ending.climaxResult || "Resolve central question",
    plannedResolution: bp.ending.mainArcResolution,
    plannedResolutionChapter: bp.chapters.length || undefined,
    threadStatus: "ACTIVE",
  });
  for (const sp of bp.subplots || []) {
    threads.push({
      ...baseMeta({
        prefix: "bthr",
        bookId,
        blueprintId: bp.id,
        source: bp.source,
      }),
      threadId: sp.id,
      description: sp.purpose,
      threadType: "MINOR",
      openedAtChapter: 1,
      currentState: sp.start,
      requiredResolution: sp.resolution || "Resolve or abandon intentionally",
      plannedResolution: sp.resolution,
      threadStatus: sp.resolution ? "ACTIVE" : "OPEN",
    });
  }
  for (const open of bp.ending.openThreads || []) {
    threads.push({
      ...baseMeta({
        prefix: "bthr",
        bookId,
        blueprintId: bp.id,
        source: bp.source,
      }),
      threadId: `open_${open.slice(0, 24)}`,
      description: open,
      threadType: "SERIES",
      openedAtChapter: bp.chapters.length || 1,
      currentState: "Intentionally open for series",
      requiredResolution: "May remain open if series-planned",
      plannedResolution: "Series continuation",
      threadStatus: "OPEN",
    });
  }
  return threads;
}

export function isDroppedThreadCandidate(
  t: PlotThread,
  totalChapters: number,
): boolean {
  if (t.threadType === "INCIDENTAL") return false;
  if (
    t.threadStatus === "RESOLVED" ||
    t.threadStatus === "ABANDONED_INTENTIONALLY"
  )
    return false;
  if (t.plannedResolution && t.plannedResolutionChapter) return false;
  if (t.threadType === "SERIES") return false;
  const last = t.lastAdvancedChapter ?? t.openedAtChapter ?? 1;
  return totalChapters - last >= Math.max(6, Math.floor(totalChapters / 3));
}
