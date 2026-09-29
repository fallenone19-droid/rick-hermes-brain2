/**
 * Item #8 Slice-1 — Agent Wake Intents (durable projection, claim, drain, reconcile).
 * Authority: NONE. No setInterval/cron/shell. Await-safe single-flight drain + reconcile.
 */
import { randomBytes } from "node:crypto";
import { getDbInternal } from "./db.js";
import { newId } from "./security.js";
import { writeAudit } from "./audit.js";
import { recordActivity } from "./activity.js";
import {
  evaluateOpportunityIntakeWake,
  WAKE_TARGET_OPPORTUNITY_INTAKE_EVALUATOR_V1,
} from "./wake-opportunity-evaluator.js";
import {
  validateSlice1DurableWakeRow,
  validateSlice1CompletedReceipt,
  rowOccupiesSlice1Capacity,
  slice1ImmutableIdentityMatches,
  payloadMarkerCreatedAt,
  SLICE1_TARGET_KEY,
} from "./wake-slice1-row-contract.js";

export {
  validateSlice1DurableWakeRow,
  validateSlice1CompletedReceipt,
  payloadMarkerCreatedAt,
  rowOccupiesSlice1Capacity,
};

export const EVENT_OPPORTUNITY_INTAKE_CREATED = "OPPORTUNITY_INTAKE_CREATED";
export const WAKE_TARGET_KEY = WAKE_TARGET_OPPORTUNITY_INTAKE_EVALUATOR_V1;

export const MAX_PENDING = 100;
export const MAX_ACTIVE = 1;
export const MAX_ATTEMPTS = 5;
export const LEASE_DURATION_MS = 120000;
export const MAX_PAYLOAD_BYTES = 8192;
export const MAX_RECONCILE_PER_PASS = 50;
export const MAX_DRAIN_PER_PASS = 100;

export const WAKE_STATES = Object.freeze({
  PENDING: "PENDING",
  CLAIMED: "CLAIMED",
  COMPLETED: "COMPLETED",
  FAILED: "FAILED",
  STALE: "STALE",
});

/** @type {string|null} */
let consumerInstanceId = null;
/** @type {boolean} */
let wakeConsumerArmed = false;
/**
 * Ready means startup recovery (reconcile+orphan) finished.
 * Armed-but-not-ready: projection OK; drain/claim deferred.
 */
let wakeConsumerReady = false;

let drainRunning = false;
let drainRequested = false;
let drainScheduled = false;

let reconcileRunning = false;
let reconcileRequested = false;
let reconcileScheduled = false;

/** Optional schedule hook for tests (default: setImmediate). */
let scheduleFn = (fn) => setImmediate(fn);

export function __setWakeScheduleFnForTests(fn) {
  scheduleFn = typeof fn === "function" ? fn : (f) => setImmediate(f);
}

export function getConsumerInstanceId() {
  return consumerInstanceId;
}

export function isWakeConsumerArmed() {
  return wakeConsumerArmed === true;
}

export function isWakeConsumerReady() {
  return wakeConsumerReady === true;
}

export function mintConsumerInstanceId() {
  return `wci_${Date.now().toString(36)}_${randomBytes(12).toString("hex")}`;
}

export function mintWakeEventId() {
  return `wevt_${Date.now().toString(36)}_${randomBytes(10).toString("hex")}`;
}

export function mintClaimToken() {
  return `wclaim_${randomBytes(16).toString("hex")}`;
}

export function wakeDedupeKey(opportunityId) {
  return `${EVENT_OPPORTUNITY_INTAKE_CREATED}:opportunity:${opportunityId}`;
}

/**
 * Validate Item #8 producer marker. Throws on reject.
 * Does NOT synthesize missing immutable fields (createdAt must be durable).
 */
export function validateWakeMarker(marker, { requireTenantBind = true } = {}) {
  if (!marker || typeof marker !== "object") {
    const e = new Error("WAKE_MARKER_REJECTED:missing");
    e.code = "WAKE_MARKER_REJECTED";
    throw e;
  }
  if (Number(marker.schemaVersion) !== 1) {
    const e = new Error("WAKE_MARKER_REJECTED:schemaVersion");
    e.code = "WAKE_MARKER_REJECTED";
    throw e;
  }
  if (marker.item8WakeEnabled !== true) {
    const e = new Error("WAKE_MARKER_REJECTED:item8WakeEnabled");
    e.code = "WAKE_MARKER_REJECTED";
    throw e;
  }
  if (String(marker.eventType) !== EVENT_OPPORTUNITY_INTAKE_CREATED) {
    const e = new Error("WAKE_MARKER_REJECTED:eventType");
    e.code = "WAKE_MARKER_REJECTED";
    throw e;
  }
  if (String(marker.targetKey) !== WAKE_TARGET_KEY) {
    const e = new Error("WAKE_MARKER_REJECTED:targetKey");
    e.code = "WAKE_MARKER_REJECTED";
    throw e;
  }
  const eventId = String(marker.eventId || "").trim();
  if (!eventId) {
    const e = new Error("WAKE_MARKER_REJECTED:eventId");
    e.code = "WAKE_MARKER_REJECTED";
    throw e;
  }
  const tenantBindKey = String(marker.tenantBindKey ?? "");
  if (requireTenantBind && tenantBindKey === "") {
    const e = new Error("WAKE_MARKER_REJECTED:tenantBindKey");
    e.code = "WAKE_MARKER_REJECTED";
    throw e;
  }
  const createdAt = String(marker.createdAt ?? "").trim();
  if (!createdAt) {
    const e = new Error("WAKE_MARKER_REJECTED:createdAt");
    e.code = "WAKE_MARKER_REJECTED";
    throw e;
  }
  if (Number.isNaN(Date.parse(createdAt))) {
    const e = new Error("WAKE_MARKER_REJECTED:createdAt_invalid");
    e.code = "WAKE_MARKER_REJECTED";
    throw e;
  }
  return {
    schemaVersion: 1,
    item8WakeEnabled: true,
    eventId,
    eventType: EVENT_OPPORTUNITY_INTAKE_CREATED,
    targetKey: WAKE_TARGET_KEY,
    tenantBindKey,
    createdAt,
  };
}

/**
 * Compare durable wake_intents row against immutable marker identity
 * (includes payload marker createdAt).
 */
export function immutableWakeIdentityMatches(
  row,
  { eventId, eventType, resourceId, dedupeKey, tenantBindKey, targetKey, markerCreatedAt },
) {
  return slice1ImmutableIdentityMatches(row, {
    eventId,
    eventType,
    resourceId,
    dedupeKey,
    tenantBindKey,
    targetKey,
    markerCreatedAt,
  });
}

/**
 * GLOBAL infrastructure failure may abort startup.
 * ITEM_LOCAL data errors must be isolated per marker.
 */
export function isGlobalInfrastructureError(err) {
  const code = String(err?.code || "");
  const msg = String(err?.message || err || "");
  if (code === "WAKE_DB_UNAVAILABLE" || code === "WAKE_GLOBAL_INFRA") return true;
  if (/UNIQUE constraint failed/i.test(msg)) return false;
  if (/WAKE_MARKER_REJECTED|WAKE_PROJECT_REJECTED|WAKE_IDENTITY_CONFLICT|WAKE_EVAL_REJECTED/i.test(msg)) {
    return false;
  }
  if (
    /unable to open database|disk I\/O error|database disk image is malformed|SQLITE_CORRUPT|SQLITE_CANTOPEN|SQLITE_FULL|SQLITE_IOERR|no such table:\s*wake_/i.test(
      msg,
    )
  ) {
    return true;
  }
  return false;
}

function auditWake(action, target, detail) {
  try {
    writeAudit({
      actor: "system",
      action,
      target: String(target || ""),
      detail: typeof detail === "string" ? detail : JSON.stringify(detail || {}),
      allowLegacyUnbound: true,
    });
  } catch {
    /* audit best-effort */
  }
}

