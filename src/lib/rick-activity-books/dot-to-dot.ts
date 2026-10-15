/**
 * Dot-to-dot pictures. Each shape is a closed outline defined by hand (and a few curves);
 * long edges get extra dots so the numbers are close enough to follow. `verifyDotToDot` checks
 * the outline does not cross itself, dots are not crowded, and the picture fits the page.
 */
import { verification, type Verification } from "./rng";

export type Pt = [number, number];

/** Shape coordinates live in a 400 x 400 box (y down). */
/** Evenly spaced points along a closed curve (by arc length). */
function resampleEven(curve: Pt[], n: number): Pt[] {
  const seg: number[] = [];
  let total = 0;
  for (let i = 0; i < curve.length; i++) {
    const a = curve[i];
    const b = curve[(i + 1) % curve.length];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    seg.push(d);
    total += d;
  }
  const out: Pt[] = [];
  let i = 0;
  let acc = 0;
  for (let k = 0; k < n; k++) {
    const target = (total * k) / n;
    while (acc + seg[i] < target) {
      acc += seg[i];
      i++;
    }
    const a = curve[i];
    const b = curve[(i + 1) % curve.length];
    const f = (target - acc) / seg[i];
    out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
  }
  return out;
}

function heart(): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i < 400; i++) {
    const t = (i / 400) * Math.PI * 2;
    const x = 16 * Math.sin(t) ** 3;
    const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    pts.push([200 + x * 11.5, 190 - y * 11.5]);
  }
  return resampleEven(pts, 34);
}

function star5(): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 195 : 80;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    pts.push([200 + Math.cos(a) * r, 210 + Math.sin(a) * r]);
  }
  return pts;
}

export const DOT_SHAPES: { name: string; label: string; pts: () => Pt[]; densify: number }[] = [
  { name: "heart", label: "heart", pts: heart, densify: 0 },
  { name: "star", label: "star", pts: star5, densify: 60 },
  {
    name: "house",
    label: "house",
    densify: 55,
    pts: () => [[40, 370], [40, 200], [90, 160], [90, 60], [140, 60], [140, 120], [200, 70], [360, 200], [360, 370], [250, 370], [250, 260], [150, 260], [150, 370]],
  },
  {
    name: "fish",
    label: "fish",
    densify: 55,
    pts: () => [[30, 200], [70, 150], [130, 112], [200, 100], [265, 120], [315, 165], [335, 190], [395, 120], [375, 200], [395, 280], [335, 210], [315, 245], [265, 282], [200, 300], [130, 288], [70, 250]],
  },
  {
    name: "tree",
    label: "pine tree",
    densify: 55,
    pts: () => [[200, 20], [285, 130], [245, 130], [325, 235], [275, 235], [360, 340], [230, 340], [230, 395], [170, 395], [170, 340], [40, 340], [125, 235], [75, 235], [155, 130], [115, 130]],
  },
  {
    name: "sailboat",
    label: "sailboat",
    densify: 55,
    pts: () => [[35, 300], [185, 300], [185, 35], [340, 265], [205, 265], [205, 300], [365, 300], [305, 375], [95, 375]],
  },
  {
    name: "rocket",
    label: "rocket",
    densify: 55,
    pts: () => [[200, 15], [255, 90], [255, 270], [330, 340], [330, 395], [255, 345], [235, 395], [165, 395], [145, 345], [70, 395], [70, 340], [145, 270], [145, 90]],
  },
  {
    name: "crown",
    label: "crown",
    densify: 55,
    pts: () => [[40, 330], [30, 120], [120, 210], [200, 70], [280, 210], [370, 120], [360, 330]],
  },
];

function densifyPolygon(pts: Pt[], maxGap: number): Pt[] {
  if (!maxGap) return pts;
  const out: Pt[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const parts = Math.max(1, Math.ceil(d / maxGap));
    for (let k = 0; k < parts; k++) out.push([a[0] + ((b[0] - a[0]) * k) / parts, a[1] + ((b[1] - a[1]) * k) / parts]);
  }
  return out;
}

