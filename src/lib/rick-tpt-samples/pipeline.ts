/**
 * Run TPT samples draft pipeline (3 products → one gate batch). Do not upload.
 */
import { randomBytes } from "node:crypto";
import sharp from "sharp";
import {
  DEFAULT_TPT_PRODUCTS,
  MARKETPLACE_SAFETY,
  ROADMAP_ITEM,
  TPT_SAMPLES_PIPELINE_SCHEMA,
  type DefaultProductSpec,
  type TptSampleDraft,
  type TptSamplesPipelineRun,
  type TptPageAsset,
} from "./contracts";
import { assertProductionArtAllowed, defaultPageProvenance } from "./art-policy";
import { buildMarketplaceAiDisclosure } from "./disclosure";
import { buildPagesForProduct, coverBadgeForKind } from "./pages";
import { productCoverSvg, svgSha256 } from "./svg-common";
import { buildCoverPreviewPdf, buildPrintablePdf } from "./pdf";
import { runTrademarkScreen } from "./trademark";
import { runQualityCheck } from "./quality";
import { buildTptListingDraft } from "./listing";
import {
  buildTptSamplesDraftReviewBatch,
  newTptSamplesGateId,
} from "./batch-gate";
import { writeDraftPackage, writePipelineRun } from "./persistence";
import {
  buildSelfMadePageAssets,
  createEmptyAssetLibrary,
  validateAssetLibrary,
  withAssets,
} from "@/lib/rick-asset-library";
import type { AssetLibrary } from "@/lib/rick-asset-library";

export type RunTptSamplesPipelineOpts = {
  outputRoot: string;
  taskId?: string | null;
  draftCount?: number;
  products?: readonly DefaultProductSpec[];
  now?: Date;
};

function newRunId(): string {
  return `tps_${randomBytes(10).toString("hex")}`;
}

function newDraftId(theme: string): string {
  return `tpd_${theme}_${randomBytes(6).toString("hex")}`;
}

export async function buildSingleDraft(opts: {
  spec: DefaultProductSpec;
  now?: Date;
}): Promise<{
  draft: TptSampleDraft;
  printablePdf: Buffer;
  answerKeyPdf: Buffer | null;
  previewImages: { relPath: string; data: Buffer }[];
  coverPreviewPdf: Buffer;
  pageSvgs: { relPath: string; content: string }[];
  tptListing: ReturnType<typeof buildTptListingDraft>;
  assetLibrary: AssetLibrary;
}> {
  const provenance = defaultPageProvenance();
  assertProductionArtAllowed({ provenance });
  const draftId = newDraftId(opts.spec.theme);
  const gateId = newTptSamplesGateId();
  const builtPages = buildPagesForProduct(opts.spec);
  const pageSvgs: { relPath: string; content: string }[] = [];
  const pages: TptPageAsset[] = [];
  let pageNumber = 0;

  for (const page of builtPages) {
    pageNumber += 1;
    const rel = `pages/page-${String(pageNumber).padStart(3, "0")}.svg`;
    pageSvgs.push({ relPath: rel, content: page.svg });
    pages.push({
      pageNumber,
      productKind: opts.spec.productKind,
      role: page.role,
      provenance,
      svgRelPath: rel,
      contentSha256: svgSha256(page.svg),
      verified: page.verified,
      verification: page.verification,
    });
  }

  const contentPageCount = pages.filter((p) => p.role !== "answer_key").length;

  const trademark = runTrademarkScreen({
    title: opts.spec.title,
    subtitle: opts.spec.subtitle,
    now: opts.now,
  });
  const assetLibrary: AssetLibrary = withAssets(
    createEmptyAssetLibrary({ productId: draftId, now: opts.now }),
    buildSelfMadePageAssets(
      pages.map((p) => ({ relPath: p.svgRelPath, kind: p.role })),
      { now: opts.now },
    ),
    opts.now,
  );
  const assetLibraryValidation = validateAssetLibrary(assetLibrary);
  const aiDisclosure = buildMarketplaceAiDisclosure({
    pagesProvenance: pages.map((p) => p.provenance),
    now: opts.now,
  });

  const printablePdfRelPath = "printable-pack.pdf";
  const answerKeyPdfName = pages.some((p) => p.role === "answer_key") ? "answer-key.pdf" : null;
  const coverPreviewPdfRelPath = "cover-preview.pdf";
  const tptListingRelPath = "tpt/listing-draft.json";

  const partialDraft = {
    schemaVersion: 1 as const,
    draftId,
    productKind: opts.spec.productKind,
    theme: opts.spec.theme,
    title: opts.spec.title,
    subtitle: opts.spec.subtitle ?? null,
    contentPageCount,
    pages,
    printablePdfRelPath,
    answerKeyPdfRelPath: answerKeyPdfName,
    previewImageRelPaths: [0, 1, 2, 3].map((n) => `previews/preview-${n + 1}.png`),
    coverPreviewPdfRelPath,
    tptListingRelPath,
    trademark,
    aiDisclosure,
    safety: MARKETPLACE_SAFETY,
    gateId,
    createdAt: (opts.now || new Date()).toISOString(),
  };

  // Student pages and the answer key are separate files; a teacher prints the key on its own.
  const studentSvgs = pageSvgs.filter((_, i) => pages[i].role !== "answer_key").map((p) => p.content);
  const keySvgs = pageSvgs.filter((_, i) => pages[i].role === "answer_key").map((p) => p.content);
  const printablePdf = buildPrintablePdf(studentSvgs, opts.spec.title);
  const answerKeyPdf = keySvgs.length ? buildPrintablePdf(keySvgs, `${opts.spec.title} Answer Key`) : null;
  // Listing previews: real pages rendered to PNG (a cover plus three pages spread through the pack).
  const pick = [0, Math.floor(studentSvgs.length / 3), Math.floor((2 * studentSvgs.length) / 3)];

  const coverSvg = productCoverSvg({
    title: opts.spec.title,
    subtitle: opts.spec.subtitle,
    theme: opts.spec.theme,
    pageCount: pages.length,
    badge: coverBadgeForKind(opts.spec.productKind),
  });
  pageSvgs.push({ relPath: "pages/cover.svg", content: coverSvg });
  const coverPreviewPdf = buildCoverPreviewPdf(coverSvg, opts.spec.title);
  const previewImages: { relPath: string; data: Buffer }[] = [];
  for (const [n, svg] of [coverSvg, ...pick.map((i) => studentSvgs[i])].entries()) {
    previewImages.push({ relPath: `previews/preview-${n + 1}.png`, data: await sharp(Buffer.from(svg)).resize({ width: 900 }).png().toBuffer() });
  }

  const quality = runQualityCheck({
    draft: partialDraft,
    trademark,
    assetLibraryValidation,
    printablePdf,
    answerKeyPdf,
    previewImages,
    coverPreviewPdf,
    pageSvgs,
    now: opts.now,
  });

  const draft: TptSampleDraft = { ...partialDraft, quality };
  const tptListing = buildTptListingDraft({
    spec: opts.spec,
    pageCount: studentSvgs.length,
  });

  return {
    draft,
    printablePdf,
    answerKeyPdf,
    previewImages,
    coverPreviewPdf,
    pageSvgs,
    tptListing,
    assetLibrary,
  };
}

