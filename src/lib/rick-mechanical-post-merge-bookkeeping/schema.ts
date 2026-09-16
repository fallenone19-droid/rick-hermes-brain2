/**
 * Field-level allow/forbid schema for MECHANICAL_POST_MERGE_BOOKKEEPING.
 * No directory whitelist — exact operations and fields only.
 */
import type { MechanicalCloseoutFileOp, MechanicalCloseoutPatch } from "./types";
import { MECHANICAL_CLOSEOUT_VALIDATOR_VERSION } from "./types";

/** Controller fields the engine may set. */
export const ALLOWED_CONTROLLER_FIELDS = new Set([
  "phase",
  "activeStageId",
  "activeRunId",
  "activeBranch",
  "activePr",
  "lastPassStageId",
  "nextStageId",
  "lastReviewId",
  "lastReviewedDiffHash",
  "lastDecision",
  "lastAuditId",
  "knownLimitations",
  "interruption",
  "usage",
  "updatedAt",
]);

export const ALLOWED_CHECKPOINT_FIELDS = new Set([
  "lastStage",
  "lastStatus",
  "nextPlannedStage",
  "nextApprovedStage",
  "lastCompletedEvidence",
  "reviewRequired",
  "updatedAt",
  "knownBlockers",
]);

export const ALLOWED_ROADMAP_STAGE_FIELDS = new Set([
  "status",
  "completedAt",
  "reviewApproved",
  "notes",
]);

/** Forbidden keys anywhere in a mechanical patch payload. */
export const FORBIDDEN_SEMANTIC_KEYS = [
  "humanGate",
  "autoMergeEligible",
  "autoApprovalEligible",
  "allowedAutoContinue",
  "dependsOn",
  "classification",
  "BUSINESS_OPERATIONS_GATE",
  "standingAuthority",
  "AUTHORITY_EXPANSION",
] as const;

const COMPLETION_NOTES_RE =
  /^MECHANICAL_CLOSEOUT stage=([^\s]+) pr=([^\s]+) merge=([A-Za-z0-9]+) review=([^\s]+) reviewedHash=([A-Za-z0-9_-]+) finalHash=([A-Za-z0-9_-]+) verification=PASS completedAt=([0-9T:\.\-Z]+)$/;

export function isTemplatedCompletionNotes(notes: string): boolean {
  return COMPLETION_NOTES_RE.test(notes.trim());
}

export function buildTemplatedCompletionNotes(opts: {
  stageId: string;
  pr: string | number;
  mergeCommit: string;
  reviewId: string;
  reviewedHash: string;
  finalHash: string;
  completedAt: string;
}): string {
  return [
    "MECHANICAL_CLOSEOUT",
    `stage=${opts.stageId}`,
    `pr=${opts.pr}`,
    `merge=${opts.mergeCommit}`,
    `review=${opts.reviewId}`,
    `reviewedHash=${opts.reviewedHash}`,
    `finalHash=${opts.finalHash}`,
    "verification=PASS",
    `completedAt=${opts.completedAt}`,
  ].join(" ");
}

export function buildActivePhaseProjection(opts: {
  stageId: string;
  status: "PASS";
  nextStageId: string;
  mergeCommit: string;
  reviewId: string;
}): string[] {
  return [
    `<!-- MECHANICAL_STATUS_PROJECTION -->`,
    `Current: ${opts.stageId} = ${opts.status}`,
    `Updated: next=${opts.nextStageId} merge=${opts.mergeCommit} review=${opts.reviewId}`,
    `<!-- /MECHANICAL_STATUS_PROJECTION -->`,
  ];
}

export function validateActivePhaseProjectionLines(lines: string[]): {
  ok: boolean;
  reason: string;
} {
  if (lines.length !== 4) {
    return { ok: false, reason: "unexpected_projection_line_count" };
  }
  if (lines[0] !== "<!-- MECHANICAL_STATUS_PROJECTION -->") {
    return { ok: false, reason: "missing_projection_open" };
  }
  if (lines[3] !== "<!-- /MECHANICAL_STATUS_PROJECTION -->") {
    return { ok: false, reason: "missing_projection_close" };
  }
  if (!/^Current: .+ = PASS$/.test(lines[1])) {
    return { ok: false, reason: "bad_current_projection" };
  }
  if (!/^Updated: next=.+ merge=[a-f0-9]+ review=.+$/.test(lines[2])) {
    return { ok: false, reason: "bad_updated_projection" };
  }
  return { ok: true, reason: "projection_ok" };
}