function ccw(a: Pt, b: Pt, c: Pt): number {
  return (c[1] - a[1]) * (b[0] - a[0]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function segmentsCross(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  return ccw(a, c, d) * ccw(b, c, d) < 0 && ccw(a, b, c) * ccw(a, b, d) < 0;
}

export type DotPicture = { name: string; label: string; dots: Pt[]; verification: Verification };

export function verifyDotToDot(dots: Pt[]): Verification {
  let crossings = 0;
  for (let i = 0; i < dots.length; i++)
    for (let j = i + 2; j < dots.length; j++) {
      if (i === 0 && j === dots.length - 1) continue;
      if (segmentsCross(dots[i], dots[(i + 1) % dots.length], dots[j], dots[(j + 1) % dots.length])) crossings++;
    }
  let minGap = Infinity;
  for (let i = 0; i < dots.length; i++)
    for (let j = i + 1; j < dots.length; j++) minGap = Math.min(minGap, Math.hypot(dots[i][0] - dots[j][0], dots[i][1] - dots[j][1]));
  const xs = dots.map((d) => d[0]);
  const ys = dots.map((d) => d[1]);
  const inPage = Math.min(...xs) >= 60 && Math.max(...xs) <= 552 && Math.min(...ys) >= 130 && Math.max(...ys) <= 720;
  return verification([
    { id: "dots_count", pass: dots.length >= 20 && dots.length <= 60, detail: `dots=${dots.length} (20 to 60)` },
    { id: "dots_outline_does_not_cross", pass: crossings === 0, detail: `crossings=${crossings}` },
    { id: "dots_not_crowded", pass: minGap >= 14, detail: `closest dots ${minGap.toFixed(1)} pt apart (min 14)` },
    { id: "dots_fit_page", pass: inPage, detail: inPage ? "picture fits inside the page border" : "picture leaves the page" },
  ]);
}

export function generateDotToDot(variant: number): DotPicture {
  const shape = DOT_SHAPES[variant % DOT_SHAPES.length];
  const raw = densifyPolygon(shape.pts(), shape.densify);
  // Place the 400 x 400 box in the middle of the page; scale up a little.
  const scale = 1.1;
  const dots: Pt[] = raw.map(([x, y]) => [Math.round((306 + (x - 200) * scale) * 10) / 10, Math.round((440 + (y - 200) * scale) * 10) / 10]);
  return { name: shape.name, label: shape.label, dots, verification: verifyDotToDot(dots) };
}

export type DotPlacement = { cx?: number; cy?: number; scale?: number; numbers?: boolean };

export function dotToDotShapes(pic: DotPicture, answer: boolean, place: DotPlacement = {}): string[] {
  const out: string[] = [];
  const scale = place.scale ?? 1;
  const cx = place.cx ?? 306;
  const cy = place.cy ?? 440;
  const dots: Pt[] = pic.dots.map(([x, y]) => [Math.round((cx + (x - 306) * scale) * 10) / 10, Math.round((cy + (y - 440) * scale) * 10) / 10]);
  if (answer) {
    const d = dots.map(([x, y], i) => `${i === 0 ? "M" : "L"} ${x} ${y}`).join(" ");
    out.push(`<path d="${d} Z" fill="none" stroke="#c00" stroke-width="${scale < 1 ? 1.5 : 2.5}"/>`);
  }
  if (place.numbers === false) return out;
  dots.forEach(([x, y], i) => {
    out.push(`<circle cx="${x}" cy="${y}" r="3.5" fill="#111"/>`);
    // Number sits away from the picture centre so it does not hide the next dot.
    const dx = x >= cx ? 7 : -7;
    out.push(`<text x="${x + dx}" y="${y - 6}" text-anchor="${x >= cx ? "start" : "end"}" font-family="Helvetica,sans-serif" font-size="11" fill="#222">${i + 1}</text>`);
  });
  return out;
}
