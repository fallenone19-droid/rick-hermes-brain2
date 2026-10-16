#!/usr/bin/env node
/**
 * Build local-service customer-service core previews (fixture or private config).
 * Source: 01 Human/Goals.md · roadmap_item=income-local-cs-core
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildLocalCsCore } from "../src/lib/rick-income-local-cs-core/build.ts";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const result = buildLocalCsCore({ repoRoot });

if (result.status === "QUALITY_FAIL") {
  console.error("QUALITY_FAIL", result.error);
  console.error(JSON.stringify(result.quality, null, 2));
  process.exit(1);
}
if (result.status !== "OK") {
  console.error("FAIL", result.error ?? result.status);
  process.exit(1);
}

console.log("ok local-cs-core build", result.built.join(", "), "→", result.outputDir);
