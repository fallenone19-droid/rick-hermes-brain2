/**
 * Tiny SVG helpers for the Etsy product pages. Only the subset the PDF renderer supports:
 * rect, circle, line, path (M L H V Z), text. Colours are hex. Fonts are Helvetica.
 */
export const PAL = {
  paper: "#fbf8f3",
  ink: "#2b2b2b",
  soft: "#6b6b6b",
  grid: "#d8d2c8",
  line: "#e3ded4",
  green: "#3d6b5e",
  clay: "#c9764a",
  sand: "#e8d9bd",
  blue: "#2f4b6b",
  gold: "#d9a441",
  white: "#ffffff",
} as const;

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const n = (v: number) => Math.round(v * 100) / 100;

export function svgPage(inner: string, w = 612, h = 792, bg: string = PAL.paper): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">\n<rect x="0" y="0" width="${w}" height="${h}" fill="${bg}"/>\n${inner}\n</svg>`;
}

export function rect(x: number, y: number, w: number, h: number, o: { fill?: string; stroke?: string; sw?: number } = {}): string {
  return `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${o.fill ?? "none"}"${o.stroke ? ` stroke="${o.stroke}" stroke-width="${o.sw ?? 1}"` : ""}/>`;
}

export function circle(cx: number, cy: number, r: number, o: { fill?: string; stroke?: string; sw?: number } = {}): string {
  return `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(r)}" fill="${o.fill ?? "none"}"${o.stroke ? ` stroke="${o.stroke}" stroke-width="${o.sw ?? 1}"` : ""}/>`;
}

export function line(x1: number, y1: number, x2: number, y2: number, o: { stroke?: string; sw?: number } = {}): string {
  return `<line x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}" stroke="${o.stroke ?? PAL.line}" stroke-width="${o.sw ?? 0.75}"/>`;
}

/** Closed polygon from points. */
export function poly(points: Array<[number, number]>, fill: string): string {
  const d = points.map(([x, y], i) => `${i ? "L" : "M"} ${n(x)} ${n(y)}`).join(" ") + " Z";
  return `<path d="${d}" fill="${fill}"/>`;
}

export function text(x: number, y: number, s: string, o: { size?: number; anchor?: "start" | "middle" | "end"; fill?: string; bold?: boolean } = {}): string {
  const fill = o.fill ?? PAL.ink;
  return `<text x="${n(x)}" y="${n(y)}" font-family="Helvetica,Arial,sans-serif" font-size="${o.size ?? 12}" text-anchor="${o.anchor ?? "start"}" fill="${fill}"${o.bold ? ` stroke="${fill}" stroke-width="0.35"` : ""}>${esc(s)}</text>`;
}

/** Checkbox square. */
export function box(x: number, y: number, s = 9): string {
  return rect(x, y, s, s, { stroke: PAL.soft, sw: 0.75 });
}

/** A header band across the top of a page. */
export function band(title: string, right = "", w = 612, h = 52): string {
  return [rect(0, 0, w, h, { fill: PAL.green }), text(36, 33, title, { size: 20, fill: PAL.white, bold: true }), right ? text(w - 36, 32, right, { size: 11, fill: PAL.sand, anchor: "end" }) : ""].join("\n");
}

/** Evenly spaced horizontal ruled lines. */
export function ruled(x1: number, x2: number, y0: number, y1: number, gap: number, stroke: string = PAL.line): string {
  const out: string[] = [];
  for (let y = y0; y <= y1 + 0.01; y += gap) out.push(line(x1, y, x2, y, { stroke }));
  return out.join("\n");
}
