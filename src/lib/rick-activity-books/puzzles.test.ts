import assert from "node:assert/strict";
import { test } from "node:test";
import { generateCrossword, verifyCrossword, type Entry } from "./crossword";
import { DOT_SHAPES, generateDotToDot, verifyDotToDot } from "./dot-to-dot";
import { countRoutes, generateMaze, solveMaze, verifyMaze } from "./maze";
import { buildPuzzle } from "./puzzles";
import { countSolutions, generateSudoku, verifySudoku } from "./sudoku";
import { findWord, generateWordSearch, verifyWordSearch } from "./word-search";

test("every generated maze is solvable with exactly one route", () => {
  for (const [cols, rows] of [[10, 13], [14, 18], [18, 23]]) {
    for (let i = 0; i < 8; i++) {
      const m = generateMaze(`maze:${i}`, cols, rows);
      const v = verifyMaze(m);
      assert.equal(v.ok, true, JSON.stringify(v.checks));
      assert.ok(solveMaze(m));
    }
  }
});

test("maze verification fails when a wall is removed (a second route appears) or the exit is sealed", () => {
  const m = generateMaze("m", 10, 13);
  // Knock out a wall that is still standing: this creates a loop, so there is more than one route.
  let broke = false;
  for (let r = 0; r < m.rows && !broke; r++)
    for (let c = 0; c < m.cols - 1 && !broke; c++)
      if (m.right[r][c]) {
        m.right[r][c] = false;
        broke = true;
      }
  assert.ok(broke);
  assert.equal(verifyMaze(m).ok, false);
  const sealed = generateMaze("m2", 10, 13);
  sealed.right[sealed.rows - 1][sealed.cols - 2] = true;
  sealed.down[sealed.rows - 2][sealed.cols - 1] = true;
  assert.equal(solveMaze(sealed), null);
  assert.equal(verifyMaze(sealed).checks.find((c) => c.id === "maze_solvable")?.pass, false);
  assert.equal(countRoutes(sealed), 0);
});

test("sudoku puzzles have exactly one solution at every difficulty", () => {
  for (const clues of [40, 34, 28]) {
    for (let i = 0; i < 3; i++) {
      const s = generateSudoku(`sd:${i}:${clues}`, clues);
      assert.equal(s.verification.ok, true, JSON.stringify(s.verification.checks));
      assert.equal(countSolutions(s.puzzle, 2), 1);
      assert.ok(s.clues <= clues + 2);
    }
  }
});

test("sudoku verification catches a puzzle with two solutions and wrong givens", () => {
  const s = generateSudoku("sd", 34);
  const loose = s.puzzle.map((r) => [...r]);
  // Blank out a whole band of clues: far too few to be unique.
  for (let r = 0; r < 3; r++) for (let c = 0; c < 9; c++) loose[r][c] = 0;
  assert.ok(countSolutions(loose, 2) >= 2);
  assert.equal(verifySudoku(loose, s.solution).ok, false);
  const wrong = s.puzzle.map((r) => [...r]);
  const cell = wrong.flat().findIndex((v) => v !== 0);
  wrong[Math.floor(cell / 9)][cell % 9] = (wrong[Math.floor(cell / 9)][cell % 9] % 9) + 1;
  assert.equal(verifySudoku(wrong, s.solution).checks.find((c) => c.id === "sudoku_givens_match_solution")?.pass, false);
});

test("crosswords interlock and every run of letters is a clued word", () => {
  for (const aud of ["kids", "family", "adults"] as const) {
    for (let i = 0; i < 10; i++) {
      const cw = generateCrossword(`cw:${i}`, aud);
      assert.equal(cw.verification.ok, true, JSON.stringify(cw.verification.checks.filter((c) => !c.pass)));
      assert.ok(cw.entries.length >= 7);
    }
  }
});

test("crossword verification catches an unintended run and a missing word", () => {
  const cw = generateCrossword("cw", "adults");
  const grid = cw.grid.map((r) => [...r]);
  // Put a stray letter next to an existing one so an unintended two-letter run appears.
  outer: for (let r = 0; r < cw.rows; r++)
    for (let c = 0; c < cw.cols - 1; c++)
      if (grid[r][c] && !grid[r][c + 1] && !(r > 0 && grid[r - 1][c + 1]) && !(r + 1 < cw.rows && grid[r + 1][c + 1])) {
        grid[r][c + 1] = "Q";
        break outer;
      }
  assert.equal(verifyCrossword(grid, cw.entries).ok, false);
  const missing: Entry[] = [...cw.entries, { word: "ZEBRA", clue: "x", row: 0, col: 0, across: true, number: 99 }];
  assert.equal(verifyCrossword(cw.grid, missing).checks.find((c) => c.id === "crossword_all_words_present")?.pass, false);
});

test("every word-search word is found in the grid by a separate scan", () => {
  for (const aud of ["kids", "family", "adults"] as const) {
    for (let i = 0; i < 12; i++) {
      const ws = generateWordSearch(`ws:${i}`, aud, i);
      assert.equal(ws.verification.ok, true, JSON.stringify(ws.verification.checks));
      for (const w of ws.words) assert.ok(findWord(ws.grid, w).length >= 1, w);
    }
  }
});

test("word-search verification catches a word that is not in the grid", () => {
  const ws = generateWordSearch("ws", "kids", 0);
  const grid = ws.grid.map((r) => [...r]);
  const p = ws.placements[0];
  // Overwrite one letter of a placed word: the word is no longer there.
  grid[p.row][p.col] = grid[p.row][p.col] === "Z" ? "Y" : "Z";
  assert.equal(verifyWordSearch(grid, ws.words, ws.placements).ok, false);
  assert.equal(verifyWordSearch(grid, [...ws.words, "QQQQQQ"], ws.placements).ok, false);
});

test("dot-to-dot pictures are real shapes with a clean outline", () => {
  assert.ok(DOT_SHAPES.length >= 6);
  for (let i = 0; i < DOT_SHAPES.length; i++) {
    const pic = generateDotToDot(i);
    assert.equal(pic.verification.ok, true, `${pic.name}: ${JSON.stringify(pic.verification.checks.filter((c) => !c.pass))}`);
    assert.ok(pic.dots.length >= 20);
  }
  const names = new Set(DOT_SHAPES.map((s) => s.name));
  assert.equal(names.has("circle"), false);
});

test("dot-to-dot verification catches a self-crossing outline and crowded dots", () => {
  const bowtie: [number, number][] = [[100, 200], [500, 600], [500, 200], [100, 600]];
  assert.equal(verifyDotToDot(bowtie).checks.find((c) => c.id === "dots_outline_does_not_cross")?.pass, false);
  const pic = generateDotToDot(0);
  const crowded = pic.dots.map(([x, y], i) => [x + (i % 2 ? 1 : 0), y] as [number, number]);
  crowded.push([crowded[0][0] + 2, crowded[0][1]]);
  assert.equal(verifyDotToDot(crowded).checks.find((c) => c.id === "dots_not_crowded")?.pass, false);
});

test("buildPuzzle gives a verified puzzle and an answer page for every kind", () => {
  for (const kind of ["maze", "sudoku", "word_search", "dot_to_dot", "crossword"] as const) {
    const b = buildPuzzle(kind, `seed:${kind}`, "family", 1);
    assert.equal(b.verification.ok, true, kind);
    assert.notEqual(b.puzzleSvg, b.answerSvg);
  }
});
