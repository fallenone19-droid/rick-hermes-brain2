/**
 * Simulated consequential-action adapters — NO real network/business mutations.
 */
import { evaluateActionClaim } from "@/lib/rick-action-verification";
import { makeBusinessActionReceipt } from "../receipts";
import type { BusinessActionReceipt, BusinessOperationClass } from "../types";
import type { CharterLLevel } from "@/lib/rick-approval-gate-ordering/types";

export type SimulatedActionRequest = {
  actionId: string;
  taskId: string;
  stageId: string;
  runId: string;
  operationClass: BusinessOperationClass;
  authorityLevel: CharterLLevel;
  target: string;
  parameters: Record<string, unknown>;
  amount?: { value: string; currency: string } | null;
  requesterPrincipal: string;
  executorPrincipal: string;
  approvalIssuerPrincipal: string;
  approvalId?: string | null;
  /** If true, simulate UNKNOWN outcome (no blind retry). */
  forceUnknown?: boolean;
  /** If true, simulate failure. */
  forceFail?: boolean;
};

export type SimulatedActionResult = {
  realSideEffect: false;
  receipt: BusinessActionReceipt;
  claimDecision: ReturnType<typeof evaluateActionClaim>;
  retried: false;
};

/**
 * Fixture-only executor. Throws if asked to perform real I/O markers.
 */
export function simulateConsequentialAction(
  req: SimulatedActionRequest,
): SimulatedActionResult {
  const forbiddenLive = [
    req.parameters.liveNetwork,
    req.parameters.realPayment,
    req.parameters.realPublish,
    req.parameters.realDeploy,
  ].some((v) => v === true);
  if (forbiddenLive) {
    throw new Error("simulated_adapter_refuses_real_side_effect_markers");
  }

  let status: BusinessActionReceipt["verificationStatus"] = "ATTEMPTED";
  let providerReceiptRef: string | null = null;
  const evidence: string[] = ["simulated_adapter_v1"];

  if (req.forceFail) {
    status = "FAILED";
    evidence.push("simulated_failure");
  } else if (req.forceUnknown) {
    status = "UNKNOWN";
    evidence.push("simulated_unknown_no_provider_receipt");
  } else {
    status = "VERIFIED";
    providerReceiptRef = `sim_rcpt_${req.actionId}`;
    evidence.push(providerReceiptRef);
  }

  const receipt = makeBusinessActionReceipt({
    actionId: req.actionId,
    taskId: req.taskId,
    stageId: req.stageId,
    runId: req.runId,
    requesterPrincipal: req.requesterPrincipal,
    executorPrincipal: req.executorPrincipal,
    approvalIssuerPrincipal: req.approvalIssuerPrincipal,
    operationClass: req.operationClass,
    authorityLevel: req.authorityLevel,
    approvalId: req.approvalId,
    targets: [req.target],
    target: req.target,
    parameters: req.parameters,
    amount: req.amount,
    providerTool: "simulated://business-ops",
    verificationStatus: status,
    providerReceiptRef,
    verificationEvidence: evidence,
  });

  const claimDecision = evaluateActionClaim({
    action: "executed",
    state: status === "VERIFIED" ? "VERIFIED" : status === "FAILED" ? "FAILED" : status === "UNKNOWN" ? "UNKNOWN" : "ATTEMPTED",
    text: status === "VERIFIED" ? "executed" : undefined,
    receipt:
      status === "VERIFIED"
        ? {
            receiptId: providerReceiptRef || "sim",
            action: "executed",
            evidence,
            recordedAt: receipt.attemptedAt,
            source: "simulated",
          }
        : null,
  });

  return {
    realSideEffect: false,
    receipt,
    claimDecision,
    retried: false,
  };
}

/** Guard used by tests — always false for Stage 1. */
export const REAL_BUSINESS_ACTIONS_EXECUTED = false as const;
