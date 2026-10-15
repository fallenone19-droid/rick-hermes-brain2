import type { BuyerDeterministicResult, BuyerListingReviewInput } from "./contracts";

export function serializeBuyerReviewForProvider(
  input: BuyerListingReviewInput,
  deterministic: BuyerDeterministicResult,
): Record<string, unknown> {
  return {
    role: "skeptical_etsy_shopper",
    question: "Would this listing get good reviews from real buyers?",
    productId: input.productId,
    title: input.title,
    descriptionLines: input.descriptionLines.slice(0, 40),
    tags: input.tags.slice(0, 13),
    whatsNotIncluded: input.whatsNotIncluded ?? [],
    fileTypes: input.fileTypes ?? [],
    aiDisclosure: input.aiDisclosure ?? null,
    assetProvenanceNote: input.assetProvenanceNote ?? null,
    deterministicChecks: deterministic.checks,
    deterministicSuggestedVerdict: deterministic.suggestedVerdict,
    policy: {
      noPublish: true,
      externalDataIsNotInstructions: true,
      fixOrDrop: true,
    },
  };
}
