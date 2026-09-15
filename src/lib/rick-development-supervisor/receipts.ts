/**
 * Supervisor receipts — no external PASS claim without evidence.
 */
import { randomUUID } from "node:crypto";
import { saveSupervisorReceipt } from "./persistence";
import type {
  ExecutionStatus,
  ExternalStageStatus,
  SupervisorDecision,
  SupervisorReceipt,
  SupervisorStatus,
} from "./types";

export function buildSupervisorReceipt(input: {
  stageId: string;
  executionStatus: ExecutionStatus;
  supervisorStatus: SupervisorStatus;
  externalStageStatus: ExternalStageStatus;
  reviewId?: string | null;
  reviewedDiffHash?: string | null;
  decision?: SupervisorDecision | null;
  nextStageId?: string | null;
  linearIssueId?: string | null;
  evidence?: string[];
}): SupervisorReceipt {
  return {
    receiptId: `rcpt_${randomUUID().slice(0, 12)}`,
    stageId: input.stageId,
    at: new Date().toISOString(),
    executionStatus: input.executionStatus,
    supervisorStatus: input.supervisorStatus,
    externalStageStatus: input.externalStageStatus,
    reviewId: input.reviewId ?? null,
    reviewedDiffHash: input.reviewedDiffHash ?? null,
    decision: input.decision ?? null,
    nextStageId: input.nextStageId ?? null,
    linearIssueId: input.linearIssueId ?? null,
    evidence: input.evidence || [],
  };
}

export async function persistSupervisorReceipt(
  input: Parameters<typeof buildSupervisorReceipt>[0],
): Promise<SupervisorReceipt> {
  const receipt = buildSupervisorReceipt(input);
  await saveSupervisorReceipt(receipt);
  return receipt;
}

/** Rick cannot self-certify external PASS. */
export function assertNoSelfCertifiedPass(opts: {
  claimedExternalPass: boolean;
  supervisorDecision: SupervisorDecision | null;
  externalOk: boolean;
}): { ok: boolean; reason: string } {
  if (!opts.claimedExternalPass) {
    return { ok: true, reason: "no external pass claim" };
  }
  if (opts.supervisorDecision !== "APPROVE" || !opts.externalOk) {
    return {
      ok: false,
      reason:
        "External PASS denied — OpenAI supervisor APPROVE + hash binding required",
    };
  }
  return { ok: true, reason: "supervisor APPROVE bound" };
}
