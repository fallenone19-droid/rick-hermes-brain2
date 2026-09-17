/**
 * Inventory readers + migration plan builder (non-authoritative, non-executing).
 */
import crypto from "node:crypto";
import { listDescriptors, validateDescriptor } from "./descriptors";
import { issueReceipt } from "./receipts";
import type { MigrationDescriptor, MigrationPlan } from "./types";

export function inventoryStore(component?: string): {
  descriptors: MigrationDescriptor[];
  receiptId: string;
} {
  const all = listDescriptors();
  const descriptors = component
    ? all.filter((d) => d.component === component)
    : [...all];
  for (const d of descriptors) {
    const v = validateDescriptor(d);
    if (!v.ok) throw new Error(`incomplete_descriptor:${d.component}:${v.reason}`);
  }
  const receipt = issueReceipt({
    action: "INVENTORY",
    component: component ?? "MULTI",
    notes: [`count=${descriptors.length}`],
  });
  return { descriptors, receiptId: receipt.receiptId };
}

export function planMigration(
  components?: string[],
): MigrationPlan & { receiptId: string } {
  const all = listDescriptors();
  const descriptors = components?.length
    ? all.filter((d) => components.includes(d.component))
    : [...all];
  for (const d of descriptors) {
    const v = validateDescriptor(d);
    if (!v.ok) throw new Error(`incomplete_descriptor:${d.component}:${v.reason}`);
    if (d.mutationAllowed !== false) {
      throw new Error(`mutation_not_allowed_in_plan:${d.component}`);
    }
  }
  const createdAt = new Date().toISOString();
  const planId = `plan_${crypto
    .createHash("sha256")
    .update(JSON.stringify(descriptors.map((d) => d.component)) + createdAt)
    .digest("hex")
    .slice(0, 16)}`;
  const plan: MigrationPlan = Object.freeze({
    schema: "rick.tenant-data-migration.plan.v1" as const,
    planId,
    descriptors: Object.freeze([...descriptors]) as MigrationDescriptor[],
    authoritative: false as const,
    canSelfExecute: false as const,
    createdAt,
  });
  const receipt = issueReceipt({
    action: "PLAN",
    component: "MULTI",
    notes: [`planId=${planId}`, "authoritative=false", "canSelfExecute=false"],
  });
  return { ...plan, receiptId: receipt.receiptId };
}

export function validateMigrationPlan(
  plan: MigrationPlan,
): { ok: true; receiptId: string } | { ok: false; reason: string } {
  if (plan.authoritative !== false) {
    return { ok: false, reason: "plan_must_be_non_authoritative" };
  }
  if (plan.canSelfExecute !== false) {
    return { ok: false, reason: "plan_must_not_self_execute" };
  }
  if (!plan.descriptors?.length) {
    return { ok: false, reason: "empty_plan" };
  }
  for (const d of plan.descriptors) {
    const v = validateDescriptor(d);
    if (!v.ok) return { ok: false, reason: v.reason };
  }
  const receipt = issueReceipt({
    action: "VALIDATE",
    component: "MULTI",
    notes: [`planId=${plan.planId}`],
  });
  return { ok: true, receiptId: receipt.receiptId };
}

/** Serialized plan reload requires validation */
export function reloadPlan(
  serialized: string,
): { ok: true; plan: MigrationPlan; receiptId: string } | { ok: false; reason: string } {
  let parsed: MigrationPlan;
  try {
    parsed = JSON.parse(serialized) as MigrationPlan;
  } catch {
    return { ok: false, reason: "invalid_json" };
  }
  const v = validateMigrationPlan(parsed);
  if (!v.ok) return v;
  return { ok: true, plan: parsed, receiptId: v.receiptId };
}

export function planCanSelfExecute(_plan: MigrationPlan): false {
  return false;
}
