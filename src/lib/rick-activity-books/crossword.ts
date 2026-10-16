/**
 * Crossword generator with verification. Words are only placed where they cross an existing word
 * and touch nothing else. `verifyCrossword` re-reads the finished grid: every run of two or more
 * letters, across or down, must be exactly one placed word, and every word must cross another.
 */
import { ADULT_EXTRA, KIDS_EXTRA, MAX_USES_PER_BOOK } from "./crossword-banks";
import { seededRng, shuffled, verification, type SeededRng, type Verification } from "./rng";

export type ClueWord = { word: string; clue: string };

export const KIDS_BANK: ClueWord[] = [
  { word: "CAT", clue: "A pet that says meow" },
  { word: "DOG", clue: "A pet that barks" },
  { word: "SUN", clue: "It shines in the daytime sky" },
  { word: "MOON", clue: "It glows in the night sky" },
  { word: "STAR", clue: "It twinkles at night" },
  { word: "TREE", clue: "It has leaves and branches" },
  { word: "FISH", clue: "It swims in water" },
  { word: "BIRD", clue: "It can fly and sing" },
  { word: "FROG", clue: "A green jumper that says ribbit" },
  { word: "DUCK", clue: "It quacks on the pond" },
  { word: "BEAR", clue: "A big furry animal that loves honey" },
  { word: "LION", clue: "The king of the jungle" },
  { word: "CAKE", clue: "A birthday treat" },
  { word: "MILK", clue: "A white drink from a cow" },
  { word: "APPLE", clue: "A red fruit that grows on trees" },
  { word: "BREAD", clue: "Toast is made from it" },
  { word: "RAIN", clue: "Water falling from clouds" },
  { word: "SNOW", clue: "White and cold in winter" },
  { word: "CLOUD", clue: "A fluffy shape in the sky" },
  { word: "BOOK", clue: "You read it" },
  { word: "DOOR", clue: "You open it to go outside" },
  { word: "LAMP", clue: "It gives light at night" },
  { word: "CHAIR", clue: "You sit on it" },
  { word: "CLOCK", clue: "It tells the time" },
  { word: "SHOE", clue: "It goes on your foot" },
  { word: "HAT", clue: "You wear it on your head" },
  { word: "BALL", clue: "A round toy you can throw" },
  { word: "KITE", clue: "It flies on a string" },
  { word: "BOAT", clue: "It floats on water" },
  { word: "TRAIN", clue: "It runs on tracks" },
  { word: "HORSE", clue: "You can ride it" },
  { word: "SHEEP", clue: "Its wool keeps you warm" },
];

export const ADULT_BANK: ClueWord[] = [
  { word: "GARDEN", clue: "Where flowers and vegetables grow" },
  { word: "HARBOR", clue: "A safe place for ships" },
  { word: "COMPASS", clue: "It points north" },
  { word: "ISLAND", clue: "Land surrounded by water" },
  { word: "TICKET", clue: "You show it to enter a show" },
  { word: "MELODY", clue: "A tune you can hum" },
  { word: "RHYTHM", clue: "A steady beat" },
  { word: "GUITAR", clue: "A six-string instrument" },
  { word: "PIANO", clue: "It has black and white keys" },
  { word: "VIOLIN", clue: "A bowed string instrument" },
  { word: "KETTLE", clue: "It boils water for tea" },
  { word: "WHISK", clue: "It beats eggs" },
  { word: "OVEN", clue: "It bakes bread" },
  { word: "THUNDER", clue: "The sound after lightning" },
  { word: "BREEZE", clue: "A gentle wind" },
  { word: "FOREST", clue: "A large area of trees" },
  { word: "RIVER", clue: "Flowing water that heads to the sea" },
  { word: "MEADOW", clue: "A grassy field" },
  { word: "LANTERN", clue: "A portable light" },
  { word: "WINDOW", clue: "Glass you look through" },
  { word: "BRIDGE", clue: "It crosses a river" },
  { word: "CASTLE", clue: "A fortress with towers" },
  { word: "MOUNTAIN", clue: "A very high hill" },
  { word: "DESERT", clue: "A dry, sandy place" },
  { word: "VALLEY", clue: "Low land between hills" },
  { word: "SUNRISE", clue: "When the day begins" },
  { word: "HARVEST", clue: "Gathering crops" },
  { word: "ORCHARD", clue: "A place where fruit trees grow" },
  { word: "BASKET", clue: "A woven container" },
  { word: "ANCHOR", clue: "It holds a ship in place" },
  { word: "LIBRARY", clue: "Where books are borrowed" },
  { word: "CANYON", clue: "A deep valley with steep sides" },
  { word: "CANDLE", clue: "Wax with a wick" },
  { word: "PLANET", clue: "Earth is one" },
];