function activityWake(kind, summary, detail) {
  try {
    recordActivity({ kind, summary, detail });
  } catch {
    /* activity best-effort */
  }
}

/**
 * MAX_PENDING counts Slice-1 nonterminal rows only (target_key = Slice-1).
 * Unknown-target / non-Slice-1 rows do NOT starve Slice-1 capacity.
 * Capacity frees on COMPLETED / FAILED / STALE.
 */
function countCapacityOccupied(db) {
  const rows = db
    .prepare(
      `SELECT * FROM wake_intents WHERE state IN ('PENDING','CLAIMED')`,
    )
    .all();
  let n = 0;
  for (const row of rows) {
    if (rowOccupiesSlice1Capacity(row)) n += 1;
  }
  return n;
}

function countPending(db) {
  return countCapacityOccupied(db);
}

/**
 * Project validated marker into wake_intents.
 * @returns {{ status: string, intentId?: string, coalesceCount?: number, reason?: string }}
 */
export function projectWakeIntentFromMarker({
  opportunityId,
  marker,
  extraPayload = {},
}) {
  const oid = String(opportunityId || "").trim();
  if (!oid) {
    const e = new Error("WAKE_PROJECT_REJECTED:opportunityId");
    e.code = "WAKE_PROJECT_REJECTED";
    throw e;
  }
  const validated = validateWakeMarker(marker);

  const payloadObj = {
    opportunityId: oid,
    eventId: validated.eventId,
    stage: extraPayload.stage || "scan",
    researchStatus: extraPayload.researchStatus || "IDEA_ONLY",
    createdAt: validated.createdAt,
  };
  const payload = JSON.stringify(payloadObj);
  if (Buffer.byteLength(payload, "utf8") > MAX_PAYLOAD_BYTES) {
    const e = new Error("WAKE_PROJECT_REJECTED:payload_oversized");
    e.code = "WAKE_PROJECT_REJECTED";
    throw e;
  }

  const dedupe = wakeDedupeKey(oid);
  const db = getDbInternal();
  const now = new Date().toISOString();

  db.exec("BEGIN IMMEDIATE");
  try {
    const existingByDedupe = db
      .prepare(`SELECT * FROM wake_intents WHERE dedupe_key = ?`)
      .get(dedupe);
    if (existingByDedupe) {
      const identityOk = immutableWakeIdentityMatches(existingByDedupe, {
        eventId: validated.eventId,
        eventType: validated.eventType,
        resourceId: oid,
        dedupeKey: dedupe,
        tenantBindKey: validated.tenantBindKey,
        targetKey: validated.targetKey,
        markerCreatedAt: validated.createdAt,
      });
      if (!identityOk) {
        db.exec("COMMIT");
        auditWake("WAKE_IDENTITY_CONFLICT", existingByDedupe.id, {
          opportunityId: oid,
          axis: "dedupe_key",
          existingEventId: existingByDedupe.event_id,
          incomingEventId: validated.eventId,
          existingTenant: existingByDedupe.tenant_bind_key,
          incomingTenant: validated.tenantBindKey,
          existingTarget: existingByDedupe.target_key,
          incomingTarget: validated.targetKey,
        });
        return {
          status: "IDENTITY_CONFLICT",
          intentId: existingByDedupe.id,
          reason: "immutable_wake_identity_mismatch",
        };
      }
      db.prepare(
        `UPDATE wake_intents SET coalesce_count = coalesce_count + 1 WHERE id = ?`,
      ).run(existingByDedupe.id);
      const updated = db
        .prepare(`SELECT coalesce_count FROM wake_intents WHERE id = ?`)
        .get(existingByDedupe.id);
      db.exec("COMMIT");
      auditWake("WAKE_COALESCED", existingByDedupe.id, {
        opportunityId: oid,
        eventId: validated.eventId,
        coalesceCount: updated?.coalesce_count,
      });
      return {
        status: "COALESCED",
        intentId: existingByDedupe.id,
        coalesceCount: Number(updated?.coalesce_count || 0),
      };
    }

    // Second identity axis: event_id must not collide with a different resource.
    const existingByEvent = db
      .prepare(`SELECT * FROM wake_intents WHERE event_id = ?`)
      .get(validated.eventId);
    if (existingByEvent) {
      db.exec("COMMIT");
      auditWake("WAKE_IDENTITY_CONFLICT", existingByEvent.id, {
        opportunityId: oid,
        axis: "event_id",
        existingResourceId: existingByEvent.resource_id,
        incomingResourceId: oid,
        existingDedupe: existingByEvent.dedupe_key,
        incomingDedupe: dedupe,
        eventId: validated.eventId,
      });
      return {
        status: "IDENTITY_CONFLICT",
        intentId: existingByEvent.id,
        reason: "event_id_conflict_across_resource",
      };
    }

    const pendingLike = countPending(db);
    if (pendingLike >= MAX_PENDING) {
      db.exec("COMMIT");
      auditWake("WAKE_QUEUE_SATURATED", oid, {
        eventId: validated.eventId,
        pendingLike,
        maxPending: MAX_PENDING,
      });
      auditWake("WAKE_DELIVERY_DEGRADED", oid, {
        reason: "QUEUE_SATURATED",
        eventId: validated.eventId,
      });
      return { status: "QUEUE_SATURATED", reason: "MAX_PENDING" };
    }

    const id = newId("wintent");
    try {
      db.prepare(
        `INSERT INTO wake_intents (
          id, event_id, event_type, resource_type, resource_id, dedupe_key,
          payload, tenant_bind_key, target_key, state, attempt_count,
          claim_token, claim_owner_instance_id, claim_expires_at, coalesce_count,
          created_at, claimed_at, completed_at, last_error, result_ref
        ) VALUES (?, ?, ?, 'opportunity', ?, ?, ?, ?, ?, 'PENDING', 0,
          NULL, NULL, NULL, 0, ?, NULL, NULL, NULL, NULL)`,
      ).run(
        id,
        validated.eventId,
        validated.eventType,
        oid,
        dedupe,
        payload,
        validated.tenantBindKey,
        validated.targetKey,
        now,
      );
    } catch (insertErr) {
      // Defense-in-depth: UNIQUE indexes must not become uncontrolled poison.
      if (/UNIQUE constraint failed/i.test(String(insertErr?.message || insertErr))) {
        db.exec("ROLLBACK");
        auditWake("WAKE_IDENTITY_CONFLICT", oid, {
          opportunityId: oid,
          eventId: validated.eventId,
          reason: "unique_constraint_defense",
        });
        return {
          status: "IDENTITY_CONFLICT",
          reason: "unique_constraint_defense",
        };
      }
      throw insertErr;
    }
    db.exec("COMMIT");
    auditWake("WAKE_PROJECTED", id, {
      opportunityId: oid,
      eventId: validated.eventId,
      tenantBindKey: validated.tenantBindKey,
      targetKey: validated.targetKey,
    });
    activityWake("wake_projected", `Wake intent projected ${id}`, {
      opportunityId: oid,
      eventId: validated.eventId,
    });
    return { status: "PROJECTED", intentId: id };
  } catch (e) {
    try {
      db.exec("ROLLBACK");
    } catch {
      /* ignore */
    }
    throw e;
  }
}

/**
 * After successful intake create: project marker from result + request drain.
 */
export function projectIntakeWakeAndRequestDrain(result) {
  if (!result || !result.created || !result.wakeEvent) {
    return { status: "SKIPPED" };
  }
  const projected = projectWakeIntentFromMarker({
    opportunityId: result.opportunityId,
    marker: result.wakeEvent,
    extraPayload: {
      stage: result.stage,
      researchStatus: result.researchStatus,
    },
  });
  if (projected.status === "PROJECTED" || projected.status === "COALESCED") {
    requestWakeDrain();
  }
  return projected;
}

function nowIso() {
  return new Date().toISOString();
}

