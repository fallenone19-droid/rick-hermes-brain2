import assert from "node:assert/strict";
import { test } from "node:test";
import { inspectPdf, pdfQualityChecks, svgPagesToPdf, svgToContentStream } from "./index";

const SIZE = { width: 612, height: 792 };
const wrap = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 612 792">${body}</svg>`;

test("line coordinates (x1..y2) are rendered, not dropped", () => {
  const out = svgToContentStream(wrap(`<line x1="10" y1="20" x2="100" y2="20" stroke="#111" stroke-width="3"/>`), SIZE);
  assert.match(out, /10 -20 m\n100 -20 l\nS/);
});

test("missing required attribute and unsupported elements throw", () => {
  assert.throws(() => svgToContentStream(wrap(`<line x1="1" y1="2" x2="3" stroke="#000"/>`), SIZE), /missing required attribute "y2"/);
  assert.throws(() => svgToContentStream(wrap(`<polygon points="0,0 1,1 2,0"/>`), SIZE), /outside the supported subset/);
  assert.throws(() => svgToContentStream(wrap(`<path d="M 0 0 C 1 1 2 2 3 3" stroke="#000"/>`), SIZE), /path command not supported/);
});

function realPage(): string {
  const body: string[] = [`<rect x="36" y="36" width="540" height="720" fill="none" stroke="#111" stroke-width="2"/>`];
  for (let i = 0; i < 8; i++) body.push(`<circle cx="${100 + i * 40}" cy="200" r="10" fill="#111"/>`);
  body.push(`<text x="306" y="80" text-anchor="middle" font-size="20" fill="#111">Real &amp; page</text>`);
  return wrap(body.join(""));
}

test("a rendered PDF is structurally valid with the right page count", () => {
  const pdf = svgPagesToPdf([realPage(), realPage(), realPage()], SIZE, { title: "T" });
  const r = inspectPdf(pdf);
  assert.deepEqual(r.errors, []);
  assert.equal(r.pageCount, 3);
  assert.deepEqual(r.labelOnlyPages, []);
});

/** The shape the old builders wrote: object id 2 used twice, one label and a box per page. */
function oldPlaceholderPdf(pages: number): Buffer {
  let body = "%PDF-1.4\n1 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n";
  const ids: number[] = [];
  let n = 2;
  for (let i = 0; i < pages; i++) {
    const stream = `BT\n/F1 12 Tf\n50 742 Td\n(maze p${i + 1}) Tj\nET\n1 w\n36 36 540 720 re S`;
    body += `${n} 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`;
    body += `${n + 1} 0 obj\n<< /Type /Page /Parent 2 0 R /Contents ${n} 0 R >>\nendobj\n`;
    ids.push(n + 1);
    n += 2;
  }
  body += `2 0 obj\n<< /Type /Pages /Kids [ ${ids.map((i) => `${i} 0 R`).join(" ")} ] /Count ${pages} >>\nendobj\n`;
  body += `${n} 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\nxref\n0 1\n0000000000 65535 f \ntrailer\n<< /Size ${n + 1} /Root ${n} 0 R >>\nstartxref\n0\n%%EOF\n`;
  return Buffer.from(body, "utf8");
}

test("the old label-only placeholder PDFs fail every check", () => {
  const checks = pdfQualityChecks("interior", oldPlaceholderPdf(6), { minPages: 24, expectPages: 6 });
  const failed = checks.filter((c) => !c.pass).map((c) => c.id);
  assert.ok(failed.includes("interior_pdf_valid"), "malformed");
  assert.ok(failed.includes("interior_pdf_min_pages"), "too few pages");
});

test("label-only pages are caught in an otherwise valid PDF", () => {
  const labelPage = wrap(
    `<rect x="36" y="36" width="540" height="720" fill="none" stroke="#111" stroke-width="2"/><text x="50" y="50" font-size="12" fill="#000">maze p1</text>`,
  );
  const pdf = svgPagesToPdf([realPage(), labelPage, realPage()], SIZE);
  const r = inspectPdf(pdf);
  assert.equal(r.valid, true);
  assert.deepEqual(r.labelOnlyPages, [2]);
  const checks = pdfQualityChecks("x", pdf, { minPages: 1 });
  assert.equal(checks.find((c) => c.id === "x_pdf_no_label_only_pages")?.pass, false);
});

test("a truncated or corrupted PDF is malformed", () => {
  const pdf = svgPagesToPdf([realPage()], SIZE);
  assert.equal(inspectPdf(pdf.subarray(0, pdf.length - 20)).valid, false);
  const corrupted = Buffer.from(pdf.toString("latin1").replace("/Count 1", "/Count 2"), "latin1");
  assert.equal(inspectPdf(corrupted).valid, false);
});
