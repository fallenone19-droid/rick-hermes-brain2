/**
 * SQLite via node:sqlite + simple migration runner.
 */
import { DatabaseSync } from "node:sqlite";
import { mkdirSync, existsSync, copyFileSync } from "node:fs";
import path from "node:path";
import { dataDir } from "./env.js";
import { migrations } from "../migrations/index.js";

let db;

export function getDb() {
  if (db) return db;
  const dir = dataDir();
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "app.db");
  db = new DatabaseSync(file);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  return db;
}

export function backupDb(reason = "pre-migrate") {
  const dir = dataDir();
  const src = path.join(dir, "app.db");
  if (!existsSync(src)) return null;
  const dest = path.join(dir, `app.backup.${reason}.${Date.now()}.db`);
  copyFileSync(src, dest);
  return dest;
}

export function getSchemaVersion() {
  const d = getDb();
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

export function runMigrations() {
  const d = getDb();
  const current = getSchemaVersion();
  const pending = migrations.filter((m) => m.version > current);
  if (pending.length) backupDb("migrate");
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

export function settingGet(key, fallback = null) {
  const row = getDb().prepare("SELECT value FROM settings WHERE key = ?").get(key);
  return row ? row.value : fallback;
}

export function settingSet(key, value) {
  getDb()
    .prepare(
      `INSERT INTO settings (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    )
    .run(key, value);
}

export function insertSecurityEvent(kind, detail = "") {
  getDb()
    .prepare(
      `INSERT INTO security_events (kind, detail, at) VALUES (?, ?, ?)`,
    )
    .run(kind, String(detail).slice(0, 500), new Date().toISOString());
}

export function insertSystemEvent(kind, detail = "") {
  getDb()
    .prepare(`INSERT INTO system_events (kind, detail, at) VALUES (?, ?, ?)`)
    .run(kind, String(detail).slice(0, 1000), new Date().toISOString());
}

export function closeDb() {
  if (db) {
    db.close();
    db = null;
  }
}
