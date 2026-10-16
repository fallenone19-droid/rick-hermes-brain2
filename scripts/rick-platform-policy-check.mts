#!/usr/bin/env npx tsx
/**
 * Pre-submit platform policy screen for one product/listing.
 * roadmap_item=michael-rick-platform-policy-watch-054eb7
 *
 * Usage:
 *   npx tsx scripts/rick-platform-policy-check.mts --platform etsy --title "My PDF pack"
 *   npx tsx scripts/rick-platform-policy-check.mts --platform youtube --title "Tips" --signal template_only_mass_upload
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  ROADMAP_ITEM,
  type PlatformId,
} from "../src/lib/rick-platform-policy/contracts.ts";
import { runPlatformPolicyPreSubmit } from "../src/lib/rick-platform-policy/check.ts";
import { writePlatformPolicyProof } from "../src/lib/rick-platform-policy/persistence.ts";

const PLATFORMS = new Set<PlatformId>([
  "youtube",
  "amazon_kdp",
  "etsy",
  "tiktok",
  "meta_reels",
  "merch_pod",
  "apple_app_store",
  "google_play",
  "clipping",
]);

function args(name: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < process.argv.length; i++) {
    if (process.argv[i] === name && process.argv[i + 1]) out.push(process.argv[i + 1]!);
  }
  return out;
}

function argOne(name: string): string | null {
  const i = process.argv.indexOf(name);
  if (i < 0 || !process.argv[i + 1]) return null;
  return process.argv[i + 1];
}

function main() {
  const platformRaw = argOne("--platform");
  if (!platformRaw || !PLATFORMS.has(platformRaw as PlatformId)) {
    console.error("FAIL: --platform is required (youtube|amazon_kdp|etsy|tiktok|meta_reels|merch_pod|apple_app_store|google_play|clipping)");
    process.exit(1);
  }
  const title = argOne("--title");
  if (!title) {
    console.error("FAIL: --title is required");
    process.exit(1);
  }

  const result = runPlatformPolicyPreSubmit({
    platform: platformRaw as PlatformId,
    title,
    description: argOne("--description"),
    tags: args("--tag"),
    signals: args("--signal"),
    usesAiContent: process.argv.includes("--uses-ai"),
    aiDisclosurePresent: process.argv.includes("--ai-disclosure"),
    multipleAccountsToEvadeLimits: process.argv.includes("--multi-account-evade"),
  });

  const proofDir = argOne("--proof-dir");
  const jsonOut = argOne("--json-out");
  if (proofDir) {
    const written = writePlatformPolicyProof(proofDir, result);
    console.log(`proof: ${written}`);
  }
  if (jsonOut) {
    mkdirSync(path.dirname(path.resolve(jsonOut)), { recursive: true });
    writeFileSync(jsonOut, JSON.stringify(result, null, 2), "utf8");
    console.log(`json: ${path.resolve(jsonOut)}`);
  }

  console.log(`roadmap_item=${ROADMAP_ITEM}`);
  console.log(`status=${result.status}`);
  console.log(`catalog=${result.catalogId}@${result.catalogSnapshotDate}`);
  console.log(`hits=${result.hits.length}`);
  for (const h of result.hits) {
    console.log(`  ${h.severity}: ${h.ruleId} (${h.matched})`);
  }
  console.log(result.note);

  if (result.status === "BLOCKED") process.exit(2);
  if (result.status === "REVIEW_REQUIRED") process.exit(3);
  console.log("OK: platform policy pre-submit PASS");
}

main();
