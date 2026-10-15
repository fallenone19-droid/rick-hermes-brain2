/**
 * Pipeline 1 (worksheets) and pipeline 2 (activities) — procedural SVG pages.
 */
import { createHash } from "node:crypto";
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

export function worksheetSvg(opts: {
  theme: string;
  pageIndex: number;
  kind: WorksheetPageKind;
}): string {
  const label = `${opts.kind.replace("_", " ")} — ${opts.theme}`;
  const shapes: string[] = [
    `<rect x="36" y="36" width="540" height="720" fill="none" stroke="#111" stroke-width="2"/>`,
    `<text x="306" y="72" text-anchor="middle" font-family="Helvetica,sans-serif" font-size="16" fill="#222">${escapeXml(label)}</text>`,
  ];
  if (opts.kind === "counting") {
    for (let i = 0; i < 5 + (opts.pageIndex % 4); i++) {
      const x = 120 + i * 70;
      shapes.push(
        `<circle cx="${x}" cy="200" r="22" fill="none" stroke="#000" stroke-width="2"/>`,
      );
    }
    shapes.push(
      `<text x="306" y="320" text-anchor="middle" font-family="Helvetica,sans-serif" font-size="18">Count: ______</text>`,
    );
  } else if (opts.kind === "tracing") {
    shapes.push(
      `<text x="120" y="220" font-family="Helvetica,sans-serif" font-size="48" fill="none" stroke="#999" stroke-width="1.5">Aa Bb</text>`,
      `<text x="120" y="300" font-family="Helvetica,sans-serif" font-size="14">Trace the letters.</text>`,
    );
  } else {
    shapes.push(
      `<rect x="100" y="180" width="80" height="80" fill="none" stroke="#000" stroke-width="2"/>`,
      `<rect x="320" y="180" width="80" height="80" fill="none" stroke="#000" stroke-width="2"/>`,
      `<text x="306" y="320" text-anchor="middle" font-family="Helvetica,sans-serif" font-size="16">Draw a line to match.</text>`,
    );
  }
  return wrapSvg(shapes);
}

export function activitySvg(opts: {
  theme: string;
  pageIndex: number;
  kind: ActivityPageKind;
}): string {
  const label = `${opts.kind.replace("_", " ")} — ${opts.theme}`;
  const shapes: string[] = [
    `<rect x="36" y="36" width="540" height="720" fill="none" stroke="#111" stroke-width="2"/>`,
    `<text x="306" y="72" text-anchor="middle" font-family="Helvetica,sans-serif" font-size="16" fill="#222">${escapeXml(label)}</text>`,
  ];
  if (opts.kind === "maze") {
    shapes.push(
      `<path d="M 80 150 L 520 150 L 520 650 L 80 650 Z" fill="none" stroke="#000" stroke-width="2"/>`,
      `<path d="M 100 170 L 480 170 L 480 400 L 200 400 L 200 620 L 460 620" fill="none" stroke="#000" stroke-width="2.5"/>`,
      `<text x="306" y="700" text-anchor="middle" font-family="Helvetica,sans-serif" font-size="12">Find the path!</text>`,
    );
  } else if (opts.kind === "connect_dots") {
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2;
      const x = 306 + Math.cos(angle) * (80 + i * 6);
      const y = 380 + Math.sin(angle) * (60 + i * 5);
      shapes.push(
        `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4" fill="#000"/>`,
        `<text x="${(x + 8).toFixed(1)}" y="${(y - 8).toFixed(1)}" font-size="10">${i + 1}</text>`,
      );
    }
  } else {
    shapes.push(
      `<circle cx="180" cy="280" r="40" fill="none" stroke="#000" stroke-width="2"/>`,
      `<circle cx="420" cy="280" r="40" fill="none" stroke="#000" stroke-width="2"/>`,
      `<text x="306" y="400" text-anchor="middle" font-family="Helvetica,sans-serif" font-size="14">Circle the matching pair.</text>`,
    );
  }
  return wrapSvg(shapes);
}

function wrapSvg(shapes: string[]): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 612 792" width="612" height="792">
${shapes.join("\n")}
</svg>`;
}
