/**
 * Formal approval validation, AUTO_POLICY progression semantics,
 * material invalidation, narrative rejection.
 */
import { APPROVAL_GATE_ORDERING_POLICY_VERSION } from "./types";
import type {
  ApprovalClass,
  AuthorizeRequest,
  FormalApprovalRecord,
} from "./types";

const CONSEQUENTIAL_EXECUTION_CLASSES: ApprovalClass[] = [
  "TOOL_ACTION",
  "MUTATION",
  "MERGE",
  "L3_ACT",
  "MONEY",
  "PUBLISH",
  "DEPLOY",
];

/** AUTO_POLICY is a progression decision — never consequential execution auth. */
export function isAutoPolicyProgression(
  approval: FormalApprovalRecord | null | undefined,
): boolean {
  if (!approval) return false;
  return (
    approval.approvalClass === "AUTO_POLICY_PROGRESSION" ||
    approval.issuerChannel === "AUTO_POLICY" ||
    approval.isProgressionDecision === true
  );
}

export function autoPolicyCannotAuthorizeConsequential(
  required: ApprovalClass,
  approval: FormalApprovalRecord | null,
): boolean {
  if (!isAutoPolicyProgression(approval)) return false;
  return CONSEQUENTIAL_EXECUTION_CLASSES.includes(required);
}

/** Narrative text never becomes formal approval. */
export function narrativeIsNotFormalApproval(
  narrative: string | null | undefined,
  treatAsApproval: boolean | undefined,
): { ok: boolean; reason: string } {
  if (treatAsApproval && narrative && narrative.trim()) {
    return {
      ok: false,
      reason: "narrative_text_is_not_formal_approval",
    };
  }
  return { ok: true, reason: "narrative_ignored" };
}

export function materialApprovalInvalid(
  req: AuthorizeRequest,
  approval: FormalApprovalRecord,
): { invalid: boolean; reason: string } {
  if (approval.status === "REJECTED") {
    return { invalid: true, reason: "approval_rejected" };
  }
  if (approval.status === "EXPIRED") {
    return { invalid: true, reason: "approval_expired" };
  }
  if (approval.status === "CONSUMED" && !approval.isProgressionDecision) {
    // Execution approvals: consumed cannot replay.
    // Progression decisions are CONSUMED-at-issue by design — handled separately.
    if (CONSEQUENTIAL_EXECUTION_CLASSES.includes(req.requiredApprovalClass)) {
      return { invalid: true, reason: "approval_already_consumed" };
    }
  }
  if (approval.expiresAt && Date.parse(approval.expiresAt) < Date.now()) {
    return { invalid: true, reason: "approval_past_expiry" };
  }
  if (
    approval.diffHash &&
    req.currentDiffHash &&
    approval.diffHash !== req.currentDiffHash
  ) {
    return { invalid: true, reason: "material_diff_hash_changed" };
  }
  if (
    approval.targetHash &&
    req.currentTargetHash &&
    approval.targetHash !== req.currentTargetHash
  ) {
    return { invalid: true, reason: "material_target_changed" };
  }
  if (
    approval.mutationScopeHash &&
    req.mutationScope &&
    approval.mutationScopeHash !== req.mutationScope.scopeHash
  ) {
    return { invalid: true, reason: "material_mutation_scope_changed" };
  }
  if (
    approval.policyVersion &&
    req.currentPolicyVersion &&
    approval.policyVersion !== req.currentPolicyVersion
  ) {
    return { invalid: true, reason: "material_policy_version_changed" };
  }
  // Unrelated repo noise must NOT invalidate
  if (req.unrelatedRepoNoise) {
    return { invalid: false, reason: "unrelated_noise_ignored" };
  }
  return { invalid: false, reason: "material_ok" };
}

export function subjectBindingMismatch(
  req: AuthorizeRequest,
  approval: FormalApprovalRecord,
): { mismatch: boolean; reason: string } {
  if (req.stageId && approval.stageId && req.stageId !== approval.stageId) {
    return { mismatch: true, reason: "stageId_mismatch" };
  }
  if (
    approval.actionId &&
    req.actionId &&
    approval.actionId !== req.actionId
  ) {
    return { mismatch: true, reason: "actionId_mismatch" };
  }
  if (
    approval.toolName &&
    req.toolName &&
    approval.toolName !== req.toolName
  ) {
    return { mismatch: true, reason: "toolName_mismatch" };
  }
  if (
    approval.authorityClass &&
    req.authorityClass &&
    approval.authorityClass !== req.authorityClass
  ) {
    return { mismatch: true, reason: "authorityClass_mismatch" };
  }
  if (
    approval.policyClass &&
    req.policyClass &&
    approval.policyClass !== req.policyClass
  ) {
    return { mismatch: true, reason: "policyClass_mismatch" };
  }
  return { mismatch: false, reason: "subject_ok" };
}

export function scopeWidened(
  approved: { scopeHash: string; allowedFiles: string[] } | null,
  requested: { scopeHash: string; allowedFiles: string[] } | null,
): boolean {
  if (!approved || !requested) return false;
  if (requested.scopeHash !== approved.scopeHash) {
    // Widened if requested adds files not in approved
    const allow = new Set(approved.allowedFiles);
    return requested.allowedFiles.some((f) => !allow.has(f));
  }
  return false;
}

export function makeFormalApproval(
  partial: Omit<FormalApprovalRecord, "singleUse" | "policyVersion"> & {
    policyVersion?: string;
  },
): FormalApprovalRecord {
  return {
    ...partial,
    singleUse: true,
    policyVersion:
      partial.policyVersion || APPROVAL_GATE_ORDERING_POLICY_VERSION,
  };
}
