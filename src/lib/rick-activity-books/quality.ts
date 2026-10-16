/**
 * Draft quality gate for activity books. A draft that fails cannot be gated for Michael.
 * Fails on: malformed PDFs, label-only pages, too few pages (KDP minimum), duplicate pages,
 * a missing answer for any puzzle, or a blocked trademark screen.
 */
import { pdfQualityChecks } from "../rick-pdf-render";
import { runPlatformPolicyPreSubmit } from "../rick-platform-policy/check";
import { buyerBarCheck } from "../rick-product-quality/pipeline-check";
import {
  KDP_MIN_INTERIOR_PAGES,
  type ActivityBookDraft,
  type ActivityQualityCheck,
} from "./contracts";

export function runActivityQualityCheck(opts: {
  draft: Omit<ActivityBookDraft, "quality">;
  interiorPdf: Buffer;
  coverPdf: Buffer;
  now?: Date;
}): ActivityQualityCheck {
  const { draft } = opts;
  const checks: ActivityQualityCheck["checks"] = [];
  const push = (id: string, pass: boolean, detail: string) => checks.push({ id, pass, detail });

  push("trademark_not_blocked", draft.trademark.status !== "BLOCKED", `trademark=${draft.trademark.status}`);

  const usesAi =
    draft.aiDisclosure.aiGeneratedImages ||
    draft.aiDisclosure.aiGeneratedText;
  const policy = runPlatformPolicyPreSubmit({
    platform: "amazon_kdp",
    title: draft.title,
    description: draft.subtitle ?? "",
    usesAiContent: usesAi,
    aiDisclosurePresent: draft.aiDisclosure.disclosureStatement.trim().length >= 40,
    now: opts.now,
  });
  push(
    "platform_policy_not_blocked",
    policy.status !== "BLOCKED",
    `platform_policy=${policy.status}${policy.hits.length ? ` hits=${policy.hits.map((h) => h.ruleId).join(",")}` : ""}`,
  );

  checks.push(
    ...pdfQualityChecks("interior", opts.interiorPdf, {
      minPages: KDP_MIN_INTERIOR_PAGES,
      expectPages: draft.pageCount,
    }),
    ...pdfQualityChecks("cover", opts.coverPdf, { minPages: 1, expectPages: 1 }),
  );

  const puzzles = draft.pages.filter((p) => !p.isAnswerKey);
  const answers = draft.pages.filter((p) => p.isAnswerKey);
  const unverified = draft.pages.filter((p) => !p.verified);
  push(
    "puzzles_verified",
    unverified.length === 0,
    unverified.length ? `${unverified.length} page(s) failed their puzzle checks (solvable / unique / words placed)` : "every puzzle passed its own correctness checks",
  );
  push("has_puzzles", puzzles.length >= 1, `puzzles=${puzzles.length}`);
  push(
    "every_puzzle_has_answer",
    puzzles.length === answers.length && puzzles.every((p, i) => answers[i]?.puzzleKind === p.puzzleKind),
    `puzzles=${puzzles.length} answers=${answers.length}`,
  );
  const unique = new Set(puzzles.map((p) => p.contentSha256)).size;
  push("puzzle_pages_distinct", unique === puzzles.length, `distinct=${unique} of ${puzzles.length}`);
  // The buyer bar, read from the files: real puzzle count for this kind of book, answer key, cover, 24+ pages.
  const bar = buyerBarCheck(
    [
      { path: draft.interiorPdfRelPath, data: opts.interiorPdf },
      { path: draft.coverPdfRelPath, data: opts.coverPdf },
    ],
    draft.audience === "adults" ? "activity_book_adult" : "activity_book_kids",
    { title: draft.title, manifestPuzzleCount: puzzles.length },
  );
  push(bar.id, bar.pass, bar.detail);
  push(
    "publish_disabled",
    draft.safety.livePublish === "DISABLED" && draft.safety.liveUpload === "DISABLED",
    "KDP live actions disabled",
  );

  return {
    status: checks.every((c) => c.pass) ? "PASS" : "FAIL",
    checks,
    checkedAt: (opts.now || new Date()).toISOString(),
  };
}
