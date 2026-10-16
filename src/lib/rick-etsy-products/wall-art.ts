/**
 * Geometric wall-art set: three original Bauhaus-style prints, each drawn natively for every print size
 * (8x10, 11x14, 16x20 inches, as PDF pages 72 points to the inch), so nothing is stretched.
 */
import { PAL, circle, line, poly, rect, svgPage } from "./svg-kit";

export type PrintSize = { name: string; wIn: number; hIn: number };
export const PRINT_SIZES: readonly PrintSize[] = [
  { name: "8x10", wIn: 8, hIn: 10 },
  { name: "11x14", wIn: 11, hIn: 14 },
  { name: "16x20", wIn: 16, hIn: 20 },
];

export type Design = { slug: string; title: string; draw: (w: number, h: number) => string };

const BG = "#f4ecdf";

export const DESIGNS: readonly Design[] = [
  {
    slug: "design-1-bauhaus-sun",
    title: "Bauhaus Sun",
    draw: (w, h) => {
      const u = w / 10;
      return [
        rect(u, u, 8 * u, h - 2 * u, { stroke: PAL.ink, sw: u * 0.04 }),
        circle(5 * u, 0.36 * h, 2.6 * u, { fill: PAL.clay }),
        circle(5 * u, 0.36 * h, 1.2 * u, { fill: BG }),
        rect(1.6 * u, 0.62 * h, 6.8 * u, 0.9 * u, { fill: PAL.green }),
        rect(1.6 * u, 0.62 * h + 1.4 * u, 4.2 * u, 0.9 * u, { fill: PAL.gold }),
        poly([[1.6 * u, 0.62 * h + 2.8 * u], [5.2 * u, 0.62 * h + 2.8 * u], [1.6 * u, 0.62 * h + 6.2 * u]], PAL.blue),
        circle(7.4 * u, 0.62 * h + 4.8 * u, 1.0 * u, { fill: PAL.clay }),
        line(1.6 * u, h - 1.7 * u, 8.4 * u, h - 1.7 * u, { stroke: PAL.ink, sw: u * 0.06 }),
      ].join("\n");
    },
  },
  {
    slug: "design-2-arch-study",
    title: "Arch Study",
    draw: (w, h) => {
      const u = w / 10;
      const parts: string[] = [];
      const cols = [PAL.green, PAL.clay, PAL.gold];
      const barY = h - 2.4 * u;
      for (let i = 0; i < 3; i++) {
        const x = (1.4 + i * 2.5) * u;
        const top = 0.2 * h + (i === 1 ? 0 : 1.2 * u);
        parts.push(rect(x, top + 1.1 * u, 2.2 * u, barY - top - 1.1 * u, { fill: cols[i] }), circle(x + 1.1 * u, top + 1.1 * u, 1.1 * u, { fill: cols[i] }));
        parts.push(circle(x + 1.1 * u, top + 1.1 * u, 0.5 * u, { fill: BG }));
      }
      parts.push(rect(1.4 * u, barY, 7.2 * u, 0.5 * u, { fill: PAL.ink }));
      parts.push(poly([[1.4 * u, h - 1.0 * u], [4.0 * u, h - 1.0 * u], [2.7 * u, h - 1.0 * u - 1.3 * u]], PAL.blue), poly([[4.6 * u, h - 1.0 * u], [7.2 * u, h - 1.0 * u], [5.9 * u, h - 1.0 * u - 1.3 * u]], PAL.sand), circle(8.0 * u, h - 1.0 * u - 0.6 * u, 0.6 * u, { fill: PAL.clay }));
      return parts.join("\n");
    },
  },
  {
    slug: "design-3-grid-rhythm",
    title: "Grid Rhythm",
    draw: (w, h) => {
      const u = w / 10;
      const parts: string[] = [];
      const palette = [PAL.green, PAL.clay, PAL.gold, PAL.blue, PAL.sand];
      const cols = 4;
      const rows = 5;
      const cell = (w - 2 * u) / cols;
      const top = (h - rows * cell) / 2;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = u + c * cell;
          const y = top + r * cell;
          const colr = palette[(r * 2 + c) % palette.length];
          const kind = (r + c) % 3;
          if (kind === 0) parts.push(circle(x + cell / 2, y + cell / 2, cell * 0.38, { fill: colr }));
          else if (kind === 1) parts.push(rect(x + cell * 0.12, y + cell * 0.12, cell * 0.76, cell * 0.76, { fill: colr }));
          else parts.push(poly([[x + cell * 0.12, y + cell * 0.88], [x + cell * 0.88, y + cell * 0.88], [x + cell * 0.5, y + cell * 0.12]], colr));
        }
      }
      return parts.join("\n");
    },
  },
];

/** One print: an SVG page sized in points for the print size. */
export function wallArtSvg(design: Design, size: PrintSize): string {
  const w = size.wIn * 72;
  const h = size.hIn * 72;
  return svgPage(design.draw(w, h), w, h, BG);
}