function containsForbiddenKey(obj: unknown, depth = 0): string | null {
  if (depth > 8 || obj == null || typeof obj !== "object") return null;
  if (Array.isArray(obj)) {
    for (const v of obj) {
      const hit = containsForbiddenKey(v, depth + 1);
      if (hit) return hit;
    }
    return null;
  }
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (
      FORBIDDEN_SEMANTIC_KEYS.some(
        (f) => f.toLowerCase() === k.toLowerCase(),
      )
    ) {
      // Allow reading existing values only when comparing — patch must not SET these.
      return k;
    }
    const hit = containsForbiddenKey(v, depth + 1);
    if (hit) return hit;
  }
  return null;
}

export function validateFileOp(op: MechanicalCloseoutFileOp): {
  ok: boolean;
  reason: string;
} {
  switch (op.path) {
    case "AUTONOMOUS_CONTROLLER.json": {
      if (op.op !== "update_fields") {
        return { ok: false, reason: "controller_bad_op" };
      }
      for (const key of Object.keys(op.fields)) {
        if (!ALLOWED_CONTROLLER_FIELDS.has(key)) {
          return { ok: false, reason: `unexpected_controller_field:${key}` };
        }
      }
      // Free-form text fields must be enumerated / cleared only
      if (
        "knownLimitations" in op.fields &&
        op.fields.knownLimitations !== null &&
        !(
          Array.isArray(op.fields.knownLimitations) &&
          (op.fields.knownLimitations as unknown[]).every(
            (x) => typeof x === "string" && /^ENUM:/.test(x),
          )
        ) &&
        !(
          Array.isArray(op.fields.knownLimitations) &&
          (op.fields.knownLimitations as unknown[]).length === 0
        )
      ) {
        // Allow empty array or ENUM:-prefixed only
        if (
          !(
            Array.isArray(op.fields.knownLimitations) &&
            (op.fields.knownLimitations as unknown[]).length === 0
          )
        ) {
          return { ok: false, reason: "freeform_knownLimitations" };
        }
      }
      if (
        "interruption" in op.fields &&
        op.fields.interruption !== null &&
        typeof op.fields.interruption === "object"
      ) {
        const inter = op.fields.interruption as Record<string, unknown>;
        if (inter.kind && typeof inter.kind === "string") {
          const allowed = new Set([
            "HUMAN_REQUIRED",
            "BLOCK",
            "ESCALATE",
            "CLEARED",
          ]);
          if (!allowed.has(inter.kind)) {
            return { ok: false, reason: "freeform_interruption_kind" };
          }
        }
      }
      return { ok: true, reason: "controller_ok" };
    }
    case "CURRENT_CHECKPOINT.json": {
      if (op.op !== "update_fields") {
        return { ok: false, reason: "checkpoint_bad_op" };
      }
      for (const key of Object.keys(op.fields)) {
        if (!ALLOWED_CHECKPOINT_FIELDS.has(key)) {
          return { ok: false, reason: `unexpected_checkpoint_field:${key}` };
        }
      }
      if (
        "knownBlockers" in op.fields &&
        !(
          Array.isArray(op.fields.knownBlockers) &&
          (op.fields.knownBlockers as unknown[]).every(
            (x) =>
              typeof x === "string" &&
              (/^ENUM:/.test(x) || x.startsWith("CLEARED:")),
          )
        )
      ) {
        return { ok: false, reason: "freeform_knownBlockers" };
      }
      return { ok: true, reason: "checkpoint_ok" };
    }
    case "RICK_BUILD_ROADMAP.json": {
      if (op.op !== "update_existing_stage_and_pointer") {
        return { ok: false, reason: "roadmap_bad_op" };
      }
      for (const key of Object.keys(op.stageFields)) {
        if (!ALLOWED_ROADMAP_STAGE_FIELDS.has(key)) {
          return { ok: false, reason: `unexpected_roadmap_stage_field:${key}` };
        }
      }
      if (op.stageFields.status !== undefined && op.stageFields.status !== "PASS") {
        return { ok: false, reason: "roadmap_status_not_pass" };
      }
      if (
        typeof op.stageFields.notes === "string" &&
        !isTemplatedCompletionNotes(op.stageFields.notes)
      ) {
        return { ok: false, reason: "freeform_roadmap_notes" };
      }
      // Forbidden semantic keys must not appear in stageFields
      for (const forbidden of FORBIDDEN_SEMANTIC_KEYS) {
        if (forbidden in op.stageFields) {
          return { ok: false, reason: `forbidden_roadmap_field:${forbidden}` };
        }
      }
      return { ok: true, reason: "roadmap_ok" };
    }
    default: {
      if (/^audits\/[^/]+\/AUDIT\.json$/.test(op.path)) {
        if (op.op !== "write_exact") {
          return { ok: false, reason: "audit_json_bad_op" };
        }
        return { ok: true, reason: "audit_json_ok" };
      }
      if (/^audits\/[^/]+\/AUDIT\.md$/.test(op.path)) {
        if (op.op !== "write_exact") {
          return { ok: false, reason: "audit_md_bad_op" };
        }
        if (typeof op.content !== "string") {
          return { ok: false, reason: "audit_md_not_string" };
        }
        return { ok: true, reason: "audit_md_ok" };
      }
      if (/^supervisor\/reviews\/[^/]+\.json$/.test(op.path)) {
        if (op.op !== "write_exact_copy") {
          return { ok: false, reason: "review_copy_bad_op" };
        }
        return { ok: true, reason: "review_copy_ok" };
      }
      if (op.path === "ACTIVE-PHASE.md") {
        if (op.op !== "status_projection") {
          return { ok: false, reason: "active_phase_bad_op" };
        }
        return validateActivePhaseProjectionLines(op.projectionLines);
      }
      return { ok: false, reason: `unexpected_path:${op.path}` };
    }
  }
}

