/**
 * Pipeline 1 (worksheets) and pipeline 2 (activities) — procedural SVG pages.
 */
import { createHash } from "node:crypto";
import { wrapLines } from "../rick-pdf-render/svg-to-pdf";
import { seededRng } from "../rick-activity-books/puzzles";
import type {
  ActivityPageKind,
  ArtProvenance,
  WorksheetPageKind,
} from "./contracts";

export function svgSha256(svg: string): string {
  return createHash("sha256").update(svg, "utf8").digest("hex");
}

export function defaultPageProvenance(): ArtProvenance {
  return "self_made";
}

function escapeXml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

const WORKSHEET_KINDS: WorksheetPageKind[] = ["counting", "tracing", "matching"];
const ACTIVITY_KINDS: ActivityPageKind[] = ["maze", "connect_dots", "spot_pair"];

export function worksheetKindForIndex(index: number): WorksheetPageKind {
  return WORKSHEET_KINDS[index % WORKSHEET_KINDS.length];
}

export function activityKindForIndex(index: number): ActivityPageKind {
  return ACTIVITY_KINDS[index % ACTIVITY_KINDS.length];
}

const FONT = `font-family="Helvetica,sans-serif"`;
const BORDER = `<rect x="36" y="36" width="540" height="720" fill="none" stroke="#111" stroke-width="2"/>`;

function themeTitle(theme: string): string {
  return theme.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function header(title: string, instruction: string): string[] {
  return [
    BORDER,
    `<text x="306" y="80" text-anchor="middle" ${FONT} font-size="26" fill="#111">${escapeXml(title)}</text>`,
    `<text x="306" y="108" text-anchor="middle" ${FONT} font-size="14" fill="#444">${escapeXml(instruction)}</text>`,
    `<text x="76" y="140" ${FONT} font-size="13" fill="#222">Name: ______________________</text>`,
    `<text x="400" y="140" ${FONT} font-size="13" fill="#222">Date: ____________</text>`,
  ];
}

function star(cx: number, cy: number, r: number, fill: string): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.45;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    pts.push(`${i === 0 ? "M" : "L"} ${(cx + Math.cos(a) * rad).toFixed(1)} ${(cy + Math.sin(a) * rad).toFixed(1)}`);
  }
  return `<path d="${pts.join(" ")} Z" fill="${fill}" stroke="#111" stroke-width="1.5"/>`;
}

const TRACE_LETTERS = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M", "N", "O", "P", "Q", "R", "S", "T", "U", "V", "W", "X", "Y", "Z"];
const NUMBER_WORDS = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

