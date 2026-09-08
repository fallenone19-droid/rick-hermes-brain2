/**
 * Parse raw provider output into a structured partial decision.
 * Malformed / unknown → fail closed (caller maps to HUMAN_REVIEW_REQUIRED).
 */
import type {
  ReviewDecision,
  ReviewDecisionKind,
  ReviewIssue,
  ReviewProviderRawResult,
} from "./contracts";

const DECISIONS: ReviewDecisionKind[] = [
  "APPROVE",
  "REJECT",
  "NEEDS_REPAIR",
  "HUMAN_REVIEW_REQUIRED",
];

function asDecision(v: unknown): ReviewDecisionKind | null {
  if (typeof v !== "string") return null;
  const u = v.trim().toUpperCase().replace(/\s+/g, "_");
  return (DECISIONS as string[]).includes(u) ? (u as ReviewDecisionKind) : null;
}

/**
 * Attempt to parse provider raw into partial decision fields.
 * Returns { ok:false } on malformed input (fail closed).
 */
export function parseReviewProviderRaw(
  raw: ReviewProviderRawResult,
): {
  ok: boolean;
  partial: Partial<ReviewDecision>;
  issues: ReviewIssue[];
  reason: string;
} {
  if (!raw || typeof raw !== "object") {
    return {
      ok: false,
      partial: {},
      issues: [{ code: "MALFORMED_RAW", severity: "blocker", message: "Provider raw missing" }],
      reason: "Malformed provider result",
    };
  }

  if (raw.status === "TIMEOUT" || raw.status === "ERROR") {
    return {
      ok: false,
      partial: { decision: "HUMAN_REVIEW_REQUIRED" },
      issues: [
        {
          code: raw.status,
          severity: "blocker",
          message: raw.error || `Provider ${raw.status}`,
        },
      ],
      reason: raw.error || `Provider ${raw.status}`,
    };
  }

  if (raw.status === "QUOTA" || raw.status === "RATE_LIMITED") {
    const code =
      raw.status === "QUOTA" ? "PROVIDER_QUOTA_EXHAUSTED" : "RATE_LIMITED";
    const reason =
      (typeof raw.raw?.reason === "string" && raw.raw.reason) ||
      raw.error ||
      `${code} — REVIEW_PAUSED_RECOVERABLE`;
    return {
      ok: true,
      partial: {
        decision: "HUMAN_REVIEW_REQUIRED",
        stageAccepted: false,
        scoreChangesAccepted: false,
        mayAutoApproveNextStage: false,
        humanActionRequired: true,
        reason,
        issues: [
          {
            code,
            severity: "blocker",
            message: reason,
          },
        ],
        reviewEvidence: [],
      },
      issues: [
        {
          code,
          severity: "blocker",
          message: reason,
        },
      ],
      reason,
    };
  }

  if (raw.status === "MALFORMED") {
    return {
      ok: false,
      partial: { decision: "HUMAN_REVIEW_REQUIRED" },
      issues: [
        {
          code: "MALFORMED",
          severity: "blocker",
          message: raw.error || "Malformed provider payload",
        },
      ],
      reason: "Malformed provider payload",
    };
  }

  // Try JSON text if raw.raw missing
  let body: Record<string, unknown> = (raw.raw as Record<string, unknown>) || {};
  if ((!raw.raw || Object.keys(body).length === 0) && raw.text) {
    try {
      const parsed = JSON.parse(raw.text) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        body = parsed as Record<string, unknown>;
      } else {
        return {
          ok: false,
          partial: {},
          issues: [
            {
              code: "NON_OBJECT_JSON",
              severity: "blocker",
              message: "Provider text was not a JSON object",
            },
          ],
          reason: "Provider text was not a JSON object",
        };
      }
    } catch {
      // Allow free-text decision keywords only as HUMAN_REVIEW_REQUIRED fail-closed
      const guess = asDecision(raw.text);
      if (!guess) {
        return {
          ok: false,
          partial: {},
          issues: [
            {
              code: "UNPARSEABLE_TEXT",
              severity: "blocker",
              message: "Could not parse provider text",
            },
          ],
          reason: "Unparseable provider text",
        };
      }
      body = { decision: guess, reason: String(raw.text).slice(0, 500) };
    }
  }

  const decision = asDecision(body.decision);
  if (!decision) {
    return {
      ok: false,
      partial: {},
      issues: [
        {
          code: "UNKNOWN_DECISION",
          severity: "blocker",
          message: `Unknown decision: ${String(body.decision)}`,
        },
      ],
      reason: `Unknown decision: ${String(body.decision)}`,
    };
  }

  const issues: ReviewIssue[] = Array.isArray(body.issues)
    ? (body.issues as ReviewIssue[])
    : [];

  return {
    ok: true,
    partial: {
      decision,
      stageAccepted: Boolean(body.stageAccepted ?? decision === "APPROVE"),
      scoreChangesAccepted: Boolean(body.scoreChangesAccepted ?? false),
      issues,
      nextStageRecommendation:
        typeof body.nextStageRecommendation === "string"
          ? body.nextStageRecommendation
          : body.nextStageRecommendation === null
            ? null
            : null,
      mayAutoApproveNextStage: Boolean(body.mayAutoApproveNextStage ?? false),
      humanActionRequired: Boolean(
        body.humanActionRequired ?? decision !== "APPROVE",
      ),
      reason:
        typeof body.reason === "string"
          ? body.reason
          : `Provider returned ${decision}`,
      reviewEvidence: Array.isArray(body.reviewEvidence)
        ? (body.reviewEvidence as ReviewDecision["reviewEvidence"])
        : [],
      provider: raw.provider,
      model: raw.model,
    },
    issues,
    reason:
      typeof body.reason === "string"
        ? body.reason
        : `Provider returned ${decision}`,
  };
}
