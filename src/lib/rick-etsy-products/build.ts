/**
 * Builds the three Etsy products as real files: an undated weekly planner (US Letter + A4 PDFs), a geometric wall-art set
 * (3 designs x 3 print sizes as print-ready PDFs), and a freelancer income & expense log (US Letter + A4 PDFs, plus a CSV
 * starter). Each product also gets listing preview images rendered from its real pages. Every product is checked against
 * the hard buyer bar by opening the files; a product that does not meet it is reported as failing and the run says so.
 * Nothing is listed, uploaded or published.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { svgPagesToPdf } from "../rick-pdf-render";
import type { ProductType } from "../rick-product-quality/bars";
import { buyerBarCheck } from "../rick-product-quality/pipeline-check";
import type { ProductFile } from "../rick-product-quality/inspect-product";
import { incomeLogPages } from "./income-log";
import { plannerPages } from "./planner";
import { DESIGNS, PRINT_SIZES, wallArtSvg } from "./wall-art";

const LETTER = { width: 612, height: 792 };
const A4 = { width: 595, height: 842 };

export type BuiltProduct = {
  key: "undated-weekly-planner" | "geometric-wall-art-set" | "freelancer-income-expense-log";
  type: ProductType;
  title: string;
  dir: string;
  files: string[];
  bar: { pass: boolean; detail: string };
};

export type EtsyProductsRun = { outputRoot: string; products: BuiltProduct[]; ok: boolean };

async function preview(svg: string, width = 900): Promise<Buffer> {
  return sharp(Buffer.from(svg)).resize({ width }).png().toBuffer();
}

/** A print file at 300 DPI: the page is `wIn` x `hIn` inches, so the PNG is wIn*300 x hIn*300 pixels. */
async function print300(svg: string, wIn: number, hIn: number): Promise<Buffer> {
  return sharp(Buffer.from(svg), { density: 300 }).resize({ width: wIn * 300, height: hIn * 300, fit: "fill" }).withMetadata({ density: 300 }).png({ compressionLevel: 9 }).toBuffer();
}

const LICENSE = [
  "Personal use license",
  "",
  "You may print this product for your own personal use, as many times as you like.",
  "You may not resell, share, redistribute or upload the files, in whole or in part, or use them in products you sell.",
  "All artwork and layouts are original to this shop.",
  "",
  "This is a digital product. Nothing is shipped. No refunds on digital downloads; contact the shop if a file will not open.",
].join("\n");

type Draft = { files: Array<{ path: string; data: Buffer | string }> };

function write(root: string, d: Draft): string[] {
  for (const f of d.files) {
    const full = path.join(root, f.path);
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, f.data);
  }
  return d.files.map((f) => f.path);
}

const asProductFiles = (d: Draft): ProductFile[] => d.files.map((f) => ({ path: f.path, data: typeof f.data === "string" ? undefined : f.path.endsWith(".pdf") ? f.data : undefined }));

export async function buildEtsyProducts(outputRoot: string): Promise<EtsyProductsRun> {
  const products: BuiltProduct[] = [];

  // 1. Planner
  {
    const pages = plannerPages();
    const d: Draft = {
      files: [
        { path: "planner-us-letter.pdf", data: svgPagesToPdf(pages, LETTER, { title: "Undated Weekly Planner (US Letter)" }) },
        { path: "planner-a4.pdf", data: svgPagesToPdf(pages, A4, { title: "Undated Weekly Planner (A4)", fit: "contain" }) },
        { path: "preview-1-cover.png", data: await preview(pages[0]) },
        { path: "preview-2-weekly-spread.png", data: await preview(pages[20]) },
        { path: "preview-3-monthly-overview.png", data: await preview(pages[4]) },
        { path: "preview-4-year-at-a-glance.png", data: await preview(pages[2]) },
        { path: "LICENSE.txt", data: LICENSE },
      ],
    };
    const dir = path.join(outputRoot, "undated-weekly-planner");
    const files = write(dir, d);
    const bar = buyerBarCheck(asProductFiles(d), "etsy_planner", { title: "Undated Weekly Planner" });
    products.push({ key: "undated-weekly-planner", type: "etsy_planner", title: "Undated Weekly Planner PDF, US Letter and A4", dir, files, bar });
  }

  // 2. Wall art
  {
    const d: Draft = { files: [] };
    for (const design of DESIGNS) {
      for (const size of PRINT_SIZES) {
        const svg = wallArtSvg(design, size);
        d.files.push({ path: `${design.slug}-${size.name}.pdf`, data: svgPagesToPdf([svg], { width: size.wIn * 72, height: size.hIn * 72 }, { title: `${design.title} ${size.name}` }) });
        d.files.push({ path: `${design.slug}-${size.name}-300dpi.png`, data: await print300(svg, size.wIn, size.hIn) });
      }
      d.files.push({ path: `preview-${design.slug}.png`, data: await preview(wallArtSvg(design, PRINT_SIZES[0]), 800) });
    }
    d.files.push({ path: "LICENSE.txt", data: LICENSE });
    const dir = path.join(outputRoot, "geometric-wall-art-set");
    const files = write(dir, d);
    const bar = buyerBarCheck(asProductFiles(d), "etsy_wall_art", { title: "Geometric Wall Art Set of 3" });
    products.push({ key: "geometric-wall-art-set", type: "etsy_wall_art", title: "Geometric Wall Art Set of 3, Printable Bauhaus Prints", dir, files, bar });
  }

  // 3. Income & expense log
  {
    const pages = incomeLogPages();
    const csv = ["date,type,from_or_vendor,description_or_category,amount", ",income,,,", ",expense,,,"].join("\n");
    const d: Draft = {
      files: [
        { path: "income-expense-log-us-letter.pdf", data: svgPagesToPdf(pages, LETTER, { title: "Freelancer Income & Expense Log (US Letter)" }) },
        { path: "income-expense-log-a4.pdf", data: svgPagesToPdf(pages, A4, { title: "Freelancer Income & Expense Log (A4)", fit: "contain" }) },
        { path: "starter-log.csv", data: csv },
        { path: "preview-1-cover.png", data: await preview(pages[0]) },
        { path: "preview-2-monthly-log.png", data: await preview(pages[3]) },
        { path: "preview-3-annual-summary.png", data: await preview(pages[2]) },
        { path: "LICENSE.txt", data: LICENSE },
      ],
    };
    const dir = path.join(outputRoot, "freelancer-income-expense-log");
    const files = write(dir, d);
    const bar = buyerBarCheck(asProductFiles(d), "etsy_income_log", { title: "Freelancer Income & Expense Log" });
    products.push({ key: "freelancer-income-expense-log", type: "etsy_income_log", title: "Freelancer Income & Expense Log Printable PDF, US Letter and A4", dir, files, bar });
  }

  return { outputRoot, products, ok: products.every((p) => p.bar.pass) };
}
