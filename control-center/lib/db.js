import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { dataDir } from "./env.js";
import { migrations } from "../migrations/index.js";

let db;

const ALLOWED_BINDING_STATUSES = new Set([
  "LEGACY_UNBOUND",
  "TENANT_BINDING_UNKNOWN",
  "BOUND",
  "QUARANTINED_LEGACY",
  "RECONCILE_REQUIRED",
]);

/**
 * APPLICATION_VALIDATION_PLUS_SCHEMA_GATE — fail-closed binding pair check.
 * BOUND => tenant_id NOT NULL; non-BOUND => tenant_id NULL.
 */
export function assertWritableBindingPair(tenantId, status) {
  if (!ALLOWED_BINDING_STATUSES.has(status)) {
    throw new Error(`TENANT_BINDING_REJECTED: unknown_binding_status=${status}`);
  }
  if (status === "BOUND") {
    if (tenantId == null || tenantId === "") {
      throw new Error("TENANT_BINDING_REJECTED: BOUND_requires_non_null_tenant_id");
    }
    return;
  }
  if (tenantId != null && tenantId !== "") {
    throw new Error("TENANT_BINDING_REJECTED: non_BOUND_requires_null_tenant_id");
  }
}

/**
 * Internal DB handle for CC repositories / migrations / ops.
 * Trusted modules only (c4-access, auth/tasks writes, migrations).
 */
export function getDbInternal() {
  if (db) return db;
  const dir = dataDir();
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "app.db");
  db = new DatabaseSync(file);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA busy_timeout = 5000;");
  db.exec("PRAGMA foreign_keys = ON;");
  return db;
}

/**
 * TI-C4: raw getDb is sealed for production tenant request paths.
 * Use tenant-scoped helpers in c4-access.js / *ForTenant APIs.
 * Ops/migrations/tests: RICK_C4_ALLOW_RAW_GETDB=1 or import getDbInternal from trusted modules.
 */
export function getDb() {
  if (process.env.RICK_C4_ALLOW_RAW_GETDB === "1") {
    return getDbInternal();
  }
  throw new Error(
    "TI_C4_RAW_GETDB_DENIED: use tenant-scoped repositories (c4-access) or set RICK_C4_ALLOW_RAW_GETDB=1 for ops/tests",
  );
}

export function closeDb() {
  if (db) {
    db.close();
    db = null;
  }
}

export function getSchemaVersion() {
  const d = getDbInternal();
  d.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);
  const row = d.prepare("SELECT MAX(version) AS v FROM schema_migrations").get();
  return row?.v ?? 0;
}

/** True when TI-D6B tenant columns exist on tasks (v3 applied). */
export function hasTenantColumns(table = "tasks") {
  try {
    const cols = getDbInternal()
      .prepare(`PRAGMA table_info(${table})`)
      .all();
    return cols.some((c) => c.name === "tenant_id");
  } catch {
    return false;
  }
}

/**
 * Use tenant-binding write path only when columns actually exist.
 * Stage B v4 can apply without gated v3 — do not treat version>=3 alone as tenant-ready.
 */
export function useTenantBindingWrites() {
  return hasTenantColumns("tasks");
}

/** Stage B user-state writes use SQLite transactions + WAL — fail closed on error. */
export const CONTROL_CENTER_USER_STATE_ATOMIC_WRITE = true;

/**
 * Run fn inside BEGIN/COMMIT; ROLLBACK on throw.
 * @template T
 * @param {() => T} fn
 * @returns {T}
 */
export function withUserStateTransaction(fn) {
  const d = getDbInternal();
  d.exec("BEGIN");
  try {
    const result = fn();
    d.exec("COMMIT");
    return result;
  } catch (e) {
    try {
      d.exec("ROLLBACK");
    } catch {
      /* */
    }
    throw e;
  }
}

/**
 * @param {{ allowTenantSchemaV3?: boolean }} [opts]
 * TI-D6B v3 is gated: default boot does NOT apply 003 to live app.db.
 * Set RICK_TI_D6B_LIVE_DDL=1 or opts.allowTenantSchemaV3=true to apply.
 */
export function runMigrations(opts = {}) {
  const d = getDbInternal();
  const current = getSchemaVersion();
  const allowV3 =
    opts.allowTenantSchemaV3 === true || process.env.RICK_TI_D6B_LIVE_DDL === "1";
  const pending = migrations.filter((m) => {
    if (m.version <= current) return false;
    // Only TI-D6B v3 is gated — later Stage B+ migrations apply normally.
    if (m.version === 3 && !allowV3) return false;
    return true;
  });
  for (const m of pending) {
    d.exec("BEGIN");
    try {
      m.up(d);
      d.prepare(
        "INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)",
      ).run(m.version, m.name, new Date().toISOString());
      d.exec("COMMIT");
    } catch (e) {
      d.exec("ROLLBACK");
      throw e;
    }
  }
  return { from: current, to: getSchemaVersion(), applied: pending.map((m) => m.name) };
}

export function assertTenantSchemaReadyForBindingWrites() {
  const v = getSchemaVersion();
  if (v < 3) {
    throw new Error(
      "TENANT_SCHEMA_GATE: schema_migrations.version < 3 — tenant-aware binding writes refused",
    );
  }
}

export function settingGet(key, fallback = null) {
  const row = getDbInternal().prepare("SELECT value FROM settings WHERE key = ?").get(key);
  return row ? row.value : fallback;
}

export function settingSet(key, value) {
  getDbInternal()
    .prepare(
      `INSERT INTO settings (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    )
    .run(key, value);
}

export function insertSystemEvent(kind, detail = "") {
  getDbInternal()
    .prepare("INSERT INTO system_events (kind, detail, at) VALUES (?, ?, ?)")
    .run(kind, detail, new Date().toISOString());
}
