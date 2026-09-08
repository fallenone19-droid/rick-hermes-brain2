/**
 * Sync engine — bounded, read-only. No platform writes.
 */
import { getDb, insertSystemEvent } from "./db.js";
import { syncRickCache } from "./rick-adapter.js";
import { listConnectionsSync } from "./platforms.js";
import { syncAllConnectors, syncPlatform } from "./connectors/index.js";
import { randomSecret } from "./security.js";

const DEFAULT_BOUNDS = {
  timeoutMs: 15_000,
  maxRecords: 500,
  retryLimit: 2,
};

export function recordSyncRun(kind, result) {
  const id = `sync_${Date.now().toString(36)}_${randomSecret(4)}`;
  getDb()
    .prepare(
      `INSERT INTO sync_runs
        (id, kind, started_at, finished_at, ok, records_received, records_written, records_rejected, errors, duration_ms)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      kind,
      result.startedAt,
      result.finishedAt,
      result.ok ? 1 : 0,
      result.recordsReceived || 0,
      result.recordsWritten || 0,
      result.recordsRejected || 0,
      JSON.stringify(result.errors || []),
      result.durationMs || 0,
    );
  return id;
}

/** Refresh connection status rows (no external calls unless runConnectors). */
export function syncPlatformsReadOnly() {
  const startedAt = new Date().toISOString();
  const t0 = Date.now();
  const connections = listConnectionsSync();
  const received = connections.filter((c) => c.status === "CONNECTED").length;
  const finishedAt = new Date().toISOString();
  const result = {
    startedAt,
    finishedAt,
    ok: true,
    recordsReceived: received,
    recordsWritten: 0,
    recordsRejected: 0,
    errors: [],
    durationMs: Date.now() - t0,
    note: "READ_ONLY status refresh — no platform writes",
  };
  recordSyncRun("platforms", result);
  insertSystemEvent("PLATFORM_SYNC", `received=${received}`);
  return result;
}

/** Run connector syncs (fixture or live). Never writes to platforms. */
export async function syncConnectorsReadOnly(opts = {}) {
  const startedAt = new Date().toISOString();
  const t0 = Date.now();
  const results = opts.platform
    ? [await syncPlatform(opts.platform, opts)]
    : await syncAllConnectors(opts);
  const finishedAt = new Date().toISOString();
  const received = results.reduce((a, r) => a + (r.recordsReceived || 0), 0);
  const written = results.reduce((a, r) => a + (r.recordsAccepted || 0), 0);
  const rejected = results.reduce((a, r) => a + (r.recordsRejected || 0), 0);
  const errors = results.flatMap((r) => (r.errors || []).map((e) => `${r.platform}:${e.code}`));
  const result = {
    startedAt,
    finishedAt,
    ok: errors.length === 0 || written > 0,
    recordsReceived: received,
    recordsWritten: written,
    recordsRejected: rejected,
    errors,
    durationMs: Date.now() - t0,
    results,
  };
  recordSyncRun("connectors", result);
  return result;
}

export function syncRickReadOnly() {
  const startedAt = new Date().toISOString();
  const t0 = Date.now();
  const r = syncRickCache();
  const finishedAt = new Date().toISOString();
  const result = {
    startedAt,
    finishedAt,
    ok: r.ok,
    recordsReceived: r.ok ? 1 : 0,
    recordsWritten: r.ok ? 1 : 0,
    recordsRejected: 0,
    errors: r.ok ? [] : [r.status],
    durationMs: Date.now() - t0 || r.durationMs,
  };
  recordSyncRun("rick", result);
  insertSystemEvent("RICK_SYNC", r.status);
  return result;
}

export function latestSyncRuns(limit = 10) {
  return getDb()
    .prepare(`SELECT * FROM sync_runs ORDER BY started_at DESC LIMIT ?`)
    .all(limit);
}

export { DEFAULT_BOUNDS, syncPlatform };