/** True when claim_expires_at is a parseable absolute timestamp. */
export function isValidLeaseExpiry(expiresAt) {
  if (expiresAt == null) return false;
  const s = String(expiresAt).trim();
  if (!s) return false;
  return !Number.isNaN(Date.parse(s));
}

/**
 * Lease expiry boundary (frozen):
 *   leaseExpiry <= now  → expired
 *   leaseExpiry >  now  → live
 *
 * For mutating transactions, `now` MUST be WRITE_LOCK_ACQUIRED_AT —
 * captured only after BEGIN IMMEDIATE successfully returns.
 */
export function isLeaseExpired(row, now = Date.now()) {
  if (!isValidLeaseExpiry(row?.claim_expires_at)) return true;
  return Date.parse(String(row.claim_expires_at)) <= now;
}

function hasClaimOwnershipFields(row) {
  const token = row?.claim_token != null ? String(row.claim_token).trim() : "";
  const owner =
    row?.claim_owner_instance_id != null
      ? String(row.claim_owner_instance_id).trim()
      : "";
  return token !== "" && owner !== "";
}

/**
 * A CLAIMED row occupies MAX_ACTIVE only with valid token, owner, and
 * strictly live lease (expiry > now).
 * When used inside a write transaction, pass post-lock authorizationNow.
 */
export function isActiveNonExpiredClaim(row, now = Date.now()) {
  if (!row || String(row.state) !== WAKE_STATES.CLAIMED) return false;
  if (!hasClaimOwnershipFields(row)) return false;
  if (!isValidLeaseExpiry(row.claim_expires_at)) return false;
  return Date.parse(String(row.claim_expires_at)) > now;
}

/**
 * LIVE_CLAIM_OWNERSHIP — one canonical predicate for every worker-owned mutation
 * (publish, fail, integrity terminalization, evaluator-error fail).
 *
 * Requires ALL of:
 *   state == CLAIMED
 *   claim_token matches
 *   claim_owner_instance_id matches current consumer
 *   claim_expires_at parseable and strictly live (expiry > now)
 *
 * `now` MUST be WRITE_LOCK_ACQUIRED_AT when called inside a mutating transaction.
 *
 * NOT used by startup orphan recovery — that is a different authority boundary
 * (exclusive canonical listen ownership reclaiming a prior process instance).
 */
export function hasLiveClaimOwnership(
  row,
  { claimToken, ownerInstanceId = consumerInstanceId, now = Date.now() } = {},
) {
  if (!row) return false;
  if (String(row.state) !== WAKE_STATES.CLAIMED) return false;
  if (String(row.claim_token) !== String(claimToken)) return false;
  if (String(row.claim_owner_instance_id) !== String(ownerInstanceId)) {
    return false;
  }
  if (!isValidLeaseExpiry(row.claim_expires_at)) return false;
  return Date.parse(String(row.claim_expires_at)) > now;
}

/**
 * Acquire SQLite write lock, THEN capture lease authorization time.
 *
 * WRITE_LOCK_ACQUIRED_AT / authorizationNow is the only valid clock for
 * lease decisions and new lease minting inside the returned transaction.
 *
 * busy_timeout allows BEGIN IMMEDIATE to wait under contention so we do not
 * authorize with a stale pre-lock timestamp after the lock is finally granted.
 */
export function beginImmediateForLeaseAuth(db, { busyTimeoutMs = 5000 } = {}) {
  db.exec(`PRAGMA busy_timeout = ${Number(busyTimeoutMs) | 0}`);
  db.exec("BEGIN IMMEDIATE");
  const authorizationNow = Date.now();
  return {
    authorizationNow,
    authorizationNowIso: new Date(authorizationNow).toISOString(),
    claimExpiresAtIso: new Date(
      authorizationNow + LEASE_DURATION_MS,
    ).toISOString(),
  };
}

/**
 * Current-consumer claim maintenance: CLAIMED + expired/invalid lease +
 * attempt_count >= MAX_ATTEMPTS → FAILED (frees capacity; no restart required).
 * Must NOT be performed by the expired worker (they get CLAIM_LOST).
 */
function terminalizeExpiredAttemptCeilingRows(db, nowMs, nowIsoStr) {
  const claimed = db
    .prepare(
      `SELECT * FROM wake_intents WHERE state = 'CLAIMED' AND target_key = ?`,
    )
    .all(WAKE_TARGET_KEY);
  let n = 0;
  for (const row of claimed) {
    if (Number(row.attempt_count) < MAX_ATTEMPTS) continue;
    if (isActiveNonExpiredClaim(row, nowMs)) continue;
    db.prepare(
      `UPDATE wake_intents SET
         state = 'FAILED',
         completed_at = ?,
         last_error = ?,
         claim_token = NULL,
         claim_owner_instance_id = NULL,
         claim_expires_at = NULL
       WHERE id = ? AND state = 'CLAIMED'`,
    ).run(nowIsoStr, "expired_lease_attempt_ceiling", row.id);
    n += 1;
    auditWake("WAKE_FAILED", row.id, {
      reason: "expired_lease_attempt_ceiling",
      attemptCount: row.attempt_count,
      terminal: true,
      by: "current_consumer_claim_maintenance",
    });
  }
  return n;
}

/**
 * Claim next eligible wake intent. Returns row or null / ACTIVE_SLOT_HELD.
 * Lease clock = WRITE_LOCK_ACQUIRED_AT (post BEGIN IMMEDIATE).
 */