export function validateMechanicalCloseoutPatch(patch: MechanicalCloseoutPatch): {
  ok: boolean;
  reason: string;
  pathResults: Array<{ path: string; ok: boolean; reason: string }>;
} {
  if (patch.patchKind !== "MECHANICAL_POST_MERGE_BOOKKEEPING") {
    return {
      ok: false,
      reason: "bad_patch_kind",
      pathResults: [],
    };
  }
  if (patch.validatorVersion !== MECHANICAL_CLOSEOUT_VALIDATOR_VERSION) {
    return {
      ok: false,
      reason: "validator_version_mismatch",
      pathResults: [],
    };
  }
  if (!patch.files.length) {
    return { ok: false, reason: "empty_patch", pathResults: [] };
  }
  const pathResults = patch.files.map((op) => {
    const v = validateFileOp(op);
    return { path: op.path, ok: v.ok, reason: v.reason };
  });
  const bad = pathResults.find((p) => !p.ok);
  if (bad) {
    return { ok: false, reason: bad.reason, pathResults };
  }
  // No broad .hermes path
  for (const op of patch.files) {
    if (op.path.includes("*") || op.path.endsWith("/")) {
      return {
        ok: false,
        reason: "broad_path_rejected",
        pathResults,
      };
    }
  }
  return { ok: true, reason: "schema_ok", pathResults };
}

/**
 * Semantic safety: reject policy/authority/roadmap-semantic deltas.
 */
export function validateSemanticSafety(opts: {
  before: {
    controller: Record<string, unknown>;
    checkpoint: Record<string, unknown>;
    roadmapStages: Array<Record<string, unknown>>;
    bogClosed: boolean;
  };
  patch: MechanicalCloseoutPatch;
}): { ok: boolean; reason: string } {
  if (!opts.before.bogClosed) {
    return { ok: false, reason: "bog_not_closed" };
  }

  const roadmapOp = opts.patch.files.find(
    (f) => f.path === "RICK_BUILD_ROADMAP.json",
  );
  if (roadmapOp && roadmapOp.path === "RICK_BUILD_ROADMAP.json") {
    const beforeStage = opts.before.roadmapStages.find(
      (s) => s.id === roadmapOp.stageId,
    );
    if (!beforeStage) {
      return { ok: false, reason: "new_stage_registration_rejected" };
    }
    // Must not change classification / gates / deps via omitted fields —
    // engine only writes allowed stage fields; verify before snapshot intact.
    for (const key of [
      "humanGate",
      "autoMergeEligible",
      "autoApprovalEligible",
      "allowedAutoContinue",
      "dependsOn",
      "sequence",
      "classification",
    ] as const) {
      if (key in roadmapOp.stageFields) {
        return { ok: false, reason: `${key}_mutation_rejected` };
      }
    }
  }

  // Patch JSON must not smuggle forbidden semantic keys into field updates
  for (const op of opts.patch.files) {
    if ("fields" in op) {
      const hit = containsForbiddenKey(op.fields);
      if (hit) return { ok: false, reason: `forbidden_key_in_fields:${hit}` };
    }
    if ("stageFields" in op) {
      const hit = containsForbiddenKey(op.stageFields);
      if (hit) return { ok: false, reason: `forbidden_key_in_stage:${hit}` };
    }
  }

  return { ok: true, reason: "semantic_ok" };
}
