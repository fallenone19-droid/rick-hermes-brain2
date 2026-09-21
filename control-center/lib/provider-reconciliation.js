/**
 * Stage E provider revenue reconciliation — no double-counting.
 * Later provider data may revise estimates; never promote estimated→settled unless provider says settled.
 */
import { getDbInternal, getSchemaVersion, withUserStateTransaction } from "./db.js";
import { newId } from "./security.js";
import { recordActivity } from "./activity.js";
import { validateProviderPayload } from "./provider-payload.js";
import { recordMetricProvenance } from "./financial-provenance.js";

export const DUPLICATE_PROVIDER_REVENUE_DOUBLE_COUNTED = false;
export const ESTIMATED_COUNTS_AS_ACTUAL = false;
export const PENDING_COUNTS_AS_ACTUAL = false;
export const MANUAL_COUNTS_AS_PROVIDER_VERIFIED = false;
export const UNVERIFIED_CURRENCY_CONVERSION_ALLOWED = false;

function ensure() {
  if (getSchemaVersion() < 7) throw new Error("STAGE_E_SCHEMA_REQUIRED");
}

function stableKey(providerId, period, dataClass, externalId) {
  return `${providerId}|${period}|${dataClass}|${externalId || "default"}`;
}

function rowToRecord(r) {
  if (!r) return null;
  let detail = null;
  try {
    detail = r.detail_json ? JSON.parse(r.detail_json) : null;
  } catch {
    detail = null;
  }
  return {
    recordId: r.record_id,
    providerId: r.provider_id,
    stableKey: r.stable_key,
    period: r.period,
    amount: r.amount,
    currency: r.currency,
    dataClass: r.data_class,
    validationStatus: r.validation_status,
    freshness: r.freshness,
    fetchedAt: r.fetched_at,
    revisedAt: r.revised_at,
    isCurrent: Boolean(r.is_current),
    accountLabel: r.account_label,
    detail,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

/**
 * Upsert a provider revenue record by stable identity.
 * Invalid payloads are quarantined and never marked current.
 */
export function upsertProviderRevenueRecord(input) {
  ensure();
  const validation = validateProviderPayload({
    providerId: input.providerId,
    period: input.period,
    fetchedAt: input.fetchedAt || new Date().toISOString(),
    amount: input.amount,
    currency: input.currency,
    dataClass: input.dataClass,
    freshness: input.freshness || "FRESH",
    availability: input.availability,
  });

  if (validation.status === "INVALID") {
    recordActivity({
      kind: "provider_payload_invalid",
      summary: `Invalid provider payload quarantined: ${input.providerId}`,
      detail: { errors: validation.errors, providerId: input.providerId },
    });
    return {
      quarantined: true,
      validationStatus: "INVALID",
      record: null,
      errors: validation.errors,
    };
  }

  const dataClass = String(input.dataClass || "ESTIMATED").toUpperCase();
  const key = stableKey(
    input.providerId,
    input.period,
    dataClass,
    input.externalId || null,
  );
  const now = new Date().toISOString();
  const existing = getDbInternal()
    .prepare(
      "SELECT * FROM provider_revenue_records WHERE provider_id = ? AND stable_key = ?",
    )
    .get(input.providerId, key);

  // Never convert estimated → settled on update unless input says SETTLED
  let finalClass = dataClass;
  if (existing && existing.data_class === "SETTLED" && dataClass !== "SETTLED") {
    finalClass = "SETTLED"; // preserve settled; do not demote silently via estimate overwrite as settled cash
  }
  if (existing && existing.data_class === "ESTIMATED" && dataClass === "SETTLED") {
    finalClass = "SETTLED"; // provider upgraded estimate to settled — allowed
  }
  if (existing && existing.data_class === "SETTLED" && dataClass === "ESTIMATED") {
    finalClass = "SETTLED";
  }

  const isCurrent = validation.status !== "STALE" ? 1 : 0;
  let recordId = existing?.record_id || newId("prev");

  withUserStateTransaction(() => {
    if (existing) {
      getDbInternal()
        .prepare(
          `UPDATE provider_revenue_records SET
             amount=?, currency=?, data_class=?, validation_status=?, freshness=?,
             fetched_at=?, revised_at=?, is_current=?, account_label=?, detail_json=?, updated_at=?
           WHERE record_id=?`,
        )
        .run(
          validation.sanitized?.amount ?? input.amount ?? null,
          input.currency || existing.currency || "USD",
          finalClass,
          validation.status,
          input.freshness || "FRESH",
          input.fetchedAt || now,
          now,
          isCurrent,
          input.accountLabel || existing.account_label || null,
          JSON.stringify({
            revised: true,
            priorAmount: existing.amount,
            priorClass: existing.data_class,
            note: input.note || null,
          }),
          now,
          recordId,
        );
    } else {
      getDbInternal()
        .prepare(
          `INSERT INTO provider_revenue_records
           (record_id, provider_id, stable_key, period, amount, currency, data_class,
            validation_status, freshness, fetched_at, revised_at, is_current, account_label, detail_json, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?)`,
        )
        .run(
          recordId,
          input.providerId,
          key,
          input.period,
          validation.sanitized?.amount ?? input.amount ?? null,
          input.currency || "USD",
          finalClass,
          validation.status,
          input.freshness || "FRESH",
          input.fetchedAt || now,
          isCurrent,
          input.accountLabel || null,
          JSON.stringify({ note: input.note || null }),
          now,
          now,
        );
    }

    try {
      recordMetricProvenance({
        sourceProvider: input.providerId,
        sourceAccountLabel: input.accountLabel,
        dataPeriod: input.period,
        fetchedAt: input.fetchedAt || now,
        lastSuccessfulSync: now,
        freshness: input.freshness || "FRESH",
        dataClass: finalClass,
        fieldName: "providerRevenueRecord",
        amount: validation.sanitized?.amount ?? input.amount ?? null,
        availability:
          (validation.sanitized?.amount ?? input.amount) == null
            ? "NOT_AVAILABLE"
            : "AVAILABLE",
        currency: input.currency || "USD",
      });
    } catch {
      /* provenance optional */
    }
  });

  if (existing) {
    recordActivity({
      kind: "provider_record_revised",
      summary: `Provider record revised: ${input.providerId} ${input.period}`,
      detail: { recordId, stableKey: key },
    });
  }

  return {
    quarantined: false,
    validationStatus: validation.status,
    record: getProviderRevenueRecord(recordId),
    revised: Boolean(existing),
  };
}

export function getProviderRevenueRecord(recordId) {
  ensure();
  return rowToRecord(
    getDbInternal()
      .prepare("SELECT * FROM provider_revenue_records WHERE record_id = ?")
      .get(recordId),
  );
}

export function listProviderRevenueRecords(providerId, { currentOnly = true } = {}) {
  ensure();
  let rows;
  if (providerId && currentOnly) {
    rows = getDbInternal()
      .prepare(
        "SELECT * FROM provider_revenue_records WHERE provider_id = ? AND is_current = 1 ORDER BY period DESC",
      )
      .all(providerId);
  } else if (providerId) {
    rows = getDbInternal()
      .prepare(
        "SELECT * FROM provider_revenue_records WHERE provider_id = ? ORDER BY updated_at DESC",
      )
      .all(providerId);
  } else if (currentOnly) {
    rows = getDbInternal()
      .prepare(
        "SELECT * FROM provider_revenue_records WHERE is_current = 1 ORDER BY period DESC",
      )
      .all();
  } else {
    rows = getDbInternal()
      .prepare("SELECT * FROM provider_revenue_records ORDER BY updated_at DESC")
      .all();
  }
  return rows.map(rowToRecord);
}

/**
 * Sum current provider revenue by class — never double-count stable keys.
 * Settled actual only from SETTLED class.
 */
export function reconcileProviderRevenue(providerId) {
  const records = listProviderRevenueRecords(providerId, { currentOnly: true });
  let settled = null;
  let pending = null;
  let estimated = null;
  const seen = new Set();
  for (const r of records) {
    if (seen.has(r.stableKey)) {
      if (DUPLICATE_PROVIDER_REVENUE_DOUBLE_COUNTED) {
        throw new Error("double count leak");
      }
      continue;
    }
    seen.add(r.stableKey);
    if (r.validationStatus === "INVALID" || !r.isCurrent) continue;
    if (typeof r.amount !== "number") continue;
    if (r.dataClass === "SETTLED") settled = (settled || 0) + r.amount;
    else if (r.dataClass === "PENDING") {
      if (!PENDING_COUNTS_AS_ACTUAL) pending = (pending || 0) + r.amount;
    } else if (r.dataClass === "ESTIMATED") {
      if (!ESTIMATED_COUNTS_AS_ACTUAL) estimated = (estimated || 0) + r.amount;
    }
  }
  return {
    providerId: providerId || "ALL",
    settledActual: settled,
    pending,
    estimated,
    recordCount: records.length,
    uniqueKeys: seen.size,
    doubleCounted: false,
  };
}

/**
 * Reconciliation view rows for Income UI.
 */
export function buildReconciliationView() {
  const records = listProviderRevenueRecords(null, { currentOnly: false });
  return records.map((r) => ({
    source: r.providerId,
    period: r.period,
    amount: r.amount,
    dataClass: r.dataClass,
    fetchedAt: r.fetchedAt,
    isCurrent: r.isCurrent,
    wasManual: r.dataClass === "MANUAL",
    revised: Boolean(r.revisedAt),
    revisedAt: r.revisedAt,
    validationStatus: r.validationStatus,
    freshness: r.freshness,
    currency: r.currency,
    accountLabel: r.accountLabel,
    recordId: r.recordId,
    stableKey: r.stableKey,
  }));
}