export function claimNextWakeIntent({ touchedIds = new Set() } = {}) {
  if (!consumerInstanceId) {
    const e = new Error("WAKE_CLAIM_REJECTED:consumer_instance_unarmed");
    e.code = "WAKE_CLAIM_REJECTED";
    throw e;
  }
  if (!wakeConsumerReady) {
    return { status: "NOT_READY" };
  }
  const db = getDbInternal();
  const token = mintClaimToken();

  let auth;
  try {
    auth = beginImmediateForLeaseAuth(db);
  } catch (e) {
    throw e;
  }
  const now = auth.authorizationNow;
  const nowIsoStr = auth.authorizationNowIso;
  const expires = auth.claimExpiresAtIso;

  try {
    // Current-consumer maintenance: free expired final-attempt CLAIMED rows
    // before capacity / active-slot / candidate selection.
    const expiredCeiling = terminalizeExpiredAttemptCeilingRows(
      db,
      now,
      nowIsoStr,
    );

    const claimedRows = db
      .prepare(
        `SELECT * FROM wake_intents
         WHERE state = 'CLAIMED' AND target_key = ?`,
      )
      .all(WAKE_TARGET_KEY);
    let activeCount = 0;
    for (const row of claimedRows) {
      if (isActiveNonExpiredClaim(row, now)) activeCount += 1;
    }
    if (activeCount >= MAX_ACTIVE) {
      db.exec("COMMIT");
      return {
        status: "ACTIVE_SLOT_HELD",
        expiredCeilingTerminalized: expiredCeiling,
        authorizationNow: now,
      };
    }

    const candidates = db
      .prepare(
        `SELECT * FROM wake_intents
         WHERE target_key = ?
           AND attempt_count >= 0
           AND attempt_count < ?
           AND state IN ('PENDING', 'CLAIMED')
         ORDER BY created_at ASC, id ASC
         LIMIT 64`,
      )
      .all(WAKE_TARGET_KEY, MAX_ATTEMPTS);

    let chosen = null;
    let structurallySkipped = 0;
    for (const row of candidates) {
      if (touchedIds.has(row.id)) continue;
      if (row.state === "CLAIMED" && isActiveNonExpiredClaim(row, now)) continue;

      // Full Slice-1 structural gate BEFORE minting claim_token / attempt++.
      // Claim metadata is ignored here: reclaimable CLAIMED rows may have
      // expired/malformed leases that this claim UPDATE will overwrite.
      const structural = validateSlice1DurableWakeRow(row, {
        mode: "executable",
        ignoreClaimMetadata: true,
      });
      if (!structural.ok) {
        const reason = `structural_claim_rejected:${structural.reasons.join(",")}`;
        db.prepare(
          `UPDATE wake_intents SET
             state = 'STALE',
             completed_at = ?,
             last_error = ?,
             claim_token = NULL,
             claim_owner_instance_id = NULL,
             claim_expires_at = NULL
           WHERE id = ?
             AND state IN ('PENDING', 'CLAIMED')`,
        ).run(nowIsoStr, reason.slice(0, 500), row.id);
        structurallySkipped += 1;
        auditWake("WAKE_STALE", row.id, {
          reason: "structural_claim_rejected",
          reasons: structural.reasons,
          disposition: "STALE",
          attemptConsumed: false,
        });
        continue;
      }

      chosen = row;
      break;
    }
    if (!chosen) {
      db.exec("COMMIT");
      return {
        status: structurallySkipped > 0 ? "STRUCTURAL_SKIP" : "EMPTY",
        structurallySkipped,
      };
    }

    const upd = db
      .prepare(
        `UPDATE wake_intents SET
           state = 'CLAIMED',
           claim_token = ?,
           claim_owner_instance_id = ?,
           claim_expires_at = ?,
           claimed_at = ?,
           attempt_count = attempt_count + 1,
           last_error = NULL
         WHERE id = ?
           AND state IN ('PENDING', 'CLAIMED')
           AND attempt_count < ?`,
      )
      .run(
        token,
        consumerInstanceId,
        expires,
        nowIsoStr,
        chosen.id,
        MAX_ATTEMPTS,
      );

    if (upd.changes !== 1) {
      db.exec("COMMIT");
      return { status: "RACE_MISS" };
    }

    // Re-check we did not create a second active slot under race.
    const after = db
      .prepare(`SELECT * FROM wake_intents WHERE state = 'CLAIMED' AND target_key = ?`)
      .all(WAKE_TARGET_KEY);
    let activeAfter = 0;
    for (const row of after) {
      if (isActiveNonExpiredClaim(row, now)) activeAfter += 1;
    }
    if (activeAfter > MAX_ACTIVE) {
      // Roll back this claim to PENDING without consuming? attempt already++.
      // Fail closed: revert this row to PENDING keeping attempt (real claim attempt).
      db.prepare(
        `UPDATE wake_intents SET
           state = 'PENDING',
           claim_token = NULL,
           claim_owner_instance_id = NULL,
           claim_expires_at = NULL
         WHERE id = ?`,
      ).run(chosen.id);
      db.exec("COMMIT");
      return { status: "ACTIVE_SLOT_HELD" };
    }

    const row = db.prepare(`SELECT * FROM wake_intents WHERE id = ?`).get(chosen.id);
    db.exec("COMMIT");
    auditWake("WAKE_CLAIMED", row.id, {
      eventId: row.event_id,
      attemptCount: row.attempt_count,
      claimOwner: consumerInstanceId,
      authorizationNow: now,
    });
    return { status: "CLAIMED", row, structurallySkipped, authorizationNow: now };
  } catch (e) {
    try {
      db.exec("ROLLBACK");
    } catch {
      /* ignore */
    }
    throw e;
  }
}

/**
 * Claim-fenced result publication + COMPLETE in one transaction.
 * Binds result envelope + receipt to the exact wake identity.
 * Lease clock = WRITE_LOCK_ACQUIRED_AT (post BEGIN IMMEDIATE).
 */
