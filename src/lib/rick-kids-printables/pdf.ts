/**
 * Printable packs and cover previews: the real SVG pages rendered as vector PDF pages.
 */
import { svgPagesToPdf } from "../rick-pdf-render";
import { A4_POINTS, PAGE_POINTS } from "./contracts";

const SIZE = { width: PAGE_POINTS.width, height: PAGE_POINTS.height };

export function buildPrintablePdf(pageSvgs: string[], packTitle?: string): Buffer {
  return svgPagesToPdf(pageSvgs, SIZE, { title: packTitle });
}

/** A4 copy of the pack: each Letter-shaped page is scaled to fit and centred, never stretched. */
export function buildPrintablePdfA4(pageSvgs: string[], packTitle?: string): Buffer {
  return svgPagesToPdf(pageSvgs, { width: A4_POINTS.width, height: A4_POINTS.height }, { title: packTitle, fit: "contain" });
}

export function buildCoverPreviewPdf(coverSvg: string, title?: string): Buffer {
  return svgPagesToPdf([coverSvg], SIZE, { title });
}

/** Back, spine and front on one wide page. */
export function buildCoverWrapPdf(wrapSvg: string, size: { width: number; height: number }, title?: string): Buffer {
  return svgPagesToPdf([wrapSvg], size, { title });
}

export function isPdfBuffer(buf: Buffer): boolean {
  return buf.length >= 5 && buf.subarray(0, 5).toString("utf8") === "%PDF-";
}
