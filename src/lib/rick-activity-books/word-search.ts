/**
 * Word search with verification. Placement tracks empty cells explicitly (null), and
 * `verifyWordSearch` re-finds every listed word in the finished grid with a separate scan.
 */
import { seededRng, shuffled, verification, type SeededRng, type Verification } from "./rng";

export type Dir = [number, number];
const ALL_DIRS: Dir[] = [[0, 1], [1, 0], [1, 1], [-1, 1], [0, -1], [-1, 0], [-1, -1], [1, -1]];
const EASY_DIRS: Dir[] = [[0, 1], [1, 0]];
const MEDIUM_DIRS: Dir[] = [[0, 1], [1, 0], [1, 1]];

export const WORD_THEMES: Record<"kids" | "family" | "adults", { name: string; words: string[] }[]> = {
  kids: [
    { name: "Animals", words: ["CAT", "DOG", "FISH", "BIRD", "FROG", "DUCK", "BEAR", "LION"] },
    { name: "Colors", words: ["RED", "BLUE", "GREEN", "PINK", "GOLD", "GRAY", "BLACK", "WHITE"] },
    { name: "Food", words: ["CAKE", "MILK", "PIZZA", "APPLE", "BREAD", "PEAR", "PLUM", "RICE"] },
    { name: "Nature", words: ["TREE", "LEAF", "RAIN", "SNOW", "CLOUD", "STAR", "MOON", "SUN"] },
    { name: "At Home", words: ["BED", "DOOR", "LAMP", "CHAIR", "TABLE", "BOOK", "CLOCK", "SOFA"] },
  ],
  family: [
    { name: "Garden", words: ["GARDEN", "FLOWER", "TULIP", "DAISY", "SPROUT", "MEADOW", "HARVEST", "POLLEN", "BLOSSOM"] },
    { name: "Weather", words: ["THUNDER", "SUNSHINE", "BREEZE", "DRIZZLE", "FROST", "RAINBOW", "STORM", "CLOUDY", "HUMID"] },
    { name: "Travel", words: ["JOURNEY", "COMPASS", "ISLAND", "HARBOR", "TICKET", "PASSPORT", "VOYAGE", "CAMPING", "MAP"] },
    { name: "Music", words: ["MELODY", "RHYTHM", "GUITAR", "PIANO", "VIOLIN", "CHORUS", "TEMPO", "HARMONY", "DRUMS"] },
  ],
  adults: [
    { name: "Kitchen", words: ["KETTLE", "SPATULA", "WHISK", "SKILLET", "COLANDER", "OVEN", "TOASTER", "BLENDER", "LADLE", "GRATER"] },
    { name: "Outdoors", words: ["FOREST", "MOUNTAIN", "RIVER", "VALLEY", "DESERT", "CANYON", "SUNRISE", "ORCHARD", "LANTERN", "MEADOW"] },
    { name: "Reading", words: ["LIBRARY", "CHAPTER", "AUTHOR", "NOVEL", "STORY", "POETRY", "BOOKMARK", "PUBLISHER", "VERSE", "SHELF"] },
    { name: "Calm", words: ["BREATHE", "QUIET", "STILLNESS", "GENTLE", "PEACE", "BALANCE", "REST", "SERENE", "RELAX", "MINDFUL"] },
  ],
};

export type Placement = { word: string; row: number; col: number; dir: Dir };

export type WordSearch = {
  size: number;
  theme: string;
  grid: string[][];
  placements: Placement[];
  words: string[];
  verification: Verification;
};

function tryBuild(size: number, words: string[], dirs: Dir[], rng: SeededRng): { grid: (string | null)[][]; placements: Placement[] } | null {
  const grid: (string | null)[][] = Array.from({ length: size }, () => Array<string | null>(size).fill(null));
  const placements: Placement[] = [];
  const ordered = [...words].sort((a, b) => b.length - a.length);
  for (const word of ordered) {
    let done = false;
    for (let attempt = 0; attempt < 300 && !done; attempt++) {
      const dir = dirs[Math.floor(rng() * dirs.length)];
      const row = Math.floor(rng() * size);
      const col = Math.floor(rng() * size);
      const endR = row + dir[0] * (word.length - 1);
      const endC = col + dir[1] * (word.length - 1);
      if (endR < 0 || endR >= size || endC < 0 || endC >= size) continue;
      let fits = true;
      for (let i = 0; i < word.length && fits; i++) {
        const cur = grid[row + dir[0] * i][col + dir[1] * i];
        if (cur !== null && cur !== word[i]) fits = false;
      }
      if (!fits) continue;
      for (let i = 0; i < word.length; i++) grid[row + dir[0] * i][col + dir[1] * i] = word[i];
      placements.push({ word, row, col, dir });
      done = true;
    }
    if (!done) return null;
  }
  return { grid, placements };
}

