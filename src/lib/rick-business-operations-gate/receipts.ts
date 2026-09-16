/**
 * BusinessActionReceipt builders — never embed secrets.
 */
import { createHash } from "node:crypto";
import type { BusinessActionReceipt, BusinessOperationClass } from "./types";
import { BUSINESS_OPERATIONS_GATE_STATE } from "./gate-state";
import type { CharterLLevel } from "@/lib/rick-approval-gate-ordering/types";

const SECRET_KEY =
  /(api[_-]?key|secret|token|password|passwd|authorization|credential|private[_-]?key)/i;

export function redactParameters(
  params: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(params || {})) {
    if (SECRET_KEY.test(k)) {
      out[k] = "[REDACTED]";
    } else if (typeof v === "string" && /sk-[a-zA-Z0-9]{10,}/.test(v)) {
      out[k] = "[REDACTED]";
    } else {
      out[k] = v;
    }
  }
  return out;
}

export function hashParameters(params: Record<string, unknown>): string {
  const redacted = redactParameters(params);
  return createHash("sha256")
    .update(JSON.stringify(redacted))
    .digest("hex")
    .slice(0, 32);
}

export function makeBusinessActionReceipt(input: {
  actionId: string;
  taskId: string;
  stageId: string;
  runId: string;
  requesterPrincipal: string;
  executorPrincipal: string;
  approvalIssuerPrincipal: string;
  resourceOwnerPrincipal?: string | null;
  operationClass: BusinessOperationClass;
  authorityLevel: CharterLLevel;
  approvalId?: string | null;
  targets: string[];
  files?: string[];
  target: string;
  parameters: Record<string, unknown>;
  amount?: { value: string; currency: string } | null;
  providerTool: string;
  verificationStatus?: BusinessActionReceipt["verificationStatus"];
  providerReceiptRef?: string | null;
  verificationEvidence?: string[];
  tenantId?: string | null;
  customerId?: string | null;
}): BusinessActionReceipt {
  const parametersHash = hashParameters(input.parameters);
  const scopePayload = JSON.stringify({
    targets: [...input.targets].sort(),
    files: [...(input.files || [])].sort(),
  });
  const scopeHash = createHash("sha256")
    .update(scopePayload)
    .digest("hex")
    .slice(0, 16);

  // Ensure no secret values leak into evidence strings
  const evidence = (input.verificationEvidence || []).map((e) =>
    SECRET_KEY.test(e) ? "[REDACTED_EVIDENCE]" : e,
  );

  const status = input.verificationStatus || "REQUESTED";

  return {
    actionId: input.actionId,
    taskId: input.taskId,
    stageId: input.stageId,
    runId: input.runId,
    requesterPrincipal: input.requesterPrincipal,
    executorPrincipal: input.executorPrincipal,
    approvalIssuerPrincipal: input.approvalIssuerPrincipal,
    resourceOwnerPrincipal: input.resourceOwnerPrincipal ?? null,
    operationClass: input.operationClass,
    authorityLevel: input.authorityLevel,
    businessOperationsGateState: BUSINESS_OPERATIONS_GATE_STATE,
    approvalId: input.approvalId ?? null,
    exactScope: {
      targets: input.targets,
      files: input.files,
      scopeHash: `scope_${scopeHash}`,
    },
    target: input.target,
    parametersHash,
    amount: input.amount ?? null,
    providerTool: input.providerTool,
    attemptedAt: new Date().toISOString(),
    providerReceiptRef: input.providerReceiptRef ?? null,
    verificationStatus: status,
    verifiedAt: status === "VERIFIED" ? new Date().toISOString() : null,
    verificationEvidence: evidence,
    reconciliationStatus:
      status === "UNKNOWN" ? "REQUIRED" : "NONE",
    tenantCustomerBinding: {
      tenantId: input.tenantId ?? null,
      customerId: input.customerId ?? null,
    },
    finalActionVerificationState: status,
  };
}

export function receiptContainsSecrets(receipt: BusinessActionReceipt): boolean {
  const blob = JSON.stringify(receipt);
  return SECRET_KEY.test(blob) && /sk-[a-zA-Z0-9]{10,}/.test(blob);
}
