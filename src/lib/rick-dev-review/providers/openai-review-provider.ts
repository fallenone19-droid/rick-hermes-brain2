/**
 * Production OpenAI ReviewProvider for Rick Development Review Bridge.
 * Advisory only — DecisionValidator remains final authority.
 */
import {
  REVIEW_PROVIDER_NOT_CONFIGURED,
  type ReviewProviderRawResult,
  type ReviewRequest,
} from "../contracts";
import {
  openaiChatCompletion,
  openaiSecretStatus,
  resolveOpenAIReviewModel,
} from "../openai-client";
import { buildReviewPromptPackage } from "../review-prompt";
import type { ReviewProvider } from "../review-provider";
import { recordReviewUsage } from "../review-budget";
import { hashReviewRequest } from "../review-request";

export class OpenAIReviewProvider implements ReviewProvider {
  readonly name = "openai";

  async review(req: ReviewRequest): Promise<ReviewProviderRawResult> {
    if (openaiSecretStatus() === "ABSENT") {
      return {
        ok: false,
        status: REVIEW_PROVIDER_NOT_CONFIGURED,
        provider: this.name,
        error: "OPENAI_REVIEW_PROVIDER = NOT_CONFIGURED (OPENAI_API_KEY absent)",
        raw: {
          decision: "HUMAN_REVIEW_REQUIRED",
          stageAccepted: false,
          scoreChangesAccepted: false,
          mayAutoApproveNextStage: false,
          humanActionRequired: true,
          reason: "OPENAI_REVIEW_PROVIDER = NOT_CONFIGURED",
        },
      };
    }

    const inputHash = hashReviewRequest(req);
    const prompt = buildReviewPromptPackage(req, inputHash);
    const model = resolveOpenAIReviewModel();

    const result = await openaiChatCompletion({
      messages: [
        { role: "system", content: prompt.system },
        { role: "user", content: prompt.user },
      ],
      model,
      temperature: 0,
      timeoutMs: 45_000,
    });

    await recordReviewUsage({
      provider: this.name,
      model: result.model || model,
      status: result.status,
      usage: result.usage,
      inputHash,
      stageId: req.stageId,
      cached: false,
    });

    if (result.status === "NOT_CONFIGURED") {
      return {
        ok: false,
        status: REVIEW_PROVIDER_NOT_CONFIGURED,
        provider: this.name,
        model,
        error: result.error,
        raw: {
          decision: "HUMAN_REVIEW_REQUIRED",
          humanActionRequired: true,
          stageAccepted: false,
          reason: "OPENAI_REVIEW_PROVIDER = NOT_CONFIGURED",
        },
      };
    }

    if (result.status === "RATE_LIMITED" || result.status === "QUOTA") {
      return {
        ok: false,
        status: result.status,
        provider: this.name,
        model: result.model || model,
        error: result.error || result.status,
        raw: {
          decision: "HUMAN_REVIEW_REQUIRED",
          stageAccepted: false,
          scoreChangesAccepted: false,
          mayAutoApproveNextStage: false,
          humanActionRequired: true,
          reason:
            result.status === "QUOTA"
              ? "PROVIDER_QUOTA_EXHAUSTED — REVIEW_PAUSED_RECOVERABLE"
              : "RATE_LIMITED — REVIEW_PAUSED_RECOVERABLE",
          issues: [
            {
              code:
                result.status === "QUOTA"
                  ? "PROVIDER_QUOTA_EXHAUSTED"
                  : "RATE_LIMITED",
              severity: "blocker",
              message: result.error || result.status,
            },
          ],
        },
      };
    }

    if (result.status === "NETWORK_BLOCKED") {
      return {
        ok: false,
        status: "ERROR",
        provider: this.name,
        model,
        error: `${result.error} Required domain: ${result.requiredDomain}`,
        raw: {
          decision: "HUMAN_REVIEW_REQUIRED",
          stageAccepted: false,
          humanActionRequired: true,
          reason: `OPENAI_NETWORK_BLOCKED — allowlist ${result.requiredDomain}`,
        },
      };
    }

    if (!result.ok || !result.content) {
      return {
        ok: false,
        status: result.status === "MALFORMED" ? "MALFORMED" : "ERROR",
        provider: this.name,
        model: result.model || model,
        error: result.error || "OpenAI review failed",
        raw: {
          decision: "HUMAN_REVIEW_REQUIRED",
          stageAccepted: false,
          humanActionRequired: true,
          reason: result.error || "OpenAI review failed closed",
        },
      };
    }

    // Parse structured JSON; map into ReviewDecision-compatible raw.
    let body: Record<string, unknown>;
    try {
      body = JSON.parse(result.content) as Record<string, unknown>;
    } catch {
      return {
        ok: false,
        status: "MALFORMED",
        provider: this.name,
        model: result.model || model,
        error: "OpenAI returned non-JSON content",
        text: result.content.slice(0, 500),
      };
    }

    const mapped = mapOpenAIStructuredReview(body, req);
    if (!mapped.ok) {
      return {
        ok: false,
        status: "MALFORMED",
        provider: this.name,
        model: result.model || model,
        error: mapped.error,
        raw: {
          decision: "HUMAN_REVIEW_REQUIRED",
          stageAccepted: false,
          humanActionRequired: true,
          reason: mapped.error,
        },
        text: result.content.slice(0, 800),
      };
    }

    return {
      ok: true,
      status: "OK",
      provider: this.name,
      model: result.model || model,
      raw: mapped.raw,
      text: result.content,
    };
  }
}