/** Independent scan: every start cell, every direction. Returns all occurrences. */
export function findWord(grid: string[][], word: string): Placement[] {
  const size = grid.length;
  const found: Placement[] = [];
  for (let r = 0; r < size; r++)
    for (let c = 0; c < size; c++)
      for (const dir of ALL_DIRS) {
        let ok = true;
        for (let i = 0; i < word.length && ok; i++) {
          const rr = r + dir[0] * i;
          const cc = c + dir[1] * i;
          if (rr < 0 || rr >= size || cc < 0 || cc >= size || grid[rr][cc] !== word[i]) ok = false;
        }
        if (ok) found.push({ word, row: r, col: c, dir });
      }
  return found;
}

export function verifyWordSearch(grid: string[][], words: string[], placements: Placement[]): Verification {
  const missing = words.filter((w) => findWord(grid, w).length === 0);
  const unrecorded = placements.filter((p) => !findWord(grid, p.word).some((f) => f.row === p.row && f.col === p.col && f.dir[0] === p.dir[0] && f.dir[1] === p.dir[1]));
  return verification([
    { id: "wordsearch_all_words_found", pass: missing.length === 0, detail: missing.length ? `not in grid: ${missing.join(", ")}` : `all ${words.length} listed words found by a separate scan` },
    { id: "wordsearch_answer_positions_correct", pass: unrecorded.length === 0 && placements.length === words.length, detail: `placements=${placements.length} words=${words.length}` },
  ]);
}

export function generateWordSearch(seed: string, audience: "kids" | "family" | "adults", variant = 0): WordSearch {
  const themes = WORD_THEMES[audience];
  const theme = themes[variant % themes.length];
  const size = audience === "kids" ? 11 : audience === "family" ? 13 : 15;
  const dirs = audience === "kids" ? EASY_DIRS : audience === "family" ? MEDIUM_DIRS : ALL_DIRS;
  for (let salt = 0; salt < 40; salt++) {
    const rng = seededRng(`${seed}:ws:${salt}`);
    const built = tryBuild(size, theme.words, dirs, rng);
    if (!built) continue;
    const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    const grid = built.grid.map((row) => row.map((v) => v ?? letters[Math.floor(rng() * 26)]));
    const words = [...theme.words].sort();
    return { size, theme: theme.name, grid, placements: built.placements, words, verification: verifyWordSearch(grid, words, built.placements) };
  }
  throw new Error(`Could not place all words for word search "${theme.name}"`);
}

export function wordSearchShapes(ws: WordSearch, answer: boolean): string[] {
  const cell = ws.size <= 11 ? 36 : ws.size <= 13 ? 33 : 30;
  const ox = (612 - ws.size * cell) / 2;
  const oy = 128;
  const out: string[] = [];
  if (answer) {
    for (const p of ws.placements) {
      const x1 = ox + p.col * cell + cell / 2;
      const y1 = oy + p.row * cell + cell / 2;
      const x2 = ox + (p.col + p.dir[1] * (p.word.length - 1)) * cell + cell / 2;
      const y2 = oy + (p.row + p.dir[0] * (p.word.length - 1)) * cell + cell / 2;
      out.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#f3b4b4" stroke-width="${cell * 0.7}"/>`);
    }
  }
  const fs = Math.round(cell * 0.6);
  for (let r = 0; r < ws.size; r++)
    for (let c = 0; c < ws.size; c++) {
      out.push(`<text x="${ox + c * cell + cell / 2}" y="${oy + r * cell + cell / 2 + fs * 0.35}" text-anchor="middle" font-family="Helvetica,sans-serif" font-size="${fs}" fill="#111">${ws.grid[r][c]}</text>`);
    }
  // Word list, three columns under the grid.
  const listY = oy + ws.size * cell + 40;
  out.push(`<text x="72" y="${listY - 12}" font-family="Helvetica,sans-serif" font-size="13" fill="#444">Find these words (${ws.theme}):</text>`);
  ws.words.forEach((w, i) => {
    out.push(`<text x="${72 + (i % 3) * 170}" y="${listY + 12 + Math.floor(i / 3) * 22}" font-family="Helvetica,sans-serif" font-size="14" fill="#111">${w}</text>`);
  });
  return out;
}
