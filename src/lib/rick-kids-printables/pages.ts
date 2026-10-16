/**
 * Pipeline 1 (worksheets) and pipeline 2 (activities) — procedural SVG pages.
 */
import { createHash } from "node:crypto";
import { wrapLines } from "../rick-pdf-render/svg-to-pdf";
import { seededRng } from "../rick-activity-books/rng";
import { verification, type Verification } from "../rick-activity-books/rng";
import { generateMaze, mazeShapes, verifyMaze } from "../rick-activity-books/maze";
import { dotToDotShapes, generateDotToDot } from "../rick-activity-books/dot-to-dot";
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

export type PackIcon = "star" | "heart" | "leaf" | "flower";

/**
 * What makes one pack different from another. The three default packs used to share the same page kinds in the same
 * order and the same pictures, so two of them were near-identical apart from the title. Each theme now has its own
 * worksheet mix, counting picture and dot-to-dot pictures.
 */
export const THEME_PLANS: Record<string, { icon: PackIcon; worksheets: WorksheetPageKind[]; activities: ActivityPageKind[]; dots: number[] }> = {
  calm_counting: { icon: "star", worksheets: ["counting", "matching", "counting", "matching"], activities: ["maze", "connect_dots", "spot_pair"], dots: [0, 2, 3, 4, 1, 5, 6, 7] },
  letter_friends: { icon: "heart", worksheets: ["tracing", "letter_match", "tracing", "tracing"], activities: ["connect_dots", "maze", "connect_dots", "spot_pair"], dots: [5, 6, 7, 1, 0, 2, 3, 4] },
  nature_explorers: { icon: "leaf", worksheets: ["counting", "matching", "tracing"], activities: ["spot_pair", "connect_dots", "maze"], dots: [3, 4, 2, 7, 6, 0, 5, 1] },
};

function planFor(theme: string) {
  return THEME_PLANS[theme] ?? { icon: "star" as PackIcon, worksheets: WORKSHEET_KINDS, activities: ACTIVITY_KINDS, dots: DOT_KIDS_ORDER };
}

export function worksheetKindForIndex(index: number, theme = ""): WorksheetPageKind {
  const list = planFor(theme).worksheets;
  return list[index % list.length];
}

export function activityKindForIndex(index: number, theme = ""): ActivityPageKind {
  const list = planFor(theme).activities;
  return list[index % list.length];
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
    `<text x="306" y="108" text-anchor="middle" ${FONT} font-size="${instruction.length > 66 ? 11 : 14}" fill="#444">${escapeXml(instruction)}</text>`,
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

/** The counting picture for a pack. Only rect, circle, line and path (M L Z) are used, the PDF renderer supports no more. */
function icon(kind: PackIcon, cx: number, cy: number, r: number): string {
  if (kind === "star") return star(cx, cy, r, "none");
  if (kind === "heart") {
    return `<path d="M ${cx} ${cy + r} L ${cx - r} ${cy - r * 0.1} L ${cx - r * 0.5} ${cy - r * 0.8} L ${cx} ${cy - r * 0.3} L ${cx + r * 0.5} ${cy - r * 0.8} L ${cx + r} ${cy - r * 0.1} Z" fill="none" stroke="#111" stroke-width="1.5"/>`;
  }
  if (kind === "leaf") {
    return `<path d="M ${cx} ${cy - r} L ${cx + r * 0.65} ${cy} L ${cx} ${cy + r} L ${cx - r * 0.65} ${cy} Z" fill="none" stroke="#111" stroke-width="1.5"/><line x1="${cx}" y1="${cy - r}" x2="${cx}" y2="${cy + r + 3}" stroke="#111" stroke-width="1"/>`;
  }
  const petals = [0, 1, 2, 3, 4].map((i) => {
    const a = (i * 2 * Math.PI) / 5 - Math.PI / 2;
    return `<circle cx="${(cx + Math.cos(a) * r * 0.62).toFixed(1)}" cy="${(cy + Math.sin(a) * r * 0.62).toFixed(1)}" r="${(r * 0.38).toFixed(1)}" fill="none" stroke="#111" stroke-width="1.2"/>`;
  });
  return `${petals.join("")}<circle cx="${cx}" cy="${cy}" r="${(r * 0.2).toFixed(1)}" fill="#111"/>`;
}

const ICON_WORD: Record<PackIcon, string> = { star: "stars", heart: "hearts", leaf: "leaves", flower: "flowers" };

const TRACE_LETTERS = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M", "N", "O", "P", "Q", "R", "S", "T", "U", "V", "W", "X", "Y", "Z"];

/** What a page contributes to the answer key: text, a picture, or nothing (tracing has no answer). */
export type KeyItem = {
  text?: string;
  thumb?: { label: string; draw: (box: { x: number; y: number; w: number; h: number }) => string[] };
};

export type KidsPage = { svg: string; verification: Verification; summary: string; key: KeyItem | null };

function countingRows(theme: string, pageIndex: number): number[] {
  // five different numbers from 1 to 10, so no two rows on a page have the same answer
  const rng = seededRng(`ws:${theme}:counting:${pageIndex}`);
  const pool = Array.from({ length: 10 }, (_, i) => i + 1);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, 5).sort((a, b) => a - b);
}

