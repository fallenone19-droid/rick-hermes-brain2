/**
 * Item #8 Slice-1 — Durable wake_intents row contract.
 * Single structural validator for CREATE/RECONCILE/SANITIZE/CLAIM/EVAL/TERMINAL.
 * Not a generic multi-target job framework.
 */
export const SLICE1_EVENT_TYPE = "OPPORTUNITY_INTAKE_CREATED";
export const SLICE1_RESOURCE_TYPE = "opportunity";
export const SLICE1_TARGET_KEY = "cc.wake.opportunity_intake_evaluator.v1";
export const SLICE1_MAX_PAYLOAD_BYTES = 8192;
export const SLICE1_MAX_ATTEMPTS = 5;

export const SLICE1_STATES = Object.freeze({
  PENDING: "PENDING",
  CLAIMED: "CLAIMED",
  COMPLETED: "COMPLETED",
  FAILED: "FAILED",
  STALE: "STALE",
});

export const SLICE1_TERMINAL_STATES = Object.freeze([
  SLICE1_STATES.COMPLETED,
  SLICE1_STATES.FAILED,
  SLICE1_STATES.STALE,
]);

export function slice1DedupeKey(opportunityId) {
  return `${SLICE1_EVENT_TYPE}:opportunity:${opportunityId}`;
}

function isParseableIso(value) {
  if (value == null) return false;
  const s = String(value).trim();
  if (!s) return false;
  return !Number.isNaN(Date.parse(s));
}

function pushReason(reasons, code) {
  reasons.push(code);
}

/**
 * Parse wake payload JSON and validate Slice-1 identity bindings.
 * @returns {{ ok: boolean, payload?: object, reasons: string[] }}
 */
export function validateSlice1Payload(payloadRaw, row) {
  const reasons = [];
  if (payloadRaw == null) {
    pushReason(reasons, "payload_missing");
    return { ok: false, reasons };
  }
  const asString =
    typeof payloadRaw === "string" ? payloadRaw : String(payloadRaw);
  if (Buffer.byteLength(asString, "utf8") > SLICE1_MAX_PAYLOAD_BYTES) {
    pushReason(reasons, "payload_oversized");
  }
  let payload;
  try {
    payload = JSON.parse(asString);
  } catch {
    pushReason(reasons, "payload_malformed_json");
    return { ok: false, reasons };
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    pushReason(reasons, "payload_not_object");
    return { ok: false, reasons };
  }
  if (String(payload.opportunityId ?? "") !== String(row.resource_id ?? "")) {
    pushReason(reasons, "payload_opportunityId_mismatch");
  }
  if (String(payload.eventId ?? "") !== String(row.event_id ?? "")) {
    pushReason(reasons, "payload_eventId_mismatch");
  }
  const createdAt = String(payload.createdAt ?? "").trim();
  if (!createdAt) pushReason(reasons, "payload_createdAt_missing");
  else if (!isParseableIso(createdAt)) {
    pushReason(reasons, "payload_createdAt_invalid");
  }
  return { ok: reasons.length === 0, payload, reasons };
}

/**
 * Canonical Slice-1 durable wake row validator.
 *
 * @param {object} row
 * @param {{
 *   requireExecutableState?: boolean,
 *   requireClaimMetadata?: boolean,
 *   ignoreClaimMetadata?: boolean,
 *   mode?: 'structure'|'executable'|'terminal_completed',
 * }} [opts]
 * @returns {{ ok: boolean, reasons: string[], isSlice1Target: boolean, payload?: object|null }}
 */
export function validateSlice1DurableWakeRow(row, opts = {}) {
  const mode = opts.mode || "structure";
  const reasons = [];
  if (!row || typeof row !== "object") {
    return {
      ok: false,
      reasons: ["row_missing"],
      isSlice1Target: false,
      payload: null,
    };
  }

  const targetKey = String(row.target_key ?? "");
  const isSlice1Target = targetKey === SLICE1_TARGET_KEY;

  // Unknown / future targets are outside Slice-1 contract — not validated as Slice-1.
  if (!isSlice1Target) {
    return {
      ok: false,
      reasons: ["target_not_slice1"],
      isSlice1Target: false,
      payload: null,
    };
  }

  if (!String(row.id ?? "").trim()) pushReason(reasons, "id_missing");
  if (!String(row.event_id ?? "").trim()) pushReason(reasons, "event_id_empty");
  if (String(row.event_type ?? "") !== SLICE1_EVENT_TYPE) {
    pushReason(reasons, "event_type_invalid");
  }
  if (String(row.resource_type ?? "") !== SLICE1_RESOURCE_TYPE) {
    pushReason(reasons, "resource_type_invalid");
  }
  const resourceId = String(row.resource_id ?? "").trim();
  if (!resourceId) pushReason(reasons, "resource_id_empty");
  const expectedDedupe = slice1DedupeKey(resourceId);
  if (String(row.dedupe_key ?? "") !== expectedDedupe) {
    pushReason(reasons, "dedupe_key_mismatch");
  }
  if (String(row.tenant_bind_key ?? "") === "") {
    pushReason(reasons, "tenant_bind_key_empty");
  }
  if (targetKey !== SLICE1_TARGET_KEY) {
    pushReason(reasons, "target_key_invalid");
  }

  const state = row.state == null ? "" : String(row.state);
  if (!Object.values(SLICE1_STATES).includes(state)) {
    pushReason(reasons, "state_unknown");
  }

  const attempts = Number(row.attempt_count);
  if (!Number.isFinite(attempts) || !Number.isInteger(attempts) || attempts < 0) {
    pushReason(reasons, "attempt_count_invalid");
  }

  const coalesce = Number(row.coalesce_count);
  if (
    !Number.isFinite(coalesce) ||
    !Number.isInteger(coalesce) ||
    coalesce < 0
  ) {
    pushReason(reasons, "coalesce_count_invalid");
  }

  if (!isParseableIso(row.created_at)) {
    pushReason(reasons, "created_at_invalid");
  }

  const payloadCheck = validateSlice1Payload(row.payload, row);
  for (const r of payloadCheck.reasons) pushReason(reasons, r);

  if (mode === "executable" || opts.requireExecutableState) {
    if (state !== SLICE1_STATES.PENDING && state !== SLICE1_STATES.CLAIMED) {
      pushReason(reasons, "state_not_executable");
    }
    if (Number.isFinite(attempts) && attempts >= SLICE1_MAX_ATTEMPTS) {
      pushReason(reasons, "attempt_ceiling");
    }
  }

  if (
    (opts.requireClaimMetadata || state === SLICE1_STATES.CLAIMED) &&
    !opts.ignoreClaimMetadata
  ) {
    const token = row.claim_token != null ? String(row.claim_token).trim() : "";
    const owner =
      row.claim_owner_instance_id != null
        ? String(row.claim_owner_instance_id).trim()
        : "";
    if (state === SLICE1_STATES.CLAIMED) {
      if (!token) pushReason(reasons, "claim_token_missing");
      if (!owner) pushReason(reasons, "claim_owner_missing");
      if (!isParseableIso(row.claim_expires_at)) {
        pushReason(reasons, "claim_expires_at_invalid");
      }
    }
  }

  if (mode === "terminal_completed" || state === SLICE1_STATES.COMPLETED) {
    if (state === SLICE1_STATES.COMPLETED) {
      const ref = row.result_ref != null ? String(row.result_ref).trim() : "";
      if (!ref) pushReason(reasons, "result_ref_missing");
      else if (ref !== String(row.event_id ?? "")) {
        pushReason(reasons, "result_ref_event_mismatch");
      }
    }
  }

  return {
    ok: reasons.length === 0,
    reasons,
    isSlice1Target: true,
    payload: payloadCheck.payload || null,
  };
}

