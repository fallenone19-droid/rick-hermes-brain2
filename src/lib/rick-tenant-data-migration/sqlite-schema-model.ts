/**
 * TI-D2 — SQLite schema SQL DESIGN artifacts (never applied to real app.db).
 */
import {
  BINDING_STATUS_CHECK_SQL,
  BINDING_STATUS_ENUM_CHECK_SQL,
  PROVENANCE_SIDE_TABLE_DESIGN,
  TARGET_TABLE_DESIGNS,
  type TableSchemaDesign,
} from "./schema-design";

function columnSql(c: {
  name: string;
  type: string;
  nullable: boolean;
  primaryKey?: boolean;
  autoincrement?: boolean;
  defaultSql?: string;
}): string {
  const parts = [c.name, c.type];
  if (c.primaryKey) {
    parts.push("PRIMARY KEY");
    if (c.autoincrement) parts.push("AUTOINCREMENT");
  }
  if (!c.nullable && !c.primaryKey) parts.push("NOT NULL");
  if (c.defaultSql != null) parts.push(`DEFAULT ${c.defaultSql}`);
  return parts.join(" ");
}

export function designCreateTableSql(design: TableSchemaDesign): string {
  const cols = design.columns.map(columnSql);
  const checks = design.checkConstraints.map((c) => c);
  const body = [...cols, ...checks].join(",\n  ");
  return `CREATE TABLE IF NOT EXISTS ${design.table} (\n  ${body}\n);`;
}

export function designCreateIndexSql(design: TableSchemaDesign): string[] {
  return design.indexes.map((idx) => {
    const uniq = idx.unique ? "UNIQUE " : "";
    return `CREATE ${uniq}INDEX IF NOT EXISTS ${idx.name} ON ${idx.table} (${idx.columns.join(", ")});`;
  });
}

/** Design-only FK statements — documented; SQLite composite FK optional under D6. */
export function designForeignKeyNotes(design: TableSchemaDesign): string[] {
  return design.foreignKeys.map(
    (fk) =>
      `-- DESIGN FK ${fk.name}: (${fk.columns.join(",")}) -> ${fk.referencesTable}(${fk.referencesColumns.join(",")}) — ${fk.notes}`,
  );
}

export function designV2LegacySchemaSql(): string {
  // Mirrors control-center/migrations 001+002 without tenant columns
  return `
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  notes TEXT,
  project_id TEXT,
  status TEXT NOT NULL,
  queue_position INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  notes TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  sid TEXT PRIMARY KEY,
  user_agent TEXT,
  ip TEXT,
  created_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  revoked_at TEXT
);
CREATE TABLE IF NOT EXISTS login_attempts (
  ip TEXT PRIMARY KEY,
  failures INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT
);
CREATE TABLE IF NOT EXISTS audit_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  target TEXT,
  detail TEXT,
  ip TEXT
);
CREATE TABLE IF NOT EXISTS receipts (
  id TEXT PRIMARY KEY,
  at TEXT NOT NULL,
  action TEXT NOT NULL,
  target TEXT,
  requested INTEGER NOT NULL DEFAULT 0,
  attempted INTEGER NOT NULL DEFAULT 0,
  verified INTEGER NOT NULL DEFAULT 0,
  verified_at TEXT,
  detail TEXT
);
CREATE TABLE IF NOT EXISTS approval_consumptions (
  token TEXT PRIMARY KEY,
  stage_id TEXT NOT NULL,
  task_id TEXT,
  approval_id TEXT,
  consumed_at TEXT NOT NULL,
  actor TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS system_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  detail TEXT,
  at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS task_commands (
  id TEXT PRIMARY KEY,
  project_id TEXT,
  raw_text TEXT NOT NULL,
  interpreted_goal TEXT NOT NULL,
  sensitivity TEXT NOT NULL,
  lifecycle TEXT NOT NULL,
  plan_json TEXT NOT NULL,
  assigned_agents_json TEXT NOT NULL,
  current_step TEXT NOT NULL,
  child_workers_json TEXT NOT NULL,
  model_provider TEXT,
  model_id TEXT,
  tests_status TEXT NOT NULL,
  openai_review_state TEXT NOT NULL,
  repair_cycle INTEGER NOT NULL DEFAULT 0,
  artifacts_json TEXT NOT NULL,
  receipts_json TEXT NOT NULL,
  warnings_json TEXT NOT NULL,
  human_attention_required INTEGER NOT NULL DEFAULT 0,
  human_attention_reason TEXT,
  completion_result TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  applied_at TEXT NOT NULL
);
`.trim();
}

