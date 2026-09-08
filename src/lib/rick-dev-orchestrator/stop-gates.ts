/**
 * Stop-gate helpers — BLOCKED vs FAIL vs REVIEW.
 */
import type { OrchestratorStopReason, StageStatus } from "./contracts";

export function packetStatus(opts: {
  stageResult: "PASS" | "FAIL" | "BLOCKED" | "SKIPPED";
  reviewAfter: boolean;
  stopReason: OrchestratorStopReason;
}): StageStatus {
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
