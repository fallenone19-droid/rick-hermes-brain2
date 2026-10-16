import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs, { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { inspectPdf } from "../rick-pdf-render";
import { evaluateBar } from "../rick-product-quality/bars";
import { inspectProductDir } from "../rick-product-quality/inspect-product";
import { buyerBarCheck } from "../rick-product-quality/pipeline-check";
import { makePdf } from "../rick-product-quality/test-pdf";
import { reviewListingAsBuyer } from "../rick-supervisor-buyer-review/supervisor";
import { buildEtsyProducts } from "./build";
import { plannerPages } from "./planner";
import { incomeLogPages } from "./income-log";

const root = mkdtempSync(path.join(tmpdir(), "etsy-products-"));
const made: string[] = [root];
after(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));
const sha = (f: string) => createHash("sha256").update(readFileSync(f)).digest("hex");

describe("the three Etsy products are real files", async () => {
  const run = await buildEtsyProducts(root);
  const dir = (k: string) => run.products.find((p) => p.key === k)!.dir;

  it("all three meet the hard buyer bar when the files are opened", () => {
    assert.equal(run.products.length, 3);
    for (const p of run.products) assert.equal(p.bar.pass, true, `${p.key}: ${p.bar.detail}`);
    assert.equal(run.ok, true);
  });

  it("planner: Letter and A4 PDFs, valid, 75 real pages, no label-only pages, previews are real PNGs", () => {
    const d = dir("undated-weekly-planner");
    for (const [f, mb] of [["planner-us-letter.pdf", "0 0 612 792"], ["planner-a4.pdf", "0 0 595 842"]]) {
      const buf = readFileSync(path.join(d, f));
      const r = inspectPdf(buf);
      assert.equal(r.valid, true, `${f}: ${r.errors.join("; ")}`);
      assert.equal(r.pageCount, plannerPages().length);
      assert.equal(r.pageCount, 75);
      assert.deepEqual(r.labelOnlyPages, []);
      assert.ok(r.pages.every((p) => p.substance >= 12), "every page draws real content");
      assert.match(buf.toString("latin1"), new RegExp(`/MediaBox \\[${mb}\\]`));
    }
    const previews = readdirSync(d).filter((f) => f.startsWith("preview-"));
    assert.equal(previews.length, 4);
    for (const f of previews) {
      const b = readFileSync(path.join(d, f));
      assert.equal(b.subarray(1, 4).toString(), "PNG");
      assert.ok(b.length > 10_000, `${f} is a real image`);
    }
  });

  it("wall art: 3 different designs x 3 print sizes, each PDF exactly the print size, nothing stretched", () => {
    const d = dir("geometric-wall-art-set");
    const pdfs = readdirSync(d).filter((f) => f.endsWith(".pdf"));
    assert.equal(pdfs.length, 9);
    const expect: Record<string, string> = { "8x10": "0 0 576 720", "11x14": "0 0 792 1008", "16x20": "0 0 1152 1440" };
    for (const f of pdfs) {
      const size = /(\d+x\d+)\.pdf$/.exec(f)![1];
      assert.match(readFileSync(path.join(d, f)).toString("latin1"), new RegExp(`/MediaBox \\[${expect[size]}\\]`), f);
      assert.equal(inspectPdf(readFileSync(path.join(d, f))).valid, true, f);
    }
    const eight = pdfs.filter((f) => f.endsWith("8x10.pdf")).map((f) => sha(path.join(d, f)));
    assert.equal(new Set(eight).size, 3, "the three designs are different");
    const facts = inspectProductDir(d, "etsy_wall_art").facts;
    assert.equal(facts.designCount, 3);
    assert.equal(facts.printSizes?.length, 3);
  });

  it("income log: Letter and A4, a starter CSV, 12 monthly logs plus summary, categories, mileage and tax worksheet", () => {
    const d = dir("freelancer-income-expense-log");
    const n = incomeLogPages().length;
    assert.equal(n, 19);
    for (const f of ["income-expense-log-us-letter.pdf", "income-expense-log-a4.pdf"]) {
      const r = inspectPdf(readFileSync(path.join(d, f)));
      assert.equal(r.valid, true);
      assert.equal(r.pageCount, n);
      assert.deepEqual(r.labelOnlyPages, []);
    }
    assert.match(readFileSync(path.join(d, "starter-log.csv"), "utf8"), /^date,type,/);
  });

  it("the bar really bites on REAL bad folders: Letter only, label-only pages, a thin planner, three copies of one design", () => {
    const copyDir = (key: string, drop: (f: string) => boolean = () => false) => {
      const to = mkdtempSync(path.join(tmpdir(), "etsy-bad-"));
      made.push(to);
      for (const f of readdirSync(dir(key))) if (!drop(f)) fs.copyFileSync(path.join(dir(key), f), path.join(to, f));
      return to;
    };
    const bar = (d: string, type: "etsy_planner" | "etsy_wall_art" | "etsy_income_log") => buyerBarCheck(inspectProductDir(d, type).facts ? readFiles(d) : [], type);
    const readFiles = (d: string) => readdirSync(d).map((f) => ({ path: f, data: f.endsWith(".pdf") ? readFileSync(path.join(d, f)) : undefined }));
    // only the Letter planner
    const letterOnly = copyDir("undated-weekly-planner", (f) => f.includes("a4"));
    assert.match(bar(letterOnly, "etsy_planner").detail, /paper_sizes/);
    // the 10-15 kind of file: a planner whose pages are labels
    const labels = copyDir("undated-weekly-planner", (f) => f.endsWith(".pdf"));
    fs.writeFileSync(path.join(labels, "planner-us-letter.pdf"), makePdf(75, { label: true }));
    fs.writeFileSync(path.join(labels, "planner-a4.pdf"), makePdf(75, { label: true, box: [595, 842] }));
    assert.match(bar(labels, "etsy_planner").detail, /file_quality_gate/);
    // a 5-page "planner" in both sizes
    const thin = copyDir("undated-weekly-planner", (f) => f.endsWith(".pdf"));
    fs.writeFileSync(path.join(thin, "planner-us-letter.pdf"), makePdf(5));
    fs.writeFileSync(path.join(thin, "planner-a4.pdf"), makePdf(5, { box: [595, 842] }));
    const thinBar = bar(thin, "etsy_planner");
    assert.equal(thinBar.pass, false);
    assert.match(thinBar.detail, /content_pages.*at least 60/);
    // one design copied three times under three names
    const dup = copyDir("geometric-wall-art-set", (f) => /design-[23]/.test(f));
    for (const size of ["8x10", "11x14", "16x20"]) for (const n of [2, 3]) fs.copyFileSync(path.join(dup, `design-1-bauhaus-sun-${size}.pdf`), path.join(dup, `design-${n}-copy-${size}.pdf`));
    const dupFacts = inspectProductDir(dup, "etsy_wall_art").facts;
    assert.equal(dupFacts.designCount, 1, "three copies of one design are one design");
    assert.match(bar(dup, "etsy_wall_art").detail, /design_count/);
    // the real set is 3 designs
    assert.equal(inspectProductDir(dir("geometric-wall-art-set"), "etsy_wall_art").facts.designCount, 3);
    // a log with the A4 file removed
    const logNoA4 = copyDir("freelancer-income-expense-log", (f) => f.includes("a4"));
    assert.match(bar(logNoA4, "etsy_income_log").detail, /paper_sizes/);
  });

  it("wall art ships 300 DPI PNGs: 2400x3000, 3300x4200 and 4800x6000 pixels", async () => {
    const sharp = (await import("sharp")).default;
    const d = dir("geometric-wall-art-set");
    const pngs = readdirSync(d).filter((f) => f.endsWith("-300dpi.png"));
    assert.equal(pngs.length, 9);
    const want: Record<string, [number, number]> = { "8x10": [2400, 3000], "11x14": [3300, 4200], "16x20": [4800, 6000] };
    for (const f of pngs) {
      const size = /(\d+x\d+)-300dpi/.exec(f)![1];
      const m = await sharp(path.join(d, f)).metadata();
      assert.deepEqual([m.width, m.height, m.density], [...want[size], 300], f);
    }
  });

  it("the listings promise only what is built, and the buyer review opens these very files (batch 001)", async () => {
    const batch = JSON.parse(readFileSync(path.join(process.cwd(), "rick/income/etsy-digital/reviews/batch-001-listings.json"), "utf8")) as { listings: Array<Record<string, unknown> & { productKey: string; productType: never; title: string; descriptionLines: string[]; fileTypes: string[] }> };
    assert.equal(batch.listings.length, 3);
    for (const row of batch.listings) {
      const built = readdirSync(dir(row.productKey));
      const text = `${row.title} ${row.descriptionLines.join(" ")}`;
      assert.equal(/xlsx/i.test(text) && !built.some((f) => f.endsWith(".xlsx")), false, `${row.productKey}: promises an XLSX that is not built`);
      assert.equal(/300 DPI/i.test(text) && !built.some((f) => f.endsWith("-300dpi.png")), false, `${row.productKey}: promises 300 DPI PNGs that are not built`);
      assert.equal(/appointments|meals/i.test(text), false, `${row.productKey}: promises sections that are not drawn`);
      for (const t of row.fileTypes) {
        const ext = t.replace(/ readme/i, "").toLowerCase();
        if (["pdf", "png", "csv", "xlsx"].includes(ext)) assert.ok(built.some((f) => f.toLowerCase().endsWith(`.${ext}`)), `${row.productKey}: lists ${t} but no such file`);
      }
      // with the product folder the review can approve; without it, never
      const withProduct = await reviewListingAsBuyer({ fixture: true, input: { ...(row as never), productDir: dir(row.productKey), productType: row.productType, now: new Date("2026-10-16T12:00:00Z") } });
      assert.equal(withProduct.verdict, "APPROVE", `${row.productKey}: ${withProduct.requiredFixes.join("; ")}`);
      assert.equal(withProduct.deterministic.basis, "product");
      const without = await reviewListingAsBuyer({ fixture: true, input: { ...(row as never), now: new Date("2026-10-16T12:00:00Z") } });
      assert.notEqual(without.verdict, "APPROVE", `${row.productKey}: approved from text alone`);
    }
  });

  it("no placeholder text: no page is label-only and none carries a fixture or TODO marker", () => {
    for (const p of run.products) {
      for (const f of readdirSync(p.dir).filter((n) => n.endsWith(".pdf"))) {
        const t = readFileSync(path.join(p.dir, f)).toString("latin1");
        assert.equal(/example\.invalid|lorem ipsum|TODO|placeholder/i.test(t), false, `${p.key}/${f}`);
      }
    }
  });
});

