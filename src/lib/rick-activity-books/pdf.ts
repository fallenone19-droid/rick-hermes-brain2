/**
 * KDP interior and cover PDFs: the real SVG pages rendered as vector PDF pages.
 */
import { svgPagesToPdf } from "../rick-pdf-render";
import { TRIM_POINTS } from "./contracts";

const SIZE = { width: TRIM_POINTS.width, height: TRIM_POINTS.height };

export function buildInteriorPdf(pageSvgs: string[], title?: string): Buffer {
  return svgPagesToPdf(pageSvgs, SIZE, { title });
}

export function buildCoverPdf(coverSvg: string, title?: string): Buffer {
  return svgPagesToPdf([coverSvg], SIZE, { title });
}

export function isPdfBuffer(buf: Buffer): boolean {
  return buf.length >= 5 && buf.subarray(0, 5).toString("utf8") === "%PDF-";
}
