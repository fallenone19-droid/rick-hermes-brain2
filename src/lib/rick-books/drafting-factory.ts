/**
 * Stage 4 drafting factory — status + context orchestration.
 */
import { buildStage4ContextPackage } from "./continuity-read-model";
import { getBible, listBibles } from "./continuity-persistence";
import { requireReadyBible } from "./drafting-gates";
import {
  listChapterDrafts,
  listDraftRuns,
  listSceneDrafts,
} from "./drafting-persistence";
import {
  projectChapterDraftNote,
  projectSceneDraftNote,
} from "./drafting-obsidian";
import type { Stage4DraftingContext } from "./stage4-contracts";
import {
  DRAFT_CANON_SEPARATION,
  DRAFT_SAFETY_FLAGS,
} from "./stage4-contracts";

export { projectChapterDraftNote, projectSceneDraftNote };

export function buildStage4Context(opts: {
  bible: Parameters<typeof buildStage4ContextPackage>[0]["bible"];
  chapterNumber: number;
  sceneId?: string;
}): Stage4DraftingContext {
  return buildStage4ContextPackage(opts);
}

export async function getDraftingStatus(opts?: { bibleId?: string }) {
  const bibles = opts?.bibleId
    ? ([await getBible(opts.bibleId)].filter(Boolean) as NonNullable<
        Awaited<ReturnType<typeof getBible>>
      >[])
    : await listBibles();
  const ready = bibles.filter((b) => b.status === "READY_FOR_DRAFTING_FACTORY");
  const runs = await listDraftRuns(opts?.bibleId);
  const scenes = await listSceneDrafts(opts?.bibleId);
  const chapters = await listChapterDrafts(opts?.bibleId);
  const status = {
    biblesReady: ready.length,
    runs: runs.length,
    scenes: scenes.length,
    chapters: chapters.length,
    byLifecycle: {
      scenes: Object.fromEntries(
        [
          "PLANNED_SCENE",
          "DRAFTING",
          "DRAFT_PROPOSAL",
          "VERIFYING",
          "REPAIR_REQUIRED",
          "VERIFIED_DRAFT",
          "ACCEPTED_CANON",
          "REJECTED",
        ].map((k) => [k, scenes.filter((s) => s.lifecycle === k).length]),
      ),
      chapters: Object.fromEntries(
        [
          "DRAFT_PROPOSAL",
          "VERIFYING",
          "REPAIR_REQUIRED",
          "VERIFIED_DRAFT",
          "ACCEPTED_CANON",
          "REJECTED",
        ].map((k) => [k, chapters.filter((c) => c.lifecycle === k).length]),
      ),
    },
    safety: DRAFT_SAFETY_FLAGS,
    canonSeparation: DRAFT_CANON_SEPARATION,
    canonRule:
      "DRAFT != CANON — only ACCEPTED_CANON mutates Stage 3 continuity",
    recentRuns: runs.slice(0, 10).map((r) => ({
      id: r.id,
      lifecycle: r.lifecycle,
      kind: r.kind,
      chapterNumber: r.chapterNumber,
      updatedAt: r.updatedAt,
    })),
  };
  return {
    ok: true as const,
    ...status,
    text: [
      "=== Books Stage 4 — Drafting Factory ===",
      `Bibles READY_FOR_DRAFTING_FACTORY: ${status.biblesReady}`,
      `Draft runs: ${status.runs}`,
      `Scene drafts: ${status.scenes}`,
      `Chapter drafts: ${status.chapters}`,
      "AUTONOMOUS PUBLISHING: DISABLED",
      "KDP: DISABLED",
      "SPEND: DISABLED",
      "DEPLOY: DISABLED",
      "FULL BOOK ONE-SHOT: DISABLED",
      status.canonRule,
    ].join("\n"),
  };
}

export async function getDraftingContext(opts: {
  bibleId: string;
  chapterNumber: number;
  sceneId?: string;
}): Promise<
  | { ok: true; context: Stage4DraftingContext; text: string }
  | { ok: false; text: string; reason?: string }
> {
  const gate = await requireReadyBible(opts.bibleId);
  if (!gate.ok) return { ok: false, text: gate.reason, reason: gate.reason };
  const context = buildStage4Context({
    bible: gate.bible,
    chapterNumber: opts.chapterNumber,
    sceneId: opts.sceneId,
  });
  return {
    ok: true,
    context,
    text: [
      `Stage4 DraftingContext bible=${context.bibleId} ch=${context.chapterId}`,
      `MUST_INCLUDE=${context.tokenBudget.mustInclude}`,
      "sceneProse=ENABLED chapterProse=ENABLED (factory view only)",
      "Stage3 buildDraftingContextPackage remains DISABLED-prose for Stage3 consumers",
      "AUTONOMOUS PUBLISHING: DISABLED · KDP: DISABLED",
    ].join("\n"),
  };
}

export async function formatDraftingStatusLine(
  bibleId?: string,
): Promise<string> {
  const s = await getDraftingStatus({ bibleId });
  const bible = bibleId ? await getBible(bibleId) : null;
  return [
    `Drafting status: runs=${s.runs} scenes=${s.scenes} chapters=${s.chapters}`,
    bible ? `Bible ${bible.id} status=${bible.status}` : "No bible filter",
    s.canonRule,
    "PUBLISH/KDP/SPEND/DEPLOY/ONE-SHOT: DISABLED",
  ].join("\n");
}
