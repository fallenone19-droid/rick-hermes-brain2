/**
 * Deterministic auto-approval policy (Stage 2.2).
 * No LLM decides eligibility. OpenAI review is evidence only.
 */
import { createHash } from "node:crypto";
import type { BuildRoadmap, RoadmapStage, StageSpec } from "./contracts";
import { getStage } from "./roadmap";
import { forceHumanReview } from "@/lib/rick-dev-review/review-policy";

export const AUTO_APPROVAL_POLICY_VERSION = "2.2.0";

export type AutoApprovalContext = {
  roadmap: BuildRoadmap;
  stage: RoadmapStage;
  stageSpec: StageSpec | null;
  /** Exact next canonical PLANNED stage under evaluation */
  priorStageId: string | null;
  priorStageStatus: string | null;
  priorReviewDecision: string | null;
  priorReviewId: string | null;
  deterministicValidationStatus: string | null;
  unresolvedHighCritical: boolean;
  roadmapHash: string;
  expectedRoadmapHash: string;
  stageSpecHash: string;
  expectedStageSpecHash: string;
  sourceCommit: string | null;
  expectedSourceCommit: string | null;
  unexpectedDirty: boolean;
  /** Optional consequential class markers from stage/spec */
  consequentialClasses?: string[];
};

export type AutoApprovalEligibilityResult = {
  eligible: boolean;
  stageId: string;
  reasons: string[];
  blockingGates: string[];
  roadmapHash: string;
  stageSpecHash: string;
  sourceCommit: string;
  policyVersion: string;
};

const PERMANENT_HUMAN_GATED_CLASSES = [
  "money",
  "spend",
  "publishing",
  "publish",
  "kdp",
  "retailer",
  "etsy",
  "meta",
  "ad_spend",
  "deploy",
  "production_deploy",
  "credentials",
  "secrets",
  "oauth",
  "account_permission",
  "firewall",
  "security_group",
  "remote_access",
  "worker_isolation",
  "security_boundary",
  "destructive_external",
  "hardware",
  "unknown_consequential",
] as const;

const RISK_BLOB_PATTERN =
  /\bmoney\b|\bspend\b|\bpublish\b|\bkdp\b|\betsy\b|\bmeta\b|\bdeploy\b|\bcredential\b|\bsecret\b|\boauth\b|\bfirewall\b|security.?bound|\bhardware\b|\b200b\b|\blora\b|\bqlora\b|\bdestructive\b/i;

export function hashCanonicalJson(value: unknown): string {
  return createHash("sha256")
    .update(JSON.stringify(value))
    .digest("hex");
}

export function hashRoadmap(roadmap: BuildRoadmap): string {
  // Hash definition fields only — exclude transient status overlays if present
  const defs = roadmap.stages.map((s) => ({
    id: s.id,
    name: s.name,
    lane: s.lane,
    sequence: s.sequence,
    dependsOn: s.dependsOn,
    reviewAfter: s.reviewAfter,
    allowedAutoContinue: s.allowedAutoContinue,
    autoApprovalEligible: Boolean(s.autoApprovalEligible),
    autoMergeEligible: Boolean(s.autoMergeEligible),
    hardwareGate: s.hardwareGate,
    externalSetupGate: s.externalSetupGate,
    moneyGate: s.moneyGate,
    requiresHumanReview: Boolean(s.requiresHumanReview),
    humanGate: Boolean(s.humanGate),
    stageSpecRef: s.stageSpecRef,
  }));
  return hashCanonicalJson({
    roadmapVersion: roadmap.roadmapVersion,
    stages: defs,
  });
}

export function hashStageSpec(spec: StageSpec | null): string {
  if (!spec) return "missing";
  return hashCanonicalJson(spec);
}

