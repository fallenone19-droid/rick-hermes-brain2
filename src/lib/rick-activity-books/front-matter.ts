/**
 * Title page, how-to-use page, page footers and the front cover, all as SVG in the
 * subset the shared PDF renderer understands. Procedural only: no AI art, no stock.
 */
import { wrapLines } from "../rick-pdf-render/svg-to-pdf";
import type { PuzzleKind } from "./contracts";
import { seededRng } from "./puzzles";

export { wrapLines };

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function wrap(svgBody: string[]): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 612 792" width="612" height="792">
${svgBody.join("\n")}
</svg>`;
}

const KIND_NAME: Record<PuzzleKind, string> = {
  maze: "Mazes",
  word_search: "Word searches",
  sudoku: "Sudoku",
  dot_to_dot: "Dot-to-dot",
  crossword: "Crosswords",
};

const KIND_HOWTO: Record<PuzzleKind, string> = {
  maze: "Find a path from the start to the finish without crossing a wall.",
  word_search: "Find every word in the list. Words run across, down or diagonally.",
  sudoku: "Fill the grid so every row, column and 3 by 3 box holds each digit once.",
  dot_to_dot: "Join the numbered dots in order to reveal the shape.",
  crossword: "Fill the grid using the clues. Every answer crosses other answers.",
};

const PALETTES = [
  { bg: "#1f4e79", panel: "#fdf6e3", accent: "#e07a2f" },
  { bg: "#2e6b4f", panel: "#f7f3e8", accent: "#d9a21b" },
  { bg: "#6b2e5f", panel: "#fbf4f1", accent: "#2fa4a0" },
  { bg: "#8a2f2f", panel: "#faf5ee", accent: "#3b6ea5" },
];

export function titlePageSvg(opts: { title: string; subtitle?: string | null; puzzleCount: number }): string {
  const body: string[] = [
    `<rect x="36" y="36" width="540" height="720" fill="none" stroke="#111" stroke-width="2"/>`,
    `<rect x="48" y="48" width="516" height="696" fill="none" stroke="#111" stroke-width="0.75"/>`,
  ];
  for (const [cx, cy] of [[72, 72], [540, 72], [72, 720], [540, 720]]) {
    body.push(`<circle cx="${cx}" cy="${cy}" r="6" fill="#111"/>`);
  }
  const lines = wrapLines(opts.title, 40, 460);
  let y = 250;
  for (const l of lines) {
    body.push(`<text x="306" y="${y}" text-anchor="middle" font-family="Helvetica,sans-serif" font-size="40" fill="#111">${esc(l)}</text>`);
    y += 50;
  }
  body.push(`<line x1="206" y1="${y - 20}" x2="406" y2="${y - 20}" stroke="#111" stroke-width="2"/>`);
  if (opts.subtitle) {
    for (const l of wrapLines(opts.subtitle, 18, 440)) {
      body.push(`<text x="306" y="${y + 20}" text-anchor="middle" font-family="Helvetica,sans-serif" font-size="18" fill="#333">${esc(l)}</text>`);
      y += 26;
    }
  }
  body.push(
    `<text x="306" y="${y + 60}" text-anchor="middle" font-family="Helvetica,sans-serif" font-size="14" fill="#333">${opts.puzzleCount} puzzles with a full answer key</text>`,
  );
  return wrap(body);
}

export function howToPageSvg(opts: { kinds: PuzzleKind[]; puzzleCount: number; answersStartPage: number }): string {
  const body: string[] = [
    `<text x="306" y="90" text-anchor="middle" font-family="Helvetica,sans-serif" font-size="26" fill="#111">How to use this book</text>`,
    `<line x1="156" y1="108" x2="456" y2="108" stroke="#111" stroke-width="1.5"/>`,
  ];
  let y = 160;
  const intro = `This book has ${opts.puzzleCount} puzzles. Work through them in any order. The answer to every puzzle is at the back, starting on page ${opts.answersStartPage}.`;
  for (const l of wrapLines(intro, 14, 460)) {
    body.push(`<text x="76" y="${y}" font-family="Helvetica,sans-serif" font-size="14" fill="#222">${esc(l)}</text>`);
    y += 22;
  }
  y += 18;
  for (const kind of [...new Set(opts.kinds)]) {
    body.push(`<text x="76" y="${y}" font-family="Helvetica,sans-serif" font-size="16" fill="#111">${esc(KIND_NAME[kind])}</text>`);
    y += 22;
    for (const l of wrapLines(KIND_HOWTO[kind], 13, 460)) {
      body.push(`<text x="76" y="${y}" font-family="Helvetica,sans-serif" font-size="13" fill="#333">${esc(l)}</text>`);
      y += 19;
    }
    y += 16;
  }
  body.push(`<text x="306" y="730" text-anchor="middle" font-family="Helvetica,sans-serif" font-size="12" fill="#555">Take your time and enjoy!</text>`);
  return wrap(body);
}

/** Adds a small footer line to a generated puzzle/answer page. */
export function withFooter(svg: string, text: string): string {
  const footer = `<text x="306" y="778" text-anchor="middle" font-family="Helvetica,sans-serif" font-size="10" fill="#555">${esc(text)}</text>`;
  return svg.replace(/<\/svg>\s*$/, `${footer}\n</svg>`);
}

export function coverSvg(opts: { title: string; subtitle?: string | null; theme: string; puzzleKinds: PuzzleKind[]; puzzleCount: number }): string {
  const rng = seededRng(`cover:${opts.theme}`);
  const pal = PALETTES[Math.floor(rng() * PALETTES.length)];
  const body: string[] = [
    `<rect x="0" y="0" width="612" height="792" fill="${pal.bg}"/>`,
    `<rect x="40" y="40" width="532" height="712" fill="${pal.panel}" stroke="${pal.accent}" stroke-width="6"/>`,
  ];
  // Procedural decoration: a row of dots and bars, different per theme.
  for (let i = 0; i < 9; i++) {
    const cx = 90 + i * 54;
    const r = 8 + Math.floor(rng() * 10);
    body.push(`<circle cx="${cx}" cy="110" r="${r}" fill="${pal.accent}"/>`);
    body.push(`<circle cx="${cx}" cy="690" r="${r}" fill="${pal.bg}"/>`);
  }
  let y = 250;
  for (const l of wrapLines(opts.title, 46, 440)) {
    body.push(`<text x="306" y="${y}" text-anchor="middle" font-family="Helvetica,sans-serif" font-size="46" fill="${pal.bg}">${esc(l)}</text>`);
    y += 56;
  }
  body.push(`<rect x="156" y="${y - 22}" width="300" height="6" fill="${pal.accent}"/>`);
  if (opts.subtitle) {
    for (const l of wrapLines(opts.subtitle, 20, 420)) {
      body.push(`<text x="306" y="${y + 24}" text-anchor="middle" font-family="Helvetica,sans-serif" font-size="20" fill="#222">${esc(l)}</text>`);
      y += 30;
    }
  }
  const kinds = [...new Set(opts.puzzleKinds)].map((k) => KIND_NAME[k]).join("  |  ");
  body.push(
    `<rect x="40" y="540" width="532" height="70" fill="${pal.bg}"/>`,
    `<text x="306" y="570" text-anchor="middle" font-family="Helvetica,sans-serif" font-size="22" fill="${pal.panel}">${opts.puzzleCount} puzzles + answer key</text>`,
    `<text x="306" y="594" text-anchor="middle" font-family="Helvetica,sans-serif" font-size="12" fill="${pal.panel}">${esc(kinds)}</text>`,
  );
  return wrap(body);
}
