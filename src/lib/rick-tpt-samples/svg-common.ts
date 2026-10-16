import { createHash } from "node:crypto";
import { wrapLines } from "../rick-pdf-render/svg-to-pdf";

export function svgSha256(svg: string): string {
  return createHash("sha256").update(svg, "utf8").digest("hex");
}

export function escapeXml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export const FONT = `font-family="Helvetica,sans-serif"`;
export const BORDER = `<rect x="36" y="36" width="540" height="720" fill="none" stroke="#111" stroke-width="2"/>`;

export function wrapSvg(shapes: string[]): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 612 792" width="612" height="792">
${shapes.join("\n")}
</svg>`;
}

export function pageHeader(title: string, instruction: string): string[] {
  return [
    BORDER,
    `<text x="306" y="80" text-anchor="middle" ${FONT} font-size="24" fill="#111">${escapeXml(title)}</text>`,
    `<text x="306" y="108" text-anchor="middle" ${FONT} font-size="${instruction.length > 78 ? 11 : 13}" fill="#444">${escapeXml(instruction)}</text>`,
    `<text x="76" y="140" ${FONT} font-size="13" fill="#222">Name: ______________________</text>`,
    `<text x="400" y="140" ${FONT} font-size="13" fill="#222">Date: ____________</text>`,
  ];
}

const COVER_PALETTES = [
  { bg: "#1e3a5f", panel: "#f4f7fb", accent: "#e8b44c" },
  { bg: "#2d5a3d", panel: "#f8faf6", accent: "#7ec8a3" },
  { bg: "#4a3b6b", panel: "#faf8ff", accent: "#c9a7eb" },
];

export function productCoverSvg(opts: {
  title: string;
  subtitle?: string | null;
  theme: string;
  pageCount: number;
  badge: string;
}): string {
  const pal =
    COVER_PALETTES[
      createHash("sha256").update(opts.theme).digest()[0] % COVER_PALETTES.length
    ];
  const shapes: string[] = [
    `<rect x="0" y="0" width="612" height="792" fill="${pal.bg}"/>`,
    `<rect x="40" y="40" width="532" height="712" fill="${pal.panel}" stroke="${pal.accent}" stroke-width="6"/>`,
    `<text x="306" y="120" text-anchor="middle" ${FONT} font-size="14" fill="${pal.accent}">${escapeXml(opts.badge)}</text>`,
  ];
  let y = 260;
  for (const l of wrapLines(opts.title, 38, 460)) {
    shapes.push(
      `<text x="306" y="${y}" text-anchor="middle" ${FONT} font-size="36" fill="${pal.bg}">${escapeXml(l)}</text>`,
    );
    y += 46;
  }
  if (opts.subtitle) {
    y += 8;
    for (const l of wrapLines(opts.subtitle, 22, 440)) {
      shapes.push(
        `<text x="306" y="${y}" text-anchor="middle" ${FONT} font-size="18" fill="#333">${escapeXml(l)}</text>`,
      );
      y += 26;
    }
  }
  shapes.push(
    `<rect x="120" y="560" width="372" height="64" fill="${pal.bg}" rx="8"/>`,
    `<text x="306" y="592" text-anchor="middle" ${FONT} font-size="20" fill="${pal.panel}">${opts.pageCount} printable pages</text>`,
    `<text x="306" y="614" text-anchor="middle" ${FONT} font-size="11" fill="${pal.panel}">US Letter · classroom / homeschool license (draft)</text>`,
  );
  return wrapSvg(shapes);
}

/** Horizontal fraction bar (PDF renderer supports rects/lines only, no arcs). */
export function fractionBar(cx: number, cy: number, width: number, height: number, num: number, den: number): string {
  const x0 = cx - width / 2;
  const y0 = cy - height / 2;
  const parts: string[] = [
    `<rect x="${x0}" y="${y0}" width="${width}" height="${height}" fill="none" stroke="#111" stroke-width="1.5"/>`,
  ];
  const segW = width / den;
  for (let i = 0; i < den; i++) {
    const fill = i < num ? "#6baed6" : "#f0f0f0";
    parts.push(
      `<rect x="${x0 + i * segW}" y="${y0}" width="${segW}" height="${height}" fill="${fill}" stroke="#111" stroke-width="0.8"/>`,
    );
  }
  return parts.join("\n");
}
