/**
 * REQUEST_CHANGES repair orchestration foundation.
 * Maps external REQUEST_CHANGES → REVISE path. Never creates merge gates.
 * Max autonomous repair cycles = 3 (aligned with continuous-controller).
 */
import { MAX_AUTO_REVISION_CYCLES } from "@/lib/rick-development-supervisor/continuous-controller";
import {
  isRequestChangesVerdict,
  normalizeSupervisorVerdict,
} from "@/lib/rick-development-supervisor/verdict-alias";
import { persistEngineeringLearning } from "./engineering-learning";
import { persistWaitingTask } from "./waiting-tasks";

export const MAX_AUTONOMOUS_REPAIR_CYCLES = MAX_AUTO_REVISION_CYCLES; // 3

export type FailureClassFinding = {
  FAILURE_CLASS: string;
  ROOT_CAUSE: string;
  ENGINEERING_RULE: string;
  AFFECTED_SUBSYSTEM: string;
  REGRESSION_TEST?: string;
  RELEVANT_INVARIANTS?: string[];
};

export type ConsolidatedRepairPlan = {
  schemaVersion: 1;
  kind: "request_changes_repair_plan_v1";
  plan_id: string;
  stage_id: string;
  run_id: string;
  raw_external_verdict: "REQUEST_CHANGES";
  normalized_internal_verdict: "REVISE";
  source_review_id: string;
  failure_classes: FailureClassFinding[];
  cycle: number;
  max_cycles: number;
  status:
    | "PLANNED"
    | "REPAIRING"
    | "TESTING"
    | "SELF_AUDIT"
    | "FREEZE"
    | "RESUBMIT"
    | "EXHAUSTED"
    | "WAITING_SUPERVISOR";
  created_at: string;
  merge_gate_created: false;
};

/** Fail closed: REQUEST_CHANGES / REVISE must never mint a merge human gate. */
export function assertNotMergeGateForRequestChanges(
  rawVerdict: string,
): void {
  if (isRequestChangesVerdict(rawVerdict)) {
    throw new Error("REQUEST_CHANGES_CANNOT_CREATE_MERGE_GATE");
  }
  const normalized = normalizeSupervisorVerdict(rawVerdict);
  if (normalized === "REVISE") {
    throw new Error("REQUEST_CHANGES_CANNOT_CREATE_MERGE_GATE");
  }
}

export function buildConsolidatedRepairPlan(opts: {
  stage_id: string;
  run_id: string;
  source_review_id: string;
  findings: FailureClassFinding[];
  cycle?: number;
}): ConsolidatedRepairPlan {
  const normalized = normalizeSupervisorVerdict("REQUEST_CHANGES");
  if (normalized !== "REVISE") {
    throw new Error("REQUEST_CHANGES_NORMALIZE_FAILED");
  }
  // consolidate by FAILURE_CLASS
  const byClass = new Map<string, FailureClassFinding>();
  for (const f of opts.findings) {
    if (!byClass.has(f.FAILURE_CLASS)) byClass.set(f.FAILURE_CLASS, f);
  }
  return {
    schemaVersion: 1,
    kind: "request_changes_repair_plan_v1",
    plan_id: `rcp_${Date.now().toString(36)}`,
    stage_id: opts.stage_id,
    run_id: opts.run_id,
    raw_external_verdict: "REQUEST_CHANGES",
    normalized_internal_verdict: "REVISE",
    source_review_id: opts.source_review_id,
    failure_classes: [...byClass.values()],
    cycle: opts.cycle ?? 0,
    max_cycles: MAX_AUTONOMOUS_REPAIR_CYCLES,
    status: "PLANNED",
    created_at: new Date().toISOString(),
    merge_gate_created: false,
  };
}

export async function ingestRequestChangesFindings(opts: {
  stage_id: string;
  run_id: string;
  source_review_id: string;
  findings: FailureClassFinding[];
  cycle?: number;
}): Promise<{
  plan: ConsolidatedRepairPlan;
  learning_ids: string[];
  should_repair: boolean;
  exhausted: boolean;
}> {
  const cycle = opts.cycle ?? 0;
  const plan = buildConsolidatedRepairPlan({ ...opts, cycle });
  const learning_ids: string[] = [];
  for (const f of plan.failure_classes) {
    const rec = await persistEngineeringLearning({
      FAILURE_CLASS: f.FAILURE_CLASS,
      ROOT_CAUSE: f.ROOT_CAUSE,
      ENGINEERING_RULE: f.ENGINEERING_RULE,
      REGRESSION_TEST: f.REGRESSION_TEST || "pending",
      AFFECTED_SUBSYSTEM: f.AFFECTED_SUBSYSTEM,
      SOURCE_REVIEW: opts.source_review_id,
      RELEVANT_INVARIANTS: f.RELEVANT_INVARIANTS || [],
      raw_external_verdict: "REQUEST_CHANGES",
      normalized_internal_verdict: "REVISE",
    });
    learning_ids.push(rec.record_id);
  }

  const exhausted = cycle >= MAX_AUTONOMOUS_REPAIR_CYCLES;
  if (exhausted) {
    plan.status = "EXHAUSTED";
    await persistWaitingTask({
      task_id: `repair_exhausted_${opts.run_id}`,
      stage_id: opts.stage_id,
      run_id: opts.run_id,
      kind: "WAITING_EXTERNAL_DEPENDENCY",
      reason: "MAX_AUTONOMOUS_REPAIR_CYCLES_EXHAUSTED",
    });
  } else {
    plan.status = "REPAIRING";
  }

  return {
    plan,
    learning_ids,
    should_repair: !exhausted,
    exhausted,
  };
}

/** REQUEST_CHANGES must not open a merge human gate. */
export function requestChangesCreatesMergeGate(): boolean {
  return false;
}
