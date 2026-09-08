/**
 * Stage 5 editorial gates — editorial changes != canon automatically.
 * Flow: DRAFT -> EDIT PROPOSAL -> VERIFY -> ACCEPT -> CANON UPDATE.
 */
import { mayMutateCanon } from "./canon-store";
import { getSceneDraft } from "./drafting-persistence";
import { EDITORIAL_CANON_SEPARATION } from "./stage5-contracts";
import type { EditorialLifecycle } from "./stage5-contracts";

function assertEditorialLifecycleDoesNotMutateCanon(
  lifecycle: EditorialLifecycle,
): void {
  if (lifecycle === "ACCEPTED") {
    if (!mayMutateCanon("EDITORIAL_ACCEPTANCE")) {
      throw new Error(
        "BLOCKED: ACCEPTED gate failed mayMutateCanon(EDITORIAL_ACCEPTANCE)",
      );
    }
    return;
  }
  if (mayMutateCanon(lifecycle)) {
    throw new Error(
      `BLOCKED: lifecycle ${lifecycle} must not mutate canon (EDITORIAL CHANGES != CANON AUTOMATICALLY)`,
    );
  }
  if (lifecycle === "PROPOSED" && EDITORIAL_CANON_SEPARATION.proposalMutatesCanon) {
    throw new Error("BLOCKED: proposalMutatesCanon must be false");
  }
  if (lifecycle === "VERIFIED" && EDITORIAL_CANON_SEPARATION.verifiedMutatesCanon) {
    throw new Error("BLOCKED: verifiedMutatesCanon must be false");
  }
}

export function assertProposalDoesNotMutateCanon(): void {
  assertEditorialLifecycleDoesNotMutateCanon("PROPOSED");
}

export function assertVerifiedDoesNotMutateCanon(): void {
  assertEditorialLifecycleDoesNotMutateCanon("VERIFIED");
}

export function assertAcceptedMayMutateCanon(): void {
  assertEditorialLifecycleDoesNotMutateCanon("ACCEPTED");
  if (!EDITORIAL_CANON_SEPARATION.acceptedMayMutateCanon) {
    throw new Error("BLOCKED: acceptedMayMutateCanon must be true");
  }
}

/** No self-approve: editor may not verify their own proposal. */
export function assertWorkerSeparation(
  editorId: string,
  verifierId: string,
): { ok: true } | { ok: false; reason: string } {
  if (!verifierId || !editorId) {
    return { ok: false, reason: "BLOCKED: editorId and verifierId required" };
  }
  if (verifierId === editorId) {
    return {
      ok: false,
      reason: "BLOCKED: SELF_APPROVAL_FORBIDDEN — verifier cannot equal editor",
    };
  }
  return { ok: true };
}

/**
 * A proposed edit's source draft (scene/chapter draft from Stage 4) must be
 * ACCEPTED_CANON or at least VERIFIED_DRAFT with prose. Prefer ACCEPTED_CANON.
 */
export async function requireAcceptedDraftSource(opts: {
  sceneDraftId?: string;
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (!opts.sceneDraftId) {
    return { ok: true };
  }
  const scene = await getSceneDraft(opts.sceneDraftId);
  if (!scene) {
    return {
      ok: false,
      reason: `BLOCKED: SceneDraft ${opts.sceneDraftId} not found`,
    };
  }
  if (scene.lifecycle === "ACCEPTED_CANON") {
    return { ok: true };
  }
  if (scene.lifecycle === "VERIFIED_DRAFT" && scene.prose?.trim()) {
    return { ok: true };
  }
  return {
    ok: false,
    reason: `BLOCKED: source draft ${scene.id} lifecycle=${scene.lifecycle} — requires ACCEPTED_CANON or VERIFIED_DRAFT with prose`,
  };
}
