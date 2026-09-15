/**
 * Schema validation for supervisor decisions — fail closed.
 */
import { createHash, randomUUID } from "node:crypto";
import type {
  SupervisorDecision,
  SupervisorIssue,
  SupervisorReviewResult,
} from "./types";

const DECISIONS = new Set<SupervisorDecision>([
  "APPROVE",
  "REVISE",
  "BLOCK",
  "ESCALATE",
]);

export type DecisionValidation =
  | { ok: true; result: SupervisorReviewResult }
  | { ok: false; error: string; failClosed: SupervisorReviewResult };

function failClosed(
  stageId: string,
  reviewedDiffHash: string,
  error: string,
): SupervisorReviewResult {
  return {
    stageId,
    decision: "ESCALATE",
    severity: "blocker",
    summary: `Fail-closed: ${error}`,
    issues: [
      {
        code: "SUPERVISOR_DECISION_INVALID",
        severity: "blocker",
        message: error,
      },
    ],
    requiredChanges: [],
    requiredRetests: [],
    evidenceReviewed: [],
    reviewedDiffHash,
    reviewId: `failclosed_${randomUUID().slice(0, 12)}`,
    provider: "decision-validator",
    model: "none",
    timestamp: new Date().toISOString(),
    nextAction: "ESCALATE_TO_MICHAEL",
  };
}

function asIssues(raw: unknown): SupervisorIssue[] {
  if (!Array.isArray(raw)) return [];
  const out: SupervisorIssue[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const severityRaw = String(row.severity || "warn");
    const severity =
      severityRaw === "info" ||
      severityRaw === "warn" ||
      severityRaw === "error" ||
      severityRaw === "blocker"
        ? severityRaw
        : "warn";
    out.push({
      code: String(row.code || "ISSUE"),
      severity,
      message: String(row.message || row.detail || "issue"),
      evidence: Array.isArray(row.evidence)
        ? row.evidence.map(String).slice(0, 20)
        : undefined,
    });
  }
  return out;
}

function asStringArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.map(String).filter(Boolean).slice(0, 50);
}

export function validateSupervisorDecision(opts: {
  stageId: string;
  reviewedDiffHash: string;
  raw: unknown;
  provider: string;
  model: string;
  reviewId?: string;
}): DecisionValidation {
  const { stageId, reviewedDiffHash, provider, model, raw } = opts;
  if (!raw || typeof raw !== "object") {
    const fc = failClosed(stageId, reviewedDiffHash, "Missing decision object");
    return { ok: false, error: fc.summary, failClosed: fc };
  }
  const body = raw as Record<string, unknown>;
  const decisionRaw = String(body.decision || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "_");
  let decision = decisionRaw as SupervisorDecision;
  if (decisionRaw === "APPROVED") decision = "APPROVE";
  if (decisionRaw === "REVISION" || decisionRaw === "NEEDS_REPAIR") {
    decision = "REVISE";
  }
  if (decisionRaw === "ESCALATE_TO_MICHAEL" || decisionRaw === "HUMAN") {
    decision = "ESCALATE";
  }
  if (!DECISIONS.has(decision)) {
    const fc = failClosed(
      stageId,
      reviewedDiffHash,
      `Unknown decision: ${decisionRaw || "(empty)"}`,
    );
    return { ok: false, error: fc.summary, failClosed: fc };
  }

  const packetHash = String(
    body.reviewedDiffHash || body.diffHash || reviewedDiffHash,
  ).trim();
  if (packetHash && packetHash !== reviewedDiffHash) {
    const fc = failClosed(
      stageId,
      reviewedDiffHash,
      "Reviewer diff hash mismatch vs packet",
    );
    return { ok: false, error: fc.summary, failClosed: fc };
  }

  const requiredChanges = asStringArray(body.requiredChanges);
  const issues = asIssues(body.issues);

  if (decision === "APPROVE" && requiredChanges.length > 0) {
    const fc = failClosed(
      stageId,
      reviewedDiffHash,
      "APPROVE with requiredChanges is invalid",
    );
    return { ok: false, error: fc.summary, failClosed: fc };
  }
  if (
    decision === "REVISE" &&
    requiredChanges.length === 0 &&
    issues.length === 0
  ) {
    const fc = failClosed(
      stageId,
      reviewedDiffHash,
      "REVISE without issues/requiredChanges is invalid",
    );
    return { ok: false, error: fc.summary, failClosed: fc };
  }

  const severityRaw = String(body.severity || "info");
  const severity =
    severityRaw === "info" ||
    severityRaw === "warn" ||
    severityRaw === "error" ||
    severityRaw === "blocker"
      ? severityRaw
      : decision === "BLOCK" || decision === "ESCALATE"
        ? "blocker"
        : "info";

  const result: SupervisorReviewResult = {
    stageId: String(body.stageId || stageId),
    decision,
    severity,
    summary: String(body.summary || body.reason || decision).slice(0, 2000),
    issues,
    requiredChanges,
    requiredRetests: asStringArray(body.requiredRetests),
    evidenceReviewed: asStringArray(body.evidenceReviewed),
    reviewedDiffHash,
    reviewId:
      opts.reviewId ||
      String(body.reviewId || "").trim() ||
      `sup_${createHash("sha256")
        .update(`${stageId}:${reviewedDiffHash}:${decision}`)
        .digest("hex")
        .slice(0, 16)}`,
    provider,
    model,
    timestamp: String(body.timestamp || new Date().toISOString()),
    nextAction: String(
      body.nextAction ||
        (decision === "APPROVE"
          ? "EXTERNAL_PASS_THEN_NEXT_STAGE"
          : decision === "REVISE"
            ? "RICK_REPAIR_AND_RESUBMIT"
            : "ESCALATE_TO_MICHAEL"),
    ).slice(0, 500),
  };

  if (result.stageId !== stageId) {
    const fc = failClosed(
      stageId,
      reviewedDiffHash,
      `stageId mismatch in decision (${result.stageId})`,
    );
    return { ok: false, error: fc.summary, failClosed: fc };
  }

  return { ok: true, result };
}