export function designV3TenantSchemaSql(opts?: {
  includeProvenanceSideTable?: boolean;
  enableForeignKeys?: boolean;
}): string {
  const includeProv = opts?.includeProvenanceSideTable ?? true;
  const parts: string[] = [];

  // Global tables unchanged
  for (const t of ["settings", "login_attempts", "system_events", "schema_migrations"]) {
    parts.push(designCreateTableSql(TARGET_TABLE_DESIGNS[t]));
  }

  // Tenant-relevant with Pattern A/E columns
  for (const t of [
    "projects",
    "tasks",
    "sessions",
    "task_commands",
    "audit_events",
    "receipts",
    "approval_consumptions",
  ]) {
    parts.push(designCreateTableSql(TARGET_TABLE_DESIGNS[t]));
    parts.push(...designCreateIndexSql(TARGET_TABLE_DESIGNS[t]));
    parts.push(...designForeignKeyNotes(TARGET_TABLE_DESIGNS[t]));
  }

  if (includeProv) {
    parts.push(designCreateTableSql(PROVENANCE_SIDE_TABLE_DESIGN));
    parts.push(...designCreateIndexSql(PROVENANCE_SIDE_TABLE_DESIGN));
  }

  if (opts?.enableForeignKeys) {
    parts.unshift("PRAGMA foreign_keys = ON;");
  }

  return parts.join("\n");
}

/** Design-only ALTER statements that D6 would apply — NEVER execute on real app.db from D2 API. */
export function designMigration003AlterSql(): string {
  const tenantRelevant = [
    "projects",
    "tasks",
    "sessions",
    "task_commands",
    "audit_events",
    "receipts",
    "approval_consumptions",
  ];
  const lines: string[] = [
    "-- DESIGN ONLY — TI-D6 execution required. D2 MUST NOT run this against real app.db.",
    `-- MIGRATION_VERSION = 003_tenant_schema_design`,
  ];
  for (const t of tenantRelevant) {
    lines.push(
      `ALTER TABLE ${t} ADD COLUMN tenant_id TEXT;`,
      `ALTER TABLE ${t} ADD COLUMN tenant_binding_status TEXT NOT NULL DEFAULT 'LEGACY_UNBOUND';`,
    );
  }
  lines.push(
    `-- CHECK design: ${BINDING_STATUS_CHECK_SQL.replace(/\s+/g, " ")}`,
    `-- ENUM design: ${BINDING_STATUS_ENUM_CHECK_SQL.replace(/\s+/g, " ")}`,
  );
  for (const t of tenantRelevant) {
    lines.push(...designCreateIndexSql(TARGET_TABLE_DESIGNS[t]));
  }
  lines.push(
    "-- schema_migrations INSERT is TI-D6 only — not included as executable D2 API",
  );
  return lines.join("\n");
}

export function listDesignedSchemaDiff(): {
  table: string;
  addedColumns: string[];
  remainsGlobal: boolean;
}[] {
  return Object.values(TARGET_TABLE_DESIGNS).map((d) => ({
    table: d.table,
    addedColumns: d.tenantColumnsAdded
      ? ["tenant_id", "tenant_binding_status"]
      : [],
    remainsGlobal: d.scope === "GLOBAL",
  }));
}
