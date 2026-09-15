import { DEFAULT_MAX_REPAIR_ATTEMPTS, HARD_MAX_REPAIR_ATTEMPTS } from "@/lib/rick-dev-orchestrator/bounded-repair";
import type { RepairRecord } from "./types";

export function resolveRepairBudget(requested?: number): number {
  const n =
    typeof requested === "number" && Number.isFinite(requested)
      ? Math.floor(requested)
      : DEFAULT_MAX_REPAIR_ATTEMPTS;
  return Math.max(0, Math.min(n, HARD_MAX_REPAIR_ATTEMPTS));
}

export function nextRepairRecord(opts: {
  attempt: number;
  recovered: boolean;
  detail: string;
}): RepairRecord {
  return {
    attempt: opts.attempt,
    recovered: opts.recovered,
    detail: opts.detail,
  };
}
