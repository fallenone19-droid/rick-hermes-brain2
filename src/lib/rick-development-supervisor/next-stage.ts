/**
 * Canonical next-stage selection — no invented stages.
 */
import {
  ensureCanonicalRoadmap,
  getStage,
} from "@/lib/rick-dev-orchestrator/roadmap";
import type { NextStageSelection, RiskClass } from "./types";

function riskFromStage(stage: {
  moneyGate?: boolean;
  humanGate?: boolean;
  hardwareGate?: boolean;
  autoApprovalEligible?: boolean;
}): RiskClass {
  if (stage.moneyGate || stage.hardwareGate) return "HIGH";
  if (stage.humanGate || stage.autoApprovalEligible === false) return "MEDIUM";
  return "LOW";
}

/**
 * After external PASS, pick the next legitimate roadmap stage.
 * Prefers self-coding-stage2 when it is the registered next PLANNED human-gated stage.
 */
export async function selectNextCanonicalStage(opts?: {
  afterStageId?: string | null;
  preferStageId?: string | null;
  /** Optional sequence floor (fixture / NO_NEXT_STAGE probes). */
  afterSequence?: number;
}): Promise<NextStageSelection> {
  const roadmap = await ensureCanonicalRoadmap();
  const stages = roadmap.stages || [];

  const prefer = opts?.preferStageId;
  if (prefer) {
    const staged = getStage(roadmap, prefer);
    if (staged) {
      const status = String(staged.status || "PLANNED");
      if (status !== "PASS" && status !== "DONE" && status !== "COMPLETE") {
        return {
          nextStageId: staged.id,
          nextStageTitle: staged.name || staged.id,
          nextStageStatus: status,
          humanGate:
            Boolean(staged.humanGate) || staged.autoApprovalEligible === false,
          riskClass: riskFromStage(staged),
          reason: `Preferred canonical stage ${staged.id} is ${status}`,
          outcome: "NEXT_STAGE",
        };
      }
    }
  }

  const afterId = opts?.afterStageId;
  const after = afterId ? getStage(roadmap, afterId) : null;
  const afterSeq =
    typeof opts?.afterSequence === "number"
      ? opts.afterSequence
      : (after?.sequence ?? -1);

  const candidates = stages
    .filter((s) => String(s.status) === "PLANNED")
    .filter((s) => (s.sequence ?? 0) > afterSeq)
    .sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0));

  for (const c of candidates) {
    const deps = c.dependsOn || [];
    const depsOk = deps.every((d) => {
      const dep = getStage(roadmap, d);
      if (!dep) return false;
      const st = String(dep.status);
      return (
        st === "PASS" ||
        st === "DONE" ||
        st === "COMPLETE" ||
        st === "APPROVED"
      );
    });
    return {
      nextStageId: c.id,
      nextStageTitle: c.name || c.id,
      nextStageStatus: String(c.status),
      humanGate: Boolean(c.humanGate) || c.autoApprovalEligible === false,
      riskClass: riskFromStage(c),
      reason: depsOk
        ? `Next PLANNED canonical stage ${c.id}`
        : `Next PLANNED stage ${c.id} (dependencies incomplete: ${deps.join(",")})`,
      outcome: "NEXT_STAGE",
    };
  }

  return {
    nextStageId: null,
    nextStageTitle: null,
    nextStageStatus: null,
    humanGate: false,
    riskClass: "LOW",
    reason: "No further PLANNED canonical stages",
    outcome: "NO_NEXT_STAGE",
  };
}
