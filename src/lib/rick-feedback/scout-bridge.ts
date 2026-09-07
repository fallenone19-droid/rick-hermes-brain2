/**
 * Scout integration — explainable penalty / revisit from feedback history.
 */
import { getProfile, listProfiles } from "./persistence";
import type { OpportunityFeedbackProfile } from "./types";

export type ScoutFeedbackCaution = {
  opportunityId: string;
  caution: boolean;
  blockBlindPromote: boolean;
  reopenEligible: boolean;
  reasons: string[];
  validationStatus: OpportunityFeedbackProfile["validationStatus"];
  latestAction: OpportunityFeedbackProfile["latestAction"];
  missCount: number;
};

export async function scoutFeedbackCaution(
  opportunityId: string,
): Promise<ScoutFeedbackCaution> {
  const profile = await getProfile(opportunityId);
  if (!profile) {
    return {
      opportunityId,
      caution: false,
      blockBlindPromote: false,
      reopenEligible: false,
      reasons: [],
      validationStatus: "UNVALIDATED",
      latestAction: "NONE",
      missCount: 0,
    };
  }
  const missCount = profile.statusHistory.filter((d) =>
    /MISSED|FAILED_VALIDATION|DEMOTION|KILL/i.test(d.trigger + d.action),
  ).length;
  const reasons: string[] = [];
  let blockBlindPromote = false;
  let caution = false;
  let reopenEligible = false;

  if (profile.validationStatus === "FAILED_VALIDATION" || missCount >= 2) {
    caution = true;
    blockBlindPromote = true;
    reasons.push(
      `Prior validation failures (${missCount}) — do not blindly re-promote without new evidence`,
    );
  }
  if (profile.latestAction === "KILL_RECOMMENDED") {
    caution = true;
    blockBlindPromote = true;
    reasons.push("KILL_RECOMMENDED on record");
  }
  if (
    profile.latestAction === "REVISIT_RECOMMENDED" ||
    (profile.validationStatus === "FAILED_VALIDATION" &&
      profile.latestAction === "REVISIT_RECOMMENDED")
  ) {
    reopenEligible = true;
    reasons.push("REVISIT_RECOMMENDED — meaningful new evidence path");
  }

  return {
    opportunityId,
    caution,
    blockBlindPromote,
    reopenEligible,
    reasons,
    validationStatus: profile.validationStatus,
    latestAction: profile.latestAction,
    missCount,
  };
}

/** Used when Scout sees a known/killed candidate again. */
export async function shouldBlockScoutPromotion(
  opportunityOrMemoryId: string,
  opts?: {
    hasMeaningfulNewEvidence?: boolean;
    /** Alternate keys (identity / opportunity title) to check */
    alsoCheckIds?: string[];
  },
): Promise<{ block: boolean; reason: string }> {
  const ids = [
    opportunityOrMemoryId,
    ...(opts?.alsoCheckIds ?? []),
  ].filter(Boolean);
  let c = await scoutFeedbackCaution(opportunityOrMemoryId);
  for (const id of ids.slice(1)) {
    const alt = await scoutFeedbackCaution(id);
    if (alt.blockBlindPromote || alt.missCount > c.missCount) c = alt;
  }
  // Also scan profiles if memory id differs from opportunity id
  if (!c.blockBlindPromote) {
    const failed = await listFailedOpportunityIds();
    if (failed.some((f) => ids.includes(f))) {
      c = {
        ...c,
        blockBlindPromote: true,
        caution: true,
        reasons: [
          ...c.reasons,
          "Matched failed/killed opportunity id in feedback profiles",
        ],
      };
    }
  }
  if (opts?.hasMeaningfulNewEvidence && c.reopenEligible) {
    return { block: false, reason: "Revisit allowed with new evidence" };
  }
  if (opts?.hasMeaningfulNewEvidence && c.blockBlindPromote) {
    return {
      block: false,
      reason: "Meaningful new evidence overrides prior failure caution",
    };
  }
  if (c.blockBlindPromote) {
    return {
      block: true,
      reason: c.reasons.join("; ") || "Prior failure history",
    };
  }
  return { block: false, reason: "No feedback caution" };
}

export async function listFailedOpportunityIds(): Promise<string[]> {
  const profiles = await listProfiles();
  return profiles
    .filter(
      (p) =>
        p.validationStatus === "FAILED_VALIDATION" ||
        p.latestAction === "KILL_RECOMMENDED",
    )
    .map((p) => p.opportunityId);
}
