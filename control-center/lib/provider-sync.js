/**
 * Stage C provider sync — read-only, bounded, no secret logging.
 */
import { getDbInternal, getSchemaVersion, withUserStateTransaction } from "./db.js";
import { newId } from "./security.js";
import { recordActivity } from "./activity.js";
import {
  resolveProviderUx,
  fixtureSyncResult,
  STALE_PROVIDER_DATA_MARKED_STALE,
  INCOME_PROVIDER_WRITE_AUTHORITY,
} from "./provider-adapters.js";
import { recordMetricProvenance } from "./financial-provenance.js";
import { PROVIDER_SYNC_WRITE_ACTIONS } from "./provider-capability-matrix.js";

export {
  STALE_PROVIDER_DATA_MARKED_STALE,
  INCOME_PROVIDER_WRITE_AUTHORITY,
  PROVIDER_SYNC_WRITE_ACTIONS,
};

function ensure() {
  if (getSchemaVersion() < 5) throw new Error("STAGE_C_SCHEMA_REQUIRED");
}

export function getProviderMeta(sourceId) {
  if (getSchemaVersion() < 5) return null;
  return (
    getDbInternal()
      .prepare("SELECT * FROM provider_connection_meta WHERE source_id = ?")
      .get(sourceId) || null
  );
}

export function listProviderSyncRuns(sourceId, limit = 20) {
  if (getSchemaVersion() < 5) return [];
  if (sourceId) {
    return getDbInternal()
      .prepare(
        "SELECT * FROM provider_sync_runs WHERE source_id = ? ORDER BY started_at DESC LIMIT ?",
      )
      .all(sourceId, limit);
  }
  return getDbInternal()
    .prepare("SELECT * FROM provider_sync_runs ORDER BY started_at DESC LIMIT ?")
    .all(limit);
}

function upsertMeta(sourceId, patch) {
  ensure();
  const now = new Date().toISOString();
  const existing = getProviderMeta(sourceId);
  const row = {
    source_id: sourceId,
    connection_status: patch.connectionStatus || existing?.connection_status || "NOT_CONFIGURED",
    account_label: patch.accountLabel ?? existing?.account_label ?? null,
    scope_summary: patch.scopeSummary ?? existing?.scope_summary ?? null,
    last_sync_at: patch.lastSyncAt ?? existing?.last_sync_at ?? null,
    last_success_at: patch.lastSuccessAt ?? existing?.last_success_at ?? null,
    last_error: patch.lastError ?? null,
    freshness: patch.freshness ?? existing?.freshness ?? "UNKNOWN",
    currency: patch.currency ?? existing?.currency ?? "USD",
    meta_json: patch.metaJson
      ? JSON.stringify(patch.metaJson)
      : existing?.meta_json || null,
    updated_at: now,
  };
  getDbInternal()
    .prepare(
      `INSERT INTO provider_connection_meta
       (source_id, connection_status, account_label, scope_summary, last_sync_at, last_success_at, last_error, freshness, currency, meta_json, updated_at)
       VALUES (@source_id, @connection_status, @account_label, @scope_summary, @last_sync_at, @last_success_at, @last_error, @freshness, @currency, @meta_json, @updated_at)
       ON CONFLICT(source_id) DO UPDATE SET
         connection_status=excluded.connection_status,
         account_label=excluded.account_label,
         scope_summary=excluded.scope_summary,
         last_sync_at=excluded.last_sync_at,
         last_success_at=excluded.last_success_at,
         last_error=excluded.last_error,
         freshness=excluded.freshness,
         currency=excluded.currency,
         meta_json=excluded.meta_json,
         updated_at=excluded.updated_at`,
    )
    .run(row);
  return getProviderMeta(sourceId);
}

/**
 * Read-only sync. Never writes provider secrets. Never invents settled revenue.
 * @param {string} sourceId
 * @param {{ allowFixture?: boolean }} [opts]
 */
