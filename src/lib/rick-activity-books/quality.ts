/**
 * Draft quality gate for activity books. A draft that fails cannot be gated for Michael.
 * Fails on: malformed PDFs, label-only pages, too few pages (KDP minimum), duplicate pages,
 * a missing answer for any puzzle, or a blocked trademark screen.
 */
import { pdfQualityChecks } from "../rick-pdf-render";
import { runPlatformPolicyPreSubmit } from "../rick-platform-policy/check";
import { buyerBarCheck } from "../rick-product-quality/pipeline-check";
import { MAX_USES_PER_BOOK } from "./crossword-banks";
import {
  KDP_MIN_INTERIOR_PAGES,
  type ActivityBookDraft,
  type ActivityQualityCheck,
  type PuzzlePageAsset,
} from "./contracts";

/**
 * Does the book repeat itself to reach its puzzle count? A buyer of a 100-puzzle book expects 100 different puzzles (audit 695: 33
 * word searches shared 4 word lists). Fails when a dot-to-dot picture, a maze or a sudoku appears twice, two word searches share more
 * than half their words, or a crossword answer appears in more than MAX_USES_PER_BOOK crosswords. Returns the problems found.
 */
export function bookVarietyProblems(pages: ReadonlyArray<Pick<PuzzlePageAsset, "puzzleKind" | "isAnswerKey" | "variety" | "pageNumber">>): string[] {
  const problems: string[] = [];
  const puzzles = pages.filter((p) => !p.isAnswerKey);
  const missing = puzzles.filter((p) => !p.variety?.length).length;
  if (missing) problems.push(`${missing} puzzle(s) carry no record of what makes them different, so repetition cannot be checked`);
  const seen = new Map<string, number>();
  for (const p of puzzles.filter((x) => x.puzzleKind === "dot_to_dot" || x.puzzleKind === "maze" || x.puzzleKind === "sudoku")) {
    const key = (p.variety ?? []).join("|");
    if (!key) continue;
    if (seen.has(key)) problems.push(`${p.puzzleKind} on page ${p.pageNumber} repeats page ${seen.get(key)}`);
    else seen.set(key, p.pageNumber);
  }
  const searches = puzzles.filter((p) => p.puzzleKind === "word_search" && p.variety?.length);
  for (let i = 0; i < searches.length; i++) {
    for (let j = i + 1; j < searches.length; j++) {
      const a = new Set(searches[i].variety);
      const shared = searches[j].variety!.filter((w) => a.has(w)).length;
      if (shared > Math.min(a.size, searches[j].variety!.length) / 2) problems.push(`word searches on pages ${searches[i].pageNumber} and ${searches[j].pageNumber} share ${shared} of their words`);
    }
  }
  const uses = new Map<string, number>();
  for (const p of puzzles.filter((x) => x.puzzleKind === "crossword")) for (const w of p.variety ?? []) uses.set(w, (uses.get(w) ?? 0) + 1);
  for (const [w, n] of uses) if (n > MAX_USES_PER_BOOK) problems.push(`crossword answer ${w} appears in ${n} crosswords (at most ${MAX_USES_PER_BOOK})`);
  return problems;
}

export function runActivityQualityCheck(opts: {
  draft: Omit<ActivityBookDraft, "quality">;
  interiorPdf: Buffer;
  coverPdf: Buffer;
  now?: Date;
  /** Titles already submitted to KDP in the last 24 hours, when known (feeds the daily new-title cap rule). */
  kdpTitlesSubmittedLast24h?: number;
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
    facts: { kdpTitlesSubmittedLast24h: opts.kdpTitlesSubmittedLast24h },
    now: opts.now,
  });
  push(
    "platform_policy_not_blocked",
    policy.status !== "BLOCKED",
    `platform_policy=${policy.status}${policy.hits.length ? ` hits=${policy.hits.map((h) => h.ruleId).join(",")}` : ""}`,
  );

  push(
    "kdp_daily_title_cap",
    !policy.hits.some((h) => h.ruleId === "kdp-new-title-cap"),
    policy.hits.some((h) => h.ruleId === "kdp-new-title-cap")
      ? "this would be more than 3 new KDP titles in 24 hours (the daily new-title cap); hold it until tomorrow"
      : "within the KDP daily new-title cap",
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
  const variety = bookVarietyProblems(draft.pages);
  push("puzzle_content_varied", variety.length === 0, variety.length ? `the book repeats itself: ${variety.slice(0, 3).join("; ")}${variety.length > 3 ? ` (and ${variety.length - 3} more)` : ""}` : "no picture, maze or sudoku repeats; word searches share at most half their words; no crossword answer is used more than 3 times");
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
