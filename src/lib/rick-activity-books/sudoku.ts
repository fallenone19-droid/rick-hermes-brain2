/**
 * Sudoku with a verified unique solution. The solver counts solutions (stopping at 2);
 * clues are only removed while the puzzle still has exactly one.
 */
import { seededRng, shuffled, verification, type SeededRng, type Verification } from "./rng";

export type Grid = number[][];

const BASE: Grid = [
  [5, 3, 4, 6, 7, 8, 9, 1, 2],
  [6, 7, 2, 1, 9, 5, 3, 4, 8],
  [1, 9, 8, 3, 4, 2, 5, 6, 7],
  [8, 5, 9, 7, 6, 1, 4, 2, 3],
  [4, 2, 6, 8, 5, 3, 7, 9, 1],
  [7, 1, 3, 9, 2, 4, 8, 5, 6],
  [9, 6, 1, 5, 3, 7, 2, 8, 4],
  [2, 8, 7, 4, 1, 9, 6, 3, 5],
  [3, 4, 5, 2, 8, 6, 1, 7, 9],
];

/** A random valid solved grid: relabel digits, then shuffle rows/columns within bands and the bands themselves. */
export function randomSolution(rng: SeededRng): Grid {
  const digits = shuffled([1, 2, 3, 4, 5, 6, 7, 8, 9], rng);
  const order = () => shuffled([0, 1, 2], rng);
  const rowOrder = shuffled([0, 1, 2], rng).flatMap((b) => order().map((i) => b * 3 + i));
  const colOrder = shuffled([0, 1, 2], rng).flatMap((b) => order().map((i) => b * 3 + i));
  return rowOrder.map((r) => colOrder.map((c) => digits[BASE[r][c] - 1]));
}

function candidates(g: Grid, r: number, c: number): number[] {
  const used = new Set<number>();
  for (let i = 0; i < 9; i++) {
    used.add(g[r][i]);
    used.add(g[i][c]);
  }
  const br = r - (r % 3);
  const bc = c - (c % 3);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) used.add(g[br + i][bc + j]);
  const out: number[] = [];
  for (let d = 1; d <= 9; d++) if (!used.has(d)) out.push(d);
  return out;
}

/** Number of solutions, capped at `limit`. */
export function countSolutions(grid: Grid, limit = 2): number {
  const g = grid.map((row) => [...row]);
  let count = 0;
  const solve = () => {
    if (count >= limit) return;
    let best: { r: number; c: number; cand: number[] } | null = null;
    for (let r = 0; r < 9 && !(best && best.cand.length === 0); r++)
      for (let c = 0; c < 9; c++) {
        if (g[r][c] !== 0) continue;
        const cand = candidates(g, r, c);
        if (!best || cand.length < best.cand.length) best = { r, c, cand };
        if (cand.length === 0) break;
      }
    if (!best) {
      count++;
      return;
    }
    for (const d of best.cand) {
      g[best.r][best.c] = d;
      solve();
      if (count >= limit) break;
    }
    g[best.r][best.c] = 0;
  };
  solve();
  return count;
}

export function isValidSolved(g: Grid): boolean {
  for (let i = 0; i < 9; i++) {
    const row = new Set(g[i]);
    const col = new Set(g.map((r) => r[i]));
    const box = new Set<number>();
    for (let j = 0; j < 9; j++) box.add(g[Math.floor(i / 3) * 3 + Math.floor(j / 3)][(i % 3) * 3 + (j % 3)]);
    for (const s of [row, col, box]) if (s.size !== 9 || s.has(0)) return false;
  }
  return true;
}

export type SudokuPuzzle = { puzzle: Grid; solution: Grid; clues: number; verification: Verification };

/** `targetClues`: kids ~40 (easy), adults ~30 (harder). Stops at the fewest clues reached while staying unique. */
export function generateSudoku(seed: string, targetClues: number): SudokuPuzzle {
  const rng = seededRng(`${seed}:sudoku`);
  const solution = randomSolution(rng);
  const puzzle = solution.map((r) => [...r]);
  const cells = shuffled(Array.from({ length: 81 }, (_, i) => i), rng);
  let clues = 81;
  for (const idx of cells) {
    if (clues <= targetClues) break;
    const r = Math.floor(idx / 9);
    const c = idx % 9;
    const keep = puzzle[r][c];
    puzzle[r][c] = 0;
    if (countSolutions(puzzle, 2) !== 1) puzzle[r][c] = keep;
    else clues--;
  }
  return { puzzle, solution, clues, verification: verifySudoku(puzzle, solution) };
}

export function verifySudoku(puzzle: Grid, solution: Grid): Verification {
  const givensMatch = puzzle.every((row, r) => row.every((v, c) => v === 0 || v === solution[r][c]));
  const unique = countSolutions(puzzle, 2);
  return verification([
    { id: "sudoku_solution_valid", pass: isValidSolved(solution), detail: "every row, column and box holds 1-9 once" },
    { id: "sudoku_givens_match_solution", pass: givensMatch, detail: "clues agree with the solution" },
    { id: "sudoku_unique_solution", pass: unique === 1, detail: `solutions=${unique}` },
  ]);
}

export function sudokuShapes(grid: Grid, opts: { answerFrom?: Grid }): string[] {
  const cell = 48;
  const ox = 90;
  const oy = 150;
  const out: string[] = [];
  for (let i = 0; i <= 9; i++) {
    const w = i % 3 === 0 ? 3 : 1;
    out.push(`<line x1="${ox}" y1="${oy + i * cell}" x2="${ox + 9 * cell}" y2="${oy + i * cell}" stroke="#111" stroke-width="${w}"/>`);
    out.push(`<line x1="${ox + i * cell}" y1="${oy}" x2="${ox + i * cell}" y2="${oy + 9 * cell}" stroke="#111" stroke-width="${w}"/>`);
  }
  for (let r = 0; r < 9; r++)
    for (let c = 0; c < 9; c++) {
      const v = grid[r][c];
      if (!v) continue;
      const solved = opts.answerFrom ? opts.answerFrom[r][c] === 0 : false;
      out.push(
        `<text x="${ox + c * cell + cell / 2}" y="${oy + r * cell + cell / 2 + 8}" text-anchor="middle" font-family="Helvetica,sans-serif" font-size="26" fill="${solved ? "#c00" : "#111"}">${v}</text>`,
      );
    }
  return out;
}
