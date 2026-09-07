/**
 * Feed execution outcomes into Feedback Loops — EXECUTION_FAILURE ≠ market failure.
 */
import {
  captureExpectationFromValidation,
  ingestOutcome,
  processFeedback,
} from "@/lib/rick-feedback";
import type { ExecutionResult } from "./types";

export async function recordExecutionFeedback(opts: {
  opportunityId?: string;
  workflow: string;
  expected: string;
  result: ExecutionResult;
}): Promise<{ recorded: boolean; text?: string }> {
  const opportunityId =
    opts.opportunityId ?? `exec_workflow_${opts.workflow}`;

  if (
    opts.result.status === "SUCCESS" &&
    opts.result.verification.passed
  ) {
    // Optional positive signal — not required for Stage 1 market confidence
    return { recorded: false };
  }

  if (
    opts.result.status === "FAILED" ||
    opts.result.status === "TIMEOUT" ||
    opts.result.status === "VERIFICATION_FAILED" ||
    opts.result.status === "BLOCKED"
  ) {
    const exp = await captureExpectationFromValidation({
      opportunityId,
      opportunityTitle: `Execution: ${opts.workflow}`,
      metricName: "execution_success",
      successThreshold: 1,
      qualitativeExpectation: opts.expected,
      rationale: "Local execution/verification expected to pass",
      confidence: "MEDIUM",
    });
    // Ensure expectation predates outcome
    await new Promise((r) => setTimeout(r, 5));
    const { outcome } = await ingestOutcome({
      expectationId: exp.id,
      opportunityId,
      metricName: "execution_success",
      actualValue: 0,
      qualitativeResult: `${opts.result.status}: ${opts.result.errorCategory ?? ""}`,
      source: "SYSTEM_RESULT",
      failureClass: "EXECUTION_FAILURE",
      limitations: ["Local execution failure — not a market validation signal"],
      idempotencyKey: `exec_fb:${opts.result.id}`,
    });
    const processed = await processFeedback({
      expectationId: exp.id,
      outcomeId: outcome.id,
      opportunityTitle: `Execution: ${opts.workflow}`,
      skipResearchRefresh: true,
    });
    return { recorded: true, text: processed.text };
  }

  return { recorded: false };
}