export function worksheetSvg(opts: {
  theme: string;
  pageIndex: number;
  kind: WorksheetPageKind;
}): string {
  const rng = seededRng(`ws:${opts.theme}:${opts.kind}:${opts.pageIndex}`);
  const name = themeTitle(opts.theme);
  if (opts.kind === "counting") {
    const shapes = header(`Count and Write`, `${name}: count the stars in each row and write the number.`);
    for (let row = 0; row < 5; row++) {
      const n = 1 + ((opts.pageIndex * 3 + row * 2 + Math.floor(rng() * 3)) % 10);
      const y = 230 + row * 110;
      for (let i = 0; i < n; i++) shapes.push(star(100 + i * 36, y, 15, "none"));
      shapes.push(
        `<rect x="470" y="${y - 30}" width="70" height="60" fill="none" stroke="#111" stroke-width="2"/>`,
        `<text x="505" y="${y + 50}" text-anchor="middle" ${FONT} font-size="11" fill="#666">${NUMBER_WORDS[n - 1]}</text>`,
      );
    }
    return wrapSvg(shapes);
  }
  if (opts.kind === "tracing") {
    const first = (opts.pageIndex * 3) % TRACE_LETTERS.length;
    const shapes = header(`Trace the Letters`, `${name}: trace each letter with a pencil, then write your own.`);
    for (let row = 0; row < 4; row++) {
      const upper = TRACE_LETTERS[(first + row) % TRACE_LETTERS.length];
      const y = 250 + row * 130;
      for (let i = 0; i < 6; i++) {
        const ch = i % 2 === 0 ? upper : upper.toLowerCase();
        shapes.push(
          `<text x="${84 + i * 80}" y="${y}" ${FONT} font-size="64" fill="none" stroke="${i === 0 ? "#111" : "#999"}" stroke-width="1.5">${ch}</text>`,
        );
      }
      shapes.push(
        `<line x1="76" y1="${y + 12}" x2="536" y2="${y + 12}" stroke="#111" stroke-width="1.5"/>`,
        `<line x1="76" y1="${y - 26}" x2="536" y2="${y - 26}" stroke="#bbb" stroke-width="1"/>`,
        `<line x1="76" y1="${y - 64}" x2="536" y2="${y - 64}" stroke="#111" stroke-width="1"/>`,
      );
    }
    return wrapSvg(shapes);
  }
  // matching: dot groups on the left, numerals on the right (shuffled).
  const shapes = header(`Match the Numbers`, `${name}: draw a line from each group to its number.`);
  const nums = [1, 2, 3, 4, 5, 6].map((n) => 1 + ((n - 1 + opts.pageIndex) % 9));
  const order = [...nums].sort(() => rng() - 0.5);
  nums.forEach((n, i) => {
    const y = 210 + i * 90;
    shapes.push(`<rect x="90" y="${y - 30}" width="190" height="60" fill="none" stroke="#111" stroke-width="2"/>`);
    for (let d = 0; d < n; d++) {
      shapes.push(`<circle cx="${108 + (d % 5) * 32}" cy="${y - 12 + Math.floor(d / 5) * 26}" r="9" fill="#111"/>`);
    }
    shapes.push(`<circle cx="298" cy="${y}" r="5" fill="#111"/>`);
  });
  order.forEach((n, i) => {
    const y = 210 + i * 90;
    shapes.push(
      `<circle cx="330" cy="${y}" r="5" fill="#111"/>`,
      `<text x="440" y="${y + 18}" text-anchor="middle" ${FONT} font-size="52" fill="#111">${n}</text>`,
    );
  });
  return wrapSvg(shapes);
}

/** Maze: seeded depth-first maze drawn as wall lines, with a gap in the border for start and finish. */
function mazeShapes(seed: string, cols: number, rows: number, cell: number, ox: number, oy: number): string[] {
  const rng = seededRng(seed);
  const right = Array.from({ length: rows }, () => Array<boolean>(cols).fill(true));
  const down = Array.from({ length: rows }, () => Array<boolean>(cols).fill(true));
  const seen = Array.from({ length: rows }, () => Array<boolean>(cols).fill(false));
  const stack: [number, number][] = [[0, 0]];
  seen[0][0] = true;
  while (stack.length) {
    const [r, c] = stack[stack.length - 1];
    const opts: [number, number, "r" | "l" | "d" | "u"][] = [];
    if (c + 1 < cols && !seen[r][c + 1]) opts.push([r, c + 1, "r"]);
    if (c > 0 && !seen[r][c - 1]) opts.push([r, c - 1, "l"]);
    if (r + 1 < rows && !seen[r + 1][c]) opts.push([r + 1, c, "d"]);
    if (r > 0 && !seen[r - 1][c]) opts.push([r - 1, c, "u"]);
    if (!opts.length) {
      stack.pop();
      continue;
    }
    const [nr, nc, dir] = opts[Math.floor(rng() * opts.length)];
    if (dir === "r") right[r][c] = false;
    if (dir === "l") right[nr][nc] = false;
    if (dir === "d") down[r][c] = false;
    if (dir === "u") down[nr][nc] = false;
    seen[nr][nc] = true;
    stack.push([nr, nc]);
  }
  const line = (x1: number, y1: number, x2: number, y2: number) =>
    `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#111" stroke-width="3"/>`;
  const out: string[] = [];
  // Top border with a gap over the first cell (start); bottom border with a gap under the last cell (finish).
  out.push(line(ox + cell, oy, ox + cols * cell, oy));
  out.push(line(ox, oy + rows * cell, ox + (cols - 1) * cell, oy + rows * cell));
  out.push(line(ox, oy, ox, oy + rows * cell));
  out.push(line(ox + cols * cell, oy, ox + cols * cell, oy + rows * cell));
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (right[r][c] && c < cols - 1) out.push(line(ox + (c + 1) * cell, oy + r * cell, ox + (c + 1) * cell, oy + (r + 1) * cell));
      if (down[r][c] && r < rows - 1) out.push(line(ox + c * cell, oy + (r + 1) * cell, ox + (c + 1) * cell, oy + (r + 1) * cell));
    }
  }
  return out;
}

