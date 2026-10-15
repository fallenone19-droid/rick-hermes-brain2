/**
 * Build the interior of one book: title page, how-to page, N puzzles, then the answer key.
 * Each answer page uses the SAME seed as its puzzle, so the key really solves that puzzle.
 */
import type { ContentProvenance, DefaultDraftSpec, PuzzleKind, PuzzlePageAsset } from "./contracts";
import { assertProceduralContentAllowed } from "./content-policy";
import { howToPageSvg, titlePageSvg, withFooter } from "./front-matter";
import { buildPuzzle, svgSha256 } from "./puzzles";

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
  for (let i = 0; i < puzzleCount; i++) {
    const kind = spec.puzzleKinds[i % spec.puzzleKinds.length];
    const seed = `${draftId}:${i + 1}:${kind}`;
    const n = i + 1;
    const variant = occurrences.get(kind) ?? 0;
    occurrences.set(kind, variant + 1);
    const built = buildPuzzle(kind, seed, audience, variant);
    const puzzlePageNo = FRONT_MATTER_PAGES + n;
    const answerPageNo = FRONT_MATTER_PAGES + puzzleCount + n;
    const puzzleSvg = withFooter(built.puzzleSvg, `Puzzle ${n}`);
    const answerSvg = withFooter(built.answerSvg, `Answer to puzzle ${n} (page ${puzzlePageNo})`);
    const puzzleRel = `pages/page-${String(puzzlePageNo).padStart(3, "0")}-${kind}.svg`;
    const answerRel = `pages/page-${String(answerPageNo).padStart(3, "0")}-${kind}-answer.svg`;
    puzzlePages.push({
      relPath: puzzleRel,
      svg: puzzleSvg,
      asset: { pageNumber: puzzlePageNo, puzzleKind: kind, isAnswerKey: false, provenance, svgRelPath: puzzleRel, contentSha256: svgSha256(puzzleSvg), verified: built.verification.ok, verification: built.summary },
    });
    answerPages.push({
      relPath: answerRel,
      svg: answerSvg,
      asset: { pageNumber: answerPageNo, puzzleKind: kind, isAnswerKey: true, provenance, svgRelPath: answerRel, contentSha256: svgSha256(answerSvg), verified: built.verification.ok, verification: built.summary },
    });
  }

  const pages = [...puzzlePages, ...answerPages];
  return {
    pages,
    puzzleKinds: [...new Set(spec.puzzleKinds)],
    puzzleCount,
    frontMatter,
    interiorSvgs: [...frontMatter.map((f) => f.svg), ...pages.map((p) => p.svg)],
  };
}
