/**
 * Structural check of a PDF buffer for the product quality gates.
 * Catches malformed files (bad xref, duplicate object ids, wrong page count) and
 * label-only pages (a text label in a box is not a product page).
 */

export type PdfPageReport = {
  index: number;
  /** Path/shape operators on the page (m, l, c, re). */
  shapeOps: number;
  /** Text strings shown on the page. */
  textStrings: number;
  /** shapeOps + textStrings. */
  substance: number;
  labelOnly: boolean;
};

export type PdfInspection = {
  valid: boolean;
  errors: string[];
  pageCount: number;
  pages: PdfPageReport[];
  labelOnlyPages: number[];
};

/** A real puzzle/worksheet/cover page draws far more than a border and a title. */
export const MIN_PAGE_SUBSTANCE = 6;

const LABEL_RE = /^[a-z_ ]+ p\d+( \(answer\))?$/i;

function objectBody(text: string, id: number): string | null {
  const m = new RegExp(`(?:^|\\n)${id} 0 obj\\n([\\s\\S]*?)\\nendobj`).exec(text);
  return m ? m[1] : null;
}

export function inspectPdf(buf: Buffer): PdfInspection {
  const errors: string[] = [];
  const text = buf.toString("latin1");
  const fail = (msg: string) => errors.push(msg);

  if (!text.startsWith("%PDF-")) fail("missing %PDF- header");
  if (!/%%EOF\s*$/.test(text)) fail("missing %%EOF trailer");

  // Duplicate object ids are what the old builders produced (object 2 twice).
  const ids = [...text.matchAll(/(?:^|\n)(\d+) 0 obj\n/g)].map((m) => Number(m[1]));
  const seen = new Set<number>();
  for (const id of ids) {
    if (seen.has(id)) fail(`duplicate object id ${id}`);
    seen.add(id);
  }

  // xref table must point at the real objects.
  const sx = /startxref\n(\d+)\n%%EOF/.exec(text);
  if (!sx) {
    fail("missing startxref");
  } else {
    const at = Number(sx[1]);
    if (text.slice(at, at + 4) !== "xref") {
      fail("startxref does not point at the xref table");
    } else {
      const head = /^xref\n0 (\d+)\n/.exec(text.slice(at));
      if (!head) {
        fail("xref header malformed");
      } else {
        const count = Number(head[1]);
        const rows = text.slice(at + head[0].length).split("\n").slice(0, count);
        if (count !== (ids.length ? Math.max(...ids) + 1 : 0)) fail("xref size does not match object count");
        rows.forEach((row, id) => {
          if (id === 0) return;
          const m = /^(\d{10}) (\d{5}) n $/.exec(row);
          if (!m) {
            fail(`xref entry ${id} malformed`);
            return;
          }
          if (!text.startsWith(`${id} 0 obj`, Number(m[1]))) fail(`xref entry ${id} points at the wrong offset`);
        });
      }
    }
  }

  // Catalog -> Pages -> pages.
  const root = /\/Root (\d+) 0 R/.exec(text);
  const catalog = root ? objectBody(text, Number(root[1])) : null;
  const pagesRef = catalog ? /\/Pages (\d+) 0 R/.exec(catalog) : null;
  const pagesObj = pagesRef ? objectBody(text, Number(pagesRef[1])) : null;
  const pageReports: PdfPageReport[] = [];
  let pageCount = 0;
  if (!pagesObj) {
    fail("no readable Catalog/Pages tree");
  } else {
    const kids = [...(/\/Kids \[([^\]]*)\]/.exec(pagesObj)?.[1] ?? "").matchAll(/(\d+) 0 R/g)].map((m) => Number(m[1]));
    const declared = Number(/\/Count (\d+)/.exec(pagesObj)?.[1] ?? -1);
    pageCount = kids.length;
    if (declared !== kids.length) fail(`Pages /Count ${declared} does not match ${kids.length} kids`);
    kids.forEach((pid, index) => {
      const page = objectBody(text, pid);
      const cref = page ? /\/Contents (\d+) 0 R/.exec(page) : null;
      if (!page || !/\/Type \/Page\b/.test(page) || !cref) {
        fail(`page ${index + 1} is not a readable page object`);
        return;
      }
      const cobj = objectBody(text, Number(cref[1]));
      const sm = cobj ? /<< \/Length (\d+) >>\nstream\n([\s\S]*)\nendstream$/.exec(cobj) : null;
      if (!sm) {
        fail(`page ${index + 1} content stream unreadable`);
        return;
      }
      const stream = sm[2];
      if (Buffer.byteLength(stream, "latin1") !== Number(sm[1])) fail(`page ${index + 1} stream length wrong`);
      const shapeOps = (stream.match(/ (m|l|c|re)$/gm) ?? []).length;
      const strings = [...stream.matchAll(/^\((.*)\) Tj$/gm)].map((m) => m[1]);
      const substance = shapeOps + strings.length;
      const labelOnly =
        substance < MIN_PAGE_SUBSTANCE || (strings.length > 0 && strings.every((s) => LABEL_RE.test(s)) && shapeOps <= 4);
      pageReports.push({ index: index + 1, shapeOps, textStrings: strings.length, substance, labelOnly });
    });
  }

  return {
    valid: errors.length === 0,
    errors,
    pageCount,
    pages: pageReports,
    labelOnlyPages: pageReports.filter((p) => p.labelOnly).map((p) => p.index),
  };
}

export type PdfBar = {
  /** Fewest pages the product type needs (KDP paperback: 24). */
  minPages: number;
  /** Exact page count when the file must match what the manifest claims. */
  expectPages?: number;
};

export type PdfQualityCheck = { id: string; pass: boolean; detail: string };

/** The three failures every product PDF must be checked for. */
export function pdfQualityChecks(name: string, buf: Buffer, bar: PdfBar): PdfQualityCheck[] {
  const r = inspectPdf(buf);
  const checks: PdfQualityCheck[] = [
    {
      id: `${name}_pdf_valid`,
      pass: r.valid,
      detail: r.valid ? "PDF structure valid" : `malformed PDF: ${r.errors.slice(0, 3).join("; ")}`,
    },
    {
      id: `${name}_pdf_min_pages`,
      pass: r.pageCount >= bar.minPages,
      detail: `pages=${r.pageCount} min=${bar.minPages}`,
    },
    {
      id: `${name}_pdf_no_label_only_pages`,
      pass: r.labelOnlyPages.length === 0,
      detail: r.labelOnlyPages.length ? `label-only pages: ${r.labelOnlyPages.slice(0, 10).join(", ")}` : "every page has real content",
    },
  ];
  if (bar.expectPages !== undefined) {
    checks.push({
      id: `${name}_pdf_matches_manifest`,
      pass: r.pageCount === bar.expectPages,
      detail: `pdf pages=${r.pageCount} manifest pages=${bar.expectPages}`,
    });
  }
  return checks;
}
