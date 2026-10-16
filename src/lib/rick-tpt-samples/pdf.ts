import { svgPagesToPdf } from "../rick-pdf-render";
import { PAGE_POINTS } from "./contracts";

const SIZE = { width: PAGE_POINTS.width, height: PAGE_POINTS.height };

export function buildPrintablePdf(pageSvgs: string[], title?: string): Buffer {
  return svgPagesToPdf(pageSvgs, SIZE, { title });
}

export function buildCoverPreviewPdf(coverSvg: string, title?: string): Buffer {
  return svgPagesToPdf([coverSvg], SIZE, { title });
}

export function isPdfBuffer(buf: Buffer): boolean {
  return buf.length >= 5 && buf.subarray(0, 5).toString("utf8") === "%PDF-";
}