export type Entry = { word: string; clue: string; row: number; col: number; across: boolean; number: number };

export type Crossword = {
  rows: number;
  cols: number;
  /** "" for black squares. */
  grid: string[][];
  entries: Entry[];
  verification: Verification;
};

type Placed = { word: string; clue: string; row: number; col: number; across: boolean };

const SIZE = 17;

function fits(grid: string[][], word: string, row: number, col: number, across: boolean): number {
  const dr = across ? 0 : 1;
  const dc = across ? 1 : 0;
  const endR = row + dr * (word.length - 1);
  const endC = col + dc * (word.length - 1);
  if (row < 0 || col < 0 || endR >= SIZE || endC >= SIZE) return -1;
  // The cells just before and after the word must be empty.
  const br = row - dr;
  const bc = col - dc;
  const ar = endR + dr;
  const ac = endC + dc;
  if (br >= 0 && bc >= 0 && grid[br][bc]) return -1;
  if (ar < SIZE && ac < SIZE && grid[ar][ac]) return -1;
  let crossings = 0;
  let prevFilled = false;
  for (let i = 0; i < word.length; i++) {
    const r = row + dr * i;
    const c = col + dc * i;
    const cur = grid[r][c];
    if (cur) {
      if (cur !== word[i]) return -1;
      // Two filled cells in a row would mean lying along an existing word, not crossing it.
      if (prevFilled) return -1;
      prevFilled = true;
      crossings++;
    } else {
      prevFilled = false;
      // A new letter must not touch other letters sideways (that would create an unintended run).
      const sr1 = r + dc;
      const sc1 = c + dr;
      const sr2 = r - dc;
      const sc2 = c - dr;
      if (sr1 < SIZE && sc1 < SIZE && grid[sr1][sc1]) return -1;
      if (sr2 >= 0 && sc2 >= 0 && grid[sr2][sc2]) return -1;
    }
  }
  // Must cross, and must not lie wholly on top of an existing word.
  return crossings >= 1 && crossings < word.length ? crossings : -1;
}

function build(bank: ClueWord[], target: number, rng: SeededRng): Placed[] | null {
  const grid: string[][] = Array.from({ length: SIZE }, () => Array<string>(SIZE).fill(""));
  const pool = shuffled(bank, rng);
  const placed: Placed[] = [];
  const first = pool.shift()!;
  const startRow = Math.floor(SIZE / 2);
  const startCol = Math.floor((SIZE - first.word.length) / 2);
  for (let i = 0; i < first.word.length; i++) grid[startRow][startCol + i] = first.word[i];
  placed.push({ ...first, row: startRow, col: startCol, across: true });
  let guard = 0;
  while (placed.length < target && pool.length && guard++ < 400) {
    let best: { cw: ClueWord; row: number; col: number; across: boolean; score: number } | null = null;
    for (const cw of pool) {
      for (const p of placed) {
        for (let i = 0; i < cw.word.length; i++) {
          for (let j = 0; j < p.word.length; j++) {
            if (cw.word[i] !== p.word[j]) continue;
            const across = !p.across;
            const row = p.across ? p.row - i : p.row + j;
            const col = p.across ? p.col + j : p.col - i;
            const score = fits(grid, cw.word, row, col, across);
            if (score < 0) continue;
            const jitter = rng();
            if (!best || score + jitter > best.score) best = { cw, row, col, across, score: score + jitter };
          }
        }
      }
    }
    if (!best) break;
    for (let i = 0; i < best.cw.word.length; i++) {
      const r = best.row + (best.across ? 0 : i);
      const c = best.col + (best.across ? i : 0);
      grid[r][c] = best.cw.word[i];
    }
    placed.push({ ...best.cw, row: best.row, col: best.col, across: best.across });
    pool.splice(pool.indexOf(best.cw), 1);
  }
  return placed.length >= Math.min(target, 7) ? placed : null;
}

