#!/usr/bin/env npx tsx
/**
 * Build static replacement-site demos from researched prospect JSON.
 * Source: 01 Human/Goals.md · roadmap_item=income-local-sites-demos
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildLocalSiteDemos } from "../src/lib/rick-income-local-sites-demos/build.ts";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const result = buildLocalSiteDemos({ repoRoot });
if (result.status !== "OK") {
  console.error("FAIL:", result.error ?? "unknown");
  process.exit(1);
}
console.log(`OK: built ${result.built.length} demos → ${result.outputDir}`);
for (const slug of result.built) {
  console.log(`  - ${slug}/index.html`);
}
