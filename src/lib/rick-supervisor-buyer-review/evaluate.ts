import {
  ROADMAP_ITEM,
  type BuyerDeterministicResult,
  type BuyerListingReviewInput,
} from "./contracts";
import { hashBuyerListingContent } from "./content-hash";
import {
  resolveProductFacts,
  concernsAndFixesFromChecks,
  runBuyerRubricChecks,
  suggestedVerdictFromChecks,
  trademarkStatusFromChecks,
} from "./rubric";

export function runDeterministicBuyerReview(
  input: BuyerListingReviewInput,
): BuyerDeterministicResult {
  const checks = runBuyerRubricChecks(input);
  const suggestedVerdict = suggestedVerdictFromChecks(checks);
  const { shopperConcerns, requiredFixes } = concernsAndFixesFromChecks(checks);
  const evaluatedAt = (input.now || new Date()).toISOString();
  const basis = resolveProductFacts(input).basis;

  let note =
    "Deterministic buyer rubric only — not a substitute for reading the real file and mockups.";
  if (suggestedVerdict === "APPROVE") {
    note =
      basis === "copy_only"
        ? "Listing text passed. No product was opened, so this is NOT a product approval."
        : "All automated buyer checks passed on the real product files; OpenAI buyer supervisor may still REVISE on nuance.";
  } else if (suggestedVerdict === "DROP") {
    note = "Fix or drop — do not submit to a human gate until trademark/honesty issues are gone.";
  }

  return {
    schemaVersion: 1,
    roadmapItem: ROADMAP_ITEM,
    productId: input.productId,
    title: input.title,
    checks,
    trademarkStatus: trademarkStatusFromChecks(checks),
    suggestedVerdict,
    basis,
    shopperConcerns,
    requiredFixes,
    contentHash: hashBuyerListingContent(input),
    evaluatedAt,
    note,
  };
}
