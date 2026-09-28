/**
 * Item #8 Slice-1 — bounded opportunity intake wake evaluator.
 * Target: cc.wake.opportunity_intake_evaluator.v1
 * Authority: NONE. No network, LLM, research, task create, stage advance,
 * spend, publish, shell, BOG, or Decision D.
 */
import { getOpportunityDetail } from "./opportunity-engine.js";

export const WAKE_TARGET_OPPORTUNITY_INTAKE_EVALUATOR_V1 =
  "cc.wake.opportunity_intake_evaluator.v1";

export const WAKE_TARGET_AUTHORITY = "NONE";

/**
 * Deterministic local evaluation from durable opportunity fields.
 * @param {{ opportunityId: string, eventId: string, tenantBindKey: string }} opts
 */
export function evaluateOpportunityIntakeWake(opts = {}) {
  const opportunityId = String(opts.opportunityId || "").trim();
  const eventId = String(opts.eventId || "").trim();
  const tenantBindKey = String(opts.tenantBindKey ?? "");

  if (!opportunityId) {
    const err = new Error("WAKE_EVAL_REJECTED:opportunityId_required");
    err.code = "WAKE_EVAL_REJECTED";
    throw err;
  }
  if (!eventId) {
    const err = new Error("WAKE_EVAL_REJECTED:eventId_required");
    err.code = "WAKE_EVAL_REJECTED";
    throw err;
  }

  const detail = getOpportunityDetail(opportunityId);
  if (!detail || !detail.id) {
    const err = new Error("WAKE_EVAL_REJECTED:opportunity_not_found");
    err.code = "WAKE_EVAL_REJECTED";
    throw err;
  }

  const intake = detail.intake && typeof detail.intake === "object" ? detail.intake : {};
  const marker =
    intake.wakeEvent && typeof intake.wakeEvent === "object" ? intake.wakeEvent : null;

  return Object.freeze({
    schemaVersion: 1,
    eventId,
    opportunityId: detail.id,
    targetKey: WAKE_TARGET_OPPORTUNITY_INTAKE_EVALUATOR_V1,
    tenantBindKey,
    stateObserved: String(detail.researchStatus || "IDEA_ONLY"),
    dispositionObserved: String(detail.disposition || "NEW"),
    stageObserved: String(detail.stage || ""),
    priorityObserved: intake.priority != null ? String(intake.priority) : null,
    categoryObserved:
      intake.category != null
        ? String(intake.category)
        : detail.lane != null
          ? String(detail.lane)
          : null,
    titleObserved: intake.title != null ? String(intake.title) : null,
    sourceObserved: intake.source != null ? String(intake.source) : null,
    descriptionObserved: String(detail.seedQuestion || "").slice(0, 500),
    notesObserved:
      intake.notes != null ? String(intake.notes).slice(0, 500) : null,
    markerEventId: marker?.eventId != null ? String(marker.eventId) : null,
    recommendation: "AWAITING_HUMAN_REVIEW",
    authorityGranted: false,
    network: false,
    modelCall: false,
    evaluatedAt: new Date().toISOString(),
  });
}
