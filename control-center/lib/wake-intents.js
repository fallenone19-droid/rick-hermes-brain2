/**
 * Item #8 Slice-1 — Agent Wake Intents (durable projection, claim, drain, reconcile).
 * Authority: NONE. No setInterval/cron/shell. Single-flight drain + reconcile.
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
  return {
    schemaVersion: 1,
    item8WakeEnabled: true,
    eventId,
    eventType: EVENT_OPPORTUNITY_INTAKE_CREATED,
    targetKey: WAKE_TARGET_KEY,
    tenantBindKey,
    createdAt: marker.createdAt ? String(marker.createdAt) : new Date().toISOString(),
  };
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

function countPending(db) {
  const row = db
    .prepare(
      `SELECT COUNT(*) AS n FROM wake_intents WHERE state IN ('PENDING','CLAIMED')`,
    )
    .get();
  return Number(row?.n || 0);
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
    const existing = db
      .prepare(`SELECT * FROM wake_intents WHERE dedupe_key = ?`)
      .get(dedupe);
    if (existing) {
      db.prepare(
        `UPDATE wake_intents SET coalesce_count = coalesce_count + 1 WHERE id = ?`,
      ).run(existing.id);
      const updated = db
        .prepare(`SELECT coalesce_count FROM wake_intents WHERE id = ?`)
        .get(existing.id);
      db.exec("COMMIT");
      auditWake("WAKE_COALESCED", existing.id, {
        opportunityId: oid,
        eventId: validated.eventId,
        coalesceCount: updated?.coalesce_count,
      });
      return {
        status: "COALESCED",
        intentId: existing.id,
        coalesceCount: Number(updated?.coalesce_count || 0),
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

function isLeaseExpired(row, now = Date.now()) {
  if (!row?.claim_expires_at) return true;
  const t = Date.parse(row.claim_expires_at);
  if (Number.isNaN(t)) return true;
  return t < now;
}

/**
 * Claim next eligible wake intent. Returns row or null / ACTIVE_SLOT_HELD.
 */
