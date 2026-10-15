/**
 * Minimal PDF writer for KDP draft interiors and covers.
 */
import { TRIM_POINTS } from "./contracts";

function pdfEscape(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function buildCoverStream(title: string, subtitle?: string | null): string {
  const { width, height } = TRIM_POINTS;
  const lines = [
    "BT",
    "/F1 22 Tf",
    `72 ${height - 120} Td`,
    `(${pdfEscape(title)}) Tj`,
    "ET",
  ];
  if (subtitle) {
    lines.push(
      "BT",
      "/F1 14 Tf",
      `72 ${height - 150} Td`,
      `(${pdfEscape(subtitle)}) Tj`,
      "ET",
    );
  }
  lines.push("0.5 w", `36 36 ${width - 72} ${height - 72} re S`);
  lines.push("BT", "/F1 10 Tf", `72 72 Td`, `(DRAFT — not for KDP upload) Tj`, "ET");
  return lines.join("\n");
}

function buildPlaceholderPageStream(label: string): string {
  const { height } = TRIM_POINTS;
  return [
    "BT",
    "/F1 12 Tf",
    `50 ${height - 50} Td`,
    `(${pdfEscape(label)}) Tj`,
    "ET",
    "1 w",
    "36 36 540 720 re S",
  ].join("\n");
}

function assemblePdf(pageStreams: string[]): Buffer {
  const objects: string[] = [];
  const pageObjectIds: number[] = [];
  let nextId = 1;
  const fontId = nextId++;
  objects.push(`${fontId} 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`);

  for (const stream of pageStreams) {
    const contentId = nextId++;
    const pageId = nextId++;
    const len = Buffer.byteLength(stream, "utf8");
    objects.push(
      `${contentId} 0 obj\n<< /Length ${len} >>\nstream\n${stream}\nendstream\nendobj\n`,
    );
    objects.push(
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${TRIM_POINTS.width} ${TRIM_POINTS.height}] /Contents ${contentId} 0 R /Resources << /Font << /F1 ${fontId} 0 R >> >> >>\nendobj\n`,
    );
    pageObjectIds.push(pageId);
  }

  const kids = pageObjectIds.map((id) => `${id} 0 R`).join(" ");
  const pagesObj = `2 0 obj\n<< /Type /Pages /Kids [ ${kids} ] /Count ${pageObjectIds.length} >>\nendobj\n`;
  const catalogId = nextId++;
  objects.push(pagesObj);
  objects.push(`${catalogId} 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`);

  let body = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(body, "utf8"));
    body += obj;
  }
  const xrefStart = Buffer.byteLength(body, "utf8");
  body += `xref\n0 ${objects.length + 1}\n`;
  body += "0000000000 65535 f \n";
  for (let i = 1; i < offsets.length; i++) {
    body += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  body += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\n`;
  body += `startxref\n${xrefStart}\n%%EOF\n`;
  return Buffer.from(body, "utf8");
}

export function buildInteriorPdf(pageLabels: string[]): Buffer {
  const streams = pageLabels.map((label) => buildPlaceholderPageStream(label));
  return assemblePdf(streams);
}

export function buildCoverPdf(title: string, subtitle?: string | null): Buffer {
  return assemblePdf([buildCoverStream(title, subtitle)]);
}

export function isPdfBuffer(buf: Buffer): boolean {
  return buf.length >= 5 && buf.subarray(0, 5).toString("utf8") === "%PDF-";
}
