/**
 * Review providers — fixture, unconfigured, OpenAI production.
 * Never read/print secret values; only check presence for fail-closed.
 */
import { extractAuditEvidence } from "./audit-parser";
import {
  REVIEW_PROVIDER_NOT_CONFIGURED,
  type ReviewDecisionKind,
  type ReviewProviderRawResult,
  type ReviewRequest,
} from "./contracts";
import { openaiSecretStatus } from "./openai-client";
import { OpenAIReviewProvider } from "./providers/openai-review-provider";
import { automatedReviewAllowed, forceHumanReview } from "./review-policy";

export interface ReviewProvider {
  readonly name: string;
  review(req: ReviewRequest): Promise<ReviewProviderRawResult>;
}

function envPresent(name: string): boolean {
  // Presence only — never log or return the value
  const v = process.env[name];
  return typeof v === "string" && v.trim().length > 0;
}

export class UnconfiguredReviewProvider implements ReviewProvider {
  readonly name = "unconfigured";
  async review(_req: ReviewRequest): Promise<ReviewProviderRawResult> {
    void _req;
    return {
      ok: false,
      status: REVIEW_PROVIDER_NOT_CONFIGURED,
      provider: this.name,
      error: REVIEW_PROVIDER_NOT_CONFIGURED,
      raw: {
        decision: "HUMAN_REVIEW_REQUIRED",
        stageAccepted: false,
        scoreChangesAccepted: false,
        mayAutoApproveNextStage: false,
        humanActionRequired: true,
        reason: REVIEW_PROVIDER_NOT_CONFIGURED,
        issues: [
          {
            code: REVIEW_PROVIDER_NOT_CONFIGURED,
            severity: "blocker",
            message: "No review provider configured",
          },
        ],
      },
    };
  }
}

/**
 * Deterministic fixture provider for smoke/tests.
 * Score honesty: refuses inflated score proposals when evidence is missing/failing.
 */
export class FixtureReviewProvider implements ReviewProvider {
  readonly name = "fixture";