export function claimNextWakeIntent({ touchedIds = new Set() } = {}) {
  if (!consumerInstanceId) {
    const e = new Error("WAKE_CLAIM_REJECTED:consumer_instance_unarmed");
    e.code = "WAKE_CLAIM_REJECTED";
    throw e;
  }
  const db = getDbInternal();
  const now = Date.now();
  const nowIsoStr = new Date(now).toISOString();
  const expires = new Date(now + LEASE_DURATION_MS).toISOString();
  const token = mintClaimToken();

  db.exec("BEGIN IMMEDIATE");
  try {
    const active = db
      .prepare(
        `SELECT COUNT(*) AS n FROM wake_intents
         WHERE state = 'CLAIMED'
           AND target_key = ?
           AND claim_expires_at IS NOT NULL
           AND claim_expires_at >= ?`,
      )
      .get(WAKE_TARGET_KEY, nowIsoStr);
    if (Number(active?.n || 0) >= MAX_ACTIVE) {
      db.exec("COMMIT");
      return { status: "ACTIVE_SLOT_HELD" };
    }

    const candidates = db
      .prepare(
        `SELECT * FROM wake_intents
         WHERE target_key = ?
           AND attempt_count < ?
           AND (
             state = 'PENDING'
             OR (state = 'CLAIMED' AND (claim_expires_at IS NULL OR claim_expires_at < ?))
           )
         ORDER BY created_at ASC, id ASC
         LIMIT 32`,
      )
      .all(WAKE_TARGET_KEY, MAX_ATTEMPTS, nowIsoStr);

    let chosen = null;
    for (const row of candidates) {
      if (touchedIds.has(row.id)) continue;
      chosen = row;
      break;
    }
    if (!chosen) {
      db.exec("COMMIT");
      return { status: "EMPTY" };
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
           AND (
             state = 'PENDING'
             OR (state = 'CLAIMED' AND (claim_expires_at IS NULL OR claim_expires_at < ?))
           )
           AND attempt_count < ?`,
      )
      .run(
        token,
        consumerInstanceId,
        expires,
        nowIsoStr,
        chosen.id,
        nowIsoStr,
        MAX_ATTEMPTS,
      );

    if (upd.changes !== 1) {
      db.exec("COMMIT");
      return { status: "RACE_MISS" };
    }

    const row = db.prepare(`SELECT * FROM wake_intents WHERE id = ?`).get(chosen.id);
    db.exec("COMMIT");
    auditWake("WAKE_CLAIMED", row.id, {
      eventId: row.event_id,
      attemptCount: row.attempt_count,
      claimOwner: consumerInstanceId,
    });
    return { status: "CLAIMED", row };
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
 */
export function publishWakeResultAndComplete({
  intentId,
  claimToken,
  result,
}) {
  const db = getDbInternal();
  const now = nowIso();
  const resultJson = JSON.stringify(result);

  db.exec("BEGIN IMMEDIATE");
  try {
    const row = db
      .prepare(`SELECT * FROM wake_intents WHERE id = ?`)
      .get(intentId);
    if (
      !row ||
      row.state !== "CLAIMED" ||
      String(row.claim_token) !== String(claimToken) ||
      String(row.claim_owner_instance_id) !== String(consumerInstanceId)
    ) {
      db.exec("ROLLBACK");
      auditWake("WAKE_CLAIM_LOST", intentId, { phase: "publish_verify" });
      return { status: "CLAIM_LOST" };
    }
    if (isLeaseExpired(row)) {
      db.exec("ROLLBACK");
      auditWake("WAKE_CLAIM_LOST", intentId, { phase: "lease_expired" });
      return { status: "CLAIM_LOST" };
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
        String(receipt.tenant_bind_key) !== String(row.tenant_bind_key) ||
        String(receipt.target_key) !== String(row.target_key)
      ) {
        db.exec("ROLLBACK");
        auditWake("WAKE_RESULT_PUBLISH_REJECTED", intentId, {
          reason: "receipt_contract_mismatch",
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
           last_error = NULL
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
 */
export function failWakeClaim({ intentId, claimToken, error }) {
  const db = getDbInternal();
  const now = nowIso();
  const msg = String(error?.message || error || "wake_eval_failed").slice(0, 500);

  db.exec("BEGIN IMMEDIATE");
  try {
    const row = db
      .prepare(`SELECT * FROM wake_intents WHERE id = ?`)
      .get(intentId);
    if (
      !row ||
      row.state !== "CLAIMED" ||
      String(row.claim_token) !== String(claimToken) ||
      String(row.claim_owner_instance_id) !== String(consumerInstanceId)
    ) {
      db.exec("ROLLBACK");
      return { status: "CLAIM_LOST" };
    }

    if (Number(row.attempt_count) >= MAX_ATTEMPTS) {
      db.prepare(
        `UPDATE wake_intents SET
           state = 'FAILED',
           completed_at = ?,
           last_error = ?,
           claim_token = NULL,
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
 */
export function processClaimedWake(row) {
  auditWake("WAKE_STARTED", row.id, { eventId: row.event_id });
  let result;
  try {
    result = evaluateOpportunityIntakeWake({
      opportunityId: row.resource_id,
      eventId: row.event_id,
      tenantBindKey: row.tenant_bind_key,
    });
  } catch (e) {
    const fail = failWakeClaim({
      intentId: row.id,
      claimToken: row.claim_token,
      error: e,
    });
    onWakeTerminal();
    return fail;
  }

  // Short-circuit if receipt already exists (idempotent)
  const db = getDbInternal();
  const existingReceipt = db
    .prepare(`SELECT event_id FROM wake_evaluation_results WHERE event_id = ?`)
    .get(row.event_id);
  if (existingReceipt) {
    const pub = publishWakeResultAndComplete({
      intentId: row.id,
      claimToken: row.claim_token,
      result: {
        ...result,
        tenantBindKey: row.tenant_bind_key,
        targetKey: row.target_key,
      },
    });
    onWakeTerminal();
    return pub;
  }

  const pub = publishWakeResultAndComplete({
    intentId: row.id,
    claimToken: row.claim_token,
    result: {
      ...result,
      tenantBindKey: row.tenant_bind_key,
      targetKey: row.target_key,
    },
  });
  onWakeTerminal();
  return pub;
}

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
 * Bounded drain pass — OPTION_A.
 */
export function drainWakeIntentsOnce() {
  const touched = new Set();
  let processed = 0;
  for (let i = 0; i < MAX_DRAIN_PER_PASS; i++) {
    const claim = claimNextWakeIntent({ touchedIds: touched });
    if (claim.status === "EMPTY" || claim.status === "ACTIVE_SLOT_HELD") {
      break;
    }
    if (claim.status === "RACE_MISS") {
      continue;
    }
    if (claim.status !== "CLAIMED" || !claim.row) {
      break;
    }
    touched.add(claim.row.id);
    processClaimedWake(claim.row);
    processed += 1;
  }
  return { processed, touched: touched.size };
}

export function requestWakeDrain() {
  if (!wakeConsumerArmed) {
    // Allow unit tests that arm explicitly; producers may call before arm —
    // queue request only if armed, else no-op until arm.
    if (!consumerInstanceId) return { status: "NOT_ARMED" };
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
    startDrainPass();
  });
  return { status: "SCHEDULED" };
}

function startDrainPass() {
  drainScheduled = false;
  if (drainRunning) {
    drainRequested = true;
    return;
  }
  if (!consumerInstanceId) {
    return;
  }
  drainRunning = true;
  try {
    drainWakeIntentsOnce();
  } finally {
    drainRunning = false;
    if (drainRequested) {
      drainRequested = false;
      requestWakeDrain();
    } else if (countEligibleWakeWork() > 0) {
      requestWakeDrain();
    }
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
 */
export async function reconcileItem8WakeMarkersOnce() {
  const store = await loadOpportunityProjects();
  const projects = store.projects || [];
  let projected = 0;
  let scanned = 0;
  let remainingEligible = 0;

  const candidates = [];
  for (const p of projects) {
    const marker = p?.intake?.wakeEvent;
    if (!marker || marker.item8WakeEnabled !== true) continue;
    candidates.push(p);
  }

  for (const p of candidates) {
    scanned += 1;
    if (projected >= MAX_RECONCILE_PER_PASS) {
      remainingEligible += 1;
      continue;
    }
    try {
      validateWakeMarker(p.intake.wakeEvent);
    } catch {
      auditWake("WAKE_MARKER_REJECTED", p.id, { phase: "reconcile" });
      continue;
    }
    const dedupe = wakeDedupeKey(p.id);
    const db = getDbInternal();
    const exists = db
      .prepare(`SELECT id FROM wake_intents WHERE dedupe_key = ?`)
      .get(dedupe);
    if (exists) continue;

    // Capacity check before project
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
    }
  }

  // Count remaining unmarked missing beyond pass
  if (projected >= MAX_RECONCILE_PER_PASS) {
    for (let i = projected; i < candidates.length; i++) {
      const p = candidates[i];
      const dedupe = wakeDedupeKey(p.id);
      const exists = getDbInternal()
        .prepare(`SELECT id FROM wake_intents WHERE dedupe_key = ?`)
        .get(dedupe);
      if (!exists) remainingEligible += 1;
    }
  }

  auditWake("WAKE_RECONCILE_PASS", "wake", {
    scanned,
    projected,
    remainingEligible,
  });
  if (remainingEligible > 0) {
    auditWake("WAKE_RECONCILE_BACKLOG", "wake", { remainingEligible });
  }

  if (projected > 0) {
    requestWakeDrain();
  }
  return { scanned, projected, remainingEligible };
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
    startReconcilePass();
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
 * Orphan-reclaim CLAIMED rows from prior consumer instances.
 * ONLY call after exclusive listen ownership + arm.
 */
export function orphanReclaimPriorInstanceClaims() {
  if (!consumerInstanceId || !wakeConsumerArmed) {
    const e = new Error("WAKE_ORPHAN_REJECTED:not_armed");
    e.code = "WAKE_ORPHAN_REJECTED";
    throw e;
  }
  const db = getDbInternal();
  const now = nowIso();
  const expires = new Date(Date.now() + LEASE_DURATION_MS).toISOString();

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

    let reclaimed = 0;
    for (const row of orphans) {
      if (Number(row.attempt_count) >= MAX_ATTEMPTS) {
        db.prepare(
          `UPDATE wake_intents SET state = 'FAILED', completed_at = ?, last_error = ?
           WHERE id = ? AND state = 'CLAIMED'`,
        ).run(now, "orphan_max_attempts", row.id);
        auditWake("WAKE_FAILED", row.id, {
          reason: "orphan_max_attempts",
          terminal: true,
        });
        continue;
      }
      // Fail-closed for completely missing owner: reclaim only because we hold exclusive listen
      const token = mintClaimToken();
      db.prepare(
        `UPDATE wake_intents SET
           claim_token = ?,
           claim_owner_instance_id = ?,
           claim_expires_at = ?,
           claimed_at = ?,
           attempt_count = attempt_count + 1,
           state = 'CLAIMED'
         WHERE id = ? AND state = 'CLAIMED'`,
      ).run(token, consumerInstanceId, expires, now, row.id);
      reclaimed += 1;
      auditWake("WAKE_ORPHAN_RECLAIMED", row.id, {
        priorOwner: row.claim_owner_instance_id,
        newOwner: consumerInstanceId,
      });
    }
    db.exec("COMMIT");
    return { reclaimed, examined: orphans.length };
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
 */
export function armWakeConsumerAfterExclusiveListen({
  instanceId = mintConsumerInstanceId(),
} = {}) {
  consumerInstanceId = instanceId;
  wakeConsumerArmed = true;
  // Sync reconcile for boot path (tests can await request path)
  return { consumerInstanceId, armed: true };
}

export function disarmWakeConsumerForTests() {
  wakeConsumerArmed = false;
  consumerInstanceId = null;
  drainRunning = false;
  drainRequested = false;
  drainScheduled = false;
  reconcileRunning = false;
  reconcileRequested = false;
  reconcileScheduled = false;
}

export function getDrainFlightStateForTests() {
  return { drainRunning, drainRequested, drainScheduled };
}

export function getReconcileFlightStateForTests() {
  return { reconcileRunning, reconcileRequested, reconcileScheduled };
}

/**
 * Boot helper: reconcile → orphan → drain once (caller must have armed).
 */
export async function runWakeStartupRecovery() {
  if (!wakeConsumerArmed || !consumerInstanceId) {
    return { status: "NOT_ARMED" };
  }
  const reconcile = await reconcileItem8WakeMarkersOnce();
  const orphan = orphanReclaimPriorInstanceClaims();
  const drain = drainWakeIntentsOnce();
  return { status: "OK", reconcile, orphan, drain };
}
