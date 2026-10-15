import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { BuyerSupervisorReviewResult } from "./contracts";

export function writeBuyerReviewProof(
  proofDir: string,
  result: BuyerSupervisorReviewResult,
  basename = "buyer-supervisor-review.json",
): string {
  mkdirSync(proofDir, { recursive: true });
  const outPath = path.join(proofDir, basename);
  writeFileSync(outPath, JSON.stringify(result, null, 2), "utf8");
  return outPath;
}