export async function runTptSamplesPipeline(
  opts: RunTptSamplesPipelineOpts,
): Promise<TptSamplesPipelineRun> {
  const now = opts.now || new Date();
  const runId = newRunId();
  const draftCount = opts.draftCount ?? 3;
  const products = opts.products ?? DEFAULT_TPT_PRODUCTS;
  if (draftCount !== 3) {
    throw new Error("TPT samples worker job requires exactly 3 drafts per batch.");
  }
  const slice = products.slice(0, draftCount);
  if (slice.length < draftCount) {
    throw new Error("Not enough product specs for 3 drafts.");
  }

  const drafts: TptSampleDraft[] = [];
  for (const spec of slice) {
    const built = await buildSingleDraft({ spec, now });
    if (built.draft.quality.status !== "PASS") {
      throw new Error(
        `Quality check FAIL for draft ${built.draft.draftId}: ${JSON.stringify(built.draft.quality.checks.filter((c) => !c.pass))}`,
      );
    }
    drafts.push(built.draft);
    writeDraftPackage(opts.outputRoot, built.draft, {
      pageSvgs: built.pageSvgs,
      printablePdf: built.printablePdf,
      answerKeyPdf: built.answerKeyPdf,
      previewImages: built.previewImages,
      coverPreviewPdf: built.coverPreviewPdf,
      tptListing: built.tptListing,
      assetLibrary: built.assetLibrary,
    });
  }

  const { batch, stubs } = buildTptSamplesDraftReviewBatch({
    runId,
    drafts,
    now,
  });

  const run: TptSamplesPipelineRun = {
    schemaVersion: 1,
    kind: TPT_SAMPLES_PIPELINE_SCHEMA,
    runId,
    roadmapItem: ROADMAP_ITEM,
    taskId: opts.taskId ?? null,
    draftCount,
    drafts,
    batchId: batch.batch_id,
    batchMemberGateIds: batch.member_gate_ids,
    outputRootRel: opts.outputRoot,
    safety: MARKETPLACE_SAFETY,
    uploadAttempted: false,
    createdAt: now.toISOString(),
  };

  writePipelineRun(opts.outputRoot, run, { batch, gateStubs: stubs });
  return run;
}
