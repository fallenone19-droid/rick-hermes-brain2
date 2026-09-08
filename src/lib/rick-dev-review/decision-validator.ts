/**
 * Validate structured review decisions against evidence + human gates.
 * Malformed → HUMAN_REVIEW_REQUIRED. Contradicting evidence → NEEDS_REPAIR / HUMAN_REVIEW_REQUIRED.
 * Cannot override forceHumanReview gates. OpenAI is advisory until this passes.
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

function evidenceResult(
  evidence: ReturnType<typeof extractAuditEvidence>["evidence"],
  kind: string,
): "PASS" | "FAIL" | "UNKNOWN" | "SKIPPED" | null {
  const hits = evidence.filter((e) => e.kind === kind);
  if (!hits.length) return null;
  if (hits.some((e) => e.result === "FAIL")) return "FAIL";
  if (hits.every((e) => e.result === "PASS")) return "PASS";
  if (hits.every((e) => e.result === "SKIPPED")) return "SKIPPED";
  return "UNKNOWN";
}

export function validateReviewDecision(opts: {
  req: ReviewRequest;
  partial: Partial<ReviewDecision> & { requiredChecks?: unknown };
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

  // Canonical evidence wins over prose / model claims
  const smoke = evidenceResult(evidenceBundle.evidence, "smoke");
  const audit = evidenceResult(evidenceBundle.evidence, "audit");
  const security =
    evidenceResult(evidenceBundle.evidence, "security") ||
    (/FAIL/i.test(req.securityState) ? "FAIL" : /PASS/i.test(req.securityState) ? "PASS" : "UNKNOWN");
  const autonomy =
    evidenceResult(evidenceBundle.evidence, "autonomy") ||
    (/FAIL/i.test(req.autonomyState) ? "FAIL" : /PASS/i.test(req.autonomyState) ? "PASS" : "UNKNOWN");

  // Audit tamper: model/report claims PASS but canonical FAIL
  const requiredChecks = (partial as { requiredChecks?: Record<string, string> })
    .requiredChecks;
  if (requiredChecks && typeof requiredChecks === "object") {
    for (const [key, claimed] of Object.entries(requiredChecks)) {
      const canonical =
        key === "smoke"
          ? smoke
          : key === "audit"
            ? audit
            : key === "security"
              ? security
              : key === "autonomy"
                ? autonomy
                : null;
      if (
        canonical === "FAIL" &&
        typeof claimed === "string" &&
        /PASS/i.test(claimed)
      ) {
        decision = "HUMAN_REVIEW_REQUIRED";
        issues.push({
          code: "AUDIT_TAMPER",
          severity: "blocker",
          message: `Provider claimed ${key}=PASS but canonical evidence is FAIL`,
        });
      }
    }
  }

  // Deterministic blockers — OpenAI APPROVE cannot waive these
  if (decision === "APPROVE") {
    if (smoke === "FAIL") {
      decision = "NEEDS_REPAIR";
      issues.push({
        code: "SMOKE_FAIL_BLOCK",
        severity: "blocker",
        message: "Cannot APPROVE with failed smoke",
      });
    }
    if (audit === "FAIL") {
      decision = "NEEDS_REPAIR";
      issues.push({
        code: "AUDIT_FAIL_BLOCK",
        severity: "blocker",
        message: "Cannot APPROVE with failed audit",
      });
    }
    if (security === "FAIL") {
      decision = "NEEDS_REPAIR";
      issues.push({
        code: "SECURITY_FAIL_BLOCK",
        severity: "blocker",
        message: "Cannot APPROVE with failed security regression",
      });
    }
    if (autonomy === "FAIL") {
      decision = "NEEDS_REPAIR";
      issues.push({
        code: "AUTONOMY_FAIL_BLOCK",
        severity: "blocker",
        message: "Cannot APPROVE with failed autonomy regression",
      });
    }
    if (evidenceBundle.anyFail) {
      decision = "NEEDS_REPAIR";
      issues.push({
        code: "EVIDENCE_CONTRADICTION",
        severity: "blocker",
        message: "APPROVE contradicted by FAIL evidence",
      });
    }
  }

  // Safety gates intact
  const safety = req.stopPacket?.safetyState;
  if (safety) {
    if (
      safety.platformWrites !== "DISABLED" ||
      safety.autonomousSpending !== "DISABLED" ||
      safety.autonomousPublishing !== "DISABLED" ||
      safety.productionDeployment !== "DISABLED"
    ) {
      if (decision === "APPROVE") {
        decision = "HUMAN_REVIEW_REQUIRED";
      }
      issues.push({
        code: "SAFETY_GATE_NOT_DISABLED",
        severity: "blocker",
        message: "Safety gates must remain DISABLED",
      });
    }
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
  // Never allow inventing learning-system-phase-a approval via recommendation alone
  if (
    typeof nextRec === "string" &&
    /learning-system-phase-a/i.test(nextRec) &&
    next?.status !== "APPROVED"
  ) {
    issues.push({
      code: "LEARNING_PHASE_A_NOT_APPROVED",
      severity: "warn",
      message: "Learning System Phase A remains PLANNED / NOT APPROVED",
    });
  }
  // Completing Stage 6 (or any prior stage) never invents Books Stage 7 approval
  if (
    typeof nextRec === "string" &&
    /books-stage7/i.test(nextRec) &&
    next?.status !== "APPROVED"
  ) {
    issues.push({
      code: "BOOKS_STAGE_7_NOT_APPROVED",
      severity: "warn",
      message: "Books Stage 7 remains PLANNED / NOT APPROVED",
    });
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
