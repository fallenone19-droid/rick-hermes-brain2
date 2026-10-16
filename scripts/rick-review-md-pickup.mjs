#!/usr/bin/env node
/**
 * Print Claude Code's next REVIEW.md task (RickVault). Read-only.
 * roadmap_item=michael-rick-michael-time-0ed81a
 */
import { formatClaudeReviewPickup, readReviewMd, pickFirstOpenTask } from "../control-center/lib/review-md.js";

const json = process.argv.includes("--json");

if (json) {
  const info = readReviewMd();
  const next = pickFirstOpenTask(info.parsed);
  console.log(
    JSON.stringify({
      roadmap_item: "michael-rick-michael-time-0ed81a",
      present: info.present,
      path: info.path,
      openCount: info.parsed.open.length,
      reportPath: info.reportPath,
      next: next ? { line: next.line, text: next.text, stamp: next.stamp } : null,
    }),
  );
  process.exit(0);
}

console.log(formatClaudeReviewPickup());
const next = pickFirstOpenTask(readReviewMd().parsed);
process.exit(next ? 0 : 2);
