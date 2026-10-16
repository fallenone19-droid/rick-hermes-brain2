/**
 * Draft quality gate — trademark, page counts, safety posture.
 */
import { pdfQualityChecks } from "../rick-pdf-render";
import { buyerBarCheck } from "../rick-product-quality/pipeline-check";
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
  printablePdfA4?: Buffer;
  coverPreviewPdf: Buffer;
  coverWrapPdf: Buffer;
  pageSvgs: { relPath: string; content: string }[];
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
  // The answer key does not count toward the bulk a buyer pays for.
  const contentPages = opts.draft.worksheetPageCount + opts.draft.activityPageCount;
  push("total_page_count", contentPages >= opts.minTotalPages, `worksheet+activity pages=${contentPages} min=${opts.minTotalPages} (answer key not counted)`);
  const unverified = opts.draft.pages.filter((p) => !p.verified);
  push(
    "pages_verified",
    unverified.length === 0,
    unverified.length ? `${unverified.length} page(s) failed their own correctness checks` : "every page passed its own correctness checks (mazes solvable, one matching pair, ...)",
  );
  // The Count-and-Write page once printed "two", "three"... under each box, which gave the answer away.
  const GIVEAWAY = /^\s*(one|two|three|four|five|six|seven|eight|nine|ten)\s*$|\banswers?\b/i;
  const leaking = opts.pageSvgs
    .filter((f) => {
      const page = opts.draft.pages.find((p) => p.svgRelPath === f.relPath);
      return page && page.pipeline !== "answer_key";
    })
    .filter((f) => [...f.content.matchAll(/<text\b[^>]*>([^<]*)<\/text>/g)].some((m) => GIVEAWAY.test(m[1])))
    .map((f) => f.relPath);
  push(
    "no_answers_on_question_pages",
    leaking.length === 0,
    leaking.length ? `answer words printed on: ${leaking.join(", ")}` : "question pages print no answers; they live only in the answer key",
  );
  // Rendered files, not just the manifest: malformed PDFs, label-only pages and short packs all fail.
  checks.push(
    ...pdfQualityChecks("pack", opts.printablePdf, {
      minPages: opts.minTotalPages,
      expectPages: opts.draft.pages.length,
    }),
    ...pdfQualityChecks("cover", opts.coverPreviewPdf, { minPages: 1, expectPages: 1 }),
    ...pdfQualityChecks("cover_wrap", opts.coverWrapPdf, { minPages: 1, expectPages: 1 }),
    {
      id: "cover_has_back_and_spine",
      pass: wrapIsWide(opts.coverWrapPdf),
      detail: "the cover file is a wrap (back, spine and front, over 1,200 pt wide), not a flat front only",
    },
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
  // The buyer bar, read from the files themselves: both paper sizes, enough real pages, an answer key, a cover.
  const barFiles = [
    { path: opts.draft.printablePdfRelPath, data: opts.printablePdf },
    ...(opts.printablePdfA4 ? [{ path: opts.draft.printablePdfA4RelPath, data: opts.printablePdfA4 }] : []),
    { path: opts.draft.coverPreviewPdfRelPath, data: opts.coverPreviewPdf },
      { path: opts.draft.coverWrapPdfRelPath, data: opts.coverWrapPdf },
  ];
  const bar = buyerBarCheck(barFiles, "kids_printable_pack", { title: opts.draft.title });
  push(bar.id, bar.pass, bar.detail);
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

function wrapIsWide(pdf: Buffer): boolean {
  const m = /\/MediaBox \[\s*0 0 ([\d.]+) ([\d.]+)\s*\]/.exec(pdf.toString("latin1"));
  return !!m && Number(m[1]) >= 1200;
}