export function worksheetPage(opts: { theme: string; pageIndex: number; pageNumber?: number; kind: WorksheetPageKind }): KidsPage {
  const rng = seededRng(`ws:${opts.theme}:${opts.kind}:${opts.pageIndex}`);
  const name = themeTitle(opts.theme);
  const at = opts.pageNumber ? `Page ${opts.pageNumber}` : "This page";
  if (opts.kind === "counting") {
    const pic = planFor(opts.theme).icon;
    const shapes = header("Count and Write", `${name}: count the ${ICON_WORD[pic]} in each row and write the number in the box.`);
    const rows = countingRows(opts.theme, opts.pageIndex);
    rows.forEach((n, row) => {
      const y = 230 + row * 110;
      for (let i = 0; i < n; i++) shapes.push(icon(pic, 100 + i * 36, y, 15));
      // The box stays empty: the answer lives only in the answer key.
      shapes.push(`<rect x="470" y="${y - 30}" width="70" height="60" fill="none" stroke="#111" stroke-width="2"/>`);
    });
    const ok = rows.every((n) => n >= 1 && n <= 10);
    return {
      svg: wrapSvg(shapes),
      verification: verification([{ id: "counting_rows_valid", pass: ok, detail: "5 rows of 1 to 10 stars; answers kept off the page" }]),
      summary: `5 counting rows of ${ICON_WORD[pic]}, answers only in the key`,
      key: { text: `${at} (Count and Write): ${rows.join(", ")}` },
    };
  }
  if (opts.kind === "letter_match") {
    const shapes = header("Match the Letters", `${name}: draw a line from each capital letter to its small letter.`);
    const start = (opts.pageIndex * 5 + 1) % TRACE_LETTERS.length;
    const caps = Array.from({ length: 6 }, (_, i) => TRACE_LETTERS[(start + i * 4) % TRACE_LETTERS.length]);
    const order = [...caps].sort(() => rng() - 0.5);
    caps.forEach((c, i) => {
      const y = 210 + i * 90;
      shapes.push(`<text x="130" y="${y + 18}" text-anchor="middle" ${FONT} font-size="56" fill="#111">${c}</text>`, `<circle cx="230" cy="${y}" r="5" fill="#111"/>`);
    });
    order.forEach((c, i) => {
      const y = 210 + i * 90;
      shapes.push(`<circle cx="380" cy="${y}" r="5" fill="#111"/>`, `<text x="470" y="${y + 18}" text-anchor="middle" ${FONT} font-size="56" fill="#111">${c.toLowerCase()}</text>`);
    });
    const unique = new Set(caps).size === caps.length;
    const pairs = caps.map((c, i) => `${c} (${i + 1}) to ${c.toLowerCase()} (${order.indexOf(c) + 1})`);
    return {
      svg: wrapSvg(shapes),
      verification: verification([{ id: "letter_match_one_answer_each", pass: unique, detail: "six different capitals, each with exactly one small letter" }]),
      summary: "6 capital letters, one small letter each",
      key: { text: `${at} (Match the Letters): ${pairs.join(", ")}` },
    };
  }
  if (opts.kind === "tracing") {
    const first = (opts.pageIndex * 4) % TRACE_LETTERS.length;
    const shapes = header("Trace the Letters", `${name}: trace each letter with a pencil, then write your own.`);
    for (let row = 0; row < 4; row++) {
      const upper = TRACE_LETTERS[(first + row) % TRACE_LETTERS.length];
      const y = 250 + row * 130;
      for (let i = 0; i < 6; i++) {
        const ch = i % 2 === 0 ? upper : upper.toLowerCase();
        shapes.push(`<text x="${84 + i * 80}" y="${y}" ${FONT} font-size="64" fill="none" stroke="${i === 0 ? "#111" : "#999"}" stroke-width="1.5">${ch}</text>`);
      }
      shapes.push(
        `<line x1="76" y1="${y + 12}" x2="536" y2="${y + 12}" stroke="#111" stroke-width="1.5"/>`,
        `<line x1="76" y1="${y - 26}" x2="536" y2="${y - 26}" stroke="#bbb" stroke-width="1"/>`,
        `<line x1="76" y1="${y - 64}" x2="536" y2="${y - 64}" stroke="#111" stroke-width="1"/>`,
      );
    }
    return { svg: wrapSvg(shapes), verification: verification([{ id: "tracing_layout", pass: true, detail: "4 letter rows" }]), summary: "4 letter rows, no answer needed", key: null };
  }
  // matching: dot groups on the left, numerals on the right (shuffled).
  const shapes = header("Match the Numbers", `${name}: draw a line from each group of dots to its number.`);
  const nums = [1, 2, 3, 4, 5, 6].map((n) => 1 + ((n - 1 + opts.pageIndex) % 9));
  const order = [...nums].sort(() => rng() - 0.5);
  nums.forEach((n, i) => {
    const y = 210 + i * 90;
    shapes.push(`<rect x="90" y="${y - 30}" width="190" height="60" fill="none" stroke="#111" stroke-width="2"/>`);
    for (let d = 0; d < n; d++) shapes.push(`<circle cx="${108 + (d % 5) * 32}" cy="${y - 12 + Math.floor(d / 5) * 26}" r="9" fill="#111"/>`);
    shapes.push(`<circle cx="298" cy="${y}" r="5" fill="#111"/>`);
  });
  order.forEach((n, i) => {
    const y = 210 + i * 90;
    shapes.push(`<circle cx="330" cy="${y}" r="5" fill="#111"/>`, `<text x="440" y="${y + 18}" text-anchor="middle" ${FONT} font-size="52" fill="#111">${n}</text>`);
  });
  const pairs = nums.map((n, i) => `${i + 1} to ${order.indexOf(n) + 1}`);
  const unique = new Set(nums).size === nums.length && order.every((n) => nums.includes(n));
  return {
    svg: wrapSvg(shapes),
    verification: verification([{ id: "matching_one_answer_each", pass: unique, detail: "each group has exactly one matching number" }]),
    summary: "6 groups, one matching number each",
    key: { text: `${at} (Match the Numbers), left row to right row: ${pairs.join(", ")}` },
  };
}

