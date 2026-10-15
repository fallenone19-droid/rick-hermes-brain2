/**
 * Procedural puzzle generators (deterministic from seed).
 */
import { createHash } from "node:crypto";
import type { PuzzleKind } from "./contracts";

export type SeededRng = () => number;

export function seededRng(seed: string): SeededRng {
  let state = createHash("sha256").update(seed).digest();
  let idx = 0;
  return () => {
    if (idx >= state.length) {
      state = createHash("sha256").update(state).digest();
      idx = 0;
    }
    // Keep in [0, 1) so Math.floor(rng() * n) never returns n.
    return (state[idx++]! & 0xff) / 256;
  };
}

function escapeXml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

const SVG_HEAD = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 612 792" width="612" height="792">`;
const SVG_FOOT = `</svg>`;

function frame(title: string, body: string): string {
  return `${SVG_HEAD}
<rect x="36" y="36" width="540" height="720" fill="none" stroke="#111" stroke-width="2"/>
<text x="306" y="64" text-anchor="middle" font-family="Helvetica,sans-serif" font-size="14" fill="#333">${escapeXml(title)}</text>
${body}
${SVG_FOOT}`;
}

export function generateMazeSvg(seed: string, answer: boolean): string {
  const rng = seededRng(seed);
  const w = 15;
  const h = 15;
  const cell = 28;
  const ox = 80;
  const oy = 100;
  const walls: boolean[][] = Array.from({ length: h }, () =>
    Array.from({ length: w }, () => true),
  );
  const visited: boolean[][] = Array.from({ length: h }, () =>
    Array.from({ length: w }, () => false),
  );
  const stack: [number, number][] = [[0, 0]];
  visited[0][0] = true;
  walls[0][0] = false;
  const dirs = [
    [0, 1],
    [1, 0],
    [0, -1],
    [-1, 0],
  ];
  while (stack.length) {
    const [cx, cy] = stack[stack.length - 1]!;
    const neighbors: [number, number][] = [];
    for (const [dx, dy] of dirs) {
      const nx = cx + dx * 2;
      const ny = cy + dy * 2;
      if (nx >= 0 && nx < w && ny >= 0 && ny < h && !visited[ny][nx]) {
        neighbors.push([nx, ny]);
      }
    }
    if (!neighbors.length) {
      stack.pop();
      continue;
    }
    const pick = neighbors[Math.floor(rng() * neighbors.length)]!;
    const [nx, ny] = pick;
    walls[(cy + ny) / 2][(cx + nx) / 2] = false;
    walls[ny][nx] = false;
    visited[ny][nx] = true;
    stack.push([nx, ny]);
  }
  const shapes: string[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!walls[y][x]) continue;
      shapes.push(
        `<rect x="${ox + x * cell}" y="${oy + y * cell}" width="${cell}" height="${cell}" fill="#111"/>`,
      );
    }
  }
  if (answer) {
    shapes.push(
      `<circle cx="${ox + (w - 1) * cell + cell / 2}" cy="${oy + (h - 1) * cell + cell / 2}" r="8" fill="none" stroke="#c00" stroke-width="2"/>`,
    );
    shapes.push(
      `<text x="${ox}" y="${oy + h * cell + 24}" font-family="Helvetica,sans-serif" font-size="11" fill="#c00">Answer: exit marked</text>`,
    );
  }
  return frame(answer ? "Maze — Answer Key" : "Maze", shapes.join("\n"));
}

const WORD_LISTS: Record<string, string[]> = {
  kids: ["CAT", "DOG", "SUN", "FUN", "PLAY"],
  adults: ["LOGIC", "BRAIN", "FOCUS", "CALM", "GRID"],
  family: ["TEAM", "GAME", "HOME", "LOVE", "WIN"],
};

