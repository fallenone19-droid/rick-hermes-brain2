/**
 * Draft quality gate — trademark, page counts, safety posture.
 */
import { pdfQualityChecks } from "../rick-pdf-render";
import type { AssetLibraryValidation } from "@/lib/rick-asset-library";
import type {
  KidsPrintableDraft,
  QualityCheck,
  QualityCheckStatus,
  TrademarkCheck,
} from "./contracts";

export function runQualityCheck(opts: {
  draft: Omit<KidsPrintableDraft, "quality">;
  trademark: TrademarkCheck;
  assetLibraryValidation: AssetLibraryValidation;
  minWorksheetPages: number;
  minActivityPages: number;
  minTotalPages: number;
  printablePdf: Buffer;
  coverPreviewPdf: Buffer;
  now?: Date;
}): QualityCheck {
  const checks: QualityCheck["checks"] = [];
  const push = (id: string, pass: boolean, detail: string) => {
    checks.push({ id, pass, detail });
  };

  push(
    "trademark_not_blocked",
    opts.trademark.status !== "BLOCKED",
    `trademark=${opts.trademark.status}`,
  );
  push(
    "asset_library_valid",
    opts.assetLibraryValidation.ok,
    opts.assetLibraryValidation.ok
      ? "asset library records self-made procedural pages"
      : (opts.assetLibraryValidation.issues[0]?.message ?? "asset library invalid"),
  );
  push(
    "worksheet_page_count",
    opts.draft.worksheetPageCount >= opts.minWorksheetPages,
    `worksheets=${opts.draft.worksheetPageCount} min=${opts.minWorksheetPages}`,
  );
  push(
    "activity_page_count",
    opts.draft.activityPageCount >= opts.minActivityPages,
    `activities=${opts.draft.activityPageCount} min=${opts.minActivityPages}`,
  );
  push(
    "total_page_count",
    opts.draft.pages.length >= opts.minTotalPages,
    `total=${opts.draft.pages.length} min=${opts.minTotalPages}`,
  );
  // Rendered files, not just the manifest: malformed PDFs, label-only pages and short packs all fail.
  checks.push(
    ...pdfQualityChecks("pack", opts.printablePdf, {
      minPages: opts.minTotalPages,
      expectPages: opts.draft.pages.length,
    }),
    ...pdfQualityChecks("cover", opts.coverPreviewPdf, { minPages: 1, expectPages: 1 }),
  );
  push(
    "pipeline1_present",
    opts.draft.pages.some((p) => p.pipeline === "worksheet"),
    "at least one worksheet (pipeline 1) page",
  );
  push(
    "pipeline2_present",
    opts.draft.pages.some((p) => p.pipeline === "activity"),
    "at least one activity (pipeline 2) page",
  );
  push(
    "listing_safety_disabled",
    opts.draft.safety.liveList === "DISABLED" &&
      opts.draft.safety.etsyPublish === "DISABLED" &&
      opts.draft.safety.tptUpload === "DISABLED",
    "marketplace live actions disabled",
  );

  const status: QualityCheckStatus = checks.every((c) => c.pass) ? "PASS" : "FAIL";
  return {
    status,
    checks,
    checkedAt: (opts.now || new Date()).toISOString(),
  };
}
