/**
 * Puzzle pages. Every puzzle is generated from a seed and VERIFIED in code before it can be used:
 * mazes are solvable with one route, sudoku has one solution, crosswords interlock, every word-search
 * word is found by a separate scan, and dot-to-dot outlines do not cross themselves.
 * The answer page is built from the same puzzle object, so the key always solves its puzzle.
 */
import { createHash } from "node:crypto";
import type { PuzzleKind } from "./contracts";
import { crosswordShapes, generateCrossword, recordCrosswordUse } from "./crossword";
import { dotToDotShapes, generateDotToDot } from "./dot-to-dot";
import { generateMaze, mazeShapes, verifyMaze } from "./maze";
import { seededRng, type Verification } from "./rng";
import { generateSudoku, sudokuShapes } from "./sudoku";
import { generateWordSearch, wordSearchShapes } from "./word-search";

export { seededRng };
export type { SeededRng } from "./rng";

type Audience = "kids" | "family" | "adults";

function escapeXml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function page(title: string, instruction: string, body: string[]): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 612 792" width="612" height="792">
<rect x="36" y="36" width="540" height="720" fill="none" stroke="#111" stroke-width="2"/>
<text x="306" y="78" text-anchor="middle" font-family="Helvetica,sans-serif" font-size="24" fill="#111">${escapeXml(title)}</text>
<text x="306" y="100" text-anchor="middle" font-family="Helvetica,sans-serif" font-size="13" fill="#444">${escapeXml(instruction)}</text>
${body.join("\n")}
</svg>`;
}

export type BuiltPuzzle = {
  puzzleSvg: string;
  answerSvg: string;
  verification: Verification;
  /** Short plain description of what was verified, for the draft record. */
  summary: string;
  /**
   * What makes this puzzle different from the others in the book: the word list of a word search, the answers of a crossword, the
   * picture of a dot-to-dot. The quality gate compares these across the book (a book may not repeat itself to reach its count).
   */
  variety: string[];
};

/** Running tally for one book, so puzzles can avoid repeating each other. */
export type BookContext = { crosswordUse: Map<string, number> };

function toAudience(a: string): Audience {
  return a === "kids" ? "kids" : a === "adults" ? "adults" : "family";
}

const MAZE_SIZE: Record<Audience, { cols: number; rows: number; cell: number }> = {
  kids: { cols: 11, rows: 14, cell: 36 },
  family: { cols: 14, rows: 18, cell: 30 },
  adults: { cols: 18, rows: 23, cell: 24 },
};

const SUDOKU_CLUES: Record<Audience, { clues: number; level: string }> = {
  kids: { clues: 40, level: "Easy" },
  family: { clues: 34, level: "Medium" },
  adults: { clues: 28, level: "Hard" },
};

/** `variant` is the nth puzzle of this kind in the book, so themes and pictures do not repeat. */
export function buildPuzzle(kind: PuzzleKind, seed: string, audienceRaw: string, variant = 0, book?: BookContext): BuiltPuzzle {
  const audience = toAudience(audienceRaw);
  switch (kind) {
    case "maze": {
      const sz = MAZE_SIZE[audience];
      const maze = generateMaze(seed, sz.cols, sz.rows);
      const lay = { ox: (612 - sz.cols * sz.cell) / 2, oy: 150, cell: sz.cell };
      const ins = "Find the way from START to FINISH. There is only one route.";
      return {
        puzzleSvg: page("Maze", ins, mazeShapes(maze, lay)),
        answerSvg: page("Maze: Answer", "The route is shown in red.", mazeShapes(maze, lay, { solution: true })),
        verification: verifyMaze(maze),
        summary: `${sz.cols}x${sz.rows} maze, solvable, exactly one route`,
        variety: [`maze:${seed}`],
      };
    }
    case "sudoku": {
      const lvl = SUDOKU_CLUES[audience];
      const s = generateSudoku(seed, lvl.clues);
      return {
        puzzleSvg: page(`Sudoku (${lvl.level})`, "Fill every row, column and 3 by 3 box with the numbers 1 to 9.", sudokuShapes(s.puzzle, {})),
        answerSvg: page(`Sudoku (${lvl.level}): Answer`, "The numbers you had to find are shown in red.", sudokuShapes(s.solution, { answerFrom: s.puzzle })),
        verification: s.verification,
        summary: `sudoku with ${s.clues} clues, verified unique solution`,
        variety: [`sudoku:${seed}`],
      };
    }
    case "word_search": {
      const ws = generateWordSearch(seed, audience, variant);
      return {
        puzzleSvg: page(`Word Search: ${ws.theme}`, "Words run across and down" + (audience === "kids" ? "." : audience === "family" ? ", and diagonally down." : ", diagonally, and backwards."), wordSearchShapes(ws, false)),
        answerSvg: page(`Word Search: ${ws.theme}, Answer`, "Every word is highlighted.", wordSearchShapes(ws, true)),
        verification: ws.verification,
        summary: `${ws.words.length} words, each found by a separate scan`,
        variety: [...ws.words].sort(),
      };
    }
    case "dot_to_dot": {
      const pic = generateDotToDot(variant);
      return {
        puzzleSvg: page("Dot-to-Dot", "Join the dots in number order, then back to dot 1. What do you see?", dotToDotShapes(pic, false)),
        answerSvg: page(`Dot-to-Dot: ${pic.label}`, "The finished picture.", dotToDotShapes(pic, true)),
        verification: pic.verification,
        summary: `${pic.label} with ${pic.dots.length} dots, outline does not cross itself`,
        variety: [`picture:${pic.name}`],
      };
    }
    case "crossword": {
      const cw = generateCrossword(seed, audience, book?.crosswordUse);
      if (book) recordCrosswordUse(book.crosswordUse, cw);
      return {
        puzzleSvg: page("Crossword", "Use the clues to fill the grid.", crosswordShapes(cw, false)),
        answerSvg: page("Crossword: Answer", "The finished grid.", crosswordShapes(cw, true)),
        verification: cw.verification,
        summary: `${cw.entries.length} interlocking words, every run in the grid is a clued word`,
        variety: cw.entries.map((e) => e.word).sort(),
      };
    }
    default:
      throw new Error(`Unknown puzzle kind: ${kind as string}`);
  }
}

export function svgSha256(svg: string): string {
  return createHash("sha256").update(svg, "utf8").digest("hex");
}