export function verifyCrossword(grid: string[][], entries: Entry[]): Verification {
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;
  const key = (e: { row: number; col: number; across: boolean }) => `${e.row},${e.col},${e.across ? "a" : "d"}`;
  const expected = new Map(entries.map((e) => [key(e), e.word]));
  const runs: { row: number; col: number; across: boolean; text: string }[] = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      if (!grid[r][c]) continue;
      if ((c === 0 || !grid[r][c - 1]) && c + 1 < cols && grid[r][c + 1]) {
        let t = "";
        for (let k = c; k < cols && grid[r][k]; k++) t += grid[r][k];
        runs.push({ row: r, col: c, across: true, text: t });
      }
      if ((r === 0 || !grid[r - 1][c]) && r + 1 < rows && grid[r + 1][c]) {
        let t = "";
        for (let k = r; k < rows && grid[k][c]; k++) t += grid[k][c];
        runs.push({ row: r, col: c, across: false, text: t });
      }
    }
  const stray = runs.filter((run) => expected.get(key(run)) !== run.text);
  const missing = entries.filter((e) => !runs.some((run) => key(run) === key(e) && run.text === e.word));
  const crosses = entries.every((e) => {
    for (let i = 0; i < e.word.length; i++) {
      const r = e.row + (e.across ? 0 : i);
      const c = e.col + (e.across ? i : 0);
      const other = e.across ? (r > 0 && grid[r - 1][c]) || (r + 1 < rows && grid[r + 1][c]) : (c > 0 && grid[r][c - 1]) || (c + 1 < cols && grid[r][c + 1]);
      if (other) return true;
    }
    return false;
  });
  return verification([
    { id: "crossword_every_run_is_a_word", pass: stray.length === 0, detail: stray.length ? `unintended runs: ${stray.map((s) => s.text).join(", ")}` : `${runs.length} runs, all are placed words` },
    { id: "crossword_all_words_present", pass: missing.length === 0, detail: missing.length ? `missing: ${missing.map((m) => m.word).join(", ")}` : `${entries.length} words present` },
    { id: "crossword_words_interlock", pass: crosses && entries.length >= 7, detail: `words=${entries.length}, each crosses another=${crosses}` },
    { id: "crossword_clues_present", pass: entries.every((e) => e.clue.trim().length > 0), detail: "every word has a clue" },
  ]);
}

/** All kids words (the original bank plus the extra clue words). */
export const KIDS_ALL: ClueWord[] = [...KIDS_BANK, ...KIDS_EXTRA];
export const ADULT_ALL: ClueWord[] = [...ADULT_BANK, ...ADULT_EXTRA];

/** The words a crossword for this audience may use. */
export function crosswordBank(audience: "kids" | "family" | "adults"): ClueWord[] {
  return audience === "kids" ? KIDS_ALL : audience === "adults" ? ADULT_ALL : [...KIDS_ALL.filter((w) => w.word.length >= 4), ...ADULT_ALL.filter((w) => w.word.length <= 6)];
}

/**
 * `used` counts, for the whole book so far, in how many crosswords each answer already appeared. A word that reached
 * MAX_USES_PER_BOOK is left out, so a book of many crosswords is not the same few words again and again (audit 695). The caller
 * records the new answers with `recordCrosswordUse`.
 */