function collectConsequentialClasses(
  stage: RoadmapStage,
  spec: StageSpec | null,
  extra?: string[],
): string[] {
  // Structural + explicit only — do NOT scrape notes (often document DISABLED gates).
  const found = new Set<string>(extra || []);
  if (stage.moneyGate) found.add("money");
  if (stage.hardwareGate) found.add("hardware");
  if (stage.externalSetupGate) found.add("unknown_consequential");
  const lane = String(stage.lane || "").toLowerCase();
  if (lane === "etsy") found.add("etsy");
  if (lane === "meta") found.add("meta");
  if (lane === "security") found.add("security_boundary");
  const idName = `${stage.id} ${stage.name}`.toLowerCase();
  if (/\bmoney\b|\bspend\b|billing/.test(idName)) found.add("money");
  if (/\bpublish\b|\bkdp\b|retailer/.test(idName) && !/prep|fixture|safe|test/.test(idName)) {
    found.add("publishing");
  }
  if (/\bdeploy\b/.test(idName) && !/fixture|safe|test/.test(idName)) found.add("deploy");
  if (/credential|secret|oauth/.test(idName)) found.add("credentials");
  if (/firewall|security.?bound|perimeter/.test(idName)) found.add("security_boundary");
  if (/etsy/.test(idName)) found.add("etsy");
  if (/\bmeta\b/.test(idName)) found.add("meta");
  void spec;
  return [...found];
}

/**
 * Authoritative deterministic eligibility check.
 * Fail closed: ANY failed condition → DENIED.
 */
