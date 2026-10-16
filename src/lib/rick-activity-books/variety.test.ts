import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_DRAFT_SPECS } from "./contracts";
import { ADULT_THEMES, FAMILY_THEMES, KIDS_THEMES, WORDS_PER_PUZZLE, maxRounds, wordsForRound } from "./word-pools";
import { buildDraftPages, kindCaps, planPuzzleKinds } from "./puzzle-pages";
import { bookVarietyProblems } from "./quality";
import type { PuzzlePageAsset } from "./contracts";

const COUNTS: Record<string, number> = { kids_playground: 60, adults_calm: 100, family_game_night: 60 };
const asset = (pageNumber: number, puzzleKind: PuzzlePageAsset["puzzleKind"], variety: string[]): PuzzlePageAsset => ({ pageNumber, puzzleKind, isAnswerKey: false, provenance: "self_made", svgRelPath: `p${pageNumber}.svg`, contentSha256: String(pageNumber), verified: true, verification: "x", variety });

test("the real default books do not repeat themselves (recomputed here, not through the gate)", () => {
  for (const s of DEFAULT_DRAFT_SPECS) {
    const book = buildDraftPages({ ...s, puzzleCount: COUNTS[s.theme] }, "variety-test");
    const puzzles = book.pages.filter((p) => !p.asset.isAnswerKey);
    assert.equal(puzzles.length, COUNTS[s.theme]);
    // word searches: any two share at most half their words
    const lists = puzzles.filter((p) => p.asset.puzzleKind === "word_search").map((p) => new Set(p.asset.variety));
    for (let i = 0; i < lists.length; i++) for (let j = i + 1; j < lists.length; j++) {
      const shared = [...lists[j]].filter((w) => lists[i].has(w)).length;
      assert.ok(shared <= Math.min(lists[i].size, lists[j].size) / 2, `${s.theme}: word searches ${i + 1} and ${j + 1} share ${shared} words`);
    }
    // dot-to-dot pictures are all different
    const pics = puzzles.filter((p) => p.asset.puzzleKind === "dot_to_dot").map((p) => p.asset.variety!.join());
    assert.equal(new Set(pics).size, pics.length, `${s.theme}: a dot-to-dot picture repeats`);
    // crossword answers: none in more than 3 crosswords
    const uses = new Map<string, number>();
    for (const p of puzzles.filter((x) => x.asset.puzzleKind === "crossword")) for (const w of p.asset.variety!) uses.set(w, (uses.get(w) ?? 0) + 1);
    assert.ok([...uses.values()].every((n) => n <= 3), `${s.theme}: a crossword answer is used more than 3 times`);
    // every puzzle page is different from every other
    assert.equal(new Set(puzzles.map((p) => p.asset.contentSha256)).size, puzzles.length);
    assert.deepEqual(bookVarietyProblems(book.pages.map((p) => p.asset)), []);
  }
});

test("the gate refuses the old padded book: 33 word searches that reuse 4 word lists, a repeated picture, an answer in 4 crosswords", () => {
  const lists = [["OVEN", "WHISK", "LADLE", "KETTLE"], ["RIVER", "VALLEY", "FOREST", "CANYON"], ["NOVEL", "VERSE", "STORY", "SHELF"], ["QUIET", "PEACE", "REST", "RELAX"]];
  const padded = Array.from({ length: 33 }, (_, i) => asset(i + 3, "word_search", lists[i % 4]));
  const p = bookVarietyProblems(padded);
  assert.ok(p.length > 20 && /share/.test(p[0]), p.slice(0, 2).join("; "));
  assert.match(bookVarietyProblems([asset(3, "dot_to_dot", ["picture:heart"]), asset(4, "dot_to_dot", ["picture:heart"])]).join(), /repeats page 3/);
  const cws = [3, 4, 5, 6].map((n) => asset(n, "crossword", ["OVEN", `W${n}`]));
  assert.match(bookVarietyProblems(cws).join(), /crossword answer OVEN appears in 4 crosswords/);
  assert.match(bookVarietyProblems([{ ...asset(3, "maze", []), variety: [] }]).join(), /carry no record/);
  assert.deepEqual(bookVarietyProblems([asset(3, "word_search", ["A", "B", "C", "D"]), asset(4, "word_search", ["A", "B", "E", "F"])]), [], "exactly half shared is allowed");
});

test("a book that cannot reach its count without repeating is refused at the planning step, with the reason", () => {
  assert.throws(() => planPuzzleKinds(["dot_to_dot"], 20, "kids"), /cannot be made from dot_to_dot without repeating itself/);
  const plan = planPuzzleKinds(["maze", "word_search", "dot_to_dot"], 60, "kids");
  assert.equal(plan.length, 60);
  assert.equal(plan.filter((k) => k === "dot_to_dot").length, 8, "only as many dot-to-dots as there are pictures");
  assert.ok(kindCaps("adults").crossword! >= 34 && kindCaps("adults").word_search! >= 32);
});

test("word windows of one theme share at most half their words, for every round a pool allows", () => {
  for (const [themes, n] of [[KIDS_THEMES, WORDS_PER_PUZZLE.kids], [FAMILY_THEMES, WORDS_PER_PUZZLE.family], [ADULT_THEMES, WORDS_PER_PUZZLE.adults]] as const) {
    for (const t of themes) {
      const rounds = maxRounds(t.words.length, n);
      assert.ok(rounds >= 4, `${t.name} allows ${rounds} rounds`);
      const sets = Array.from({ length: rounds }, (_, r) => wordsForRound(t.words, r, n, t.name));
      for (const s of sets) assert.equal(new Set(s).size, n, `${t.name}: a window repeats a word`);
      for (let i = 0; i < sets.length; i++) for (let j = i + 1; j < sets.length; j++) {
        const shared = sets[j].filter((w) => sets[i].includes(w)).length;
        assert.ok(shared <= Math.floor(n / 2), `${t.name}: rounds ${i} and ${j} share ${shared} of ${n}`);
      }
    }
  }
});

test("the quality gate itself fails a draft whose pages were padded with repeats, and passes the real one", async () => {
  const { buildSingleDraft } = await import("./pipeline");
  const { runActivityQualityCheck } = await import("./quality");
  const built = buildSingleDraft({ spec: { ...DEFAULT_DRAFT_SPECS[1], puzzleCount: 100 }, now: new Date("2026-10-16T12:00:00Z") });
  const { quality: realQuality, ...partial } = built.draft;
  assert.equal(realQuality.checks.find((c) => c.id === "puzzle_content_varied")?.pass, true);
  assert.equal(realQuality.status, "PASS");
  // the same book, but every word search now shows the same list (the old padding)
  const padded = { ...partial, pages: partial.pages.map((p) => (p.puzzleKind === "word_search" ? { ...p, variety: ["OVEN", "WHISK", "LADLE", "KETTLE", "TOASTER"] } : p)) };
  const q = runActivityQualityCheck({ draft: padded, interiorPdf: built.interiorPdf, coverPdf: built.coverPdf });
  const check = q.checks.find((c) => c.id === "puzzle_content_varied")!;
  assert.equal(check.pass, false);
  assert.match(check.detail, /the book repeats itself: word searches on pages \d+ and \d+ share 5 of their words/);
  assert.equal(q.status, "FAIL");
});