describe("the review SCRIPT really opens the built products (wiring, L-040)", async () => {
  const { spawnSync } = await import("node:child_process");
  const run = await buildEtsyProducts(mkdtempSync(path.join(tmpdir(), "etsy-wire-")));
  made.push(run.outputRoot);
  const script = path.join(process.cwd(), "scripts", "rick-supervisor-buyer-review.mts");
  const batch = path.join(process.cwd(), "rick/income/etsy-digital/reviews/batch-001-listings.json");
  const review = (extra: string[]) => spawnSync("npx", ["tsx", script, "--batch-json", batch, "--fixture", ...extra], { encoding: "utf8", cwd: process.cwd(), timeout: 120_000 });

  it("with --products-root all three listings are APPROVED from the real files; without it none is", () => {
    const withRoot = review(["--products-root", run.outputRoot]);
    assert.equal(withRoot.status, 0, withRoot.stdout + withRoot.stderr);
    assert.equal((withRoot.stdout.match(/verdict=APPROVE/g) ?? []).length, 3);
    assert.match(withRoot.stdout, /OK: buyer supervisor batch APPROVE/);
    const without = review([]);
    assert.notEqual(without.status, 0);
    assert.equal((without.stdout.match(/verdict=REVISE/g) ?? []).length, 3);
    assert.match(without.stdout, /No product files were inspected/);
  });

  it("a products folder with one product damaged (the planner's A4 file removed) fails that listing", () => {
    const broken = mkdtempSync(path.join(tmpdir(), "etsy-wire-broken-"));
    made.push(broken);
    fs.cpSync(run.outputRoot, broken, { recursive: true });
    fs.rmSync(path.join(broken, "undated-weekly-planner", "planner-a4.pdf"));
    const out = review(["--products-root", broken]);
    assert.notEqual(out.status, 0);
    assert.match(out.stdout, /paper_sizes/);
    assert.equal((out.stdout.match(/verdict=APPROVE/g) ?? []).length, 2);
  });

  it("no listing, draft or review note claims an XLSX or a spreadsheet product that is not built", () => {
    const root = path.join(process.cwd(), "rick/income/etsy-digital");
    const files = [path.join(root, "etsy-digital.md"), path.join(root, "reviews/batch-001-listings.json"), ...readdirSync(path.join(root, "drafts")).map((f) => path.join(root, "drafts", f))];
    const built = run.products.flatMap((p) => readdirSync(p.dir));
    assert.equal(built.some((f) => f.endsWith(".xlsx")), false);
    for (const f of files) {
      const text = readFileSync(f, "utf8");
      assert.equal(/\bxlsx\b/i.test(text), false, `${path.basename(f)} still mentions XLSX`);
      assert.equal(/\b(freelance|budget) spreadsheet\b/i.test(text), false, `${path.basename(f)} still sells a spreadsheet`);
    }
  });
});
