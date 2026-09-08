/**
 * Stop-gate helpers — BLOCKED vs FAIL vs REVIEW.
 */
import type { OrchestratorStopReason, StageStatus } from "./contracts";

const QUOTA_STOP_REASONS: readonly string[] = [
  "USAGE_LIMIT",
  "PROVIDER_QUOTA_EXHAUSTED",
  "RATE_LIMITED",
  "PAUSED_RECOVERABLE",
];

/** Quota/rate-limit stop reasons are recoverable — never treated as FAIL. */
export function isQuotaStopReason(reason: OrchestratorStopReason): boolean {
  return QUOTA_STOP_REASONS.includes(reason);
}

export function packetStatus(opts: {
  stageResult: "PASS" | "FAIL" | "BLOCKED" | "SKIPPED" | "PAUSED_RECOVERABLE";
  reviewAfter: boolean;
  stopReason: OrchestratorStopReason;
}): StageStatus {
  if (
    opts.stageResult === "PAUSED_RECOVERABLE" ||
    isQuotaStopReason(opts.stopReason)
  ) {
    return "PAUSED_RECOVERABLE";
  }
  if (opts.stageResult === "FAIL") return "FAIL";
  if (opts.stageResult === "BLOCKED") return "BLOCKED";
  if (opts.stageResult === "SKIPPED") return "SKIPPED";
  if (opts.reviewAfter || opts.stopReason === "MICHAEL_CHATGPT_REVIEW") {
    return "REVIEW_REQUIRED";
  }
  if (
    opts.stopReason === "NEXT_STAGE_NOT_APPROVED" ||
    opts.stopReason === "AUTO_CONTINUE_DISABLED" ||
    opts.stopReason === "MAX_STAGES_REACHED" ||
    opts.stopReason === "ONE_STAGE_DEFAULT"
  ) {
    return "PASS";
  }
  return "PASS";
}

export function isBlockedReason(reason: OrchestratorStopReason): boolean {
  return [
    "HARDWARE_NOT_CONFIRMED",
    "EXTERNAL_SETUP_REQUIRED",
    "INFRASTRUCTURE_MONEY_GATE_NOT_CLEARED",
    "DEFERRED_ETSY_NO_SHOP",
    "DEFERRED_META_RESTRICTION",
  ].includes(reason);
}
