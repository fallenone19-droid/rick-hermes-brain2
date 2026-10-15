/**
 * Build puzzle + answer-key page assets for one draft.
 */
import type { ContentProvenance, DefaultDraftSpec, PuzzleKind, PuzzlePageAsset } from "./contracts";
import { assertProceduralContentAllowed } from "./content-policy";
import { puzzleSvgForKind, svgSha256 } from "./puzzles";

export type BuiltPage = {
  asset: PuzzlePageAsset;
  svg: string;
  relPath: string;
};

export function defaultPageProvenance(): ContentProvenance {
  return "self_made";
}

export function buildDraftPages(spec: DefaultDraftSpec, draftId: string): {
  pages: BuiltPage[];
  puzzleKinds: PuzzleKind[];
} {
  const provenance = defaultPageProvenance();
  assertProceduralContentAllowed({ provenance });
  const audience =
    spec.audience === "kids" ? "kids" : spec.audience === "adults" ? "adults" : "family";
  const built: BuiltPage[] = [];
  let pageNumber = 1;
  for (const kind of spec.puzzleKinds) {
    const puzzleSeed = `${draftId}:${kind}:puzzle`;
    const answerSeed = `${draftId}:${kind}:answer`;
    const puzzleSvg = puzzleSvgForKind(kind, puzzleSeed, audience, false);
    const answerSvg = puzzleSvgForKind(kind, answerSeed, audience, true);
    const puzzleRel = `pages/page-${String(pageNumber).padStart(3, "0")}-${kind}.svg`;
    built.push({
      relPath: puzzleRel,
      svg: puzzleSvg,
      asset: {
        pageNumber,
        puzzleKind: kind,
        isAnswerKey: false,
        provenance,
        svgRelPath: puzzleRel,
        contentSha256: svgSha256(puzzleSvg),
      },
    });
    pageNumber++;
    const answerRel = `pages/page-${String(pageNumber).padStart(3, "0")}-${kind}-answer.svg`;
    built.push({
      relPath: answerRel,
      svg: answerSvg,
      asset: {
        pageNumber,
        puzzleKind: kind,
        isAnswerKey: true,
        provenance,
        svgRelPath: answerRel,
        contentSha256: svgSha256(answerSvg),
      },
    });
    pageNumber++;
  }
  return { pages: built, puzzleKinds: [...spec.puzzleKinds] };
}

export function interiorPageLabels(pages: BuiltPage[]): string[] {
  return pages.map((p) => {
    const kind = p.asset.puzzleKind.replace(/_/g, " ");
    const suffix = p.asset.isAnswerKey ? " (answer)" : "";
    return `${kind} p${p.asset.pageNumber}${suffix}`;
  });
}