export async function syncProvider(sourceId, opts = {}) {
  ensure();
  if (INCOME_PROVIDER_WRITE_AUTHORITY) {
    throw new Error("INCOME_PROVIDER_WRITE_AUTHORITY must remain NO");
  }
  if (PROVIDER_SYNC_WRITE_ACTIONS) {
    throw new Error("PROVIDER_SYNC_WRITE_ACTIONS must remain NO");
  }
  const ux = resolveProviderUx(sourceId);
  const syncId = newId("psync");
  const startedAt = new Date().toISOString();

  if (!ux.actions.syncNow && !(opts.allowFixture && process.env.RICK_CC_PROVIDER_FIXTURE === "1")) {
    getDbInternal()
      .prepare(
        `INSERT INTO provider_sync_runs
         (sync_id, source_id, started_at, finished_at, result, records_received, period_covered, error_class, detail_json)
         VALUES (?, ?, ?, ?, ?, 0, NULL, ?, ?)`,
      )
      .run(
        syncId,
        sourceId,
        startedAt,
        new Date().toISOString(),
        "SKIPPED",
        "PROVIDER_NOT_CONFIGURED",
        JSON.stringify({ note: ux.connectionNote }),
      );
    recordActivity({
      kind: "income_sync_failed",
      summary: `Provider sync skipped: ${sourceId} — ${ux.connectionStatus}`,
      detail: { syncId, sourceId, errorClass: "PROVIDER_NOT_CONFIGURED" },
    });
    throw new Error(
      ux.connectionStatus === "AUTH_REQUIRED"
        ? "PROVIDER AUTHORIZATION REQUIRED"
        : "PROVIDER NOT CONFIGURED",
    );
  }

  recordActivity({
    kind: "income_sync_started",
    summary: `Provider sync started: ${sourceId}`,
    detail: { syncId, sourceId },
  });

  // Stage D: read-only sync. Live HTTP pull only when configured; never invent cash.
  // Missing revenue fields stay null / NOT_AVAILABLE (not zero).
  let result;
  try {
    if (process.env.RICK_CC_PROVIDER_FIXTURE === "1" || opts.allowFixture) {
      result = fixtureSyncResult(sourceId);
      result.metrics = {
        views: { value: null, availability: "NOT_AVAILABLE" },
        settledRevenue: { value: null, availability: "NOT_AVAILABLE" },
        pendingRevenue: { value: null, availability: "NOT_AVAILABLE" },
        estimatedRevenue: { value: null, availability: "NOT_AVAILABLE" },
      };
    } else if (ux.connectionStatus === "CONNECTED" && sourceId === "merch_store") {
      const { readEtsyShopReceipts } = await import("./etsy-shop-sync.js");
      const shop = await readEtsyShopReceipts();
      result = {
        sourceId,
        result: shop.ok ? "OK" : "ERROR",
        recordsReceived: shop.recordsReceived,
        periodCovered: opts.period || "THIS_MONTH",
        actualSettled: shop.actualSettled ?? null,
        pending: null,
        estimated: null,
        expenses: null,
        isDemo: false,
        freshness: shop.ok ? "FRESH" : "UNKNOWN",
        note: shop.note,
        metrics: shop.metrics,
      };
    } else if (ux.connectionStatus === "CONNECTED") {
      // Deepen read-only: confirm connection + return structured NOT_AVAILABLE
      // metrics until a verified connector returns real fields.
      result = {
        sourceId,
        result: "OK",
        recordsReceived: 0,
        periodCovered: opts.period || "THIS_MONTH",
        actualSettled: null,
        pending: null,
        estimated: null,
        expenses: null,
        isDemo: false,
        freshness: "FRESH",
        note:
          "Read-only sync OK — revenue fields NOT_AVAILABLE until provider returns verified amounts",
        metrics: {
          views: { value: null, availability: "NOT_AVAILABLE" },
          orders: { value: null, availability: "NOT_AVAILABLE" },
          settledRevenue: { value: null, availability: "NOT_AVAILABLE" },
          pendingRevenue: { value: null, availability: "NOT_AVAILABLE" },
          estimatedRevenue: { value: null, availability: "NOT_AVAILABLE" },
        },
      };
    } else {
      throw new Error("PROVIDER NOT CONFIGURED");
    }

    const finishedAt = new Date().toISOString();
    withUserStateTransaction(() => {
      getDbInternal()
        .prepare(
          `INSERT INTO provider_sync_runs
           (sync_id, source_id, started_at, finished_at, result, records_received, period_covered, error_class, detail_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?)`,
        )
        .run(
          syncId,
          sourceId,
          startedAt,
          finishedAt,
          result.result,
          result.recordsReceived,
          result.periodCovered,
          JSON.stringify({
            note: result.note,
            isDemo: result.isDemo,
            metrics: result.metrics || null,
            // never include env secrets
          }),
        );
      upsertMeta(sourceId, {
        connectionStatus: result.isDemo ? "CONNECTED" : ux.connectionStatus,
        accountLabel: ux.accountLabel,
        scopeSummary: ux.scopeSummary,
        lastSyncAt: finishedAt,
        lastSuccessAt: finishedAt,
        lastError: null,
        freshness: result.freshness || "FRESH",
        metaJson: {
          lastSyncId: syncId,
          isDemo: Boolean(result.isDemo),
          revenueUnknown: result.actualSettled == null,
          metrics: result.metrics || null,
        },
      });
      // Provenance rows (schema v6+) — amounts stay NOT_AVAILABLE when unknown
      if (getSchemaVersion() >= 6) {
        for (const [fieldName, dataClass, topLevel] of [
          ["settledRevenue", "SETTLED", result.actualSettled],
          ["pendingRevenue", "PENDING", result.pending],
          ["estimatedRevenue", "ESTIMATED", result.estimated],
        ]) {
          const metric = result.metrics?.[fieldName];
          const amount =
            metric && typeof metric.value === "number" && Number.isFinite(metric.value)
              ? metric.value
              : typeof topLevel === "number" && Number.isFinite(topLevel)
                ? topLevel
                : null;
          const availability =
            amount == null
              ? metric?.availability === "NOT_AVAILABLE" || amount == null
                ? "NOT_AVAILABLE"
                : "AVAILABLE"
              : "AVAILABLE";
          try {
            recordMetricProvenance({
              sourceProvider: sourceId,
              sourceAccountLabel: ux.accountLabel,
              dataPeriod: result.periodCovered,
              fetchedAt: finishedAt,
              lastSuccessfulSync: finishedAt,
              freshness: result.freshness || "FRESH",
              dataClass,
              fieldName,
              amount,
              availability,
            });
          } catch {
            /* provenance optional if mid-migration */
          }
        }
      }
    });

    // Stage E: upsert provider revenue when schema>=7 and amounts are numeric.
    // NOT_AVAILABLE stays null — never invent zeros. Dynamic import avoids cycle.
    if (getSchemaVersion() >= 7) {
      let upsertProviderRevenueRecord;
      try {
        ({ upsertProviderRevenueRecord } = await import("./provider-reconciliation.js"));
      } catch (err) {
        recordActivity({
          kind: "provider_failure",
          summary: `Provider reconciliation module load failed: ${sourceId}`,
          detail: { syncId, sourceId, error: String(err.message || err).slice(0, 200) },
        });
      }
      if (upsertProviderRevenueRecord) {
        for (const [fieldName, dataClass, topLevel] of [
          ["settledRevenue", "SETTLED", result.actualSettled],
          ["pendingRevenue", "PENDING", result.pending],
          ["estimatedRevenue", "ESTIMATED", result.estimated],
        ]) {
          const metric = result.metrics?.[fieldName];
          let amount = null;
          if (metric && typeof metric.value === "number" && Number.isFinite(metric.value)) {
            amount = metric.value;
          } else if (typeof topLevel === "number" && Number.isFinite(topLevel)) {
            amount = topLevel;
          }
          if (amount == null) continue;
          try {
            upsertProviderRevenueRecord({
              providerId: sourceId,
              period: result.periodCovered || "THIS_MONTH",
              fetchedAt: finishedAt,
              amount,
              currency: result.currency || ux.currency || "USD",
              dataClass,
              freshness: result.freshness || "FRESH",
              availability: "AVAILABLE",
              accountLabel: ux.accountLabel,
              externalId: `${fieldName}:${result.periodCovered || "THIS_MONTH"}`,
            });
          } catch (err) {
            recordActivity({
              kind: "provider_failure",
              summary: `Provider revenue upsert failed: ${sourceId} ${fieldName}`,
              detail: {
                syncId,
                sourceId,
                fieldName,
                error: String(err.message || err).slice(0, 200),
              },
            });
          }
        }
      }
    }
    recordActivity({
      kind: "income_sync_succeeded",
      summary: `Provider sync succeeded: ${sourceId}${result.isDemo ? " (DEMO DATA)" : ""}`,
      detail: { syncId, sourceId, records: result.recordsReceived },
    });
    return { syncId, ...result };
  } catch (e) {
    const finishedAt = new Date().toISOString();
    const msg = String(e.message || e).slice(0, 200);
    getDbInternal()
      .prepare(
        `INSERT INTO provider_sync_runs
         (sync_id, source_id, started_at, finished_at, result, records_received, period_covered, error_class, detail_json)
         VALUES (?, ?, ?, ?, 'ERROR', 0, NULL, ?, ?)`,
      )
      .run(syncId, sourceId, startedAt, finishedAt, "PROVIDER_SYNC_FAILED", JSON.stringify({ message: msg }));
    const prior = getProviderMeta(sourceId);
    upsertMeta(sourceId, {
      connectionStatus: "ERROR",
      accountLabel: ux.accountLabel,
      scopeSummary: ux.scopeSummary,
      lastSyncAt: finishedAt,
      lastSuccessAt: prior?.last_success_at || null,
      lastError: msg,
      freshness: prior?.last_success_at
        ? STALE_PROVIDER_DATA_MARKED_STALE
          ? "STALE"
          : "UNKNOWN"
        : "UNKNOWN",
    });
    recordActivity({
      kind: "income_sync_failed",
      summary: `Provider sync failed: ${sourceId}`,
      detail: { syncId, sourceId, error: msg },
    });
    recordActivity({
      kind: "provider_failure",
      summary: `Provider sync failure: ${sourceId}`,
      detail: { syncId, sourceId, error: msg },
    });
    throw new Error(`PROVIDER SYNC FAILED: ${msg}`);
  }
}
