/**
 * Run reusable KDP activity-book draft pipeline (3 drafts → one gate batch).
 */
import { randomBytes } from "node:crypto";
import {
  ACTIVITY_BOOK_PIPELINE_SCHEMA,
  DEFAULT_DRAFT_SPECS,
  KDP_SAFETY,
  ROADMAP_ITEM,
  type ActivityBookDraft,
  type ActivityBookPipelineRun,
  type DefaultDraftSpec,
} from "./contracts";
import { buildKdpAiDisclosure } from "./disclosure";
import { buildActivityBookDraftReviewBatch, newActivityGateId } from "./batch-gate";
import { buildCoverPdf, buildInteriorPdf } from "./pdf";
import { buildDraftPages } from "./puzzle-pages";
import { coverSvg } from "./front-matter";
import { recordTitle, titlesInLast24h } from "./kdp-title-ledger";
import { runActivityQualityCheck } from "./quality";
import { writeDraftPackage, writePipelineRun } from "./persistence";
import { runTrademarkScreen } from "./trademark";

export type RunActivityBookPipelineOpts = {
  outputRoot: string;
  taskId?: string | null;
  draftCount?: number;
  specs?: readonly DefaultDraftSpec[];
  now?: Date;
};

function newRunId(): string {
  return `abp_${randomBytes(10).toString("hex")}`;
}

function newDraftId(theme: string): string {
  return `abd_${theme}_${randomBytes(6).toString("hex")}`;
}

export function buildSingleDraft(opts: {
  /** Titles this run already produced before this one: counted against the KDP daily new-title cap. */
  titlesAlreadyThisRun?: number;
  spec: DefaultDraftSpec;
  now?: Date;
}): {
  draft: ActivityBookDraft;
  interiorPdf: Buffer;
  coverPdf: Buffer;
  pageSvgs: { relPath: string; content: string }[];
} {
  const draftId = newDraftId(opts.spec.theme);
  const gateId = newActivityGateId();
  const interior = buildDraftPages(opts.spec, draftId);
  const { pages: builtPages, puzzleKinds } = interior;
  const pageSvgs = [
    ...interior.frontMatter.map((f) => ({ relPath: f.relPath, content: f.svg })),
    ...builtPages.map((p) => ({ relPath: p.relPath, content: p.svg })),
  ];
  const cover = coverSvg({
    title: opts.spec.title,
    subtitle: opts.spec.subtitle,
    theme: opts.spec.theme,
    puzzleKinds,
    puzzleCount: interior.puzzleCount,
  });
  pageSvgs.push({ relPath: "pages/cover.svg", content: cover });
  const assets = builtPages.map((p) => p.asset);
  const answerKeyPageCount = assets.filter((a) => a.isAnswerKey).length;
  const trademark = runTrademarkScreen({
    title: opts.spec.title,
    subtitle: opts.spec.subtitle,
    now: opts.now,
  });
  const aiDisclosure = buildKdpAiDisclosure({ now: opts.now });
  const interiorPdfRelPath = "interior.pdf";
  const coverPdfRelPath = "cover.pdf";
  const interiorPdf = buildInteriorPdf(interior.interiorSvgs, opts.spec.title);
  const coverPdf = buildCoverPdf(cover, opts.spec.title);
  const partial: Omit<ActivityBookDraft, "quality"> = {
    schemaVersion: 1,
    draftId,
    theme: opts.spec.theme,
    audience: opts.spec.audience,
    title: opts.spec.title,
    subtitle: opts.spec.subtitle ?? null,
    puzzleKinds,
    pageCount: interior.interiorSvgs.length,
    frontMatterPageCount: interior.frontMatter.length,
    puzzleCount: interior.puzzleCount,
    pages: assets,
    interiorPdfRelPath,
    coverPdfRelPath,
    answerKeyPageCount,
    trademark,
    aiDisclosure,
    safety: KDP_SAFETY,
    gateId,
    createdAt: (opts.now || new Date()).toISOString(),
  };
  const quality = runActivityQualityCheck({ draft: partial, interiorPdf, coverPdf, now: opts.now, kdpTitlesSubmittedLast24h: opts.titlesAlreadyThisRun });
  const draft: ActivityBookDraft = { ...partial, quality };
  return { draft, interiorPdf, coverPdf, pageSvgs };
}

export function runActivityBookPipeline(
  opts: RunActivityBookPipelineOpts,
): ActivityBookPipelineRun {
  const now = opts.now || new Date();
  const runId = newRunId();
  const draftCount = opts.draftCount ?? 3;
  const specs = opts.specs ?? DEFAULT_DRAFT_SPECS;
  if (draftCount !== 3) {
    throw new Error("Activity book worker job requires exactly 3 drafts per batch.");
  }
  const slice = specs.slice(0, draftCount);
  if (slice.length < draftCount) {
    throw new Error("Not enough draft specs for 3 drafts.");
  }

  const drafts: ActivityBookDraft[] = [];
  // Earlier runs the same day count against the KDP daily new-title cap, not just the position in this batch.
  const alreadyToday = titlesInLast24h(opts.outputRoot, now);
  for (const [index, spec] of slice.entries()) {
    const built = buildSingleDraft({ spec, now, titlesAlreadyThisRun: alreadyToday + index });
    if (built.draft.quality.status !== "PASS") {
      throw new Error(
        `Quality check FAIL for draft ${built.draft.draftId}: ${JSON.stringify(built.draft.quality.checks.filter((c) => !c.pass))}`,
      );
    }
    drafts.push(built.draft);
    recordTitle(opts.outputRoot, built.draft.draftId, now);
    writeDraftPackage(opts.outputRoot, built.draft, {
      interiorPdf: built.interiorPdf,
      coverPdf: built.coverPdf,
      pageSvgs: built.pageSvgs,
    });
  }

  const { batch, stubs } = buildActivityBookDraftReviewBatch({
    runId,
    drafts,
    now,
  });

  const run: ActivityBookPipelineRun = {
    schemaVersion: 1,
    kind: ACTIVITY_BOOK_PIPELINE_SCHEMA,
    runId,
    roadmapItem: ROADMAP_ITEM,
    taskId: opts.taskId ?? null,
    draftCount,
    drafts,
    batchId: batch.batch_id,
    batchMemberGateIds: batch.member_gate_ids,
    outputRootRel: opts.outputRoot,
    safety: KDP_SAFETY,
    publishAttempted: false,
    createdAt: now.toISOString(),
  };

  writePipelineRun(opts.outputRoot, run, { batch, gateStubs: stubs });
  return run;
}