const DOT_KIDS_ORDER = [0, 2, 3, 4, 1, 5, 6, 7]; // heart, house, fish, tree, star, sailboat, rocket, crown

export function activityPage(opts: { theme: string; pageIndex: number; pageNumber?: number; kind: ActivityPageKind }): KidsPage {
  const name = themeTitle(opts.theme);
  const seed = `act:${opts.theme}:${opts.kind}:${opts.pageIndex}`;
  const at = opts.pageNumber ? `Page ${opts.pageNumber}` : "This page";
  if (opts.kind === "maze") {
    const cols = 10;
    const rows = 13;
    const cell = 38;
    const maze = generateMaze(seed, cols, rows);
    const lay = { ox: (612 - cols * cell) / 2, oy: 196, cell };
    const shapes = header("Find the Way Out", `${name}: help find the way from START to FINISH. There is only one route.`);
    shapes.push(...mazeShapes(maze, lay));
    const v = verifyMaze(maze);
    return {
      svg: wrapSvg(shapes),
      verification: v,
      summary: `${cols}x${rows} maze, solvable, exactly one route`,
      key: {
        thumb: {
          label: `${at} (maze)`,
          draw: (b) => {
            const c = Math.floor(Math.min(b.w / cols, b.h / rows));
            return mazeShapes(maze, { ox: b.x + (b.w - cols * c) / 2, oy: b.y + (b.h - rows * c) / 2, cell: c, wall: 1.5 }, { solution: true, labels: false });
          },
        },
      },
    };
  }
  if (opts.kind === "connect_dots") {
    const pic = generateDotToDot(planFor(opts.theme).dots[opts.pageIndex % planFor(opts.theme).dots.length]);
    const shapes = header("Connect the Dots", `${name}: join the dots in number order, then back to dot 1. What do you see?`);
    shapes.push(...dotToDotShapes(pic, false));
    return {
      svg: wrapSvg(shapes),
      verification: pic.verification,
      summary: `${pic.label} with ${pic.dots.length} dots, outline does not cross itself`,
      key: {
        thumb: {
          label: `${at} (connect the dots: ${pic.label})`,
          draw: (b) => dotToDotShapes(pic, true, { cx: b.x + b.w / 2, cy: b.y + b.h / 2, scale: Math.min(b.w, b.h) / 460, numbers: false }),
        },
      },
    };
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
  const groups = new Map<string, number[]>();
  cells.forEach((cl, i) => groups.set(`${cl.k}:${cl.s}`, [...(groups.get(`${cl.k}:${cl.s}`) ?? []), i]));
  const pair = [...groups.values()].filter((g) => g.length === 2);
  const exactlyOne = pair.length === 1 && [...groups.values()].every((g) => g.length <= 2);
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
  const [a, b] = pair[0] ?? [0, 0];
  const where = (i: number) => `row ${Math.floor(i / 3) + 1}, column ${(i % 3) + 1}`;
  return {
    svg: wrapSvg(shapes),
    verification: verification([{ id: "spot_pair_exactly_one", pass: exactlyOne, detail: `identical pairs=${pair.length}, no triples` }]),
    summary: "12 shapes, exactly one identical pair",
    key: { text: `${at} (Spot the Pair): ${where(a)} and ${where(b)}` },
  };
}

export function worksheetSvg(opts: { theme: string; pageIndex: number; kind: WorksheetPageKind }): string {
  return worksheetPage(opts).svg;
}

export function activitySvg(opts: { theme: string; pageIndex: number; kind: ActivityPageKind }): string {
  return activityPage(opts).svg;
}

/** Answer key pages: one text page, then maze and picture solutions four to a page. */
export function answerKeySvgs(items: { key: KeyItem }[], theme: string): string[] {
  const name = themeTitle(theme);
  const out: string[] = [];
  const texts = items.map((i) => i.key.text).filter((t): t is string => !!t);
  if (texts.length) {
    const shapes = [BORDER, `<text x="306" y="80" text-anchor="middle" ${FONT} font-size="26" fill="#111">Answer Key</text>`, `<text x="306" y="108" text-anchor="middle" ${FONT} font-size="14" fill="#444">${escapeXml(name)}: check your work here.</text>`];
    let y = 160;
    for (const t of texts) {
      for (const line of wrapLines(t, 13, 470)) {
        shapes.push(`<text x="76" y="${y}" ${FONT} font-size="13" fill="#222">${escapeXml(line)}</text>`);
        y += 19;
      }
      y += 10;
    }
    out.push(wrapSvg(shapes));
  }
  const thumbs = items.map((i) => i.key.thumb).filter((t): t is NonNullable<KeyItem["thumb"]> => !!t);
  for (let start = 0; start < thumbs.length; start += 4) {
    const shapes = [BORDER, `<text x="306" y="80" text-anchor="middle" ${FONT} font-size="26" fill="#111">Answer Key: Pictures and Mazes</text>`];
    thumbs.slice(start, start + 4).forEach((t, i) => {
      const bx = 66 + (i % 2) * 250;
      const by = 130 + Math.floor(i / 2) * 310;
      shapes.push(`<text x="${bx}" y="${by}" ${FONT} font-size="12" fill="#222">${escapeXml(t.label)}</text>`);
      shapes.push(...t.draw({ x: bx, y: by + 12, w: 230, h: 260 }));
    });
    out.push(wrapSvg(shapes));
  }
  return out;
}

const COVER_PALETTES = [
  { bg: "#2f6f8f", panel: "#fffaf0", accent: "#f2a93b" },
  { bg: "#4a8f5a", panel: "#fdfbf2", accent: "#e8683f" },
  { bg: "#7a4fa3", panel: "#fcf8f2", accent: "#3fb5a6" },
];

type CoverOpts = { title: string; subtitle?: string | null; theme: string; pageCount: number };

function palFor(theme: string) {
  return COVER_PALETTES[createHash("sha256").update(theme).digest()[0] % COVER_PALETTES.length];
}

/** The front cover shapes, drawn at horizontal offset dx so the same front can sit inside the wrap. */
function frontCoverShapes(opts: CoverOpts, dx: number): string[] {
  const pal = palFor(opts.theme);
  const X = (n: number) => n + dx;
  const shapes: string[] = [
    `<rect x="${X(0)}" y="0" width="612" height="792" fill="${pal.bg}"/>`,
    `<rect x="${X(40)}" y="40" width="532" height="712" fill="${pal.panel}" stroke="${pal.accent}" stroke-width="6"/>`,
  ];
  for (let i = 0; i < 7; i++) {
    shapes.push(`<circle cx="${X(100 + i * 68)}" cy="110" r="${10 + (i % 3) * 5}" fill="${pal.accent}"/>`);
    shapes.push(`<rect x="${X(80 + i * 68)}" y="660" width="${24 + (i % 3) * 8}" height="${24 + (i % 3) * 8}" fill="${pal.bg}"/>`);
  }
  let y = 250;
  for (const l of wrapLines(opts.title, 42, 440)) {
    shapes.push(`<text x="${X(306)}" y="${y}" text-anchor="middle" font-family="Helvetica,sans-serif" font-size="42" fill="${pal.bg}">${escapeXml(l)}</text>`);
    y += 52;
  }
  shapes.push(`<rect x="${X(156)}" y="${y - 22}" width="300" height="6" fill="${pal.accent}"/>`);
  if (opts.subtitle) {
    for (const l of wrapLines(opts.subtitle, 20, 420)) {
      shapes.push(`<text x="${X(306)}" y="${y + 24}" text-anchor="middle" font-family="Helvetica,sans-serif" font-size="20" fill="#222">${escapeXml(l)}</text>`);
      y += 30;
    }
  }
  shapes.push(
    `<rect x="${X(40)}" y="540" width="532" height="70" fill="${pal.bg}"/>`,
    `<text x="${X(306)}" y="570" text-anchor="middle" font-family="Helvetica,sans-serif" font-size="22" fill="${pal.panel}">${opts.pageCount} printable pages</text>`,
    `<text x="${X(306)}" y="594" text-anchor="middle" font-family="Helvetica,sans-serif" font-size="12" fill="${pal.panel}">Print at home. US Letter or A4.</text>`,
  );
  return shapes;
}

/** Front cover / preview image for a pack: procedural shapes, no art assets. */
export function kidsCoverSvg(opts: CoverOpts): string {
  return wrapSvg(frontCoverShapes(opts, 0));
}

export const COVER_WRAP_SIZE = { width: 612 * 2 + 40, height: 792 } as const;

/**
 * The full cover wrap: back panel, spine and front side by side (1,264 x 792 pt), for the listing mock-up and for a
 * binder or box insert. The back says what is inside and how to print; the spine carries the title.
 */
export function kidsCoverWrapSvg(opts: CoverOpts & { contents: string[] }): string {
  const pal = palFor(opts.theme);
  const spineX = 612;
  const shapes: string[] = [
    `<rect x="0" y="0" width="612" height="792" fill="${pal.bg}"/>`,
    `<rect x="40" y="40" width="532" height="712" fill="${pal.panel}" stroke="${pal.accent}" stroke-width="6"/>`,
    `<text x="306" y="120" text-anchor="middle" font-family="Helvetica,sans-serif" font-size="28" fill="${pal.bg}">What is inside</text>`,
    `<rect x="236" y="134" width="140" height="5" fill="${pal.accent}"/>`,
  ];
  opts.contents.slice(0, 9).forEach((line, i) => {
    shapes.push(`<rect x="86" y="${190 + i * 44 - 12}" width="14" height="14" fill="${pal.accent}"/>`);
    shapes.push(`<text x="112" y="${190 + i * 44}" font-family="Helvetica,sans-serif" font-size="18" fill="#222">${escapeXml(line)}</text>`);
  });
  shapes.push(
    `<rect x="40" y="620" width="532" height="100" fill="${pal.bg}"/>`,
    `<text x="306" y="654" text-anchor="middle" font-family="Helvetica,sans-serif" font-size="14" fill="${pal.panel}">Print at 100% on US Letter or A4. Cardstock or</text>`,
    `<text x="306" y="676" text-anchor="middle" font-family="Helvetica,sans-serif" font-size="14" fill="${pal.panel}">plain paper both work. For personal and classroom use.</text>`,
    `<rect x="${spineX}" y="0" width="40" height="792" fill="${pal.accent}"/>`,
  );
  // the spine reads top to bottom, one letter per line (the PDF renderer cannot rotate text)
  [...opts.title.toUpperCase().replace(/[^A-Z0-9 ]/g, "").slice(0, 32)].forEach((ch, i) => {
    if (ch !== " ") shapes.push(`<text x="${spineX + 20}" y="${70 + i * 20}" text-anchor="middle" font-family="Helvetica,sans-serif" font-size="15" fill="${pal.bg}">${ch}</text>`);
  });
  shapes.push(...frontCoverShapes(opts, spineX + 40));
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${COVER_WRAP_SIZE.width} 792" width="${COVER_WRAP_SIZE.width}" height="792">
${shapes.join("\n")}
</svg>`;
}

function wrapSvg(shapes: string[]): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 612 792" width="612" height="792">
${shapes.join("\n")}
</svg>`;
}
