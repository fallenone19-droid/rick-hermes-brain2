/**
 * Stage policy — approval / auto-continue / budgets.
 * Does not alter Rick runtime autonomy policy.
 */
import type {
  BuildRoadmap,
  OrchestratorStopReason,
  RoadmapStage,
  RunOptions,
} from "./contracts";
import { getStage } from "./roadmap";

export const HARD_CAP_STAGES = 5;

export function resolveMaxStages(
  roadmap: BuildRoadmap,
  opts?: RunOptions,
): number {
  const requested =
    opts?.maxStagesPerRun ?? roadmap.maxStagesPerRunDefault ?? 1;
  return Math.max(1, Math.min(requested, roadmap.maxStagesHardCap ?? HARD_CAP_STAGES, HARD_CAP_STAGES));
}

export function resolveRepairAttempts(
  roadmap: BuildRoadmap,
  opts?: RunOptions,
): number {
  return Math.max(
    0,
    Math.min(opts?.maxRepairAttempts ?? roadmap.maxRepairAttemptsDefault ?? 2, 5),
  );
}

export function canStartStage(
  roadmap: BuildRoadmap,
  stage: RoadmapStage,
): { ok: boolean; reason?: OrchestratorStopReason; detail?: string } {
  if (stage.status === "DEFERRED") {
    if (stage.lane === "etsy")
      return {
        ok: false,
        reason: "DEFERRED_ETSY_NO_SHOP",
        detail: stage.deferredReason || "NO_ACTIVE_ETSY_SHOP",
      };
    if (stage.lane === "meta")
      return {
        ok: false,
        reason: "DEFERRED_META_RESTRICTION",
        detail: stage.deferredReason || "BUSINESS_RESTRICTION",
      };
    if (stage.hardwareGate)
      return {
        ok: false,
        reason: "HARDWARE_NOT_CONFIRMED",
        detail: stage.deferredReason || "HARDWARE_NOT_CONFIRMED",
      };
    return {
      ok: false,
      reason: "STAGE_NOT_APPROVED",
      detail: `Stage ${stage.id} is DEFERRED`,
    };
  }
  if (stage.status !== "APPROVED") {
    return {
      ok: false,
      reason: "STAGE_NOT_APPROVED",
      detail: `Stage ${stage.id} status=${stage.status}; only APPROVED may start`,
    };
  }
  for (const dep of stage.dependsOn) {
    const d = getStage(roadmap, dep);
    if (!d || !["PASS", "COMPLETE"].includes(d.status)) {
      return {
        ok: false,
        reason: "DEPENDENCY_NOT_PASS",
        detail: `Dependency ${dep} status=${d?.status ?? "missing"}`,
      };
    }
  }
  if (stage.hardwareGate && !roadmap.hardwareConfirmed) {
    return {
      ok: false,
      reason: "HARDWARE_NOT_CONFIRMED",
      detail: "hardwareConfirmed=false in roadmap",
    };
  }
  if (stage.externalSetupGate) {
    return {
      ok: false,
      reason: "EXTERNAL_SETUP_REQUIRED",
      detail: stage.deferredReason || "External setup gate set",
    };
  }
  if (stage.moneyGate && !roadmap.infrastructureMoneyGateCleared) {
    return {
      ok: false,
      reason: "INFRASTRUCTURE_MONEY_GATE_NOT_CLEARED",
      detail:
        "Money/business autonomy requires infrastructure gate (firewall, sandbox, transport, monitoring)",
    };
  }
  return { ok: true };
}

export function canAutoContinue(opts: {
  completed: RoadmapStage;
  next: RoadmapStage | null;
  roadmap: BuildRoadmap;
}): { ok: boolean; reason: OrchestratorStopReason } {
  const { completed, next, roadmap } = opts;
  if (completed.reviewAfter) {
    return { ok: false, reason: "MICHAEL_CHATGPT_REVIEW" };
  }
  if (!next) {
    return { ok: false, reason: "NEXT_STAGE_NOT_APPROVED" };
  }
  if (next.status !== "APPROVED") {
    return { ok: false, reason: "NEXT_STAGE_NOT_APPROVED" };
  }
  if (!next.allowedAutoContinue) {
    return { ok: false, reason: "AUTO_CONTINUE_DISABLED" };
  }
  if (next.reviewAfter) {
    return { ok: false, reason: "MICHAEL_CHATGPT_REVIEW" };
  }
  if (next.hardwareGate && !roadmap.hardwareConfirmed) {
    return { ok: false, reason: "HARDWARE_NOT_CONFIRMED" };
  }
  if (next.externalSetupGate) {
    return { ok: false, reason: "EXTERNAL_SETUP_REQUIRED" };
  }
  if (next.moneyGate && !roadmap.infrastructureMoneyGateCleared) {
    return { ok: false, reason: "INFRASTRUCTURE_MONEY_GATE_NOT_CLEARED" };
  }
  if (["etsy", "meta"].includes(next.lane) || next.status === "DEFERRED") {
    return {
      ok: false,
      reason:
        next.lane === "etsy"
          ? "DEFERRED_ETSY_NO_SHOP"
          : "DEFERRED_META_RESTRICTION",
    };
  }
  return { ok: true, reason: "STAGE_PASS" };
}

/** Always require review for consequential capability classes */
export function forcesReview(stage: RoadmapStage): boolean {
  if (stage.reviewAfter) return true;
  if (stage.moneyGate || stage.hardwareGate) return true;
  const risky =
    /autonomy|publish|spend|deploy|credential|security|training|self-mod|hardware|oauth|money/i;
  return risky.test(stage.name + stage.id + (stage.notes || ""));
}
