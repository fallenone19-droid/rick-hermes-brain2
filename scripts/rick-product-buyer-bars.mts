#!/usr/bin/env npx tsx
/**
 * Evaluate hard buyer bars for a product draft (PROVISIONAL comparables until Michael confirms).
 * roadmap_item=michael-income-sale-ready-quality-stage-3-0088a7
 *
 * Usage:
 *   npx tsx scripts/rick-product-buyer-bars.mts --facts-json path/to/facts.json
 *   npx tsx scripts/rick-product-buyer-bars.mts --type etsy_planner --quality-gate PASS --paper-size "US Letter" --paper-size A4 --file-type pdf
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import {
  ROADMAP_ITEM,
  evaluateProductBuyerBar,
  type ProductFacts,
  type ProductType,
} from "../src/lib/rick-product-quality/index.ts";

function argOne(name: string): string | null {
  const i = process.argv.indexOf(name);
  if (i < 0 || !process.argv[i + 1]) return null;
  return process.argv[i + 1]!;
}

function args(name: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < process.argv.length; i++) {
    if (process.argv[i] === name && process.argv[i + 1]) {
      out.push(process.argv[i + 1]!);
    }
  }
  return out;
}

function factsFromArgv(): ProductFacts {
  const type = argOne("--type") as ProductType | null;
  if (!type) {
    throw new Error("--type is required (or use --facts-json)");
  }
  const title = argOne("--title") || type;
  const qg = argOne("--quality-gate") || "NOT_RUN";
  const qualityGate =
    qg === "PASS" || qg === "FAIL" || qg === "NOT_RUN" ? qg : "NOT_RUN";
  const puzzleCount = argOne("--puzzle-count");
  const pageCount = argOne("--page-count");
  const contentPages = argOne("--content-pages");
  const designCount = argOne("--design-count");
  return {
    type,
    title,
    qualityGate,
    paperSizes: args("--paper-size"),
    fileTypes: args("--file-type").map((t) => t.toLowerCase()),
    printSizes: args("--print-size"),
    puzzleCount: puzzleCount ? Number(puzzleCount) : undefined,
    pageCount: pageCount ? Number(pageCount) : undefined,
    contentPages: contentPages ? Number(contentPages) : undefined,
    designCount: designCount ? Number(designCount) : undefined,
    hasAnswerKey: process.argv.includes("--has-answer-key"),
    hasCover: process.argv.includes("--has-cover"),
  };
}

function loadFactsJson(file: string): ProductFacts {
  const raw = readFileSync(path.resolve(file), "utf8");
  return JSON.parse(raw) as ProductFacts;
}

function main() {
  const factsFile = argOne("--facts-json");
  const jsonOut = argOne("--json-out");
  const facts = factsFile ? loadFactsJson(factsFile) : factsFromArgv();
  const result = evaluateProductBuyerBar(facts);
  if (jsonOut) {
    mkdirSync(path.dirname(path.resolve(jsonOut)), { recursive: true });
    writeFileSync(jsonOut, JSON.stringify(result, null, 2), "utf8");
    console.log(`json: ${path.resolve(jsonOut)}`);
  }
  console.log(`roadmap_item=${ROADMAP_ITEM}`);
  console.log(`product_type=${result.productType}`);
  console.log(`pass=${result.pass ? "YES" : "NO"}`);
  console.log(`hard_gaps=${result.hardGaps.length}`);
  for (const g of result.hardGaps) {
    console.log(`  gap: [${g.id}] ${g.detail}`);
  }
  console.log(result.provisionalNote);
  if (result.pass) {
    console.log("OK: buyer bar PASS");
    process.exit(0);
  }
  console.log("FAIL: buyer bar hard gaps remain");
  process.exit(1);
}

main();
