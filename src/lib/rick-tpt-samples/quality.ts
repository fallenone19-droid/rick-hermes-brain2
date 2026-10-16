import { pdfQualityChecks } from "../rick-pdf-render";
import type { AssetLibraryValidation } from "@/lib/rick-asset-library";
import type {
  QualityCheck,
  QualityCheckStatus,
  TptProductKind,
  TptSampleDraft,
  TrademarkCheck,
} from "./contracts";
import { TPT_MIN_CONTENT_PAGES } from "./contracts";
import { buyerBarCheck } from "../rick-product-quality/pipeline-check";

export function runQualityCheck(opts: {
  draft: Omit<TptSampleDraft, "quality">;
  trademark: TrademarkCheck;
  assetLibraryValidation: AssetLibraryValidation;
  printablePdf: Buffer;
  answerKeyPdf: Buffer | null;
  previewImages: { relPath: string; data: Buffer }[];
  coverPreviewPdf: Buffer;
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

  const contentPages = opts.draft.pages.filter((p) => p.role !== "answer_key").length;
  push(
    "content_page_count",
    contentPages >= TPT_MIN_CONTENT_PAGES,
    `content pages=${contentPages} min=${TPT_MIN_CONTENT_PAGES} (answer key excluded)`,
  );

  const unverified = opts.draft.pages.filter((p) => !p.verified);
  push(
    "pages_verified",
    unverified.length === 0,
    unverified.length
      ? `${unverified.length} page(s) failed verification`
      : "every page passed verification",
  );

  push(
    "product_kind_pages",
    opts.draft.pages.every((p) => p.productKind === opts.draft.productKind),
    `all pages tagged ${opts.draft.productKind}`,
  );

  push(
    "kind_specific_pages",
    hasExpectedRoles(opts.draft.productKind, opts.draft.pages),
    `roles match ${opts.draft.productKind}`,
  );

  const studentPages = opts.draft.pages.filter((p) => p.role !== "answer_key").length;
  checks.push(
    ...pdfQualityChecks("pack", opts.printablePdf, {
      minPages: studentPages,
      expectPages: studentPages,
    }),
    ...pdfQualityChecks("cover", opts.coverPreviewPdf, { minPages: 1, expectPages: 1 }),
  );

  // The same buyer bar the buyer review uses, read from the files this pipeline is about to write.
  const bar = buyerBarCheck(
    [
      { path: opts.draft.printablePdfRelPath, data: opts.printablePdf },
      ...(opts.answerKeyPdf ? [{ path: "answer-key.pdf", data: opts.answerKeyPdf }] : []),
      { path: opts.draft.coverPreviewPdfRelPath, data: opts.coverPreviewPdf },
      ...opts.previewImages.map((i) => ({ path: i.relPath })),
    ],
    "tpt_resource_pack",
    { title: opts.draft.title, answersApply: opts.draft.productKind === "worksheets" },
  );
  push("buyer_bar", bar.pass, bar.detail);

  push(
    "listing_safety_disabled",
    opts.draft.safety.liveList === "DISABLED" &&
      opts.draft.safety.tptUpload === "DISABLED",
    "TPT upload and live list disabled",
  );

  const status: QualityCheckStatus = checks.every((c) => c.pass) ? "PASS" : "FAIL";
  return {
    status,
    checks,
    checkedAt: (opts.now || new Date()).toISOString(),
  };
}

function hasExpectedRoles(
  kind: TptProductKind,
  pages: { role: string }[],
): boolean {
  const roles = new Set(pages.map((p) => p.role));
  switch (kind) {
    case "worksheets":
      return roles.has("practice") && roles.has("answer_key");
    case "homeschool_pack":
      return roles.has("planner");
    case "flashcards":
      return roles.has("instruction") && roles.has("flashcard_sheet");
    default:
      return true;
  }
}
