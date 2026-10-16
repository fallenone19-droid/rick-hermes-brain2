#!/usr/bin/env npx tsx
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  lintListing,
  normalizePlatform,
} from "../src/lib/rick-sales-distribution/listing-lint.ts";

function usage() {
  console.error(
    "Usage: rick-income-sales-distribution-lint.mts --platform etsy|kdp|youtube|app_store|amazon_product --file <listing.json>",
  );
  process.exit(2);
}

const args = process.argv.slice(2);
let platformRaw = "";
let file = "";
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--platform" && args[i + 1]) {
    platformRaw = args[++i];
  } else if (args[i] === "--file" && args[i + 1]) {
    file = args[++i];
  }
}
if (!platformRaw || !file) usage();

const platform = normalizePlatform(platformRaw);
const abs = path.resolve(file);
const draft = JSON.parse(readFileSync(abs, "utf8"));
const result = lintListing(platform, draft);

for (const issue of result.issues) {
  console.log(`${issue.level.toUpperCase()} ${issue.code}: ${issue.message}`);
}
console.log(result.ok ? "PASS" : "FAIL");
process.exit(result.ok ? 0 : 1);
