/**
 * Durable autonomy enforcement decision records (no secrets).
 */
import fs from "node:fs/promises";
import path from "node:path";
import type { AutonomyLevelId } from "@/lib/rick-autonomy/types";
import type { ToolConsequence } from "@/lib/rick-autonomy/consequence";

const STORE_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-autonomy-enforcement.json",
);

export type EnforcementDecision =
  | "ALLOW"
  | "DENY"
  | "APPROVAL_REQUIRED"
  | "APPROVED";

export type AutonomyDecisionRecord = {
  id: string;
  timestamp: string;
  toolName: string;
  consequence: ToolConsequence;
  autonomyLevel: AutonomyLevelId;
  decision: EnforcementDecision;
  approvalId?: string;
  paramHash?: string;
  executionAttempted: boolean;
  executionSucceeded?: boolean;
  verificationStatus?:
    | "VERIFIED"
    | "VERIFIED_SUCCESS"
    | "EXECUTED_UNVERIFIED"
    | "UNVERIFIED"
    | "FAILED"
    | "SKIPPED"
    | "PACKAGE_ONLY";
  reason: string;
  /** Never includes raw secrets/args — sanitized summary only. */
  parametersSummary?: string;
};

type Store = { version: 1; records: AutonomyDecisionRecord[] };

async function load(): Promise<Store> {
  try {
    const raw = await fs.readFile(STORE_PATH, "utf8");
    const parsed = JSON.parse(raw) as Partial<Store>;
    return {
      version: 1,
      records: Array.isArray(parsed.records) ? parsed.records : [],
    };
  } catch {
    return { version: 1, records: [] };
  }
}

async function save(store: Store): Promise<void> {
  await fs.mkdir(path.dirname(STORE_PATH), { recursive: true });
  await fs.writeFile(STORE_PATH, `${JSON.stringify(store, null, 2)}\n`, "utf8");
}

export async function appendEnforcementRecord(
  record: AutonomyDecisionRecord,
): Promise<AutonomyDecisionRecord> {
  const store = await load();
  store.records = [record, ...store.records].slice(0, 200);
  await save(store);
  return record;
}

export async function listEnforcementRecords(): Promise<AutonomyDecisionRecord[]> {
  return (await load()).records;
}

export async function clearEnforcementRecordsForTests(): Promise<void> {
  await save({ version: 1, records: [] });
  try {
    const { clearToolApprovalsForTests } = await import(
      "@/lib/rick-autonomy/action-approvals"
    );
    await clearToolApprovalsForTests();
  } catch {
    /* non-fatal */
  }
}
