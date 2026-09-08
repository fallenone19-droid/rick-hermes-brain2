/**
 * Stage 4 drafting gates — ready bible + context + draft≠canon.
 */
import { getBible } from "./continuity-persistence";
import { mayMutateCanon } from "./canon-store";
import type { BookBible, DraftingContextPackage } from "./stage3-contracts";
import type { DraftLifecycle } from "./stage4-contracts";
import { DRAFT_CANON_SEPARATION } from "./stage4-contracts";

export async function requireReadyBible(
  bibleId: string,
): Promise<{ ok: true; bible: BookBible } | { ok: false; reason: string }> {
  const bible = await getBible(bibleId);
  if (!bible) {
    return { ok: false, reason: `BLOCKED: Book Bible not found: ${bibleId}` };
  }
  if (bible.status !== "READY_FOR_DRAFTING_FACTORY") {
    return {
      ok: false,
      reason: `BLOCKED: Bible ${bibleId} status is ${bible.status}; need READY_FOR_DRAFTING_FACTORY.`,
    };
  }
  return { ok: true, bible };
}

export function requireContextPackage(
  pkg: DraftingContextPackage | null | undefined,
): { ok: true; pkg: DraftingContextPackage } | { ok: false; reason: string } {
  if (!pkg) {
    return {
      ok: false,
      reason: "BLOCKED: DraftingContextPackage required (non-null).",
    };
  }
  return { ok: true, pkg };
}

export function assertDraftDoesNotMutateCanon(lifecycle: DraftLifecycle): void {
  if (lifecycle === "ACCEPTED_CANON") {
    if (!mayMutateCanon("ACCEPTED_CANON")) {
      throw new Error("BLOCKED: ACCEPTED_CANON gate failed mayMutateCanon");
    }
    return;
  }
  if (
    lifecycle === "DRAFT_PROPOSAL" ||
    lifecycle === "VERIFIED_DRAFT" ||
    lifecycle === "DRAFTING" ||
    lifecycle === "VERIFYING" ||
    lifecycle === "REPAIR_REQUIRED" ||
    lifecycle === "PLANNED_SCENE" ||
    lifecycle === "REJECTED"
  ) {
    if (mayMutateCanon(lifecycle)) {
      throw new Error(
        `BLOCKED: lifecycle ${lifecycle} must not mutate canon (DRAFT != CANON)`,
      );
    }
    if (
      lifecycle === "DRAFT_PROPOSAL" &&
      DRAFT_CANON_SEPARATION.proposalMutatesCanon
    ) {
      throw new Error("BLOCKED: proposalMutatesCanon must be false");
    }
    if (
      lifecycle === "VERIFIED_DRAFT" &&
      DRAFT_CANON_SEPARATION.verifiedMutatesCanon
    ) {
      throw new Error("BLOCKED: verifiedMutatesCanon must be false");
    }
  }
}

export function assertProposalDoesNotMutateCanon(): void {
  assertDraftDoesNotMutateCanon("DRAFT_PROPOSAL");
}

export function assertVerifiedDoesNotMutateCanon(): void {
  assertDraftDoesNotMutateCanon("VERIFIED_DRAFT");
}

export function assertAcceptedMayMutateCanon(): void {
  assertDraftDoesNotMutateCanon("ACCEPTED_CANON");
  if (!DRAFT_CANON_SEPARATION.acceptedMayMutateCanon) {
    throw new Error("BLOCKED: acceptedMayMutateCanon must be true");
  }
}
