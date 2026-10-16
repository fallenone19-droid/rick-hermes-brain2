import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { inspectPdf } from "../rick-pdf-render";
import { evaluateBar } from "../rick-product-quality/bars";
import { inspectProductDir } from "../rick-product-quality/inspect-product";
import { buildEtsyProducts } from "./build";
import { plannerPages } from "./planner";
import { incomeLogPages } from "./income-log";

const root = mkdtempSync(path.join(tmpdir(), "etsy-products-"));
after(() => rmSync(root, { recursive: true, force: true }));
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

  it("the bar really bites: remove the A4 planner, or a design, or a print size, and that product fails", () => {
    const d = dir("undated-weekly-planner");
    const facts = inspectProductDir(d, "etsy_planner").facts;
    assert.deepEqual([...(facts.paperSizes ?? [])].sort(), ["A4", "US Letter"]);
    const noA4 = { ...facts, paperSizes: ["US Letter"] };
    assert.ok(evaluateBar(noA4).some((g) => g.id === "paper_sizes" && g.hard));
    const art = inspectProductDir(dir("geometric-wall-art-set"), "etsy_wall_art").facts;
    assert.ok(evaluateBar({ ...art, designCount: 2 }).some((g) => g.id === "design_count"));
    assert.ok(evaluateBar({ ...art, printSizes: ["8x10 in"] }).some((g) => g.id === "print_sizes"));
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
