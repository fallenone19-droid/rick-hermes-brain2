import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { ListingTrademarkCheckResult } from "./contracts";

export function writeTrademarkProof(
  proofDir: string,
  result: ListingTrademarkCheckResult,
  basename = "trademark-check.json",
): string {
  mkdirSync(proofDir, { recursive: true });
  const outPath = path.join(proofDir, basename);
  writeFileSync(outPath, JSON.stringify(result, null, 2), "utf8");
  return outPath;
}
