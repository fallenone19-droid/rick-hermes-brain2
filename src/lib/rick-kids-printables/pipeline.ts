/**
 * Run kids printables draft pipeline (3 packs → one gate batch).
 * Pipeline 1 = worksheets; pipeline 2 = activities. Packaged for Etsy + TPT — do not list.
 */
import { randomBytes } from "node:crypto";
import {
  DEFAULT_DRAFT_PACKS,
  KIDS_MIN_ACTIVITY_PAGES,
  KIDS_MIN_PACK_PAGES,
  KIDS_MIN_WORKSHEET_PAGES,
  KIDS_PRINTABLES_PIPELINE_SCHEMA,
  MARKETPLACE_SAFETY,
  ROADMAP_ITEM,
  type DefaultPackSpec,
  type KidsPrintableDraft,
  type KidsPrintablesPipelineRun,
  type PrintablePageAsset,
} from "./contracts";
import { assertProductionArtAllowed } from "./art-policy";
import { buildMarketplaceAiDisclosure } from "./disclosure";
import {
  activityKindForIndex,
  activityPage,
  answerKeySvgs,
  type KeyItem,
  defaultPageProvenance,
  kidsCoverSvg,
  kidsCoverWrapSvg,
  COVER_WRAP_SIZE,
  svgSha256,
  worksheetKindForIndex,
  worksheetPage,
} from "./pages";
import { buildCoverWrapPdf, buildCoverPreviewPdf, buildPrintablePdf, buildPrintablePdfA4 } from "./pdf";
import { runTrademarkScreen } from "./trademark";
import { runQualityCheck } from "./quality";
import {
  buildSelfMadePageAssets,
  createEmptyAssetLibrary,
  validateAssetLibrary,
  withAssets,
} from "@/lib/rick-asset-library";
import type { AssetLibrary } from "@/lib/rick-asset-library";
import {
  buildEtsyListingDraft,
  buildTptListingDraft,
} from "./marketplace-packaging";
import {
  buildKidsPrintablesDraftReviewBatch,
  newKidsPrintablesGateId,
} from "./batch-gate";
import { writeDraftPackage, writePipelineRun } from "./persistence";

export type RunKidsPrintablesPipelineOpts = {
  outputRoot: string;
  taskId?: string | null;
  draftCount?: number;
  packs?: readonly DefaultPackSpec[];
  now?: Date;
};

function newRunId(): string {
  return `kpp_${randomBytes(10).toString("hex")}`;
}

function newDraftId(theme: string): string {
  return `kpd_${theme}_${randomBytes(6).toString("hex")}`;
}

/** The back cover lists what is really in the pack, counted from the pages that were built. */
function packContents(pages: { kind: string; pipeline: string }[]): string[] {
  const count = (pred: (p: { kind: string; pipeline: string }) => boolean) => pages.filter(pred).length;
  const labels: Record<string, string> = { counting: "counting", tracing: "letter tracing", matching: "number matching", letter_match: "letter matching", maze: "maze", connect_dots: "connect-the-dots", spot_pair: "spot-the-pair" };
  const out: string[] = [];
  for (const [kind, label] of Object.entries(labels)) {
    const n = count((p) => p.kind === kind);
    if (n) out.push(`${n} ${label} page${n === 1 ? "" : "s"}`);
  }
  out.push(`${count((p) => p.pipeline === "answer_key")} answer key page${count((p) => p.pipeline === "answer_key") === 1 ? "" : "s"}`);
  out.push("US Letter and A4 files");
  return out;
}

