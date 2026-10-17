import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { AssetLibrary } from "@/lib/rick-asset-library";
import { assertNoFixtureSignupUrl } from "../rick-income-owned-audience/cta";
import type { KidsPrintableDraft, KidsPrintablesPipelineRun } from "./contracts";
import type { EtsyListingDraft, TptListingDraft } from "./contracts";

export function writeDraftPackage(
  outputRoot: string,
  draft: KidsPrintableDraft,
  files: {
    pageSvgs: { relPath: string; content: string }[];
    printablePdf: Buffer;
    printablePdfA4: Buffer;
    coverPreviewPdf: Buffer;
    coverWrapPdf: Buffer;
    etsyListing: EtsyListingDraft;
    tptListing: TptListingDraft;
    assetLibrary: AssetLibrary;
  },
): void {
  const dir = path.join(outputRoot, "drafts", draft.draftId);
  mkdirSync(path.join(dir, "pages"), { recursive: true });
  mkdirSync(path.join(dir, "etsy"), { recursive: true });
  mkdirSync(path.join(dir, "tpt"), { recursive: true });
  mkdirSync(path.join(dir, "proof"), { recursive: true });
  assertNoFixtureSignupUrl(`kids_printables:${draft.draftId}`, JSON.stringify([files.etsyListing, files.tptListing]));
  for (const p of files.pageSvgs) {
    writeFileSync(path.join(dir, p.relPath), p.content, "utf8");
  }
  writeFileSync(path.join(dir, draft.printablePdfRelPath), files.printablePdf);
  writeFileSync(path.join(dir, draft.printablePdfA4RelPath), files.printablePdfA4);
  writeFileSync(
    path.join(dir, draft.coverPreviewPdfRelPath),
    files.coverPreviewPdf,
  );
  writeFileSync(path.join(dir, draft.coverWrapPdfRelPath), files.coverWrapPdf);
  writeFileSync(
    path.join(dir, draft.etsyListingRelPath),
    JSON.stringify(files.etsyListing, null, 2),
    "utf8",
  );
  writeFileSync(
    path.join(dir, draft.tptListingRelPath),
    JSON.stringify(files.tptListing, null, 2),
    "utf8",
  );
  writeFileSync(
    path.join(dir, "trademark-check.json"),
    JSON.stringify(draft.trademark, null, 2),
    "utf8",
  );
  writeFileSync(
    path.join(dir, "quality-check.json"),
    JSON.stringify(draft.quality, null, 2),
    "utf8",
  );
  writeFileSync(
    path.join(dir, "marketplace-ai-disclosure.json"),
    JSON.stringify(draft.aiDisclosure, null, 2),
    "utf8",
  );
  writeFileSync(
    path.join(dir, "manifest.json"),
    JSON.stringify(draft, null, 2),
    "utf8",
  );
  writeFileSync(
    path.join(dir, "proof", "asset-library.json"),
    JSON.stringify(files.assetLibrary, null, 2),
    "utf8",
  );
}

export function writePipelineRun(
  outputRoot: string,
  run: KidsPrintablesPipelineRun,
  batchJson: unknown,
): void {
  mkdirSync(outputRoot, { recursive: true });
  writeFileSync(
    path.join(outputRoot, "run.json"),
    JSON.stringify(run, null, 2),
    "utf8",
  );
  writeFileSync(
    path.join(outputRoot, "human-gate-batch.json"),
    JSON.stringify(batchJson, null, 2),
    "utf8",
  );
}