export function evaluateAutoApprovalEligibility(
  ctx: AutoApprovalContext,
): AutoApprovalEligibilityResult {
  const reasons: string[] = [];
  const blockingGates: string[] = [];
  const stageId = ctx.stage.id;
  const sourceCommit = ctx.sourceCommit || "";

  const deny = (gate: string, reason: string) => {
    blockingGates.push(gate);
    reasons.push(reason);
  };

  // Must already exist in canonical roadmap (caller provides stage from roadmap)
  if (!getStage(ctx.roadmap, stageId)) {
    deny("NON_CANONICAL", `Stage ${stageId} not in canonical roadmap`);
  }

  if (ctx.stage.status !== "PLANNED") {
    deny(
      "STATUS_NOT_PLANNED",
      `Stage status=${ctx.stage.status}; auto-approval only from PLANNED`,
    );
  }

  if (!ctx.stageSpec || ctx.stageSpec.id !== stageId) {
    deny(
      "STAGE_SPEC_MISSING",
      ctx.stageSpec
        ? `Stage spec id mismatch: ${ctx.stageSpec.id} != ${stageId}`
        : `Stage spec missing for ${stageId}`,
    );
  } else if (ctx.stage.stageSpecRef && !ctx.stage.stageSpecRef.includes(stageId)) {
    deny(
      "STAGE_SPEC_REF_MISMATCH",
      `stageSpecRef ${ctx.stage.stageSpecRef} does not match stage id`,
    );
  }

  for (const dep of ctx.stage.dependsOn) {
    const d = getStage(ctx.roadmap, dep);
    if (!d || !["PASS", "COMPLETE"].includes(d.status)) {
      deny(
        "PREREQUISITE_NOT_SATISFIED",
        `Dependency ${dep} status=${d?.status ?? "missing"}`,
      );
    }
  }

  if (ctx.priorStageId) {
    if (
      !ctx.priorStageStatus ||
      !["PASS", "COMPLETE"].includes(ctx.priorStageStatus)
    ) {
      deny(
        "PRIOR_STAGE_NOT_PASS",
        `Prior stage ${ctx.priorStageId} status=${ctx.priorStageStatus}`,
      );
    }
  }

  if (ctx.priorReviewDecision !== "APPROVE") {
    deny(
      "PRIOR_REVIEW_NOT_APPROVE",
      `Prior review decision=${ctx.priorReviewDecision || "none"}`,
    );
  }

  if (
    ctx.deterministicValidationStatus !== "PASS" &&
    ctx.deterministicValidationStatus !== "APPROVE"
  ) {
    deny(
      "DETERMINISTIC_VALIDATION_NOT_PASS",
      `Deterministic validation=${ctx.deterministicValidationStatus || "none"}`,
    );
  }

  if (ctx.unresolvedHighCritical) {
    deny("UNRESOLVED_HIGH_CRITICAL", "Unresolved HIGH/CRITICAL blocker present");
  }

  if (ctx.stage.autoApprovalEligible !== true) {
    deny(
      "AUTO_APPROVAL_NOT_ELIGIBLE",
      "autoApprovalEligible=false (default fail-closed)",
    );
  }

  if (ctx.stage.requiresHumanReview === true) {
    deny("REQUIRES_HUMAN_REVIEW", "requiresHumanReview=true");
  }

  if (ctx.stage.humanGate === true) {
    deny("HUMAN_GATE", "humanGate=true");
  }

  if (ctx.stage.reviewAfter === true && ctx.stage.autoApprovalEligible !== true) {
    // reviewAfter on the *next* stage means human should review before continuing;
    // auto-approval of a reviewAfter stage is still blocked unless explicitly eligible
    // (eligibility already checked). Extra safety: forceHumanReview override.
  }

  if (forceHumanReview(ctx.stage, ctx.stageSpec)) {
    deny(
      "REVIEW_POLICY_FORCE_HUMAN",
      "review-policy forceHumanReview requires Michael",
    );
  }

  if (ctx.stage.moneyGate) {
    deny("MONEY_GATE", "moneyGate=true — permanent human gate");
  }
  if (ctx.stage.hardwareGate) {
    deny("HARDWARE_GATE", "hardwareGate=true — permanent human gate");
  }
  if (ctx.stage.externalSetupGate) {
    deny("EXTERNAL_SETUP_GATE", "externalSetupGate=true");
  }

  const classes = collectConsequentialClasses(
    ctx.stage,
    ctx.stageSpec,
    ctx.consequentialClasses,
  );
  for (const cls of classes) {
    if (
      (PERMANENT_HUMAN_GATED_CLASSES as readonly string[]).includes(cls) ||
      cls === "unknown_consequential"
    ) {
      deny(
        `CLASS_${cls.toUpperCase()}`,
        `Permanent human-gated class: ${cls}`,
      );
    }
  }

  // Explicit risk blob on id/name (not notes) — never auto-approve
  if (RISK_BLOB_PATTERN.test(`${ctx.stage.id} ${ctx.stage.name}`)) {
    // Allow synthetic fixture names containing "safe" / "automation"
    if (!/safe|fixture|test/i.test(ctx.stage.id)) {
      deny("RISK_NAME_PATTERN", "Stage id/name matches permanent risk pattern");
    }
  }

  if (ctx.roadmapHash !== ctx.expectedRoadmapHash) {
    deny(
      "ROADMAP_HASH_MISMATCH",
      `Roadmap hash mismatch ${ctx.roadmapHash.slice(0, 12)}!=${ctx.expectedRoadmapHash.slice(0, 12)}`,
    );
  }

  if (ctx.stageSpecHash !== ctx.expectedStageSpecHash) {
    deny(
      "STAGE_SPEC_HASH_MISMATCH",
      `Stage spec hash mismatch ${ctx.stageSpecHash.slice(0, 12)}!=${ctx.expectedStageSpecHash.slice(0, 12)}`,
    );
  }

  if (
    ctx.expectedSourceCommit &&
    ctx.sourceCommit &&
    ctx.expectedSourceCommit !== ctx.sourceCommit
  ) {
    deny(
      "SOURCE_COMMIT_MISMATCH",
      `Source commit ${ctx.sourceCommit.slice(0, 12)}!=${ctx.expectedSourceCommit.slice(0, 12)}`,
    );
  }

  if (ctx.unexpectedDirty) {
    deny("UNEXPECTED_DIRTY", "Unexpected dirty source files present");
  }

  // Hard refuse known unsafe roadmap ids even if flags were tampered in memory
  if (
    stageId === "books-stage7" ||
    stageId === "learning-system-phase-a" ||
    stageId === "learning-system-phase-b" ||
    stageId.startsWith("books-stage8")
  ) {
    deny("HARD_REFUSE_STAGE", `Stage ${stageId} is never auto-approval eligible`);
  }

  const eligible = blockingGates.length === 0;
  if (eligible) {
    reasons.push("All auto-approval policy conditions satisfied");
  }

  return {
    eligible,
    stageId,
    reasons,
    blockingGates,
    roadmapHash: ctx.roadmapHash,
    stageSpecHash: ctx.stageSpecHash,
    sourceCommit,
    policyVersion: AUTO_APPROVAL_POLICY_VERSION,
  };
}

export { PERMANENT_HUMAN_GATED_CLASSES };
