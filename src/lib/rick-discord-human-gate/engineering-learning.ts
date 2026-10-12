/**
 * Engineering-learning records for substantive Supervisor findings.
 * Reuses file-backed ledger under .hermes/development (no duplicate knowledge DB).
 */
import path from "node:path";
import fs from "node:fs/promises";
import { writeAtomicJson } from "@/lib/rick-dev-orchestrator/atomic";
import { rickRepoRoot } from "../rick-repo-root";

export type EngineeringLearningRecord = {
  schemaVersion: 1;
  kind: "engineering_learning_v1";
  record_id: string;
  FAILURE_CLASS: string;
  ROOT_CAUSE: string;
  ENGINEERING_RULE: string;
  REGRESSION_TEST: string;
  AFFECTED_SUBSYSTEM: string;
  SOURCE_REVIEW: string;
  RELEVANT_INVARIANTS: string[];
  TIMESTAMP: string;
  raw_external_verdict?: string | null;
  normalized_internal_verdict?: string | null;
};

export type EngineeringLearningLedger = {
  schemaVersion: 1;
  kind: "engineering_learning_ledger_v1";
  records: EngineeringLearningRecord[];
  updated_at: string;
};

const DEFAULT_PATH = path.join(
  rickRepoRoot(),
  ".hermes",
  "development",
  "ENGINEERING_LEARNING.json",
);

function ledgerPath(): string {
  if (process.env.RICK_ENGINEERING_LEARNING_PATH) {
    return path.resolve(process.env.RICK_ENGINEERING_LEARNING_PATH);
  }
  return DEFAULT_PATH;
}

export async function loadEngineeringLearningLedger(): Promise<EngineeringLearningLedger> {
  try {
    const raw = await fs.readFile(ledgerPath(), "utf8");
    const j = JSON.parse(raw.replace(/^\uFEFF/, "")) as EngineeringLearningLedger;
    if (j.kind !== "engineering_learning_ledger_v1") {
      return { schemaVersion: 1, kind: "engineering_learning_ledger_v1", records: [], updated_at: new Date().toISOString() };
    }
    return j;
  } catch {
    return {
      schemaVersion: 1,
      kind: "engineering_learning_ledger_v1",
      records: [],
      updated_at: new Date().toISOString(),
    };
  }
}

export async function persistEngineeringLearning(
  input: Omit<EngineeringLearningRecord, "schemaVersion" | "kind" | "record_id" | "TIMESTAMP"> & {
    record_id?: string;
    TIMESTAMP?: string;
  },
): Promise<EngineeringLearningRecord> {
  const ledger = await loadEngineeringLearningLedger();
  const record: EngineeringLearningRecord = {
    schemaVersion: 1,
    kind: "engineering_learning_v1",
    record_id:
      input.record_id ||
      `elr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
    FAILURE_CLASS: input.FAILURE_CLASS,
    ROOT_CAUSE: input.ROOT_CAUSE,
    ENGINEERING_RULE: input.ENGINEERING_RULE,
    REGRESSION_TEST: input.REGRESSION_TEST,
    AFFECTED_SUBSYSTEM: input.AFFECTED_SUBSYSTEM,
    SOURCE_REVIEW: input.SOURCE_REVIEW,
    RELEVANT_INVARIANTS: input.RELEVANT_INVARIANTS || [],
    TIMESTAMP: input.TIMESTAMP || new Date().toISOString(),
    raw_external_verdict: input.raw_external_verdict ?? null,
    normalized_internal_verdict: input.normalized_internal_verdict ?? null,
  };
  ledger.records.push(record);
  ledger.updated_at = new Date().toISOString();
  await writeAtomicJson(ledgerPath(), ledger);
  return record;
}