export function buildSingleDraft(opts: {
  spec: DefaultPackSpec;
  now?: Date;
}): {
  draft: KidsPrintableDraft;
  printablePdf: Buffer;
  printablePdfA4: Buffer;
  coverPreviewPdf: Buffer;
  coverWrapPdf: Buffer;
  pageSvgs: { relPath: string; content: string }[];
  etsyListing: ReturnType<typeof buildEtsyListingDraft>;
  tptListing: ReturnType<typeof buildTptListingDraft>;
  assetLibrary: AssetLibrary;
} {
  const provenance = defaultPageProvenance();
  assertProductionArtAllowed({ provenance });
  const draftId = newDraftId(opts.spec.theme);
  const gateId = newKidsPrintablesGateId();
  const pages: PrintablePageAsset[] = [];
  const pageSvgs: { relPath: string; content: string }[] = [];
  const keyItems: { key: KeyItem }[] = [];
  let pageNumber = 0;

  const addPage = (pipeline: "worksheet" | "activity" | "answer_key", kind: PrintablePageAsset["kind"], rel: string, svg: string, ok: boolean, what: string) => {
    pageSvgs.push({ relPath: rel, content: svg });
    pages.push({
      pageNumber,
      pipeline,
      kind,
      provenance,
      provider: null,
      model: null,
      svgRelPath: rel,
      contentSha256: svgSha256(svg),
      verified: ok,
      verification: what,
    });
  };

  for (let w = 0; w < opts.spec.worksheetPages; w++) {
    pageNumber += 1;
    const kind = worksheetKindForIndex(w, opts.spec.theme);
    const page = worksheetPage({ theme: opts.spec.theme, pageIndex: w, pageNumber, kind });
    if (page.key) keyItems.push({ key: page.key });
    addPage("worksheet", kind, `pages/worksheet-${String(pageNumber).padStart(3, "0")}.svg`, page.svg, page.verification.ok, page.summary);
  }

  for (let a = 0; a < opts.spec.activityPages; a++) {
    pageNumber += 1;
    const kind = activityKindForIndex(a, opts.spec.theme);
    const page = activityPage({ theme: opts.spec.theme, pageIndex: a, pageNumber, kind });
    if (page.key) keyItems.push({ key: page.key });
    addPage("activity", kind, `pages/activity-${String(pageNumber).padStart(3, "0")}.svg`, page.svg, page.verification.ok, page.summary);
  }

  // Answers live only here, at the back of the pack.
  for (const svg of answerKeySvgs(keyItems, opts.spec.theme)) {
    pageNumber += 1;
    addPage("answer_key", "answer_key", `pages/answer-key-${String(pageNumber).padStart(3, "0")}.svg`, svg, true, "answer key page");
  }

  const trademark = runTrademarkScreen({
    title: opts.spec.title,
    subtitle: opts.spec.subtitle,
    now: opts.now,
  });
  const assetLibrary: AssetLibrary = withAssets(
    createEmptyAssetLibrary({ productId: draftId, now: opts.now }),
    buildSelfMadePageAssets(
      pages.map((p) => ({ relPath: p.svgRelPath, kind: p.kind })),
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
  const printablePdfA4RelPath = "printable-pack-a4.pdf";
  const coverPreviewPdfRelPath = "cover-preview.pdf";
  const coverWrapPdfRelPath = "cover-wrap.pdf";
  const etsyListingRelPath = "etsy/listing-draft.json";
  const tptListingRelPath = "tpt/listing-draft.json";

  const partialDraft = {
    schemaVersion: 1 as const,
    draftId,
    theme: opts.spec.theme,
    title: opts.spec.title,
    subtitle: opts.spec.subtitle ?? null,
    worksheetPageCount: opts.spec.worksheetPages,
    activityPageCount: opts.spec.activityPages,
    pages,
    printablePdfRelPath,
    printablePdfA4RelPath,
    coverPreviewPdfRelPath,
    coverWrapPdfRelPath,
    etsyListingRelPath,
    tptListingRelPath,
    trademark,
    aiDisclosure,
    safety: MARKETPLACE_SAFETY,
    gateId,
    createdAt: (opts.now || new Date()).toISOString(),
  };

  const packPages = pageSvgs.filter((p) => p.relPath.startsWith("pages/")).map((p) => p.content);
  const printablePdf = buildPrintablePdf(packPages, opts.spec.title);
  const printablePdfA4 = buildPrintablePdfA4(packPages, opts.spec.title);
  const coverSvg = kidsCoverSvg({
    title: opts.spec.title,
    subtitle: opts.spec.subtitle,
    theme: opts.spec.theme,
    pageCount: pages.length,
  });
  pageSvgs.push({ relPath: "pages/cover.svg", content: coverSvg });
  const coverPreviewPdf = buildCoverPreviewPdf(coverSvg, opts.spec.title);
  const wrapSvg = kidsCoverWrapSvg({
    title: opts.spec.title,
    subtitle: opts.spec.subtitle,
    theme: opts.spec.theme,
    pageCount: pages.length,
    contents: packContents(pages),
  });
  pageSvgs.push({ relPath: "pages/cover-wrap.svg", content: wrapSvg });
  const coverWrapPdf = buildCoverWrapPdf(wrapSvg, COVER_WRAP_SIZE, opts.spec.title);

  const quality = runQualityCheck({
    draft: partialDraft,
    trademark,
    assetLibraryValidation,
    minWorksheetPages: KIDS_MIN_WORKSHEET_PAGES,
    minActivityPages: KIDS_MIN_ACTIVITY_PAGES,
    minTotalPages: KIDS_MIN_PACK_PAGES,
    printablePdf,
    printablePdfA4,
    coverPreviewPdf,
    coverWrapPdf,
    pageSvgs,
    now: opts.now,
  });

  const draft: KidsPrintableDraft = { ...partialDraft, quality };
  const etsyListing = buildEtsyListingDraft({
    title: opts.spec.title,
    subtitle: opts.spec.subtitle,
    theme: opts.spec.theme,
    pageCount: pages.length,
  });
  const tptListing = buildTptListingDraft({
    title: opts.spec.title,
    subtitle: opts.spec.subtitle,
    theme: opts.spec.theme,
    pageCount: pages.length,
  });

  return {
    draft,
    printablePdf,
    printablePdfA4,
    coverPreviewPdf,
    coverWrapPdf,
    pageSvgs,
    etsyListing,
    tptListing,
    assetLibrary,
  };
}

export function runKidsPrintablesPipeline(
  opts: RunKidsPrintablesPipelineOpts,
): KidsPrintablesPipelineRun {
  const now = opts.now || new Date();
  const runId = newRunId();
  const draftCount = opts.draftCount ?? 3;
  const packs = opts.packs ?? DEFAULT_DRAFT_PACKS;
  if (draftCount !== 3) {
    throw new Error("Kids printables worker job requires exactly 3 drafts per batch.");
  }
  const slice = packs.slice(0, draftCount);
  if (slice.length < draftCount) {
    throw new Error("Not enough pack specs for 3 drafts.");
  }

  const drafts: KidsPrintableDraft[] = [];
  for (const spec of slice) {
    const built = buildSingleDraft({ spec, now });
    if (built.draft.quality.status !== "PASS") {
      throw new Error(
        `Quality check FAIL for draft ${built.draft.draftId}: ${JSON.stringify(built.draft.quality.checks.filter((c) => !c.pass))}`,
      );
    }
    drafts.push(built.draft);
    writeDraftPackage(opts.outputRoot, built.draft, {
      pageSvgs: built.pageSvgs,
      printablePdf: built.printablePdf,
      printablePdfA4: built.printablePdfA4,
      coverPreviewPdf: built.coverPreviewPdf,
      coverWrapPdf: built.coverWrapPdf,
      etsyListing: built.etsyListing,
      tptListing: built.tptListing,
      assetLibrary: built.assetLibrary,
    });
  }

  const { batch, stubs } = buildKidsPrintablesDraftReviewBatch({
    runId,
    drafts,
    now,
  });

  const run: KidsPrintablesPipelineRun = {
    schemaVersion: 1,
    kind: KIDS_PRINTABLES_PIPELINE_SCHEMA,
    runId,
    roadmapItem: ROADMAP_ITEM,
    taskId: opts.taskId ?? null,
    draftCount,
    drafts,
    batchId: batch.batch_id,
    batchMemberGateIds: batch.member_gate_ids,
    outputRootRel: opts.outputRoot,
    safety: MARKETPLACE_SAFETY,
    listAttempted: false,
    createdAt: now.toISOString(),
  };

  writePipelineRun(opts.outputRoot, run, { batch, gateStubs: stubs });
  return run;
}
