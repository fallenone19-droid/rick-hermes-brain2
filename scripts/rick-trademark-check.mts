#!/usr/bin/env npx tsx
/**
 * Screen a listing title, tags/keywords, and niche against bundled USPTO / Etsy / Amazon watch lists.
 * roadmap_item=goal-trademark-check-on-titles-keywords-and-niches-us
 *
 * Live USPTO TESS search: ships switched OFF (bundled lists only).
 *
 * Usage:
 *   npx tsx scripts/rick-trademark-check.mts --title "My Planner" --niche "ADHD" --keyword "weekly planner"
 *   npx tsx scripts/rick-trademark-check.mts --title "Disney Pack" --proof-dir ./proof
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ROADMAP_ITEM } from "../src/lib/rick-trademark-check/contracts.ts";
import { writeTrademarkProof } from "../src/lib/rick-trademark-check/persistence.ts";
import { runListingTrademarkCheck } from "../src/lib/rick-trademark-check/screen.ts";

function args(name: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < process.argv.length; i++) {
    if (process.argv[i] === name && process.argv[i + 1]) {
      out.push(process.argv[i + 1]!);
    }
  }
  return out;
}

function argOne(name: string): string | null {
  const i = process.argv.indexOf(name);
  if (i < 0 || !process.argv[i + 1]) return null;
  return process.argv[i + 1]!;
}

function main() {
  const title = argOne("--title");
  if (!title) {
    console.error("FAIL: --title is required");
    process.exit(1);
  }
  const result = runListingTrademarkCheck({
    title,
    subtitle: argOne("--subtitle"),
    niche: argOne("--niche"),
    keywords: args("--keyword"),
  });

  const proofDir = argOne("--proof-dir");
  const jsonOut = argOne("--json-out");
  if (proofDir) {
    const written = writeTrademarkProof(proofDir, result);
    console.log(`proof: ${written}`);
  }
  if (jsonOut) {
    mkdirSync(path.dirname(path.resolve(jsonOut)), { recursive: true });
    writeFileSync(jsonOut, JSON.stringify(result, null, 2), "utf8");
    console.log(`json: ${path.resolve(jsonOut)}`);
  }

  console.log(`roadmap_item=${ROADMAP_ITEM}`);
  console.log(`status=${result.status}`);
  console.log(`list_snapshot=${result.listSnapshotDate}`);
  console.log(`matched=${result.matchedTerms.length}`);
  if (result.matchedTerms.length) {
    for (const h of result.hits) {
      console.log(
        `  hit: ${h.term} [${h.sources.join(",")}] in ${h.field}${h.keywordIndex != null ? `#${h.keywordIndex}` : ""}`,
      );
    }
  }
  console.log(result.note);

  if (result.status === "BLOCKED") {
    process.exit(2);
  }
  if (result.status === "REVIEW_REQUIRED") {
    process.exit(3);
  }
  console.log("OK: trademark screen PASS");
}

main();
