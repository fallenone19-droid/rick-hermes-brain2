/**
 * D1 receipts — PLAN / INVENTORY / DRY_RUN / VALIDATE / RECONCILE_PLAN only.
 */
import crypto from "node:crypto";
import type { MigrationReceipt, ReceiptAction, ForbiddenReceiptAction } from "./types";

const ALLOWED: readonly ReceiptAction[] = [
  "INVENTORY",
  "PLAN",
  "DRY_RUN",
  "VALIDATE",
  "RECONCILE_PLAN",
] as const;

const FORBIDDEN: readonly ForbiddenReceiptAction[] = [
  "MIGRATED",
  "BACKFILLED",
  "REPARTITIONED",
  "BOUND",
  "EXECUTED",
] as const;

export function isAllowedReceiptAction(action: string): action is ReceiptAction {
  return (ALLOWED as readonly string[]).includes(action);
}

export function isForbiddenReceiptAction(
  action: string,
): action is ForbiddenReceiptAction {
  return (FORBIDDEN as readonly string[]).includes(action);
}

export function issueReceipt(input: {
  action: ReceiptAction | string;
  component: string | "MULTI";
  notes?: string[];
  evidence?: string;
}): MigrationReceipt {
  if (isForbiddenReceiptAction(input.action)) {
    throw new Error(`invalid_receipt_action_forbidden:${input.action}`);
  }
  if (!isAllowedReceiptAction(input.action)) {
    throw new Error(`invalid_receipt_action:${input.action}`);
  }
  const timestamp = new Date().toISOString();
  const evidenceHash = crypto
    .createHash("sha256")
    .update(
      JSON.stringify({
        action: input.action,
        component: input.component,
        notes: input.notes ?? [],
        evidence: input.evidence ?? "",
        timestamp,
      }),
    )
    .digest("hex");
  return Object.freeze({
    schema: "rick.tenant-data-migration.receipt.v1" as const,
    receiptId: `rcpt_${evidenceHash.slice(0, 16)}`,
    action: input.action,
    component: input.component,
    timestamp,
    evidenceHash,
    wouldMutate: false as const,
    notes: Object.freeze([...(input.notes ?? [])]) as string[],
  });
}

/** Receipts never grant authority */
export function receiptGrantsAuthority(_receipt: MigrationReceipt): false {
  return false;
}

/** Dry-run result cannot be promoted to execution receipt */
export function promoteDryRunToExecuted(): {
  ok: false;
  reason: "BLOCKED_BY_TI_D6";
} {
  return { ok: false, reason: "BLOCKED_BY_TI_D6" };
}
