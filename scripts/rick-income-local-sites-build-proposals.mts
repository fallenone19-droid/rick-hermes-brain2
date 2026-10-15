#!/usr/bin/env npx tsx
/**
 * Build proposal drafts and CAN-SPAM outreach batch for Michael approval.
 * Source: 01 Human/Goals.md · roadmap_item=income-local-sites-proposals
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildLocalSiteProposals } from "../src/lib/rick-income-local-sites-proposals/build.ts";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const result = buildLocalSiteProposals({
  repoRoot,
  taskId: "rt_fb5b5b0483aa",
});
if (result.status !== "OK") {
  console.error("FAIL:", result.error ?? "unknown");
  process.exit(1);
}
console.log(`OK: batch ${result.batchId} → ${result.outputDir}`);
for (const f of result.built) {
  console.log(`  - ${f}`);
}
