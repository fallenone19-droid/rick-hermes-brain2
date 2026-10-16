/**
 * Build the interior of one book: title page, how-to page, N puzzles, then the answer key.
 * Each answer page uses the SAME seed as its puzzle, so the key really solves that puzzle.
 */
import type { ContentProvenance, DefaultDraftSpec, PuzzleKind, PuzzlePageAsset } from "./contracts";
import { assertProceduralContentAllowed } from "./content-policy";
import { howToPageSvg, titlePageSvg, withFooter } from "./front-matter";
import { crosswordBank } from "./crossword";
import { MAX_USES_PER_BOOK } from "./crossword-banks";
import { DOT_SHAPES } from "./dot-to-dot";
import { buildPuzzle, svgSha256, type BookContext } from "./puzzles";
import { ADULT_THEMES, FAMILY_THEMES, KIDS_THEMES, WORDS_PER_PUZZLE, maxRounds } from "./word-pools";

export type BuiltPage = {
  asset: PuzzlePageAsset;
  svg: string;
  relPath: string;
};

export type BuiltInterior = {
  /** Puzzle and answer pages (the assets). */
  pages: BuiltPage[];
  puzzleKinds: PuzzleKind[];
  puzzleCount: number;
  frontMatter: { relPath: string; svg: string }[];
  /** Every interior page in print order, front matter first. */
  interiorSvgs: string[];
};

export const FRONT_MATTER_PAGES = 2;
export const DEFAULT_PUZZLE_COUNT = 12;

type Aud = "kids" | "family" | "adults";

/**
 * How many puzzles of each kind one book can hold before it would have to repeat itself: dot-to-dots are limited by the number of
 * pictures, word searches by the word pools, crosswords by the clue bank (each answer at most MAX_USES_PER_BOOK times, about 10 answers
 * each). Mazes and sudoku are generated fresh every time.
 */
export function kindCaps(audience: Aud): Partial<Record<PuzzleKind, number>> {
  const themes = audience === "kids" ? KIDS_THEMES : audience === "adults" ? ADULT_THEMES : FAMILY_THEMES;
  const rounds = Math.min(...themes.map((t) => maxRounds(t.words.length, WORDS_PER_PUZZLE[audience])));
  return {
    dot_to_dot: DOT_SHAPES.length,
    word_search: themes.length * rounds,
    crossword: Math.floor((crosswordBank(audience).length * MAX_USES_PER_BOOK) / 10),
  };
}

/**
 * The kind of each puzzle, in print order: the spec's kinds in turn, skipping a kind that is used up. A book that cannot reach its
 * puzzle count without repeating itself is refused here, with the reason.
 */
export function planPuzzleKinds(kinds: readonly PuzzleKind[], count: number, audience: Aud): PuzzleKind[] {
  const caps = kindCaps(audience);
  const used = new Map<PuzzleKind, number>();
  const out: PuzzleKind[] = [];
  let cursor = 0;
  while (out.length < count) {
    let picked: PuzzleKind | null = null;
    for (let tries = 0; tries < kinds.length; tries++) {
      const k = kinds[(cursor + tries) % kinds.length];
      const cap = caps[k];
      if (cap === undefined || (used.get(k) ?? 0) < cap) {
        picked = k;
        cursor = (cursor + tries + 1) % kinds.length;
        break;
      }
    }
    if (!picked) throw new Error(`A ${audience} book of ${count} puzzles cannot be made from ${kinds.join(", ")} without repeating itself: every kind is used up after ${out.length} puzzles`);
    used.set(picked, (used.get(picked) ?? 0) + 1);
    out.push(picked);
  }
  return out;
}

export function defaultPageProvenance(): ContentProvenance {
  return "self_made";
}

export function buildDraftPages(spec: DefaultDraftSpec, draftId: string): BuiltInterior {
  const provenance = defaultPageProvenance();
  assertProceduralContentAllowed({ provenance });
  const audience = spec.audience;
  const puzzleCount = spec.puzzleCount ?? DEFAULT_PUZZLE_COUNT;
  const answersStartPage = FRONT_MATTER_PAGES + puzzleCount + 1;

  const frontMatter = [
    {
      relPath: "pages/front-001-title.svg",
      svg: titlePageSvg({ title: spec.title, subtitle: spec.subtitle, puzzleCount }),
    },
    {
      relPath: "pages/front-002-how-to-use.svg",
      svg: howToPageSvg({ kinds: spec.puzzleKinds, puzzleCount, answersStartPage }),
    },
  ];

  const occurrences = new Map<PuzzleKind, number>();
  const puzzlePages: BuiltPage[] = [];
  const answerPages: BuiltPage[] = [];
  const book: BookContext = { crosswordUse: new Map() };
  const plan = planPuzzleKinds(spec.puzzleKinds, puzzleCount, audience);
  for (let i = 0; i < puzzleCount; i++) {
    const kind = plan[i];
    const seed = `${draftId}:${i + 1}:${kind}`;
    const n = i + 1;
    const variant = occurrences.get(kind) ?? 0;
    occurrences.set(kind, variant + 1);
    const built = buildPuzzle(kind, seed, audience, variant, book);
    const puzzlePageNo = FRONT_MATTER_PAGES + n;
    const answerPageNo = FRONT_MATTER_PAGES + puzzleCount + n;
    const puzzleSvg = withFooter(built.puzzleSvg, `Puzzle ${n}`);
    const answerSvg = withFooter(built.answerSvg, `Answer to puzzle ${n} (page ${puzzlePageNo})`);
    const puzzleRel = `pages/page-${String(puzzlePageNo).padStart(3, "0")}-${kind}.svg`;
    const answerRel = `pages/page-${String(answerPageNo).padStart(3, "0")}-${kind}-answer.svg`;
    puzzlePages.push({
      relPath: puzzleRel,
      svg: puzzleSvg,
      asset: { pageNumber: puzzlePageNo, puzzleKind: kind, isAnswerKey: false, provenance, svgRelPath: puzzleRel, contentSha256: svgSha256(puzzleSvg), verified: built.verification.ok, verification: built.summary, variety: built.variety },
    });
    answerPages.push({
      relPath: answerRel,
      svg: answerSvg,
      asset: { pageNumber: answerPageNo, puzzleKind: kind, isAnswerKey: true, provenance, svgRelPath: answerRel, contentSha256: svgSha256(answerSvg), verified: built.verification.ok, verification: built.summary, variety: built.variety },
    });
  }

  const pages = [...puzzlePages, ...answerPages];
  return {
    pages,
    puzzleKinds: [...new Set(plan)],
    puzzleCount,
    frontMatter,
    interiorSvgs: [...frontMatter.map((f) => f.svg), ...pages.map((p) => p.svg)],
  };
}
