import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, it } from "node:test";
import { evaluateBar } from "@/lib/rick-product-quality/bars";
import { inspectProductDir } from "@/lib/rick-product-quality/inspect-product";
import { runDeterministicBuyerReview } from "./evaluate";

const NOW = new Date("2026-10-16T12:00:00.000Z");
const dirs: string[] = [];
afterEach(() => {
  while (dirs.length) fs.rmSync(dirs.pop()!, { recursive: true, force: true });
});
const tmp = () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "rick-buyer-files-"));
  dirs.push(d);
  return d;
};

/** A real, well-formed PDF built the way inspect-pdf expects: N pages, each drawing `ops` lines plus text. */
function makePdf(pages: number, opts: { ops?: number; label?: boolean; box?: [number, number]; answerPage?: boolean } = {}): Buffer {
  const [w, h] = opts.box ?? [612, 792];
  const objs: string[] = [];
  const kids: number[] = [];
  const first = 3;
  for (let i = 0; i < pages; i++) {
    const pageId = first + i * 2;
    const contentId = pageId + 1;
    kids.push(pageId);
    let stream = "";
    if (opts.label) stream = `BT (maze p${i + 1}) Tj ET\n0 0 10 10 re\n`;
    else {
      for (let k = 0; k < (opts.ops ?? 20); k++) stream += `${k * 5} 10 m\n${k * 5} 400 l\n`;
      stream += `(${opts.answerPage && i === pages - 1 ? "Answers" : "Puzzle " + (i + 1)}) Tj\n(Solve it) Tj\n`;
    }
    objs[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Contents ${contentId} 0 R >>`;
    objs[contentId] = `<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream`;
  }
  objs[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objs[2] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] /Count ${pages} >>`;
  let out = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (let id = 1; id < objs.length; id++) {
    offsets[id] = out.length;
    out += `${id} 0 obj\n${objs[id]}\nendobj\n`;
  }
  const xref = out.length;
  out += `xref\n0 ${objs.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objs.length; id++) out += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, "latin1");
}

const LISTING = {
  productId: "tpt-test",
  title: "Counting Worksheets Pack PDF Instant Download US Letter",
  descriptionLines: ["Instant digital download PDF.", "Not included: printed copies; personal classroom use only."],
  tags: ["worksheets", "counting", "kindergarten"],
  fileTypes: ["PDF"],
  assetProvenanceNote: "Original layouts drawn in-house.",
  now: NOW,
};

describe("the buyer review opens the product files", () => {
  it("good copy with NO product folder cannot be approved (the 10-15 mistake)", () => {
    const r = runDeterministicBuyerReview({ ...LISTING });
    assert.equal(r.basis, "nothing_inspected");
    assert.notEqual(r.suggestedVerdict, "APPROVE");
    assert.match(r.requiredFixes.join(" "), /No product files were inspected/);
  });

  it("copy that passes but whose folder is empty is not approved", () => {
    const r = runDeterministicBuyerReview({ ...LISTING, productDir: tmp(), productType: "tpt_resource_pack" });
    assert.equal(r.suggestedVerdict, "REVISE");
    assert.match(r.requiredFixes.join(" "), /No product files found/);
  });

  it("a label-only PDF (the 10-15 product) fails, even if the pipeline claims it is fine", () => {
    const d = tmp();
    fs.writeFileSync(path.join(d, "pack.pdf"), makePdf(14, { label: true }));
    const r = runDeterministicBuyerReview({
      ...LISTING,
      productDir: d,
      productType: "tpt_resource_pack",
      // typed-in facts are ignored when a folder is given:
      productFacts: { type: "tpt_resource_pack", title: "x", qualityGate: "PASS", contentPages: 99, fileTypes: ["pdf"] },
    });
    assert.equal(r.suggestedVerdict, "REVISE");
    assert.match(r.requiredFixes.join(" "), /label-only/);
  });

  it("a real pack passes the TPT bar; removing each required piece fails it", () => {
    const d = tmp();
    fs.writeFileSync(path.join(d, "pack.pdf"), makePdf(14, { answerPage: true }));
    fs.writeFileSync(path.join(d, "cover.png"), "png");
    for (const n of [1, 2, 3]) fs.writeFileSync(path.join(d, `preview-${n}.png`), "png");
    const ok = runDeterministicBuyerReview({ ...LISTING, productDir: d, productType: "tpt_resource_pack" });
    assert.equal(ok.suggestedVerdict, "APPROVE", ok.requiredFixes.join("; "));
    assert.equal(ok.basis, "product");

    const inspected = inspectProductDir(d, "tpt_resource_pack");
    assert.equal(inspected.facts.qualityGate, "PASS");
    assert.deepEqual(inspected.facts.paperSizes, ["US Letter"]);
    assert.equal(inspected.facts.hasAnswerKey, true);
    assert.equal(inspected.facts.previewImageCount, 3);
    assert.equal(evaluateBar(inspected.facts).filter((g) => g.hard).length, 0);

    const without = (name: string) => {
      const e = tmp();
      for (const f of fs.readdirSync(d)) if (f !== name) fs.copyFileSync(path.join(d, f), path.join(e, f));
      return runDeterministicBuyerReview({ ...LISTING, productDir: e, productType: "tpt_resource_pack" });
    };
    assert.match(without("cover.png").requiredFixes.join(" "), /cover/);
    assert.match(without("preview-3.png").requiredFixes.join(" "), /preview_images/);
    assert.match(without("pack.pdf").requiredFixes.join(" "), /pdf_file|content_pages/);
  });

  it("only 5 real pages, A4-only, or no answers fail the TPT bar", () => {
    const small = tmp();
    fs.writeFileSync(path.join(small, "pack.pdf"), makePdf(5, { answerPage: true }));
    assert.match(runDeterministicBuyerReview({ ...LISTING, productDir: small, productType: "tpt_resource_pack" }).requiredFixes.join(" "), /content_pages/);
    const a4 = tmp();
    fs.writeFileSync(path.join(a4, "pack.pdf"), makePdf(14, { box: [595, 842], answerPage: true }));
    assert.match(runDeterministicBuyerReview({ ...LISTING, productDir: a4, productType: "tpt_resource_pack" }).requiredFixes.join(" "), /us_letter/);
    const noKey = tmp();
    fs.writeFileSync(path.join(noKey, "pack.pdf"), makePdf(14));
    assert.match(runDeterministicBuyerReview({ ...LISTING, productDir: noKey, productType: "tpt_resource_pack" }).requiredFixes.join(" "), /answer_key/);
  });

  it("a manifest cannot claim more puzzles than the pages contain", () => {
    const d = tmp();
    fs.writeFileSync(path.join(d, "book.pdf"), makePdf(26, { answerPage: true }));
    fs.writeFileSync(path.join(d, "cover.pdf"), makePdf(1, { ops: 30 }));
    const i = inspectProductDir(d, "activity_book_kids", { manifestPuzzleCount: 500 });
    assert.ok((i.facts.puzzleCount ?? 0) <= 26);
    assert.match((i.facts.notes ?? []).join(" "), /capped/);
  });

  it("copy-only reviews say so and are never labelled a product review", () => {
    const r = runDeterministicBuyerReview({ ...LISTING, copyOnly: true });
    assert.equal(r.basis, "copy_only");
    assert.match(r.note, /NOT a product approval/);
  });
});

describe("the other copy checks each fail on bad input (so they are real)", () => {
  const base = { ...LISTING, copyOnly: true as const };
  const failed = (over: Record<string, unknown>) => runDeterministicBuyerReview({ ...base, ...over }).checks.filter((c) => !c.pass).map((c) => c.id);
  it("scope: no 'not included' language", () => assert.ok(failed({ descriptionLines: ["Instant download PDF."] }).includes("scope")));
  it("downloads: delivery not explained", () => assert.ok(failed({ title: "Counting Worksheets Pack PDF US Letter", descriptionLines: ["Not included: print; personal use."] }).includes("downloads")));
  it("assets: no provenance note", () => assert.ok(failed({ assetProvenanceNote: "" }).includes("assets")));
  it("clarity: no file type or product words", () => assert.ok(failed({ title: "Lovely thing for you", fileTypes: [], descriptionLines: ["Not included: print; personal use. Arrives soon."] }).includes("clarity")));
  it("ai_disclosure: AI mentioned without a disclosure", () => assert.ok(failed({ descriptionLines: [...LISTING.descriptionLines, "Made with AI help."], aiDisclosure: "" }).includes("ai_disclosure")));
  it("reviews_honesty: invented social proof", () => assert.ok(failed({ title: "Bestseller worksheets PDF instant download" }).includes("reviews_honesty")));
});

describe("the live review fails closed", () => {
  it("when the live call fails or is malformed the answer is REVISE even though the offline verdict is APPROVE", async () => {
    const { failedLiveReview } = await import("./supervisor");
    const det = runDeterministicBuyerReview({ ...LISTING, copyOnly: true });
    assert.equal(det.suggestedVerdict, "APPROVE");
    const r = failedLiveReview({ input: { ...LISTING, copyOnly: true } }, det, "OpenAI buyer review failed (500); nothing was approved.", "m");
    assert.equal(r.verdict, "REVISE");
    assert.match(r.requiredFixes.join(" "), /Re-run the buyer review/);
    const src = fs.readFileSync(new URL("./supervisor.ts", import.meta.url), "utf8");
    assert.equal((src.match(/fixtureBuyerResult\(/g) ?? []).length, 2, "fixture result is only defined once and used once (the offline path)");
  });

  it("a failed or malformed live OpenAI answer is REVISE, never the offline verdict", async () => {
    const mod = await import("./supervisor");
    const openai = await import("@/lib/rick-dev-review/openai-client");
    assert.equal(typeof mod.reviewListingAsBuyer, "function");
    assert.equal(typeof openai.openaiChatCompletion, "function");
    // The offline verdict for good copy is APPROVE; with the live path forced to fail it must not be.
    const prev = process.env.OPENAI_API_KEY;
    process.env.OPENAI_API_KEY = "";
    try {
      const r = await mod.reviewListingAsBuyer({ liveOpenAi: true, input: { ...LISTING, copyOnly: true } });
      assert.notEqual(r.verdict, "APPROVE");
    } finally {
      if (prev === undefined) delete process.env.OPENAI_API_KEY;
      else process.env.OPENAI_API_KEY = prev;
    }
  });
});
