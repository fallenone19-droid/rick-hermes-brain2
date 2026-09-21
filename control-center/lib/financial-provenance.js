/**
 * Stage D financial metric provenance — every displayed figure has source metadata.
 * Missing amounts are NOT_AVAILABLE (never invent zero-as-known).
 */
import { getDbInternal, getSchemaVersion } from "./db.js";
import { newId } from "./security.js";

export const FINANCIAL_DATA_PROVENANCE = true;
export const STALE_PROVIDER_DATA_MARKED_STALE = true;
export const MANUAL_COUNTS_AS_PROVIDER_VERIFIED = false;

const DATA_CLASSES = new Set(["SETTLED", "PENDING", "ESTIMATED", "MANUAL", "DERIVED"]);
const AVAIL = new Set(["AVAILABLE", "NOT_AVAILABLE", "STALE"]);

function ensure() {
  if (getSchemaVersion() < 6) throw new Error("STAGE_D_SCHEMA_REQUIRED");
}

/**
 * @param {object} input
 */
export function recordMetricProvenance(input) {
  ensure();
  const fieldName = String(input.fieldName || "").trim();
  const sourceProvider = String(input.sourceProvider || "").trim();
  if (!fieldName || !sourceProvider) throw new Error("fieldName and sourceProvider required");
  const dataClass = DATA_CLASSES.has(input.dataClass) ? input.dataClass : "ESTIMATED";
  const availability =
    input.availability && AVAIL.has(input.availability)
      ? input.availability
      : input.amount == null
        ? "NOT_AVAILABLE"
        : "AVAILABLE";
  const freshness = String(input.freshness || "UNKNOWN");
  const metricId = newId("fprov");
  const now = new Date().toISOString();
  getDbInternal()
    .prepare(
      `INSERT INTO financial_metric_provenance
       (metric_id, source_provider, source_account_label, data_period, fetched_at,
        last_successful_sync, freshness, data_class, currency, amount, field_name, availability, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      metricId,
      sourceProvider,
      input.sourceAccountLabel || null,
      input.dataPeriod || null,
      input.fetchedAt || now,
      input.lastSuccessfulSync || null,
      freshness,
      dataClass,
      input.currency || "USD",
      availability === "AVAILABLE" && typeof input.amount === "number" ? input.amount : null,
      fieldName,
      availability,
      now,
    );
  return getMetricProvenance(metricId);
}

export function getMetricProvenance(metricId) {
  ensure();
  const r = getDbInternal()
    .prepare("SELECT * FROM financial_metric_provenance WHERE metric_id = ?")
    .get(metricId);
  return rowToProv(r);
}

export function listMetricProvenance(providerId, limit = 50) {
  ensure();
  const rows = providerId
    ? getDbInternal()
        .prepare(
          "SELECT * FROM financial_metric_provenance WHERE source_provider = ? ORDER BY fetched_at DESC LIMIT ?",
        )
        .all(providerId, limit)
    : getDbInternal()
        .prepare(
          "SELECT * FROM financial_metric_provenance ORDER BY fetched_at DESC LIMIT ?",
        )
        .all(limit);
  return rows.map(rowToProv);
}

function rowToProv(r) {
  if (!r) return null;
  return {
    metricId: r.metric_id,
    sourceProvider: r.source_provider,
    sourceAccountLabel: r.source_account_label,
    dataPeriod: r.data_period,
    fetchedAt: r.fetched_at,
    lastSuccessfulSync: r.last_successful_sync,
    freshness: r.freshness,
    dataClass: r.data_class,
    currency: r.currency,
    amount: r.amount,
    fieldName: r.field_name,
    availability: r.availability,
    createdAt: r.created_at,
  };
}

/**
 * Normalize a metric for display: never coerce unknown to 0.
 * @returns {{ value: number|null, availability: string, label: string }}
 */
export function displayMetric(amount, { stale = false } = {}) {
  if (amount == null || !Number.isFinite(amount)) {
    return {
      value: null,
      availability: "NOT_AVAILABLE",
      label: stale ? "STALE · NO DATA" : "NOT_AVAILABLE",
    };
  }
  return {
    value: amount,
    availability: stale ? "STALE" : "AVAILABLE",
    label: stale ? "STALE" : "AVAILABLE",
  };
}
