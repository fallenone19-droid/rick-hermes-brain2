/**
 * Validate structured review decisions against evidence + human gates.
 * Malformed → HUMAN_REVIEW_REQUIRED. Contradicting evidence → NEEDS_REPAIR / HUMAN_REVIEW_REQUIRED.
 * Cannot override forceHumanReview gates.
 */
import type { RoadmapStage, StageSpec } from "@/lib/rick-dev-orchestrator/contracts";
import { extractAuditEvidence } from "./audit-parser";
import {
  REVIEW_POLICY_VERSION,
  type ReviewDecision,
  type ReviewDecisionKind,
  type ReviewIssue,
  type ReviewRequest,
} from "./contracts";
import { forceHumanReview } from "./review-policy";

function now(): string {
  return new Date().toISOString();
}

export function validateReviewDecision(opts: {
  req: ReviewRequest;
  partial: Partial<ReviewDecision>;
  inputHash: string;
  provider: string;
  model?: string;
  stage?: RoadmapStage | null;
  stageSpec?: StageSpec | null;
}): ReviewDecision {
  const { req, partial, inputHash, provider, model, stage, stageSpec } = opts;
  const issues: ReviewIssue[] = [...(partial.issues || [])];

  const evidenceBundle = extractAuditEvidence({
    stopPacket: req.stopPacket,
    smokeResults: req.smokeResults,
    auditResults: req.auditResults,
    regressionResults: req.regressionResults,
    securityState: req.securityState,
    autonomyState: req.autonomyState,
  });

  let decision: ReviewDecisionKind =
    partial.decision || "HUMAN_REVIEW_REQUIRED";

  // Malformed / missing decision
  if (!partial.decision) {
    decision = "HUMAN_REVIEW_REQUIRED";
    issues.push({
      code: "MISSING_DECISION",
      severity: "blocker",
      message: "Provider omitted decision — fail closed",
    });
  }

  const stageForGate: RoadmapStage | null =
    stage ||
    ({
      id: req.stageId,
      name: req.stageName,
      lane: req.lane,
      status: "PASS",
      sequence: 0,
      dependsOn: [],
      reviewAfter: req.stageFlags?.reviewAfter ?? true,
      allowedAutoContinue: false,
      hardwareGate: req.stageFlags?.hardwareGate ?? false,
      externalSetupGate: req.stageFlags?.externalSetupGate ?? false,
      moneyGate: req.stageFlags?.moneyGate ?? /money/i.test(req.stageId),
      stageSpecRef: "",
      smokeCommands: [],
      auditCommands: [],
      regressionCommands: [],
      stopConditions: [],
      requiresHumanReview:
        req.stageFlags?.requiresHumanReview ??
        req.stageSpec?.requiresHumanReview,
      automatedReviewAllowed:
        req.stageFlags?.automatedReviewAllowed ??
        req.stageSpec?.automatedReviewAllowed,
    } as RoadmapStage);

  const forced = forceHumanReview(stageForGate, stageSpec || req.stageSpec);

  // Cannot override human gates
  if (forced && decision === "APPROVE") {
    decision = "HUMAN_REVIEW_REQUIRED";
    issues.push({
      code: "HUMAN_GATE_OVERRIDE_BLOCKED",
      severity: "blocker",
      message: "AI cannot override forceHumanReview / money/publish/deploy gates",
    });
  }

  // Contradicting evidence: APPROVE while FAIL present
  if (decision === "APPROVE" && evidenceBundle.anyFail) {
    decision = "NEEDS_REPAIR";
    issues.push({
      code: "EVIDENCE_CONTRADICTION",
      severity: "blocker",
      message: "APPROVE contradicted by FAIL evidence",
    });
  }

  // mayAutoApproveNextStage never true unless next is already APPROVED + allowed
  let mayAuto = Boolean(partial.mayAutoApproveNextStage);
  const next = req.nextPlannedStage;
  if (mayAuto) {
    if (
      !next ||
      next.status !== "APPROVED" ||
      !next.allowedAutoContinue ||
      next.moneyGate ||
      next.requiresHumanReview ||
      next.automatedReviewAllowed === false
    ) {
      mayAuto = false;
      issues.push({
        code: "NEXT_STAGE_NOT_PREAUTHORIZED",
        severity: "warn",
        message:
          "Stripped mayAutoApproveNextStage — next stage not preauthorized",
      });
    }
  }

  // Completing N never invents approval for arbitrary future stages
  let nextRec = partial.nextStageRecommendation ?? next?.id ?? null;
  if (nextRec && next && nextRec !== next.id) {
    issues.push({
      code: "ARBITRARY_NEXT_STAGE",
      severity: "warn",
      message: `Ignored invented next stage ${nextRec}`,
    });
    nextRec = next.id;
  }

  const scoreChangesAccepted =
    decision === "APPROVE" ? Boolean(partial.scoreChangesAccepted) : false;

  const humanActionRequired =
    decision !== "APPROVE" || forced;

  const reason =
    partial.reason ||
    (decision === "APPROVE"
      ? "Validated APPROVE"
      : `Validated ${decision} (fail closed)`);

  return {
    reviewId: req.reviewId,
    stageId: req.stageId,
    decision,
    stageAccepted: decision === "APPROVE",
    scoreChangesAccepted,
    issues,
    nextStageRecommendation: nextRec,
    mayAutoApproveNextStage: mayAuto && decision === "APPROVE",
    humanActionRequired,
    reason,
    reviewEvidence: partial.reviewEvidence?.length
      ? partial.reviewEvidence
      : evidenceBundle.evidence,
    provider,
    model,
    timestamp: now(),
    policyVersion: req.reviewPolicyVersion || REVIEW_POLICY_VERSION,
    inputHash,
  };
}