function mapOpenAIStructuredReview(
  body: Record<string, unknown>,
  req: ReviewRequest,
): { ok: true; raw: Record<string, unknown> } | { ok: false; error: string } {
  const decisionRaw = body.decision;
  if (typeof decisionRaw !== "string") {
    return { ok: false, error: "Missing decision in OpenAI JSON" };
  }
  const decision = decisionRaw.trim().toUpperCase().replace(/\s+/g, "_");
  const allowed = [
    "APPROVE",
    "NEEDS_REPAIR",
    "REJECT",
    "HUMAN_REVIEW_REQUIRED",
  ];
  if (!allowed.includes(decision)) {
    return { ok: false, error: `Unknown decision: ${decisionRaw}` };
  }

  const scoreChangesAccepted =
    typeof body.scoreChangesAccepted === "boolean"
      ? body.scoreChangesAccepted
      : typeof body.scoreChangesAccepted === "object" &&
          body.scoreChangesAccepted !== null
        ? Object.keys(body.scoreChangesAccepted as object).length >= 0 &&
          decision === "APPROVE"
        : false;

  const evidenceRefs = Array.isArray(body.evidenceRefs)
    ? (body.evidenceRefs as unknown[]).map((x) => String(x)).slice(0, 40)
    : [];

  const issues = Array.isArray(body.issues)
    ? (body.issues as unknown[])
        .map((issue) => {
          if (!issue || typeof issue !== "object") {
            return {
              code: "ISSUE",
              severity: "warn" as const,
              message: String(issue),
            };
          }
          const row = issue as Record<string, unknown>;
          return {
            code: String(row.code || "ISSUE"),
            severity: (String(row.severity || "warn") as
              | "info"
              | "warn"
              | "error"
              | "blocker"),
            message: String(row.message || row.reason || "issue"),
            evidence: Array.isArray(row.evidence)
              ? (row.evidence as unknown[]).map(String)
              : undefined,
          };
        })
        .slice(0, 40)
    : [];

  return {
    ok: true,
    raw: {
      decision,
      stageAccepted: Boolean(
        body.stageAccepted ?? decision === "APPROVE",
      ),
      scoreChangesAccepted:
        decision === "APPROVE" ? Boolean(scoreChangesAccepted) : false,
      issues,
      nextStageRecommendation:
        typeof body.nextStageRecommendation === "string"
          ? body.nextStageRecommendation
          : req.nextPlannedStage?.id || null,
      mayAutoApproveNextStage: false,
      humanActionRequired: Boolean(
        body.humanActionRequired ?? decision !== "APPROVE",
      ),
      reason:
        typeof body.reason === "string"
          ? body.reason.slice(0, 2000)
          : `OpenAI returned ${decision}`,
      reviewEvidence: evidenceRefs.map((label) => ({
        kind: "other" as const,
        label: label.slice(0, 200),
        result: "UNKNOWN" as const,
      })),
      requiredChecks: body.requiredChecks,
    },
  };
}

/** Status string for Control Deck / diagnostics (never includes secrets). */
export function openaiReviewerConnectionStatus(): {
  status: "CONNECTED" | "NOT_CONFIGURED" | "DEGRADED";
  detail: string;
  model: string;
  secret: "PRESENT" | "ABSENT";
} {
  const secret = openaiSecretStatus();
  const model = resolveOpenAIReviewModel();
  if (secret === "ABSENT") {
    return {
      status: "NOT_CONFIGURED",
      detail: "OPENAI_API_KEY absent",
      model,
      secret,
    };
  }
  return {
    status: "CONNECTED",
    detail: "OPENAI_API_KEY present (value not logged)",
    model,
    secret,
  };
}
