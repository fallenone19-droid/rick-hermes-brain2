/**
 * Facts about a product read from its REAL FILES. The buyer review used to accept facts typed in by the pipeline
 * (or none at all) and approve from listing text. This reads the folder a buyer would actually receive:
 * the PDFs are opened and inspected (page count, drawn pages, label-only pages, paper size, answer pages),
 * and files are counted by type. Nothing here trusts a manifest except the puzzle count, which cannot be read
 * from a PDF and is capped by the real page count and marked as unverified.
 */
import fs from "node:fs";
import path from "node:path";
import { inspectPdf } from "@/lib/rick-pdf-render/inspect-pdf";
import type { ProductFacts, ProductType } from "./bars";

export type InspectedProduct = {
  facts: ProductFacts;
  /** Plain-English things found while inspecting (also copied into facts.notes). */
  findings: string[];
  filesSeen: string[];
};

const MAX_FILES = 400;
/** A page that draws fewer than this many shapes and strings is a title or label page, not content. */
const CONTENT_PAGE_SUBSTANCE = 12;

function walk(dir: string, depth = 0, out: string[] = []): string[] {
  if (depth > 4 || out.length >= MAX_FILES) return out;
  let entries: fs.Dirent[] = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, depth + 1, out);
    else if (e.isFile()) out.push(full);
    if (out.length >= MAX_FILES) break;
  }
  return out;
}

const SIZES: Array<{ name: string; w: number; h: number }> = [
  { name: "A4", w: 595, h: 842 },
  { name: "US Letter", w: 612, h: 792 },
  { name: "A5", w: 420, h: 595 },
];

function paperSizesOf(text: string): string[] {
  const found = new Set<string>();
  for (const m of text.matchAll(/\/MediaBox \[\s*0 0 ([\d.]+) ([\d.]+)\s*\]/g)) {
    const w = Number(m[1]);
    const h = Number(m[2]);
    for (const s of SIZES) {
      if ((Math.abs(w - s.w) <= 2 && Math.abs(h - s.h) <= 2) || (Math.abs(w - s.h) <= 2 && Math.abs(h - s.w) <= 2)) found.add(s.name);
    }
  }
  return [...found];
}

export function inspectProductDir(dir: string, type: ProductType, opts: { title?: string; manifestPuzzleCount?: number | null } = {}): InspectedProduct {
  const findings: string[] = [];
  const files = fs.existsSync(dir) ? walk(dir) : [];
  const rel = (f: string) => path.relative(dir, f).replace(/\\/g, "/");
  const filesSeen = files.map(rel);
  const ext = (f: string) => path.extname(f).slice(1).toLowerCase();
  const fileTypes = [...new Set(files.map(ext).filter(Boolean))];

  if (!files.length) findings.push(`No product files found in ${dir}. A listing cannot be approved without the product behind it.`);

  const pdfs = files.filter((f) => ext(f) === "pdf");
  let gate: ProductFacts["qualityGate"] = pdfs.length ? "PASS" : "NOT_RUN";
  let interiorPages = 0;
  let contentPages = 0;
  let answerPages = false;
  const sizes = new Set<string>();
  for (const f of pdfs) {
    const buf = fs.readFileSync(f);
    const insp = inspectPdf(buf);
    const text = buf.toString("latin1");
    paperSizesOf(text).forEach((s) => sizes.add(s));
    const isCoverFile = /cover/i.test(path.basename(f));
    if (!insp.valid) {
      gate = "FAIL";
      findings.push(`${rel(f)} is not a valid PDF: ${insp.errors.slice(0, 2).join("; ")}`);
    }
    if (insp.labelOnlyPages.length) {
      gate = "FAIL";
      findings.push(`${rel(f)} has ${insp.labelOnlyPages.length} label-only or nearly empty page(s): ${insp.labelOnlyPages.slice(0, 5).join(", ")}`);
    }
    if (/answer/i.test(path.basename(f)) || /\((?:[^)]*\b)?Answers?\b[^)]*\) Tj/i.test(text)) answerPages = true;
    if (!isCoverFile && insp.pageCount > interiorPages) {
      interiorPages = insp.pageCount;
      contentPages = insp.pages.filter((p) => !p.labelOnly && p.substance >= CONTENT_PAGE_SUBSTANCE).length;
    }
  }

  const images = files.filter((f) => ["png", "jpg", "jpeg"].includes(ext(f)));
  const previewImageCount = images.filter((f) => /preview|thumb|mock/i.test(rel(f))).length || (images.length >= 3 ? images.length : 0);
  const hasCover = files.some((f) => /cover/i.test(path.basename(f)) && ["pdf", "png", "jpg", "jpeg"].includes(ext(f)));
  const hasAnswerKey = answerPages || files.some((f) => /answer/i.test(rel(f)));

  const notes: string[] = [];
  let puzzleCount: number | undefined;
  if (opts.manifestPuzzleCount != null && Number.isFinite(opts.manifestPuzzleCount)) {
    puzzleCount = Math.max(0, Math.min(opts.manifestPuzzleCount, contentPages));
    notes.push(
      opts.manifestPuzzleCount > contentPages
        ? `The manifest claims ${opts.manifestPuzzleCount} puzzles but the interior has only ${contentPages} real content pages, so the count was capped.`
        : "Puzzle count comes from the pipeline manifest and is capped by the real page count; it is not verified from the pages.",
    );
  }

  const facts: ProductFacts = {
    type,
    title: opts.title || path.basename(dir),
    pageCount: interiorPages,
    contentPages,
    puzzleCount,
    hasAnswerKey,
    hasCover,
    paperSizes: [...sizes],
    previewImageCount,
    fileTypes,
    qualityGate: gate,
    notes: [...notes, ...findings],
  };
  return { facts, findings, filesSeen };
}