export function generateWordSearchSvg(
  seed: string,
  audience: string,
  answer: boolean,
): string {
  const rng = seededRng(seed);
  const size = 12;
  const words = WORD_LISTS[audience] || WORD_LISTS.family;
  const grid: string[][] = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => "A"),
  );
  const placed: string[] = [];
  for (const word of words) {
    let ok = false;
    for (let attempt = 0; attempt < 40 && !ok; attempt++) {
      const horiz = rng() > 0.5;
      const r = Math.floor(rng() * size);
      const c = Math.floor(rng() * (horiz ? size - word.length : size));
      const rr = horiz ? r : Math.floor(rng() * (size - word.length));
      const cc = horiz ? c : r;
      let fits = true;
      for (let i = 0; i < word.length; i++) {
        const y = horiz ? rr : rr + i;
        const x = horiz ? cc + i : cc;
        const cur = grid[y][x];
        if (cur !== "A" && cur !== word[i]) fits = false;
      }
      if (!fits) continue;
      for (let i = 0; i < word.length; i++) {
        const y = horiz ? rr : rr + i;
        const x = horiz ? cc + i : cc;
        grid[y][x] = word[i];
      }
      placed.push(word);
      ok = true;
    }
  }
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (grid[y][x] === "A") {
        grid[y][x] = letters[Math.floor(rng() * letters.length)]!;
      }
    }
  }
  const cell = 32;
  const ox = 120;
  const oy = 120;
  const shapes: string[] = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      shapes.push(
        `<text x="${ox + x * cell}" y="${oy + y * cell}" font-family="monospace" font-size="18" fill="#111">${grid[y][x]}</text>`,
      );
    }
  }
  const wordLine = placed.join(" · ");
  shapes.push(
    `<text x="72" y="520" font-family="Helvetica,sans-serif" font-size="12" fill="#333">Find: ${escapeXml(wordLine)}</text>`,
  );
  if (answer) {
    shapes.push(
      `<text x="72" y="544" font-family="Helvetica,sans-serif" font-size="11" fill="#c00">Answers: ${escapeXml(wordLine)}</text>`,
    );
  }
  return frame(answer ? "Word Search — Answer Key" : "Word Search", shapes.join("\n"));
}

const SUDOKU_TEMPLATE: number[][] = [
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

function permuteSudokuSolution(seed: string): number[][] {
  const rng = seededRng(seed);
  const map = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  for (let i = map.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(rng() * (i + 1)));
    [map[i], map[j]] = [map[j]!, map[i]!];
  }
  return SUDOKU_TEMPLATE.map((row) => row.map((v) => map[v - 1]!));
}

export function generateSudokuSvg(seed: string, answer: boolean): string {
  const rng = seededRng(`${seed}:holes`);
  const solution = permuteSudokuSolution(seed);
  const puzzle = solution.map((row) => [...row]);
  let removed = 0;
  const target = 42;
  while (removed < target) {
    const r = Math.floor(rng() * 9);
    const c = Math.floor(rng() * 9);
    if (puzzle[r][c] === 0) continue;
    puzzle[r][c] = 0;
    removed++;
  }
  const grid = answer ? solution : puzzle;
  const cell = 48;
  const ox = 126;
  const oy = 140;
  const shapes: string[] = [];
  for (let i = 0; i <= 9; i++) {
    const w = i % 3 === 0 ? 2.5 : 1;
    shapes.push(
      `<line x1="${ox}" y1="${oy + i * cell}" x2="${ox + 9 * cell}" y2="${oy + i * cell}" stroke="#111" stroke-width="${w}"/>`,
    );
    shapes.push(
      `<line x1="${ox + i * cell}" y1="${oy}" x2="${ox + i * cell}" y2="${oy + 9 * cell}" stroke="#111" stroke-width="${w}"/>`,
    );
  }
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const v = grid[r][c];
      if (!v) continue;
      shapes.push(
        `<text x="${ox + c * cell + cell / 2}" y="${oy + r * cell + cell / 2 + 6}" text-anchor="middle" font-family="monospace" font-size="20" fill="${answer ? "#c00" : "#111"}">${v}</text>`,
      );
    }
  }
  return frame(answer ? "Sudoku — Answer Key" : "Sudoku", shapes.join("\n"));
}

