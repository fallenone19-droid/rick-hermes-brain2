/**
 * Item #8 Slice-1 — bounded opportunity intake wake evaluator.
 * Target: cc.wake.opportunity_intake_evaluator.v1
 * Authority: NONE. No network, LLM, research, task create, stage advance,
 * spend, publish, shell, BOG, or Decision D.
 *
 * Deterministic: same durable opportunity + wake identity → deep-equal result.
 * No wall-clock fields (execution time lives on wake_evaluation_results.completed_at).
 * Synchronous contract preferred; callers may still await Promise.resolve(result).
 */
import { getOpportunityDetail } from "./opportunity-engine.js";

export const WAKE_TARGET_OPPORTUNITY_INTAKE_EVALUATOR_V1 =
  "cc.wake.opportunity_intake_evaluator.v1";

export const WAKE_TARGET_AUTHORITY = "NONE";

/**
 * Deterministic local evaluation from durable opportunity fields.
 * Fail-closed if durable intake.wakeEvent identity no longer matches the wake.
 * Binds immutable producer marker fields: eventId, eventType, createdAt,
 * tenantBindKey, targetKey, schemaVersion, item8WakeEnabled.
 * @param {{
 *   opportunityId: string,
 *   eventId: string,
 *   tenantBindKey: string,
 *   targetKey?: string,
 *   markerCreatedAt?: string,
 *   eventType?: string,
 * }} opts
 */
export function evaluateOpportunityIntakeWake(opts = {}) {
  const opportunityId = String(opts.opportunityId || "").trim();
  const eventId = String(opts.eventId || "").trim();
  const tenantBindKey = String(opts.tenantBindKey ?? "");
  const expectedEventType = String(
    opts.eventType || "OPPORTUNITY_INTAKE_CREATED",
  );
  const expectedTarget =
    opts.targetKey != null
      ? String(opts.targetKey)
      : WAKE_TARGET_OPPORTUNITY_INTAKE_EVALUATOR_V1;
  const expectedCreatedAt =
    opts.markerCreatedAt != null ? String(opts.markerCreatedAt).trim() : null;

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

  if (!marker || typeof marker !== "object") {
    const err = new Error("WAKE_EVAL_REJECTED:marker_missing");
    err.code = "WAKE_EVAL_REJECTED";
    throw err;
  }
  if (String(marker.eventId || "") !== eventId) {
    const err = new Error("WAKE_EVAL_REJECTED:marker_eventId_mismatch");
    err.code = "WAKE_EVAL_REJECTED";
    throw err;
  }
  if (String(marker.eventType || "") !== expectedEventType) {
    const err = new Error("WAKE_EVAL_REJECTED:marker_eventType_mismatch");
    err.code = "WAKE_EVAL_REJECTED";
    throw err;
  }
  if (String(marker.tenantBindKey ?? "") !== tenantBindKey) {
    const err = new Error("WAKE_EVAL_REJECTED:marker_tenant_mismatch");
    err.code = "WAKE_EVAL_REJECTED";
    throw err;
  }
  if (String(marker.targetKey || "") !== expectedTarget) {
    const err = new Error("WAKE_EVAL_REJECTED:marker_target_mismatch");
    err.code = "WAKE_EVAL_REJECTED";
    throw err;
  }
  if (Number(marker.schemaVersion) !== 1 || marker.item8WakeEnabled !== true) {
    const err = new Error("WAKE_EVAL_REJECTED:marker_schema_mismatch");
    err.code = "WAKE_EVAL_REJECTED";
    throw err;
  }
  if (expectedCreatedAt != null) {
    const markerCreatedAt = String(marker.createdAt ?? "").trim();
    if (!markerCreatedAt || markerCreatedAt !== expectedCreatedAt) {
      const err = new Error("WAKE_EVAL_REJECTED:marker_createdAt_mismatch");
      err.code = "WAKE_EVAL_REJECTED";
      throw err;
    }
  }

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
    markerEventId: String(marker.eventId),
    recommendation: "AWAITING_HUMAN_REVIEW",
    authorityGranted: false,
    network: false,
    modelCall: false,
  });
}
