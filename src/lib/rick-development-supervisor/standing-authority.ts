/**
 * Standing development authority — ordinary vs sensitive stage classification.
 * Never bypasses BUSINESS_OPERATIONS_GATE / money / publish / deploy / secrets.
 */
import type { RoadmapStage, StageSpec } from "@/lib/rick-dev-orchestrator/contracts";
import { BUSINESS_OPERATIONS_GATE } from "@/lib/rick-self-coding/types";

export const STANDING_AUTHORITY_POLICY_VERSION = "continuous/v1";

export type StageAuthorityClass =
  | "ORDINARY_DEVELOPMENT"
  | "SENSITIVE_HUMAN_REQUIRED"
  | "FORBIDDEN";

export type StandingAuthorityDecision = {
  class: StageAuthorityClass;
  humanGate: boolean;
  autoApprovalEligible: boolean;
  autoMergeEligible: boolean;
  autoContinueEligible: boolean;
  reasons: string[];
  blockers: string[];
  policyVersion: string;
};

const SENSITIVE_BLOB =
  /\bmoney\b|\bspend\b|\bpublish\b|\bkdp\b|\betsy\b|\bmeta\b|\bdeploy\b|\bcredential\b|\bsecret\b|\boauth\b|\bfirewall\b|security.?bound|\bhardware\b|\b200b\b|\blora\b|\bdestructive\b|\binfra\b|\bbusiness.?operations/i;

/**
 * Classify a stage for continuous autonomous development.
 * Explicit roadmap flags win when set; sensitive content always forces human gate.
 */
export function classifyStandingAuthority(opts: {
  stage: RoadmapStage;
  stageSpec?: StageSpec | null;
}): StandingAuthorityDecision {
  const reasons: string[] = [];
  const blockers: string[] = [];
  const stage = opts.stage;
  const spec = opts.stageSpec;
  const blob = [
    stage.id,
    stage.name,
    stage.lane,
    stage.notes || "",
    ...(spec?.forbiddenWork || []),
    ...(spec?.requirements || []),
  ].join("\n");

  if (!BUSINESS_OPERATIONS_GATE) {
    blockers.push("BUSINESS_OPERATIONS_GATE must remain closed (true)");
  }
  if (stage.moneyGate) blockers.push("moneyGate");
  if (stage.hardwareGate) blockers.push("hardwareGate");
  if (SENSITIVE_BLOB.test(blob)) {
    blockers.push("sensitive content markers in stage/spec");
  }
  if (
    /security|credential|secret|billing|publish|deploy|infra/i.test(stage.lane)
  ) {
    blockers.push(`sensitive lane:${stage.lane}`);
  }

  // Explicit humanGate on roadmap always respected for sensitivity.
  if (stage.humanGate === true && blockers.length === 0) {
    // Owner may still mark ordinary stages humanGate during registration;
    // standing authority may promote ONLY when auto flags are explicitly true.
    if (
      stage.autoApprovalEligible === true &&
      stage.autoMergeEligible === true
    ) {
      reasons.push("explicit auto flags override registration humanGate for ordinary class");
    } else {
      blockers.push("humanGate=true without explicit auto-eligibility flags");
    }
  }

  if (blockers.length) {
    return {
      class: "SENSITIVE_HUMAN_REQUIRED",
      humanGate: true,
      autoApprovalEligible: false,
      autoMergeEligible: false,
      autoContinueEligible: false,
      reasons,
      blockers,
      policyVersion: STANDING_AUTHORITY_POLICY_VERSION,
    };
  }

  const ordinary =
    stage.autoApprovalEligible === true &&
    stage.autoMergeEligible === true &&
    stage.allowedAutoContinue === true;

  if (ordinary) {
    reasons.push("ordinary bounded development under standing authority");
    return {
      class: "ORDINARY_DEVELOPMENT",
      humanGate: false,
      autoApprovalEligible: true,
      autoMergeEligible: true,
      autoContinueEligible: true,
      reasons,
      blockers: [],
      policyVersion: STANDING_AUTHORITY_POLICY_VERSION,
    };
  }

  // Default fail-closed: treat as human-required until explicitly ordinary.
  blockers.push("not explicitly ordinary (autoApproval+automerge+autocontinue)");
  return {
    class: "SENSITIVE_HUMAN_REQUIRED",
    humanGate: true,
    autoApprovalEligible: false,
    autoMergeEligible: false,
    autoContinueEligible: false,
    reasons,
    blockers,
    policyVersion: STANDING_AUTHORITY_POLICY_VERSION,
  };
}

/**
 * Owner-directed closeout override for an already OpenAI-APPROVED PR whose
 * reviewed hash still matches. Does not weaken permanent sensitive gates.
 */
export function ownerApprovedMergeOverrideAllowed(opts: {
  openAIDecision: string;
  reviewedDiffHash: string;
  currentDiffHash: string;
  businessOperationsGateClosed: boolean;
  moneyGate: boolean;
  publishOrDeployTouched: boolean;
}): { ok: boolean; detail: string } {
  if (!opts.businessOperationsGateClosed) {
    return { ok: false, detail: "BUSINESS_OPERATIONS_GATE not closed" };
  }
  if (opts.moneyGate) return { ok: false, detail: "moneyGate" };
  if (opts.publishOrDeployTouched) {
    return { ok: false, detail: "publish/deploy paths touched" };
  }
  if (opts.openAIDecision !== "APPROVE") {
    return { ok: false, detail: `decision=${opts.openAIDecision}` };
  }
  if (
    !opts.reviewedDiffHash ||
    opts.reviewedDiffHash !== opts.currentDiffHash
  ) {
    return { ok: false, detail: "reviewed hash != current hash" };
  }
  return {
    ok: true,
    detail: "Owner continuous-mode merge override after OpenAI APPROVE + hash bind",
  };
}
