import { createHash } from "node:crypto";
import type { BuyerListingReviewInput } from "./contracts";

export function hashBuyerListingContent(input: BuyerListingReviewInput): string {
  const payload = JSON.stringify({
    productId: input.productId,
    title: input.title,
    descriptionLines: input.descriptionLines,
    tags: input.tags,
    whatsNotIncluded: input.whatsNotIncluded ?? [],
    fileTypes: input.fileTypes ?? [],
    aiDisclosure: input.aiDisclosure ?? null,
    assetProvenanceNote: input.assetProvenanceNote ?? null,
    niche: input.niche ?? null,
  });
  return createHash("sha256").update(payload, "utf8").digest("hex");
}