/**
 * Capacity: only recognized Slice-1 nonterminal rows occupy MAX_PENDING.
 * Unknown-target / non-Slice-1 rows do NOT starve Slice-1 capacity.
 */
export function rowOccupiesSlice1Capacity(row) {
  if (!row) return false;
  const state = String(row.state ?? "");
  if (state !== SLICE1_STATES.PENDING && state !== SLICE1_STATES.CLAIMED) {
    return false;
  }
  if (String(row.target_key ?? "") !== SLICE1_TARGET_KEY) return false;
  // Structurally corrupt Slice-1 rows still occupy until sanitized to terminal.
  // Sanitizer must fail-close them so they do not permanently starve capacity.
  return true;
}

/**
 * Extract producer marker createdAt from durable payload (immutable source).
 */
export function payloadMarkerCreatedAt(row) {
  try {
    const p = JSON.parse(String(row?.payload || "{}"));
    return String(p?.createdAt ?? "").trim();
  } catch {
    return "";
  }
}

/**
 * Immutable identity compare including payload marker createdAt.
 */
export function slice1ImmutableIdentityMatches(
  row,
  { eventId, eventType, resourceId, dedupeKey, tenantBindKey, targetKey, markerCreatedAt },
) {
  if (!row) return false;
  const base =
    String(row.event_id) === String(eventId) &&
    String(row.event_type) === String(eventType) &&
    String(row.resource_type) === SLICE1_RESOURCE_TYPE &&
    String(row.resource_id) === String(resourceId) &&
    String(row.dedupe_key) === String(dedupeKey) &&
    String(row.tenant_bind_key) === String(tenantBindKey) &&
    String(row.target_key) === String(targetKey);
  if (!base) return false;
  if (markerCreatedAt != null) {
    const stored = payloadMarkerCreatedAt(row);
    if (stored !== String(markerCreatedAt)) return false;
  }
  return true;
}

/**
 * Validate COMPLETED receipt binding for Slice-1.
 */
export function validateSlice1CompletedReceipt(row, receipt) {
  const reasons = [];
  if (!receipt) {
    return { ok: false, reasons: ["receipt_missing"] };
  }
  if (String(receipt.event_id) !== String(row.event_id)) {
    reasons.push("receipt_event_mismatch");
  }
  if (String(receipt.wake_intent_id) !== String(row.id)) {
    reasons.push("receipt_wake_intent_mismatch");
  }
  if (String(receipt.tenant_bind_key) !== String(row.tenant_bind_key)) {
    reasons.push("receipt_tenant_mismatch");
  }
  if (String(receipt.target_key) !== String(row.target_key)) {
    reasons.push("receipt_target_mismatch");
  }
  let parsed;
  try {
    parsed = JSON.parse(String(receipt.result_json || ""));
  } catch {
    return { ok: false, reasons: [...reasons, "receipt_json_invalid"] };
  }
  if (String(parsed.eventId ?? "") !== String(row.event_id)) {
    reasons.push("envelope_eventId_mismatch");
  }
  if (String(parsed.opportunityId ?? "") !== String(row.resource_id)) {
    reasons.push("envelope_opportunityId_mismatch");
  }
  if (String(parsed.tenantBindKey ?? "") !== String(row.tenant_bind_key)) {
    reasons.push("envelope_tenant_mismatch");
  }
  if (String(parsed.targetKey ?? "") !== String(row.target_key)) {
    reasons.push("envelope_target_mismatch");
  }
  if (parsed.authorityGranted !== false) {
    reasons.push("envelope_authority_not_false");
  }
  return { ok: reasons.length === 0, reasons, parsed };
}
