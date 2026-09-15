/**
 * Human escalation — Discord/notify only for genuine human gates.
 * Dedupes identical blocking conditions so Michael is not spammed.
 */
import { createHash } from "node:crypto";
import path from "node:path";
import { writeAtomicJson } from "./atomic";
import { DEV_ROOT, readJson } from "./persistence";
import type { FailureClass } from "./bounded-repair";

export const ESCALATION_STATE_PATH = path.join(
  DEV_ROOT,
  "HUMAN_ESCALATION.json",
);

export type EscalationKind =
  | "SECURITY_SENSITIVE"
  | "CREDENTIALS_AUTH"
  | "MONEY_PUBLISH_DEPLOY"
  | "INFRA_HARDWARE"
  | "REPO_POLICY_BLOCKS_MERGE"
  | "OPENAI_ESCALATE"
  | "REPAIR_BUDGET_EXHAUSTED"
  | "SCOPE_HASH_MISMATCH"
  | "AMBIGUOUS_HUMAN_DECISION";

export type HumanEscalation = {
  escalationId: string;
  kind: EscalationKind;
  stageId: string | null;
  conditionKey: string;
  createdAt: string;
  lastSentAt: string | null;
  suppressedDuplicates: number;
  whatStopped: string;
  why: string;
  alreadyTried: string[];
  repositoryChanged: boolean;
  decisionNeeded: string;
  message: string;
};

function conditionKey(parts: {
  kind: EscalationKind;
  stageId: string | null;
  why: string;
}): string {
  return createHash("sha256")
    .update([parts.kind, parts.stageId || "", parts.why].join("|"))
    .digest("hex")
    .slice(0, 24);
}

export function escalationKindFromFailure(
  failure: FailureClass,
): EscalationKind | null {
  switch (failure) {
    case "HUMAN_GATE_SECURITY":
      return "SECURITY_SENSITIVE";
    case "HUMAN_GATE_AUTH":
      return "CREDENTIALS_AUTH";
    case "HUMAN_GATE_MONEY":
    case "HUMAN_GATE_PUBLISH":
    case "HUMAN_GATE_DEPLOY":
      return "MONEY_PUBLISH_DEPLOY";
    case "BUDGET_EXHAUSTED":
      return "REPAIR_BUDGET_EXHAUSTED";
    case "HUMAN_GATE_AMBIGUOUS":
      return "AMBIGUOUS_HUMAN_DECISION";
    default:
      return null;
  }
}

export function formatEscalationMessage(e: Omit<HumanEscalation, "message" | "escalationId" | "createdAt" | "lastSentAt" | "suppressedDuplicates" | "conditionKey"> & {
  conditionKey?: string;
}): string {
  return [
    "RICK NEEDS MICHAEL",
    `Stage: ${e.stageId || "(none)"}`,
    `Stopped: ${e.whatStopped}`,
    `Why: ${e.why}`,
    `Already tried: ${e.alreadyTried.length ? e.alreadyTried.join("; ") : "(none)"}`,
    `Repository/state changed: ${e.repositoryChanged ? "YES" : "NO"}`,
    `Decision needed: ${e.decisionNeeded}`,
  ].join("\n");
}

export async function loadEscalationState(): Promise<HumanEscalation | null> {
  return readJson<HumanEscalation>(ESCALATION_STATE_PATH);
}

/**
 * Record / maybe-send escalation. Returns null when suppressed as duplicate.
 */
export async function raiseHumanEscalation(opts: {
  kind: EscalationKind;
  stageId: string | null;
  whatStopped: string;
  why: string;
  alreadyTried?: string[];
  repositoryChanged?: boolean;
  decisionNeeded: string;
  send?: (message: string) => Promise<void> | void;
}): Promise<{ escalation: HumanEscalation; sent: boolean; suppressed: boolean }> {
  const key = conditionKey({
    kind: opts.kind,
    stageId: opts.stageId,
    why: opts.why,
  });
  const prior = await loadEscalationState();
  if (prior && prior.conditionKey === key) {
    const updated: HumanEscalation = {
      ...prior,
      suppressedDuplicates: prior.suppressedDuplicates + 1,
    };
    await writeAtomicJson(ESCALATION_STATE_PATH, updated);
    return { escalation: updated, sent: false, suppressed: true };
  }

  const base = {
    kind: opts.kind,
    stageId: opts.stageId,
    whatStopped: opts.whatStopped,
    why: opts.why,
    alreadyTried: opts.alreadyTried || [],
    repositoryChanged: Boolean(opts.repositoryChanged),
    decisionNeeded: opts.decisionNeeded,
  };
  const message = formatEscalationMessage(base);
  const escalation: HumanEscalation = {
    escalationId: `esc_${Date.now().toString(36)}`,
    conditionKey: key,
    createdAt: new Date().toISOString(),
    lastSentAt: null,
    suppressedDuplicates: 0,
    message,
    ...base,
  };

  if (opts.send) {
    await opts.send(message);
    escalation.lastSentAt = new Date().toISOString();
  }
  await writeAtomicJson(ESCALATION_STATE_PATH, escalation);
  return {
    escalation,
    sent: Boolean(escalation.lastSentAt),
    suppressed: false,
  };
}