export function generateDotToDotSvg(seed: string, answer: boolean): string {
  const rng = seededRng(seed);
  const n = 20;
  const cx = 306;
  const cy = 400;
  const radius = 160;
  const points: { x: number; y: number }[] = [];
  for (let i = 0; i < n; i++) {
    const angle = (i / n) * Math.PI * 2 - Math.PI / 2;
    const wobble = (rng() - 0.5) * 30;
    points.push({
      x: cx + Math.cos(angle) * (radius + wobble),
      y: cy + Math.sin(angle) * (radius + wobble * 0.6),
    });
  }
  const shapes: string[] = [];
  if (answer) {
    const d = points.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
    shapes.push(`<path d="${d} Z" fill="none" stroke="#c00" stroke-width="2"/>`);
  }
  points.forEach((p, i) => {
    shapes.push(`<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4" fill="#111"/>`);
    if (!answer) {
      shapes.push(
        `<text x="${(p.x + 8).toFixed(1)}" y="${(p.y - 8).toFixed(1)}" font-family="Helvetica,sans-serif" font-size="10" fill="#333">${i + 1}</text>`,
      );
    }
  });
  return frame(answer ? "Dot-to-Dot — Answer Key" : "Dot-to-Dot", shapes.join("\n"));
}

export function generateCrosswordSvg(seed: string, answer: boolean): string {
  const rng = seededRng(seed);
  const words = ["STAR", "TREE", "MOON"];
  const size = 7;
  const grid: string[][] = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => ""),
  );
  const place = (word: string, row: number, col: number, across: boolean) => {
    for (let i = 0; i < word.length; i++) {
      const r = across ? row : row + i;
      const c = across ? col + i : col;
      grid[r][c] = word[i];
    }
  };
  place(words[0], 1, 1, true);
  place(words[1], 1, 1, false);
  place(words[2], 3, 2, true);
  const cell = 48;
  const ox = 150;
  const oy = 160;
  const shapes: string[] = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const fill = grid[y][x] ? "#fff" : "#ddd";
      shapes.push(
        `<rect x="${ox + x * cell}" y="${oy + y * cell}" width="${cell}" height="${cell}" fill="${fill}" stroke="#111" stroke-width="1"/>`,
      );
      if (grid[y][x]) {
        shapes.push(
          `<text x="${ox + x * cell + cell / 2}" y="${oy + y * cell + cell / 2 + 6}" text-anchor="middle" font-family="monospace" font-size="18" fill="${answer ? "#c00" : "#111"}">${grid[y][x]}</text>`,
        );
      }
    }
  }
  shapes.push(
    `<text x="72" y="520" font-family="Helvetica,sans-serif" font-size="11" fill="#333">Across: STAR, MOON · Down: TREE</text>`,
  );
  if (answer) {
    shapes.push(
      `<text x="72" y="540" font-family="Helvetica,sans-serif" font-size="11" fill="#c00">Filled grid shown</text>`,
    );
  }
  void rng;
  return frame(answer ? "Crossword — Answer Key" : "Crossword", shapes.join("\n"));
}

export function puzzleSvgForKind(
  kind: PuzzleKind,
  seed: string,
  audience: string,
  answer: boolean,
): string {
  switch (kind) {
    case "maze":
      return generateMazeSvg(seed, answer);
    case "word_search":
      return generateWordSearchSvg(seed, audience, answer);
    case "sudoku":
      return generateSudokuSvg(seed, answer);
    case "dot_to_dot":
      return generateDotToDotSvg(seed, answer);
    case "crossword":
      return generateCrosswordSvg(seed, answer);
    default:
      throw new Error(`Unknown puzzle kind: ${kind}`);
  }
}

export function svgSha256(svg: string): string {
  return createHash("sha256").update(svg, "utf8").digest("hex");
}