export function publishWakeResultAndComplete({
  intentId,
  claimToken,
  result,
}) {
  const db = getDbInternal();
  const resultJson = JSON.stringify(result);

  const auth = beginImmediateForLeaseAuth(db);
  const nowMs = auth.authorizationNow;
  const now = auth.authorizationNowIso;
  try {
    const row = db
      .prepare(`SELECT * FROM wake_intents WHERE id = ?`)
      .get(intentId);
    if (
      !hasLiveClaimOwnership(row, {
        claimToken,
        ownerInstanceId: consumerInstanceId,
        now: nowMs,
      })
    ) {
      db.exec("ROLLBACK");
      auditWake("WAKE_CLAIM_LOST", intentId, {
        phase: "publish_live_claim",
        authorizationNow: nowMs,
      });
      return { status: "CLAIM_LOST" };
    }
    if (String(result.eventId ?? "") !== String(row.event_id)) {
      db.exec("ROLLBACK");
      auditWake("WAKE_RESULT_PUBLISH_REJECTED", intentId, {
        reason: "event_id_mismatch",
      });
      return { status: "EVENT_MISMATCH" };
    }
    if (String(result.opportunityId ?? "") !== String(row.resource_id)) {
      db.exec("ROLLBACK");
      auditWake("WAKE_RESULT_PUBLISH_REJECTED", intentId, {
        reason: "resource_id_mismatch",
      });
      return { status: "RESOURCE_MISMATCH" };
    }
    if (String(result.tenantBindKey ?? "") !== String(row.tenant_bind_key)) {
      db.exec("ROLLBACK");
      auditWake("WAKE_RESULT_PUBLISH_REJECTED", intentId, {
        reason: "tenant_mismatch",
      });
      return { status: "TENANT_MISMATCH" };
    }
    if (String(result.targetKey ?? "") !== String(row.target_key)) {
      db.exec("ROLLBACK");
      auditWake("WAKE_RESULT_PUBLISH_REJECTED", intentId, {
        reason: "target_mismatch",
      });
      return { status: "TARGET_MISMATCH" };
    }
    if (result.authorityGranted !== false) {
      db.exec("ROLLBACK");
      auditWake("WAKE_RESULT_PUBLISH_REJECTED", intentId, {
        reason: "authority_must_be_false",
      });
      return { status: "AUTHORITY_REJECTED" };
    }

    let receipt = db
      .prepare(`SELECT * FROM wake_evaluation_results WHERE event_id = ?`)
      .get(row.event_id);

    if (!receipt) {
      db.prepare(
        `INSERT INTO wake_evaluation_results (
          event_id, wake_intent_id, result_json, completed_at, tenant_bind_key, target_key
        ) VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(
        row.event_id,
        row.id,
        resultJson,
        now,
        row.tenant_bind_key,
        row.target_key,
      );
      receipt = db
        .prepare(`SELECT * FROM wake_evaluation_results WHERE event_id = ?`)
        .get(row.event_id);
    } else {
      if (
        String(receipt.event_id) !== String(row.event_id) ||
        String(receipt.wake_intent_id) !== String(row.id) ||
        String(receipt.tenant_bind_key) !== String(row.tenant_bind_key) ||
        String(receipt.target_key) !== String(row.target_key)
      ) {
        db.exec("ROLLBACK");
        auditWake("WAKE_RESULT_PUBLISH_REJECTED", intentId, {
          reason: "receipt_intent_mismatch",
        });
        return { status: "RECEIPT_MISMATCH" };
      }
      try {
        const parsed = JSON.parse(receipt.result_json || "{}");
        if (
          String(parsed.eventId ?? "") !== String(row.event_id) ||
          String(parsed.opportunityId ?? "") !== String(row.resource_id) ||
          String(parsed.tenantBindKey ?? "") !== String(row.tenant_bind_key) ||
          String(parsed.targetKey ?? "") !== String(row.target_key) ||
          parsed.authorityGranted !== false
        ) {
          db.exec("ROLLBACK");
          auditWake("WAKE_RESULT_PUBLISH_REJECTED", intentId, {
            reason: "receipt_envelope_mismatch",
          });
          return { status: "RECEIPT_MISMATCH" };
        }
      } catch {
        db.exec("ROLLBACK");
        auditWake("WAKE_RESULT_PUBLISH_REJECTED", intentId, {
          reason: "receipt_json_invalid",
        });
        return { status: "RECEIPT_MISMATCH" };
      }
    }

    const upd = db
      .prepare(
        `UPDATE wake_intents SET
           state = 'COMPLETED',
           result_ref = ?,
           completed_at = ?,
           last_error = NULL,
           claim_token = NULL,
           claim_owner_instance_id = NULL,
           claim_expires_at = NULL
         WHERE id = ?
           AND state = 'CLAIMED'
           AND claim_token = ?
           AND claim_owner_instance_id = ?`,
      )
      .run(row.event_id, now, intentId, claimToken, consumerInstanceId);

    if (upd.changes !== 1) {
      db.exec("ROLLBACK");
      auditWake("WAKE_CLAIM_LOST", intentId, { phase: "complete_update" });
      return { status: "CLAIM_LOST" };
    }

    db.exec("COMMIT");
    auditWake("WAKE_COMPLETED", intentId, {
      eventId: row.event_id,
      resultRef: row.event_id,
      authorityGranted: false,
    });
    activityWake("wake_completed", `Wake completed ${intentId}`, {
      eventId: row.event_id,
      opportunityId: row.resource_id,
    });
    return { status: "COMPLETED", resultRef: row.event_id, receipt };
  } catch (e) {
    try {
      db.exec("ROLLBACK");
    } catch {
      /* ignore */
    }
    throw e;
  }
}

/**
 * Soft fail: release to PENDING or FAILED at ceiling.
 * LIVE_CLAIM_OWNERSHIP required — expired lease → CLAIM_LOST, no mutation.
 * Lease clock = WRITE_LOCK_ACQUIRED_AT (post BEGIN IMMEDIATE).
 */
export function failWakeClaim({ intentId, claimToken, error }) {
  const db = getDbInternal();
  const msg = String(error?.message || error || "wake_eval_failed").slice(0, 500);

  const auth = beginImmediateForLeaseAuth(db);
  const nowMs = auth.authorizationNow;
  const now = auth.authorizationNowIso;
  try {
    const row = db
      .prepare(`SELECT * FROM wake_intents WHERE id = ?`)
      .get(intentId);
    if (
      !hasLiveClaimOwnership(row, {
        claimToken,
        ownerInstanceId: consumerInstanceId,
        now: nowMs,
      })
    ) {
      db.exec("ROLLBACK");
      auditWake("WAKE_CLAIM_LOST", intentId, {
        phase: "fail_live_claim",
        error: msg.slice(0, 200),
        authorizationNow: nowMs,
      });
      return { status: "CLAIM_LOST" };
    }

    if (Number(row.attempt_count) >= MAX_ATTEMPTS) {
      db.prepare(
        `UPDATE wake_intents SET
           state = 'FAILED',
           completed_at = ?,
           last_error = ?,
           claim_token = NULL,
           claim_owner_instance_id = NULL,
           claim_expires_at = NULL
         WHERE id = ?
           AND state = 'CLAIMED'
           AND claim_token = ?`,
      ).run(now, msg, intentId, claimToken);
      db.exec("COMMIT");
      auditWake("WAKE_FAILED", intentId, {
        attemptCount: row.attempt_count,
        error: msg,
        terminal: true,
      });
      return { status: "FAILED" };
    }

    db.prepare(
      `UPDATE wake_intents SET
         state = 'PENDING',
         last_error = ?,
         claim_token = NULL,
         claim_owner_instance_id = NULL,
         claim_expires_at = NULL
       WHERE id = ?
         AND state = 'CLAIMED'
         AND claim_token = ?`,
    ).run(msg, intentId, claimToken);
    db.exec("COMMIT");
    auditWake("WAKE_FAILED", intentId, {
      attemptCount: row.attempt_count,
      error: msg,
      terminal: false,
      requeued: true,
    });
    return { status: "REQUEUED" };
  } catch (e) {
    try {
      db.exec("ROLLBACK");
    } catch {
      /* ignore */
    }
    throw e;
  }
}

function onWakeTerminal() {
  requestWakeReconcile();
  requestWakeDrain();
}

/**
 * Process one claimed row: evaluate + publish.
 * Await-safe: if evaluator later returns a thenable, single-flight still holds
 * because startDrainPass awaits this path before clearing drainRunning.
 *
 * Publication integrity rejection while THIS claim still owns the row must NOT
 * leave the row stranded CLAIMED — route through failWakeClaim lifecycle.
 * CLAIM_LOST (stale worker) must NOT mutate the new owner's row.
 */
export async function processClaimedWake(row) {
  auditWake("WAKE_STARTED", row.id, { eventId: row.event_id });
  let result;
  try {
    result = await Promise.resolve(
      evaluateOpportunityIntakeWake({
        opportunityId: row.resource_id,
        eventId: row.event_id,
        tenantBindKey: row.tenant_bind_key,
        targetKey: row.target_key,
        eventType: row.event_type,
        markerCreatedAt: payloadMarkerCreatedAt(row),
      }),
    );
  } catch (e) {
    const fail = failWakeClaim({
      intentId: row.id,
      claimToken: row.claim_token,
      error: e,
    });
    onWakeTerminal();
    return fail;
  }

  const publishPayload = {
    ...result,
    tenantBindKey: row.tenant_bind_key,
    targetKey: row.target_key,
  };

  const pub = publishWakeResultAndComplete({
    intentId: row.id,
    claimToken: row.claim_token,
    result: publishPayload,
  });

  if (pub.status === "COMPLETED") {
    onWakeTerminal();
    return pub;
  }

  // Stale worker / lost ownership — must not mutate the current owner's row.
  if (pub.status === "CLAIM_LOST") {
    onWakeTerminal();
    return pub;
  }

  // Current claim still owns row; integrity rejection must terminalize/requeue.
  const fail = failWakeClaim({
    intentId: row.id,
    claimToken: row.claim_token,
    error: `publish_integrity:${pub.status}`,
  });
  auditWake("WAKE_PUBLISH_INTEGRITY_TERMINALIZED", row.id, {
    publishStatus: pub.status,
    failStatus: fail.status,
    attemptCount: row.attempt_count,
  });
  onWakeTerminal();
  return {
    status: fail.status,
    publishStatus: pub.status,
    claimIntegrityTerminalized: true,
  };
}

/**
 * Count rows that are claimable right now (PENDING or expired CLAIMED),
 * ignoring ACTIVE_SLOT_HELD occupancy. For diagnostics/tests — not a spin trigger.
 */
export function countEligibleWakeWork() {
  const db = getDbInternal();
  const nowIsoStr = nowIso();
  const row = db
    .prepare(
      `SELECT COUNT(*) AS n FROM wake_intents
       WHERE target_key = ?
         AND attempt_count < ?
         AND (
           state = 'PENDING'
           OR (state = 'CLAIMED' AND (claim_expires_at IS NULL OR claim_expires_at < ?))
         )`,
    )
    .get(WAKE_TARGET_KEY, MAX_ATTEMPTS, nowIsoStr);
  return Number(row?.n || 0);
}

/**
 * True when a non-expired CLAIMED row with valid lease metadata holds MAX_ACTIVE=1.
 */
export function isActiveWakeSlotHeld() {
  const db = getDbInternal();
  const now = Date.now();
  const claimed = db
    .prepare(
      `SELECT * FROM wake_intents WHERE state = 'CLAIMED' AND target_key = ?`,
    )
    .all(WAKE_TARGET_KEY);
  let n = 0;
  for (const row of claimed) {
    if (isActiveNonExpiredClaim(row, now)) n += 1;
  }
  return n >= MAX_ACTIVE;
}

/**
 * Bounded drain pass — OPTION_A.
 * Await-safe single-flight: marks drainRunning so terminal requestWakeDrain
 * cannot schedule a concurrent pass while this function is in-flight
 * (including across await yields).
 */
export async function drainWakeIntentsOnce() {
  const outer = !drainRunning;
  if (outer) {
    drainRunning = true;
  }
  const touched = new Set();
  let processed = 0;
  let activeSlotHeld = false;
  try {
    for (let i = 0; i < MAX_DRAIN_PER_PASS; i++) {
      const claim = claimNextWakeIntent({ touchedIds: touched });
      if (claim.status === "ACTIVE_SLOT_HELD") {
        activeSlotHeld = true;
        break;
      }
      if (claim.status === "STRUCTURAL_SKIP") {
        // Claim path already fail-closed corrupt candidates; continue for healthy work.
        continue;
      }
      if (claim.status === "EMPTY") {
        break;
      }
      if (claim.status === "RACE_MISS") {
        continue;
      }
      if (claim.status === "NOT_READY") {
        break;
      }
      if (claim.status !== "CLAIMED" || !claim.row) {
        break;
      }
      touched.add(claim.row.id);
      await processClaimedWake(claim.row);
      processed += 1;
    }
    return { processed, touched: touched.size, activeSlotHeld };
  } finally {
    if (outer) {
      drainRunning = false;
      if (drainRequested) {
        drainRequested = false;
        requestWakeDrain();
      }
    }
  }
}

export function requestWakeDrain() {
  if (!consumerInstanceId || !wakeConsumerArmed) {
    return { status: "NOT_ARMED" };
  }
  if (!wakeConsumerReady) {
    // Projection may occur during startup; remember to drain after ready.
    drainRequested = true;
    return { status: "DEFERRED_UNTIL_READY" };
  }
  if (drainRunning) {
    drainRequested = true;
    return { status: "REQUESTED_WHILE_RUNNING" };
  }
  if (drainScheduled) {
    return { status: "ALREADY_SCHEDULED" };
  }
  drainScheduled = true;
  scheduleFn(() => {
    return startDrainPass();
  });
  return { status: "SCHEDULED" };
}

/**
 * Single-flight drain pass.
 * Successor ONLY when drainRequested was set by a genuine request/terminal.
 * ACTIVE_SLOT_HELD + PENDING must NOT self-reschedule (no busy setImmediate spin).
 * Slice-1 hung same-process claim stays dormant until a future genuine drain event.
 */
async function startDrainPass() {
  drainScheduled = false;
  if (drainRunning) {
    drainRequested = true;
    return;
  }
  if (!consumerInstanceId || !wakeConsumerReady) {
    if (consumerInstanceId && wakeConsumerArmed && !wakeConsumerReady) {
      drainRequested = true;
    }
    return;
  }
  drainRunning = true;
  try {
    await drainWakeIntentsOnce();
  } finally {
    drainRunning = false;
    if (drainRequested) {
      drainRequested = false;
      requestWakeDrain();
    }
    // Intentionally NO: else if (countEligibleWakeWork() > 0) requestWakeDrain()
    // That path busy-spins when ACTIVE_SLOT_HELD while PENDING exists.
  }
}

/**
 * Load opportunity projects from JSON store (lazy import to limit cycles).
 */
async function loadOpportunityProjects() {
  const mod = await import("./opportunity-engine.js");
  if (typeof mod.__loadOpportunityStoreForWakeReconcile === "function") {
    return mod.__loadOpportunityStoreForWakeReconcile();
  }
  return { projects: [] };
}

/**
 * Reconcile Item #8 markers → missing wake_intents.
 * Exact backlog accounting + per-marker poison isolation.
 * Existing correct identity: observe only (no coalesce_count++).
 * Existing conflicting identity: IDENTITY_CONFLICT, continue.
 */
export async function reconcileItem8WakeMarkersOnce() {
  const store = await loadOpportunityProjects();
  const projects = store.projects || [];
  let projected = 0;
  let scanned = 0;
  let remainingEligible = 0;
  let identityConflicts = 0;
  let rejected = 0;

  const candidates = [];
  for (const p of projects) {
    const marker = p?.intake?.wakeEvent;
    if (!marker || marker.item8WakeEnabled !== true) continue;
    candidates.push(p);
  }

  for (const p of candidates) {
    scanned += 1;
    try {
      let validated;
      try {
        validated = validateWakeMarker(p.intake.wakeEvent);
      } catch (ve) {
        rejected += 1;
        auditWake("WAKE_MARKER_REJECTED", p.id, {
          phase: "reconcile",
          error: String(ve?.message || ve),
        });
        continue;
      }

      const dedupe = wakeDedupeKey(p.id);
      const db = getDbInternal();
      const existing = db
        .prepare(`SELECT * FROM wake_intents WHERE dedupe_key = ?`)
        .get(dedupe);

      if (existing) {
        const identityOk = immutableWakeIdentityMatches(existing, {
          eventId: validated.eventId,
          eventType: validated.eventType,
          resourceId: p.id,
          dedupeKey: dedupe,
          tenantBindKey: validated.tenantBindKey,
          targetKey: validated.targetKey,
          markerCreatedAt: validated.createdAt,
        });
        if (!identityOk) {
          identityConflicts += 1;
          auditWake("WAKE_IDENTITY_CONFLICT", existing.id, {
            phase: "reconcile",
            opportunityId: p.id,
            existingEventId: existing.event_id,
            incomingEventId: validated.eventId,
            existingTenant: existing.tenant_bind_key,
            incomingTenant: validated.tenantBindKey,
          });
          continue;
        }
        // Exact matching durable identity: do NOT increment coalesce_count.
        continue;
      }

      if (projected >= MAX_RECONCILE_PER_PASS) {
        remainingEligible += 1;
        continue;
      }

      const pendingLike = countPending(db);
      if (pendingLike >= MAX_PENDING) {
        remainingEligible += 1;
        auditWake("WAKE_QUEUE_SATURATED", p.id, { phase: "reconcile" });
        continue;
      }

      const result = projectWakeIntentFromMarker({
        opportunityId: p.id,
        marker: p.intake.wakeEvent,
        extraPayload: {
          stage: p.stage,
          researchStatus: p.researchStatus,
        },
      });
      if (result.status === "PROJECTED") {
        projected += 1;
      } else if (result.status === "IDENTITY_CONFLICT") {
        identityConflicts += 1;
        remainingEligible += 1;
      } else if (result.status === "QUEUE_SATURATED") {
        remainingEligible += 1;
      }
    } catch (e) {
      if (isGlobalInfrastructureError(e)) {
        throw e;
      }
      rejected += 1;
      auditWake("WAKE_RECONCILE_ITEM_ERROR", p.id, {
        phase: "reconcile",
        error: String(e?.message || e),
        classification: "ITEM_LOCAL_DATA_ERROR",
      });
      // Continue with healthy markers.
    }
  }

  auditWake("WAKE_RECONCILE_PASS", "wake", {
    scanned,
    projected,
    remainingEligible,
    identityConflicts,
    rejected,
  });
  if (remainingEligible > 0) {
    auditWake("WAKE_RECONCILE_BACKLOG", "wake", { remainingEligible });
  }

  if (projected > 0) {
    requestWakeDrain();
  }
  return {
    scanned,
    projected,
    remainingEligible,
    identityConflicts,
    rejected,
  };
}

export function requestWakeReconcile() {
  if (!consumerInstanceId) return { status: "NOT_ARMED" };
  if (reconcileRunning) {
    reconcileRequested = true;
    return { status: "REQUESTED_WHILE_RUNNING" };
  }
  if (reconcileScheduled) {
    return { status: "ALREADY_SCHEDULED" };
  }
  reconcileScheduled = true;
  scheduleFn(() => {
    return startReconcilePass();
  });
  return { status: "SCHEDULED" };
}

async function startReconcilePass() {
  reconcileScheduled = false;
  if (reconcileRunning) {
    reconcileRequested = true;
    return;
  }
  if (!consumerInstanceId) return;
  reconcileRunning = true;
  try {
    await reconcileItem8WakeMarkersOnce();
  } finally {
    reconcileRunning = false;
    if (reconcileRequested) {
      reconcileRequested = false;
      requestWakeReconcile();
    }
  }
}

/**
 * Orphan recovery after exclusive listen ownership + arm.
 *
 * Coherent execution-attempt lifecycle:
 * - Prior-instance CLAIMED rows below MAX_ATTEMPTS → PENDING
 *   (clear stale claim fields; do NOT increment attempt_count for requeue alone)
 * - Rows already at MAX_ATTEMPTS → FAILED terminal
 * - Normal claimNext is the ONLY path that mints claim_token/owner and attempt++
 *
 * Old lease is bypassed immediately because stale claims are demoted to PENDING.
 */
export function orphanReclaimPriorInstanceClaims() {
  if (!consumerInstanceId || !wakeConsumerArmed) {
    const e = new Error("WAKE_ORPHAN_REJECTED:not_armed");
    e.code = "WAKE_ORPHAN_REJECTED";
    throw e;
  }
  const db = getDbInternal();
  const now = nowIso();

  db.exec("BEGIN IMMEDIATE");
  try {
    const orphans = db
      .prepare(
        `SELECT * FROM wake_intents
         WHERE state = 'CLAIMED'
           AND target_key = ?
           AND (
             claim_owner_instance_id IS NULL
             OR claim_owner_instance_id = ''
             OR claim_owner_instance_id != ?
           )
         ORDER BY created_at ASC, id ASC`,
      )
      .all(WAKE_TARGET_KEY, consumerInstanceId);

    let requeuedPending = 0;
    let failedCeiling = 0;

    for (const row of orphans) {
      if (Number(row.attempt_count) >= MAX_ATTEMPTS) {
        db.prepare(
          `UPDATE wake_intents SET state = 'FAILED', completed_at = ?, last_error = ?,
             claim_token = NULL, claim_owner_instance_id = NULL, claim_expires_at = NULL
           WHERE id = ? AND state = 'CLAIMED'`,
        ).run(now, "orphan_max_attempts", row.id);
        failedCeiling += 1;
        auditWake("WAKE_FAILED", row.id, {
          reason: "orphan_max_attempts",
          terminal: true,
        });
        continue;
      }

      // Demote to PENDING without consuming an attempt.
      db.prepare(
        `UPDATE wake_intents SET
           state = 'PENDING',
           claim_token = NULL,
           claim_owner_instance_id = NULL,
           claim_expires_at = NULL,
           last_error = ?
         WHERE id = ? AND state = 'CLAIMED'`,
      ).run("orphan_demoted_pending", row.id);
      requeuedPending += 1;
      auditWake("WAKE_ORPHAN_REQUEUED", row.id, {
        priorOwner: row.claim_owner_instance_id,
        reason: "exclusive_owner_demote_pending",
        disposition: "PENDING",
        attemptCountUnchanged: Number(row.attempt_count),
      });
    }
    db.exec("COMMIT");
    return {
      reclaimed: 0,
      reclaimedClaimed: 0,
      requeuedPending,
      failedCeiling,
      examined: orphans.length,
    };
  } catch (e) {
    try {
      db.exec("ROLLBACK");
    } catch {
      /* ignore */
    }
    throw e;
  }
}

/**
 * Arm wake consumer AFTER exclusive listen ownership is proven.
 * Ready remains false until markWakeConsumerReady / runWakeStartupRecovery.
 */
export function armWakeConsumerAfterExclusiveListen({
  instanceId = mintConsumerInstanceId(),
} = {}) {
  consumerInstanceId = instanceId;
  wakeConsumerArmed = true;
  wakeConsumerReady = false;
  return { consumerInstanceId, armed: true, ready: false };
}

/**
 * Mark consumer ready after startup recovery (reconcile + orphan) completes.
 * Flushes any drain requests deferred during the not-ready window.
 */
export function markWakeConsumerReady() {
  if (!wakeConsumerArmed || !consumerInstanceId) {
    const e = new Error("WAKE_READY_REJECTED:not_armed");
    e.code = "WAKE_READY_REJECTED";
    throw e;
  }
  wakeConsumerReady = true;
  const pending = drainRequested;
  drainRequested = false;
  if (pending) {
    requestWakeDrain();
  }
  return { ready: true };
}

/** Test helper — same as production ready mark after recovery. */
export function markWakeConsumerReadyForTests() {
  return markWakeConsumerReady();
}

export function disarmWakeConsumerForTests() {
  wakeConsumerArmed = false;
  wakeConsumerReady = false;
  consumerInstanceId = null;
  drainRunning = false;
  drainRequested = false;
  drainScheduled = false;
  reconcileRunning = false;
  reconcileRequested = false;
  reconcileScheduled = false;
}

export function getDrainFlightStateForTests() {
  return { drainRunning, drainRequested, drainScheduled, wakeConsumerReady };
}

export function getReconcileFlightStateForTests() {
  return { reconcileRunning, reconcileRequested, reconcileScheduled };
}

/** Test-only: simulate an in-flight drain for successor/single-flight proofs. */
export function __forceDrainRunningForTests(running) {
  drainRunning = running === true;
}

/** Test-only: simulate an in-flight reconcile for successor/single-flight proofs. */
export function __forceReconcileRunningForTests(running) {
  reconcileRunning = running === true;
}

export function __getDrainRequestedForTests() {
  return drainRequested === true;
}

export function __getReconcileRequestedForTests() {
  return reconcileRequested === true;
}

/**
 * Startup sanitize: malformed durable wake rows fail closed locally.
 * Must free capacity / active-slot poison without inventing executable wakes.
 * ONLY after exclusive listen ownership + arm.
 *
 * Slice-1 contract:
 * - recognized Slice-1 structural corruption → STALE (or FAILED for attempt issues)
 * - COMPLETED receipt integrity corruption → STALE (no re-exec)
 * - unknown / future target rows → left untouched (do not starve Slice-1 capacity)
 * - terminal rows clear claim_token / claim_owner_instance_id / claim_expires_at
 */
export function sanitizeCorruptDurableWakesOnce() {
  if (!consumerInstanceId || !wakeConsumerArmed) {
    const e = new Error("WAKE_SANITIZE_REJECTED:not_armed");
    e.code = "WAKE_SANITIZE_REJECTED";
    throw e;
  }
  const db = getDbInternal();
  const now = nowIso();
  const known = new Set(Object.values(WAKE_STATES));

  db.exec("BEGIN IMMEDIATE");
  try {
    const rows = db.prepare(`SELECT * FROM wake_intents`).all();
    let staleUnknown = 0;
    let failedCeiling = 0;
    let demotedMalformedClaim = 0;
    let failedNegativeAttempt = 0;
    let structuralStale = 0;
    let completedReceiptCorrupt = 0;
    let terminalClaimCleared = 0;

    for (const row of rows) {
      const state = row.state == null ? "" : String(row.state);
      const attempts = Number(row.attempt_count);
      const targetKey = String(row.target_key ?? "");
      const isSlice1Target = targetKey === WAKE_TARGET_KEY || targetKey === SLICE1_TARGET_KEY;

      // Unknown / future targets: do not mutate as Slice-1 work.
      if (!isSlice1Target) {
        continue;
      }

      if (!known.has(state)) {
        db.prepare(
          `UPDATE wake_intents SET
             state = 'STALE',
             completed_at = ?,
             last_error = ?,
             claim_token = NULL,
             claim_owner_instance_id = NULL,
             claim_expires_at = NULL
           WHERE id = ?`,
        ).run(now, `unknown_state:${state || "null"}`, row.id);
        staleUnknown += 1;
        auditWake("WAKE_STALE", row.id, {
          reason: "unknown_state",
          priorState: state || null,
        });
        continue;
      }

      if (!Number.isFinite(attempts) || attempts < 0) {
        db.prepare(
          `UPDATE wake_intents SET
             state = 'FAILED',
             completed_at = ?,
             last_error = ?,
             claim_token = NULL,
             claim_owner_instance_id = NULL,
             claim_expires_at = NULL
           WHERE id = ?`,
        ).run(now, "malformed_attempt_count", row.id);
        failedNegativeAttempt += 1;
        auditWake("WAKE_FAILED", row.id, {
          reason: "malformed_attempt_count",
          attemptCount: row.attempt_count,
        });
        continue;
      }

      if (
        (state === "PENDING" || state === "CLAIMED") &&
        attempts >= MAX_ATTEMPTS
      ) {
        db.prepare(
          `UPDATE wake_intents SET
             state = 'FAILED',
             completed_at = ?,
             last_error = ?,
             claim_token = NULL,
             claim_owner_instance_id = NULL,
             claim_expires_at = NULL
           WHERE id = ?`,
        ).run(now, "attempt_ceiling_stranded", row.id);
        failedCeiling += 1;
        auditWake("WAKE_FAILED", row.id, {
          reason: "attempt_ceiling_stranded",
          priorState: state,
          attemptCount: attempts,
        });
        continue;
      }

      if (state === "CLAIMED") {
        const malformedMeta =
          !hasClaimOwnershipFields(row) || !isValidLeaseExpiry(row.claim_expires_at);
        if (malformedMeta) {
          // Fail closed: demote to PENDING so normal claim can proceed; no phantom attempt++.
          db.prepare(
            `UPDATE wake_intents SET
               state = 'PENDING',
               claim_token = NULL,
               claim_owner_instance_id = NULL,
               claim_expires_at = NULL,
               last_error = ?
             WHERE id = ? AND state = 'CLAIMED'`,
          ).run("malformed_claim_metadata", row.id);
          demotedMalformedClaim += 1;
          auditWake("WAKE_ORPHAN_REQUEUED", row.id, {
            reason: "malformed_claim_metadata",
            disposition: "PENDING",
          });
          // Re-read as PENDING for structural validation below.
          row.state = "PENDING";
          row.claim_token = null;
          row.claim_owner_instance_id = null;
          row.claim_expires_at = null;
        }
      }

      // Nonterminal Slice-1: full structural contract before capacity/claim eligibility.
      if (String(row.state) === "PENDING" || String(row.state) === "CLAIMED") {
        const structural = validateSlice1DurableWakeRow(row, { mode: "structure" });
        const fatalReasons = structural.reasons.filter(
          (r) =>
            ![
              "claim_token_missing",
              "claim_owner_missing",
              "claim_expires_at_invalid",
              "state_not_executable",
              "attempt_ceiling",
            ].includes(r),
        );
        const identityFatal = fatalReasons.length > 0;
        if (!structural.ok && identityFatal) {
          const reason = `structural_sanitize:${fatalReasons.join(",")}`.slice(
            0,
            500,
          );
          db.prepare(
            `UPDATE wake_intents SET
               state = 'STALE',
               completed_at = ?,
               last_error = ?,
               claim_token = NULL,
               claim_owner_instance_id = NULL,
               claim_expires_at = NULL
             WHERE id = ?`,
          ).run(now, reason, row.id);
          structuralStale += 1;
          auditWake("WAKE_STALE", row.id, {
            reason: "structural_sanitize",
            reasons: fatalReasons,
            disposition: "STALE",
          });
          continue;
        }
      }

      if (state === "COMPLETED" || String(row.state) === "COMPLETED") {
        const structural = validateSlice1DurableWakeRow(row, {
          mode: "terminal_completed",
        });
        const receipt = db
          .prepare(`SELECT * FROM wake_evaluation_results WHERE event_id = ?`)
          .get(row.event_id);
        const receiptCheck = validateSlice1CompletedReceipt(row, receipt);
        const bad =
          !structural.ok ||
          !receiptCheck.ok ||
          (row.result_ref != null &&
            String(row.result_ref).trim() !== "" &&
            String(row.result_ref).trim() !== String(row.event_id));
        if (bad) {
          const reasons = [
            ...(structural.ok ? [] : structural.reasons),
            ...(receiptCheck.ok ? [] : receiptCheck.reasons),
          ];
          db.prepare(
            `UPDATE wake_intents SET
               state = 'STALE',
               last_error = ?,
               completed_at = COALESCE(completed_at, ?),
               claim_token = NULL,
               claim_owner_instance_id = NULL,
               claim_expires_at = NULL
             WHERE id = ?`,
          ).run(
            `completed_receipt_corrupt:${reasons.join(",")}`.slice(0, 500),
            now,
            row.id,
          );
          completedReceiptCorrupt += 1;
          staleUnknown += 1;
          auditWake("WAKE_STALE", row.id, {
            reason: "completed_receipt_corrupt",
            reasons,
            noReexec: true,
          });
          continue;
        }
      }

      // Terminal claim-metadata cleanup + completed_at invariant for
      // COMPLETED/FAILED/STALE (machine timestamps — not producer identity).
      const live = String(
        db.prepare(`SELECT state FROM wake_intents WHERE id = ?`).get(row.id)
          ?.state || row.state,
      );
      if (
        live === "COMPLETED" ||
        live === "FAILED" ||
        live === "STALE"
      ) {
        const cur = db.prepare(`SELECT * FROM wake_intents WHERE id = ?`).get(row.id);
        if (cur) {
          const needClaimClear =
            cur.claim_token != null ||
            cur.claim_owner_instance_id != null ||
            cur.claim_expires_at != null;
          const needCompletedAt =
            cur.completed_at == null || String(cur.completed_at).trim() === "";
          if (needClaimClear || needCompletedAt) {
            db.prepare(
              `UPDATE wake_intents SET
                 claim_token = NULL,
                 claim_owner_instance_id = NULL,
                 claim_expires_at = NULL,
                 completed_at = COALESCE(NULLIF(TRIM(completed_at), ''), ?)
               WHERE id = ?`,
            ).run(now, row.id);
            if (needClaimClear) terminalClaimCleared += 1;
          }
        }
      }
    }

    db.exec("COMMIT");
    return {
      staleUnknown,
      failedCeiling,
      demotedMalformedClaim,
      failedNegativeAttempt,
      structuralStale,
      completedReceiptCorrupt,
      terminalClaimCleared,
      examined: rows.length,
    };
  } catch (e) {
    try {
      db.exec("ROLLBACK");
    } catch {
      /* ignore */
    }
    throw e;
  }
}

/**
 * Boot helper: sanitize → reconcile → orphan → ready → drain.
 * Item-local corrupt markers must not prevent READY for healthy work.
 * Global infrastructure failure → NOT_READY + WAKE_STARTUP_RECOVERY_FAILED.
 */
export async function runWakeStartupRecovery() {
  if (!wakeConsumerArmed || !consumerInstanceId) {
    return { status: "NOT_ARMED" };
  }
  try {
    const sanitize = sanitizeCorruptDurableWakesOnce();
    const reconcile = await reconcileItem8WakeMarkersOnce();
    const orphan = orphanReclaimPriorInstanceClaims();
    markWakeConsumerReady();
    const drain = await drainWakeIntentsOnce();
    if (drainRequested) {
      drainRequested = false;
      requestWakeDrain();
    }
    return { status: "OK", sanitize, reconcile, orphan, drain };
  } catch (e) {
    if (isGlobalInfrastructureError(e)) {
      wakeConsumerReady = false;
      auditWake("WAKE_STARTUP_RECOVERY_FAILED", "wake", {
        error: String(e?.message || e),
        classification: "GLOBAL_INFRASTRUCTURE_ERROR",
        ready: false,
      });
      return {
        status: "FAILED",
        error: String(e?.message || e),
        ready: false,
      };
    }
    // Unexpected non-classified error: fail closed (not ready).
    wakeConsumerReady = false;
    auditWake("WAKE_STARTUP_RECOVERY_FAILED", "wake", {
      error: String(e?.message || e),
      classification: "UNCLASSIFIED",
      ready: false,
    });
    return {
      status: "FAILED",
      error: String(e?.message || e),
      ready: false,
    };
  }
}