const DOT_SHAPES: { name: string; pts: [number, number][] }[] = [
  {
    name: "star",
    pts: Array.from({ length: 10 }, (_, i) => {
      const rad = i % 2 === 0 ? 190 : 85;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      return [306 + Math.cos(a) * rad, 430 + Math.sin(a) * rad] as [number, number];
    }),
  },
  { name: "house", pts: [[206, 560], [206, 420], [136, 420], [306, 250], [476, 420], [406, 420], [406, 560], [346, 560], [346, 470], [266, 470], [266, 560]] },
  { name: "sailboat", pts: [[150, 520], [200, 600], [412, 600], [462, 520], [316, 520], [316, 250], [420, 480], [336, 480], [336, 300], [296, 300], [296, 520]] },
];

export function activitySvg(opts: {
  theme: string;
  pageIndex: number;
  kind: ActivityPageKind;
}): string {
  const name = themeTitle(opts.theme);
  const seed = `act:${opts.theme}:${opts.kind}:${opts.pageIndex}`;
  if (opts.kind === "maze") {
    const shapes = header("Find the Way Out", `${name}: start at the top and find a path to the bottom.`);
    shapes.push(...mazeShapes(seed, 13, 15, 36, 72, 190));
    shapes.push(
      `<text x="108" y="182" text-anchor="middle" ${FONT} font-size="14" fill="#111">START</text>`,
      `<text x="${72 + 12 * 36 + 18}" y="${190 + 15 * 36 + 20}" text-anchor="middle" ${FONT} font-size="14" fill="#111">FINISH</text>`,
    );
    return wrapSvg(shapes);
  }
  if (opts.kind === "connect_dots") {
    const shape = DOT_SHAPES[opts.pageIndex % DOT_SHAPES.length];
    const shapes = header("Connect the Dots", `${name}: join the dots in number order. What do you see?`);
    shape.pts.forEach(([x, y], i) => {
      shapes.push(
        `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5" fill="#111"/>`,
        `<text x="${(x + 10).toFixed(1)}" y="${(y - 10).toFixed(1)}" ${FONT} font-size="14" fill="#222">${i + 1}</text>`,
      );
    });
    return wrapSvg(shapes);
  }
  // spot_pair: a grid of 12 shapes, 11 different plus one repeat; circle the two that match.
  const rng = seededRng(seed);
  const kinds = ["circle", "square", "triangle", "diamond", "cross", "star"];
  const sizes = [26, 38];
  const combos: { k: string; s: number }[] = [];
  for (const k of kinds) for (const s of sizes) combos.push({ k, s });
  combos.sort(() => rng() - 0.5);
  const cells = combos.slice(0, 11);
  cells.push({ ...cells[Math.floor(rng() * 11)] });
  cells.sort(() => rng() - 0.5);
  const shapes = header("Spot the Pair", `${name}: two shapes are exactly the same. Circle them.`);
  cells.forEach((cell, i) => {
    const cx = 130 + (i % 3) * 176;
    const cy = 250 + Math.floor(i / 3) * 120;
    const r = cell.s;
    if (cell.k === "circle") shapes.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="#444"/>`);
    else if (cell.k === "square") shapes.push(`<rect x="${cx - r}" y="${cy - r}" width="${r * 2}" height="${r * 2}" fill="#444"/>`);
    else if (cell.k === "triangle") shapes.push(`<path d="M ${cx} ${cy - r} L ${cx + r} ${cy + r} L ${cx - r} ${cy + r} Z" fill="#444"/>`);
    else if (cell.k === "diamond") shapes.push(`<path d="M ${cx} ${cy - r} L ${cx + r} ${cy} L ${cx} ${cy + r} L ${cx - r} ${cy} Z" fill="#444"/>`);
    else if (cell.k === "cross") shapes.push(`<rect x="${cx - r}" y="${cy - r / 3}" width="${r * 2}" height="${(r * 2) / 3}" fill="#444"/>`, `<rect x="${cx - r / 3}" y="${cy - r}" width="${(r * 2) / 3}" height="${r * 2}" fill="#444"/>`);
    else shapes.push(star(cx, cy, r, "#444"));
  });
  return wrapSvg(shapes);
}

const COVER_PALETTES = [
  { bg: "#2f6f8f", panel: "#fffaf0", accent: "#f2a93b" },
  { bg: "#4a8f5a", panel: "#fdfbf2", accent: "#e8683f" },
  { bg: "#7a4fa3", panel: "#fcf8f2", accent: "#3fb5a6" },
];

/** Front cover / preview image for a pack: procedural shapes, no art assets. */
export function kidsCoverSvg(opts: { title: string; subtitle?: string | null; theme: string; pageCount: number }): string {
  const pal = COVER_PALETTES[createHash("sha256").update(opts.theme).digest()[0] % COVER_PALETTES.length];
  const shapes: string[] = [
    `<rect x="0" y="0" width="612" height="792" fill="${pal.bg}"/>`,
    `<rect x="40" y="40" width="532" height="712" fill="${pal.panel}" stroke="${pal.accent}" stroke-width="6"/>`,
  ];
  for (let i = 0; i < 7; i++) {
    shapes.push(`<circle cx="${100 + i * 68}" cy="110" r="${10 + (i % 3) * 5}" fill="${pal.accent}"/>`);
    shapes.push(`<rect x="${80 + i * 68}" y="660" width="${24 + (i % 3) * 8}" height="${24 + (i % 3) * 8}" fill="${pal.bg}"/>`);
  }
  let y = 250;
  for (const l of wrapLines(opts.title, 42, 440)) {
    shapes.push(`<text x="306" y="${y}" text-anchor="middle" font-family="Helvetica,sans-serif" font-size="42" fill="${pal.bg}">${escapeXml(l)}</text>`);
    y += 52;
  }
  shapes.push(`<rect x="156" y="${y - 22}" width="300" height="6" fill="${pal.accent}"/>`);
  if (opts.subtitle) {
    for (const l of wrapLines(opts.subtitle, 20, 420)) {
      shapes.push(`<text x="306" y="${y + 24}" text-anchor="middle" font-family="Helvetica,sans-serif" font-size="20" fill="#222">${escapeXml(l)}</text>`);
      y += 30;
    }
  }
  shapes.push(
    `<rect x="40" y="540" width="532" height="70" fill="${pal.bg}"/>`,
    `<text x="306" y="570" text-anchor="middle" font-family="Helvetica,sans-serif" font-size="22" fill="${pal.panel}">${opts.pageCount} printable pages</text>`,
    `<text x="306" y="594" text-anchor="middle" font-family="Helvetica,sans-serif" font-size="12" fill="${pal.panel}">Print at home. US Letter.</text>`,
  );
  return wrapSvg(shapes);
}

function wrapSvg(shapes: string[]): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 612 792" width="612" height="792">
${shapes.join("\n")}
</svg>`;
}