  async review(req: ReviewRequest): Promise<ReviewProviderRawResult> {
    const stageLike = {
      id: req.stageId,
      name: req.stageName,
      lane: req.lane,
      moneyGate: req.stageFlags?.moneyGate ?? /money|spend/i.test(req.stageId + req.stageName),
      hardwareGate: req.stageFlags?.hardwareGate ?? false,
      externalSetupGate: req.stageFlags?.externalSetupGate ?? false,
      notes: "",
      automatedReviewAllowed:
        req.stageFlags?.automatedReviewAllowed ??
        req.stageSpec?.automatedReviewAllowed,
      requiresHumanReview:
        req.stageFlags?.requiresHumanReview ??
        req.stageSpec?.requiresHumanReview,
      reviewAfter: req.stageFlags?.reviewAfter,
    };

    const force = forceHumanReview(stageLike, req.stageSpec);

    const parsed = extractAuditEvidence({
      stopPacket: req.stopPacket,
      smokeResults: req.smokeResults,
      auditResults: req.auditResults,
      regressionResults: req.regressionResults,
      securityState: req.securityState,
      autonomyState: req.autonomyState,
    });

    const scoresInflated = scoresLookInflated(req);
    const evidenceMissing =
      parsed.evidence.length === 0 ||
      (req.smokeResults.length === 0 && req.auditResults.length === 0);

    let decision: ReviewDecisionKind = "APPROVE";
    let reason = "Fixture: evidence PASS — stage accepted";
    let scoreChangesAccepted = true;
    let mayAutoApproveNextStage = false;
    let humanActionRequired = false;
    const issues: Array<{
      code: string;
      severity: "info" | "warn" | "error" | "blocker";
      message: string;
      evidence?: string[];
    }> = [...parsed.evidence]
      .filter((e) => e.result === "FAIL")
      .map((e) => ({
        code: "EVIDENCE_FAIL",
        severity: "error" as const,
        message: `${e.label} FAIL`,
        evidence: [e.detail || e.label],
      }));

    const securityUnknown = parsed.evidence.some(
      (e) =>
        (e.kind === "security" || e.kind === "autonomy") &&
        e.result === "UNKNOWN",
    );

    if (force || !automatedReviewAllowed(stageLike, req.stageSpec)) {
      decision = "HUMAN_REVIEW_REQUIRED";
      reason = force
        ? "Fixture: forceHumanReview gate — cannot auto-approve"
        : "Fixture: automatedReviewAllowed=false";
      humanActionRequired = true;
      scoreChangesAccepted = false;
    } else if (parsed.anyFail) {
      decision = "NEEDS_REPAIR";
      reason = "Fixture: FAIL evidence present";
      humanActionRequired = true;
      scoreChangesAccepted = false;
    } else if (scoresInflated && (evidenceMissing || securityUnknown)) {
      decision = "REJECT";
      reason =
        "Fixture: score honesty — refusing inflated scores without supporting evidence";
      humanActionRequired = true;
      scoreChangesAccepted = false;
      issues.push({
        code: "SCORE_INFLATION",
        severity: "blocker",
        message: "Proposed scores exceed before without PASS evidence",
      });
    } else if (
      req.knownBlockers.some((b) =>
        /money|spend|publish|deploy|hardware|credential|oauth|security.?boundary|meta|etsy/i.test(
          b,
        ) && !/PLANNED|NOT APPROVED|remain/i.test(b),
      )
    ) {
      decision = "HUMAN_REVIEW_REQUIRED";
      reason = "Fixture: hard blockers present (money/publish/deploy/hardware/credentials)";
      humanActionRequired = true;
      scoreChangesAccepted = false;
    } else if (securityUnknown) {
      decision = "HUMAN_REVIEW_REQUIRED";
      reason = "Fixture: unknown security/autonomy evidence — fail closed";
      humanActionRequired = true;
      scoreChangesAccepted = false;
    }

    mayAutoApproveNextStage = false;

    return {
      ok: true,
      status: "OK",
      provider: this.name,
      model: "fixture-v1",
      raw: {
        decision,
        stageAccepted: decision === "APPROVE",
        scoreChangesAccepted: decision === "APPROVE" ? scoreChangesAccepted : false,
        issues,
        nextStageRecommendation: req.nextPlannedStage?.id || null,
        mayAutoApproveNextStage,
        humanActionRequired,
        reason,
        reviewEvidence: parsed.evidence,
      },
    };
  }
}

function scoresLookInflated(req: ReviewRequest): boolean {
  const before = req.scoresBefore || {};
  const proposed = req.scoresProposed || {};
  for (const key of Object.keys(proposed)) {
    const b = before[key];
    const p = proposed[key];
    if (typeof p === "number" && typeof b === "number" && p - b >= 10) {
      return true;
    }
    if (typeof p === "number" && (b === undefined || b === null) && p >= 90) {
      return true;
    }
  }
  return false;
}

export type GetReviewProviderOptions = {
  /** Force fixture provider (tests / --fixture) */
  fixture?: boolean;
  /** Prefer OpenAI when key present */
  preferOpenAI?: boolean;
};

export function createReviewProvider(
  opts?: GetReviewProviderOptions,
): ReviewProvider {
  if (opts?.fixture) return new FixtureReviewProvider();
  if (opts?.preferOpenAI !== false) {
    if (openaiSecretStatus() === "PRESENT" || envPresent("RICK_REVIEW_PROVIDER")) {
      if (process.env.RICK_REVIEW_PROVIDER?.trim().toLowerCase() === "fixture") {
        return new FixtureReviewProvider();
      }
      return new OpenAIReviewProvider();
    }
  }
  if (process.env.RICK_REVIEW_FIXTURE === "1") {
    return new FixtureReviewProvider();
  }
  return new UnconfiguredReviewProvider();
}

export { OpenAIReviewProvider };
