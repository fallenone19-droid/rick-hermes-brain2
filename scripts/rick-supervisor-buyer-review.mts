#!/usr/bin/env npx tsx
/**
 * Buyer-lens supervisor review for income listings (deterministic rubric + optional OpenAI).
 * roadmap_item=goal-supervisor-openai-reviews-it-as-a-buyer-would-wo
 *
 * Live OpenAI buyer review ships switched OFF unless --live or RICK_BUYER_SUPERVISOR_LIVE=1.
 *
 * Usage:
 *   npx tsx scripts/rick-supervisor-buyer-review.mts --product-id x --title "..." --line "desc" --tag t --product-dir <folder a buyer receives> --product-type tpt_resource_pack --proof-dir ./proof
 *   npx tsx scripts/rick-supervisor-buyer-review.mts --batch-json rick/income/etsy-digital/reviews/batch-001-listings.json --products-root <folder the products were built into>
 *   (without --product-dir or --products-root the review cannot approve; --copy-only judges the listing text only and says so)
 *   npx tsx scripts/rick-supervisor-buyer-review.mts --batch-json rick/income/etsy-digital/reviews/batch-001-listings.json --proof-dir ./proof
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ROADMAP_ITEM } from "../src/lib/rick-supervisor-buyer-review/contracts.ts";
import type {
  BuyerListingReviewInput,
  BuyerSupervisorReviewResult,
} from "../src/lib/rick-supervisor-buyer-review/contracts.ts";
import { writeBuyerReviewProof } from "../src/lib/rick-supervisor-buyer-review/persistence.ts";
import { reviewListingAsBuyer } from "../src/lib/rick-supervisor-buyer-review/supervisor.ts";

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

function hasFlag(name: string): boolean {
  return process.argv.includes(name);
}

function inputFromArgv(): BuyerListingReviewInput {
  const productId = argOne("--product-id") || "listing";
  const title = argOne("--title");
  if (!title) {
    throw new Error("--title is required (or use --batch-json)");
  }
  return {
    productId,
    title,
    descriptionLines: args("--line"),
    tags: args("--tag"),
    whatsNotIncluded: args("--not-included"),
    fileTypes: args("--file-type"),
    aiDisclosure: argOne("--ai-disclosure"),
    assetProvenanceNote: argOne("--asset-note"),
    niche: argOne("--niche"),
  };
}

function loadBatch(file: string): BuyerListingReviewInput[] {
  const raw = readFileSync(path.resolve(file), "utf8");
  const data = JSON.parse(raw) as { listings: BuyerListingReviewInput[] };
  return data.listings;
}

function logResult(result: BuyerSupervisorReviewResult, productId: string): void {
  console.log(`product_id=${productId}`);
  console.log(`verdict=${result.verdict}`);
  console.log(`provider=${result.provider}`);
  console.log(`live_openai=${result.liveOpenAiEnabled ? "ON" : "OFF"}`);
  console.log(result.summary);
  for (const f of result.requiredFixes) {
    console.log(`  fix: ${f}`);
  }
}

function worstExit(verdict: string, current: number): number {
  if (verdict === "DROP") return 2;
  if (verdict === "REVISE" && current < 1) return 1;
  return current;
}

/** The review OPENS the product folder; without one (or --copy-only) it cannot approve anything. */
function withProduct(input: BuyerListingReviewInput): BuyerListingReviewInput {
  // A batch row can name its product (productKey + productType); --products-root is the folder the products were built into
  // (npx tsx src/lib/rick-etsy-products/cli.ts <folder>). The review then opens THOSE files.
  const root = argOne("--products-root");
  const row = input as BuyerListingReviewInput & { productKey?: string | null };
  if (root && row.productKey && row.productType && !argOne("--product-dir")) {
    return { ...input, productDir: path.resolve(root, row.productKey), ...(hasFlag("--copy-only") ? { copyOnly: true } : {}) };
  }
  const dir = argOne("--product-dir");
  const type = argOne("--product-type");
  return {
    ...input,
    ...(dir ? { productDir: path.resolve(dir) } : {}),
    ...(type ? { productType: type as BuyerListingReviewInput["productType"] } : {}),
    ...(hasFlag("--copy-only") ? { copyOnly: true } : {}),
  };
}

async function main() {
  const proofDir = argOne("--proof-dir");
  const jsonOut = argOne("--json-out");
  const live = hasFlag("--live");
  const fixture = hasFlag("--fixture") || !live;
  const batch = argOne("--batch-json");

  if (batch) {
    const listings = loadBatch(batch);
    let worst = 0;
    for (const row of listings) {
      const result = await reviewListingAsBuyer({
        input: withProduct(row),
        liveOpenAi: live,
        fixture,
      });
      if (proofDir) {
        const written = writeBuyerReviewProof(
          path.join(proofDir, row.productId),
          result,
        );
        console.log(`proof: ${written}`);
      }
      logResult(result, row.productId);
      worst = worstExit(result.verdict, worst);
    }
    console.log(`roadmap_item=${ROADMAP_ITEM}`);
    console.log(`batch_count=${listings.length}`);
    if (worst === 0) console.log("OK: buyer supervisor batch APPROVE");
    process.exit(worst);
  }

  const input = withProduct(inputFromArgv());
  const result = await reviewListingAsBuyer({
    input,
    liveOpenAi: live,
    fixture,
  });
  if (proofDir) {
    const written = writeBuyerReviewProof(proofDir, result);
    console.log(`proof: ${written}`);
  }
  if (jsonOut) {
    mkdirSync(path.dirname(path.resolve(jsonOut)), { recursive: true });
    writeFileSync(jsonOut, JSON.stringify(result, null, 2), "utf8");
    console.log(`json: ${path.resolve(jsonOut)}`);
  }
  console.log(`roadmap_item=${ROADMAP_ITEM}`);
  logResult(result, input.productId);
  if (result.verdict === "APPROVE") console.log("OK: buyer supervisor APPROVE");
  const code = worstExit(result.verdict, 0);
  process.exit(code);
}

main().catch((err) => {
  console.error("FAIL:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
