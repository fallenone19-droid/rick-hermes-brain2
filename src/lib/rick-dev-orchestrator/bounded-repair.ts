/**
 * Bounded repair loop — diagnose, classify, repair affected scope only.
 * Exhausted budget → BLOCK + escalate (never restart whole stage blindly).
 */
import path from "node:path";
import { writeAtomicJson } from "./atomic";
import { DEV_ROOT, readJson } from "./persistence";

export const REPAIR_LEDGER_PATH = path.join(DEV_ROOT, "REPAIR_LEDGER.json");

export type FailureClass =
  | "RECOVERABLE_TEST"
  | "RECOVERABLE_SCOPE"
  | "RECOVERABLE_REVIEW_REVISE"
  | "HUMAN_GATE_SECURITY"
  | "HUMAN_GATE_MONEY"
  | "HUMAN_GATE_PUBLISH"
  | "HUMAN_GATE_DEPLOY"
  | "HUMAN_GATE_AUTH"
  | "HUMAN_GATE_AMBIGUOUS"
  | "BUDGET_EXHAUSTED"
  | "UNKNOWN";

export type RepairAttempt = {
  attempt: number;
  at: string;
  failureClass: FailureClass;
  summary: string;
  commandsFailed: string[];
  repaired: boolean;
  detail: string;
};

export type RepairLedger = {
  stageId: string;
  runId: string | null;
  maxAttempts: number;
  attempts: RepairAttempt[];
  status: "OPEN" | "RECOVERED" | "BLOCKED" | "ESCALATED";
  updatedAt: string;
};

export const DEFAULT_MAX_REPAIR_ATTEMPTS = 2;
export const HARD_MAX_REPAIR_ATTEMPTS = 5;

export function resolveMaxRepairAttempts(requested?: number): number {
  const n =
    typeof requested === "number" && Number.isFinite(requested)
      ? Math.floor(requested)
      : DEFAULT_MAX_REPAIR_ATTEMPTS;
  return Math.max(0, Math.min(n, HARD_MAX_REPAIR_ATTEMPTS));
}

export function classifyFailure(input: {
  stopReason?: string | null;
  reviewDecision?: string | null;
  failedCommands?: string[];
  message?: string | null;
}): FailureClass {
  const blob = [
    input.stopReason || "",
    input.reviewDecision || "",
    input.message || "",
    ...(input.failedCommands || []),
  ]
    .join(" ")
    .toLowerCase();

  if (/security|cyber|authz|credential|secret|oauth/.test(blob)) {
    return "HUMAN_GATE_SECURITY";
  }
  if (/money|spend|billing|payment|gate.?money/.test(blob)) {
    return "HUMAN_GATE_MONEY";
  }
  if (/publish|kdp|etsy|live.?post/.test(blob) && !/prep|plan/.test(blob)) {
    return "HUMAN_GATE_PUBLISH";
  }
  if (/deploy|production.?release/.test(blob)) {
    return "HUMAN_GATE_DEPLOY";
  }
  if (
    input.reviewDecision === "NEEDS_REPAIR" ||
    input.reviewDecision === "REVISE" ||
    /needs_repair|revise/.test(blob)
  ) {
    return "RECOVERABLE_REVIEW_REVISE";
  }
  if (/smoke|audit|test|typecheck|lint|unit/.test(blob)) {
    return "RECOVERABLE_TEST";
  }
  if (/scope|path|allowlist|manifest/.test(blob)) {
    return "RECOVERABLE_SCOPE";
  }
  if (/ambiguous|unclear|human/.test(blob)) {
    return "HUMAN_GATE_AMBIGUOUS";
  }
  return "UNKNOWN";
}

export function isHumanGatedFailure(c: FailureClass): boolean {
  return c.startsWith("HUMAN_GATE_") || c === "BUDGET_EXHAUSTED";
}

export async function loadRepairLedger(): Promise<RepairLedger | null> {
  return readJson<RepairLedger>(REPAIR_LEDGER_PATH);
}

export async function saveRepairLedger(ledger: RepairLedger): Promise<void> {
  await writeAtomicJson(REPAIR_LEDGER_PATH, {
    ...ledger,
    updatedAt: new Date().toISOString(),
  });
}

export async function openRepairLedger(opts: {
  stageId: string;
  runId?: string | null;
  maxAttempts?: number;
}): Promise<RepairLedger> {
  const existing = await loadRepairLedger();
  if (
    existing &&
    existing.stageId === opts.stageId &&
    existing.status === "OPEN"
  ) {
    return existing;
  }
  const ledger: RepairLedger = {
    stageId: opts.stageId,
    runId: opts.runId || null,
    maxAttempts: resolveMaxRepairAttempts(opts.maxAttempts),
    attempts: [],
    status: "OPEN",
    updatedAt: new Date().toISOString(),
  };
  await saveRepairLedger(ledger);
  return ledger;
}

export async function recordRepairAttempt(opts: {
  stageId: string;
  runId?: string | null;
  failureClass: FailureClass;
  summary: string;
  commandsFailed?: string[];
  repaired: boolean;
  detail?: string;
  maxAttempts?: number;
}): Promise<{
  ledger: RepairLedger;
  mayContinue: boolean;
  escalate: boolean;
}> {
  let ledger =
    (await loadRepairLedger()) ||
    (await openRepairLedger({
      stageId: opts.stageId,
      runId: opts.runId,
      maxAttempts: opts.maxAttempts,
    }));
  if (ledger.stageId !== opts.stageId) {
    ledger = await openRepairLedger({
      stageId: opts.stageId,
      runId: opts.runId,
      maxAttempts: opts.maxAttempts,
    });
  }

  if (isHumanGatedFailure(opts.failureClass) && opts.failureClass !== "BUDGET_EXHAUSTED") {
    ledger.attempts.push({
      attempt: ledger.attempts.length + 1,
      at: new Date().toISOString(),
      failureClass: opts.failureClass,
      summary: opts.summary,
      commandsFailed: opts.commandsFailed || [],
      repaired: false,
      detail: opts.detail || opts.failureClass,
    });
    ledger.status = "ESCALATED";
    await saveRepairLedger(ledger);
    return { ledger, mayContinue: false, escalate: true };
  }

  const attemptNo = ledger.attempts.length + 1;
  ledger.attempts.push({
    attempt: attemptNo,
    at: new Date().toISOString(),
    failureClass: opts.failureClass,
    summary: opts.summary,
    commandsFailed: opts.commandsFailed || [],
    repaired: opts.repaired,
    detail: opts.detail || "",
  });

  if (opts.repaired) {
    ledger.status = "RECOVERED";
    await saveRepairLedger(ledger);
    return { ledger, mayContinue: false, escalate: false };
  }

  if (attemptNo >= ledger.maxAttempts) {
    ledger.status = "BLOCKED";
    ledger.attempts.push({
      attempt: attemptNo + 1,
      at: new Date().toISOString(),
      failureClass: "BUDGET_EXHAUSTED",
      summary: "Repair budget exhausted",
      commandsFailed: [],
      repaired: false,
      detail: `maxAttempts=${ledger.maxAttempts}`,
    });
    await saveRepairLedger(ledger);
    return { ledger, mayContinue: false, escalate: true };
  }

  ledger.status = "OPEN";
  await saveRepairLedger(ledger);
  return { ledger, mayContinue: true, escalate: false };
}
