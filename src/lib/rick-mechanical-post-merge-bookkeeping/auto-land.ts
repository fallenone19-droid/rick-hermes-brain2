/**
 * Auto-land eligibility for MECHANICAL_POST_MERGE_BOOKKEEPING.
 * Distinct from ordinary-bounded-development Safe Class.
 */
import { validateMechanicalCloseoutPatch, validateSemanticSafety } from "./schema";
import { hashPatch } from "./hash";
import {
  MECHANICAL_CLOSEOUT_POLICY_VERSION,
  MECHANICAL_CLOSEOUT_VALIDATOR_VERSION,
  MECHANICAL_SAFE_CLASS_NAME,
  type CloseoutEvidence,
  type DurableStateSnapshot,
  type MechanicalCloseoutPatch,
  type SuccessorSelection,
} from "./types";
import { validateCloseoutPreconditions } from "./patch-compute";

export type MechanicalAutoLandResult = {
  eligible: boolean;
  decision: "AUTO" | "HUMAN_REQUIRED" | "BLOCKED";
  safeClass: typeof MECHANICAL_SAFE_CLASS_NAME | "unknown";
  policyVersion: string;
  validatorVersion: string;
  blockingGates: string[];
  reasons: string[];
  patchHash: string | null;
};

/**
 * Evaluate whether a *computed* mechanical closeout patch may auto-land.
 * Requires engine-computed patch + full evidence binding.
 */
export function evaluateMechanicalCloseoutAutoLand(opts: {
  evidence: CloseoutEvidence;
  state: DurableStateSnapshot;
  successor: SuccessorSelection;
  /** Must be the engine-computed patch — not arbitrary caller content. */
  computedPatch: MechanicalCloseoutPatch;
  observedBaseCommit: string;
  observedDurableStateHash: string;
  bogClosed?: boolean;
}): MechanicalAutoLandResult {
  const blockingGates: string[] = [];
  const reasons: string[] = [];
  const deny = (gate: string, reason: string) => {
    blockingGates.push(gate);
    reasons.push(reason);
  };

  const pre = validateCloseoutPreconditions({
    evidence: opts.evidence,
    state: opts.state,
    successor: opts.successor,
  });
  if (!pre.ok) deny("PRECONDITION", pre.reason);

  if (opts.observedBaseCommit !== opts.evidence.expectedBaseCommit) {
    deny("STALE_BASE", "stale_expected_base_commit");
  }
  if (
    opts.observedDurableStateHash !== opts.evidence.expectedDurableStateHash
  ) {
    deny("STALE_STATE", "stale_durable_state_hash");
  }

  if (opts.computedPatch.patchKind !== "MECHANICAL_POST_MERGE_BOOKKEEPING") {
    deny("PATCH_KIND", "not_mechanical_patch");
  }
  if (opts.computedPatch.stageId !== opts.evidence.stageId) {
    deny("STAGE_BINDING", "wrong_stage_binding");
  }

  const schema = validateMechanicalCloseoutPatch(opts.computedPatch);
  if (!schema.ok) deny("SCHEMA", schema.reason);

  const semantic = validateSemanticSafety({
    before: {
      controller: opts.state.controller,
      checkpoint: opts.state.checkpoint,
      roadmapStages: opts.state.roadmap.stages as unknown as Array<
        Record<string, unknown>
      >,
      bogClosed: opts.bogClosed !== false,
    },
    patch: opts.computedPatch,
  });
  if (!semantic.ok) {
    deny("SEMANTIC", semantic.reason);
  }

  // Sensitive policy-like free-form already rejected in schema; if SEMANTIC
  // says HUMAN_REQUIRED patterns — escalate to HUMAN_REQUIRED decision.
  const humanRequired = blockingGates.some((g) =>
    ["SEMANTIC"].includes(g),
  );

  if (blockingGates.length) {
    return {
      eligible: false,
      decision: humanRequired ? "HUMAN_REQUIRED" : "BLOCKED",
      safeClass: "unknown",
      policyVersion: MECHANICAL_CLOSEOUT_POLICY_VERSION,
      validatorVersion: MECHANICAL_CLOSEOUT_VALIDATOR_VERSION,
      blockingGates,
      reasons,
      patchHash: null,
    };
  }

  return {
    eligible: true,
    decision: "AUTO",
    safeClass: MECHANICAL_SAFE_CLASS_NAME,
    policyVersion: MECHANICAL_CLOSEOUT_POLICY_VERSION,
    validatorVersion: MECHANICAL_CLOSEOUT_VALIDATOR_VERSION,
    blockingGates: [],
    reasons: ["mechanical_closeout_schema_exact"],
    patchHash: hashPatch(opts.computedPatch),
  };
}

/** Classify changed paths as mechanical-closeout-shaped (not a whitelist). */
export function pathsLookLikeMechanicalCloseout(files: string[]): boolean {
  if (!files.length) return false;
  const allowedExact = new Set([
    ".hermes/development/AUTONOMOUS_CONTROLLER.json",
    ".hermes/development/CURRENT_CHECKPOINT.json",
    ".hermes/development/RICK_BUILD_ROADMAP.json",
    "rick/ACTIVE-PHASE.md",
  ]);
  return files.every((f) => {
    const norm = f.replace(/\\/g, "/");
    if (allowedExact.has(norm)) return true;
    if (/^\.hermes\/development\/audits\/[^/]+\/AUDIT\.(json|md)$/.test(norm)) {
      return true;
    }
    if (
      /^\.hermes\/development\/supervisor\/reviews\/[^/]+\.json$/.test(norm)
    ) {
      return true;
    }
    return false;
  });
}