export function generateCrossword(seed: string, audience: "kids" | "family" | "adults", used?: ReadonlyMap<string, number>): Crossword {
  const bank = crosswordBank(audience).filter((w) => (used?.get(w.word) ?? 0) < MAX_USES_PER_BOOK);
  const target = audience === "kids" ? 8 : 10;
  for (let salt = 0; salt < 60; salt++) {
    const placed = build(bank, target, seededRng(`${seed}:cw:${salt}`));
    if (!placed) continue;
    // Trim to the bounding box.
    const minR = Math.min(...placed.map((p) => p.row));
    const minC = Math.min(...placed.map((p) => p.col));
    const maxR = Math.max(...placed.map((p) => p.row + (p.across ? 0 : p.word.length - 1)));
    const maxC = Math.max(...placed.map((p) => p.col + (p.across ? p.word.length - 1 : 0)));
    const rows = maxR - minR + 1;
    const cols = maxC - minC + 1;
    const grid = Array.from({ length: rows }, () => Array<string>(cols).fill(""));
    const trimmed = placed.map((p) => ({ ...p, row: p.row - minR, col: p.col - minC }));
    for (const p of trimmed)
      for (let i = 0; i < p.word.length; i++) grid[p.row + (p.across ? 0 : i)][p.col + (p.across ? i : 0)] = p.word[i];
    // Number cells in reading order.
    const starts = new Map<string, number>();
    let n = 0;
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        if (trimmed.some((p) => p.row === r && p.col === c)) starts.set(`${r},${c}`, ++n);
      }
    const entries: Entry[] = trimmed.map((p) => ({ ...p, number: starts.get(`${p.row},${p.col}`)! }));
    return { rows, cols, grid, entries, verification: verifyCrossword(grid, entries) };
  }
  throw new Error("Could not build a crossword with enough interlocking words");
}

export function crosswordShapes(cw: Crossword, answer: boolean): string[] {
  const cell = Math.min(34, Math.floor(470 / Math.max(cw.rows, cw.cols)));
  const ox = (612 - cw.cols * cell) / 2;
  const oy = 128;
  const out: string[] = [];
  const numbers = new Map(cw.entries.map((e) => [`${e.row},${e.col}`, e.number]));
  for (let r = 0; r < cw.rows; r++)
    for (let c = 0; c < cw.cols; c++) {
      const x = ox + c * cell;
      const y = oy + r * cell;
      if (!cw.grid[r][c]) continue;
      out.push(`<rect x="${x}" y="${y}" width="${cell}" height="${cell}" fill="#fff" stroke="#111" stroke-width="1.2"/>`);
      const num = numbers.get(`${r},${c}`);
      if (num) out.push(`<text x="${x + 3}" y="${y + 10}" font-family="Helvetica,sans-serif" font-size="9" fill="#111">${num}</text>`);
      if (answer) out.push(`<text x="${x + cell / 2}" y="${y + cell / 2 + 8}" text-anchor="middle" font-family="Helvetica,sans-serif" font-size="${Math.round(cell * 0.55)}" fill="#c00">${cw.grid[r][c]}</text>`);
    }
  const clueY = oy + cw.rows * cell + 34;
  const across = cw.entries.filter((e) => e.across).sort((a, b) => a.number - b.number);
  const down = cw.entries.filter((e) => !e.across).sort((a, b) => a.number - b.number);
  const column = (title: string, list: Entry[], x: number) => {
    out.push(`<text x="${x}" y="${clueY}" font-family="Helvetica,sans-serif" font-size="14" fill="#111">${title}</text>`);
    list.forEach((e, i) => {
      const text = answer ? `${e.number}. ${e.word}` : `${e.number}. ${e.clue}`;
      out.push(`<text x="${x}" y="${clueY + 20 + i * 17}" font-family="Helvetica,sans-serif" font-size="11" fill="#222">${text.replace(/&/g, "&amp;")}</text>`);
    });
  };
  column("Across", across, 60);
  column("Down", down, 330);
  return out;
}

/** Count the answers of a finished crossword into the book's running tally. */
export function recordCrosswordUse(used: Map<string, number>, cw: Crossword): void {
  for (const e of cw.entries) used.set(e.word, (used.get(e.word) ?? 0) + 1);
}
