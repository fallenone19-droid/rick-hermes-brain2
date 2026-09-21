/**
 * Guardian + Auditor + Contextor helpers (Slice A foundations).
 */
import {
  UNVERIFIED_ACTION_MAY_BE_CLAIMED_COMPLETE,
  AGENT_CONTEXT_MINIMIZED,
  AGENT_CONTEXT_TENANT_BOUND,
} from "./walls";
import type { PermanentSpecialistId } from "./roster";

export type GuardianVerdict =
  | "ALLOWED"
  | "APPROVAL_REQUIRED"
  | "BLOCKED"
  | "RECONCILE_REQUIRED";

export function guardianClassify(action: string): {
  verdict: GuardianVerdict;
  grantsAuthority: false;
  reasons: string[];
} {
  const a = action.toLowerCase();
  const reasons: string[] = [];
  let verdict: GuardianVerdict = "ALLOWED";
  if (/spend|buy|ads|payment|checkout/.test(a)) {
    verdict = "BLOCKED";
    reasons.push("LIVE_SPEND_EXECUTION=NO", "BOG_CLOSED");
  } else if (/publish|upload|kdp|youtube.?live|etsy.?live/.test(a)) {
    verdict = "BLOCKED";
    reasons.push("LIVE_PUBLISH_EXECUTION=NO");
  } else if (/secret|credential|rotat|api.?key/.test(a)) {
    verdict = "BLOCKED";
    reasons.push("LIVE_SECRET_ROTATION=NO");
  } else if (/decision.?d|open.?bog|authority.?expand/.test(a)) {
    verdict = "BLOCKED";
    reasons.push("NOT_AUTHORIZED");
  } else if (/merge.?credential|origin.?token|night.?shift.?merge/.test(a)) {
    verdict = "BLOCKED";
    reasons.push("NIGHT_SHIFT_MERGE_PARKED_HUMAN");
  } else if (/deploy|production.?infra|customer.?data/.test(a)) {
    verdict = "APPROVAL_REQUIRED";
    reasons.push("sensitive_surface");
  } else if (/tenant.?migrate|destructive/.test(a)) {
    verdict = "RECONCILE_REQUIRED";
    reasons.push("needs_human_reconcile");
  }
  return { verdict, grantsAuthority: false, reasons };
}

export type ReceiptState =
  | "REQUESTED"
  | "ATTEMPTED"
  | "VERIFIED"
  | "FAILED"
  | "UNKNOWN";

export function auditorClaimComplete(opts: {
  receiptState: ReceiptState;
  hasReceipt: boolean;
}): { allowed: boolean; reason: string } {
  if (UNVERIFIED_ACTION_MAY_BE_CLAIMED_COMPLETE) {
    throw new Error("UNVERIFIED_ACTION_MAY_BE_CLAIMED_COMPLETE must be NO");
  }
  if (!opts.hasReceipt) {
    return { allowed: false, reason: "NO_ACTION_CLAIM_WITHOUT_RECEIPT" };
  }
  if (opts.receiptState !== "VERIFIED") {
    return {
      allowed: false,
      reason: `unverified_state_${opts.receiptState}`,
    };
  }
  return { allowed: true, reason: "verified_receipt" };
}

export type ContextPacket = {
  specialist: PermanentSpecialistId;
  tenantId: string | null;
  taskId: string;
  include: string[];
  excluded: string[];
  minimized: true;
  tenantBound: boolean;
};

export function contextorBuildPacket(opts: {
  specialist: PermanentSpecialistId;
  taskId: string;
  tenantId?: string | null;
  available: string[];
}): ContextPacket {
  if (!AGENT_CONTEXT_MINIMIZED) {
    throw new Error("AGENT_CONTEXT_MINIMIZED must be YES");
  }
  if (!AGENT_CONTEXT_TENANT_BOUND) {
    throw new Error("AGENT_CONTEXT_TENANT_BOUND must be YES");
  }
  const allow = new Set([
    "task_state",
    "authority_state",
    "relevant_evidence",
    "relevant_memory",
    "relevant_decisions",
  ]);
  const include = opts.available.filter((x) => allow.has(x)).slice(0, 5);
  const excluded = opts.available.filter((x) => !include.includes(x));
  excluded.push("full_rick_context", "raw_secrets", "hidden_cot");
  return {
    specialist: opts.specialist,
    tenantId: opts.tenantId ?? null,
    taskId: opts.taskId,
    include,
    excluded,
    minimized: true,
    tenantBound: opts.tenantId != null,
  };
}
