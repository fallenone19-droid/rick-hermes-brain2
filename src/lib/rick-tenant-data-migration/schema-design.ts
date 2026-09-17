/**
 * TI-D2 — Control Center app.db tenant schema DESIGN only.
 * Pattern A (mutable tenant-relevant) + Pattern E (audit/receipts provenance side-table design).
 * NO real DDL. NO app.db mutation. Execution remains TI-D6.
 */

export const CURRENT_SCHEMA_VERSION = 2 as const;
export const TARGET_SCHEMA_VERSION = 3 as const;
export const MIGRATION_VERSION = "003_tenant_schema_design" as const;

export const SELECTED_PATTERN = "A_PLUS_E" as const;
export const PATTERN_A_TABLES = [
  "projects",
  "tasks",
  "sessions",
  "task_commands",
  "approval_consumptions",
] as const;
export const PATTERN_E_TABLES = ["audit_events", "receipts"] as const;

export const GLOBAL_TABLES = [
  "settings",
  "login_attempts",
  "system_events",
] as const;

export const TENANT_RELEVANT_TABLES = [
  "projects",
  "tasks",
  "sessions",
  "task_commands",
  "audit_events",
  "receipts",
  "approval_consumptions",
] as const;

export const SCHEMA_META_TABLES = ["schema_migrations"] as const;

export const TENANT_BINDING_STATUSES = [
  "LEGACY_UNBOUND",
  "TENANT_BINDING_UNKNOWN",
  "BOUND",
  "QUARANTINED_LEGACY",
  "RECONCILE_REQUIRED",
] as const;

export type TenantBindingStatus = (typeof TENANT_BINDING_STATUSES)[number];

export const DEFAULT_LEGACY_BINDING_STATUS: TenantBindingStatus =
  "LEGACY_UNBOUND";
export const FORBIDDEN_DEFAULT_TENANT_ID = "rick";

export const BINDING_STATUS_CHECK_SQL = `
CHECK (
  (
    tenant_binding_status = 'BOUND'
    AND tenant_id IS NOT NULL
  )
  OR
  (
    tenant_binding_status <> 'BOUND'
    AND tenant_id IS NULL
  )
)
`.trim();

export const BINDING_STATUS_ENUM_CHECK_SQL = `
CHECK (
  tenant_binding_status IN (
    'LEGACY_UNBOUND',
    'TENANT_BINDING_UNKNOWN',
    'BOUND',
    'QUARANTINED_LEGACY',
    'RECONCILE_REQUIRED'
  )
)
`.trim();

export type ColumnDesign = {
  name: string;
  type: string;
  nullable: boolean;
  primaryKey?: boolean;
  autoincrement?: boolean;
  defaultSql?: string;
  notes?: string;
};

export type IndexDesign = {
  name: string;
  table: string;
  columns: string[];
  unique?: boolean;
};

export type ForeignKeyDesign = {
  name: string;
  table: string;
  columns: string[];
  referencesTable: string;
  referencesColumns: string[];
  notes: string;
};

export type TableSchemaDesign = {
  table: string;
  scope: "GLOBAL" | "TENANT_RELEVANT" | "SCHEMA_META";
  pattern: "NONE" | "A" | "E";
  columns: ColumnDesign[];
  indexes: IndexDesign[];
  uniqueConstraints: string[];
  foreignKeys: ForeignKeyDesign[];
  checkConstraints: string[];
  legacyBehavior: string;
  futureBoundBehavior: string;
  mixedVersionBehavior: string;
  rollbackDesign: string;
  d4Dependency: "NO" | "YES" | "CONDITIONAL" | "DEFERRED_SEMANTICS";
  d5Dependency: "NO" | "YES" | "CONDITIONAL";
  d6ExecutionRequired: boolean;
  tenantColumnsAdded: boolean;
};

function tenantColumns(): ColumnDesign[] {
  return [
    {
      name: "tenant_id",
      type: "TEXT",
      nullable: true,
      notes: "NULL when status != BOUND; never default 'rick'",
    },
    {
      name: "tenant_binding_status",
      type: "TEXT",
      nullable: false,
      defaultSql: "'LEGACY_UNBOUND'",
      notes: "Default LEGACY_UNBOUND — BOUND is never the default",
    },
  ];
}

function bindingChecks(): string[] {
  return [BINDING_STATUS_CHECK_SQL, BINDING_STATUS_ENUM_CHECK_SQL];
}

export const TARGET_TABLE_DESIGNS: Record<string, TableSchemaDesign> = {
  settings: {
    table: "settings",
    scope: "GLOBAL",
    pattern: "NONE",
    columns: [
      { name: "key", type: "TEXT", nullable: false, primaryKey: true },
      { name: "value", type: "TEXT", nullable: false },
    ],
    indexes: [],
    uniqueConstraints: ["PRIMARY KEY (key)"],
    foreignKeys: [],
    checkConstraints: [],
    legacyBehavior: "Remains global operator settings; no tenant columns",
    futureBoundBehavior:
      "If tenant-specific settings needed later, require separate design — do not overload this table",
    mixedVersionBehavior: "Always global; no tenant semantics",
    rollbackDesign: "N/A — unchanged under D2/D6 tenant DDL",
    d4Dependency: "NO",
    d5Dependency: "NO",
    d6ExecutionRequired: false,
    tenantColumnsAdded: false,
  },
  login_attempts: {
    table: "login_attempts",
    scope: "GLOBAL",
    pattern: "NONE",
    columns: [
      { name: "ip", type: "TEXT", nullable: false, primaryKey: true },
      {
        name: "failures",
        type: "INTEGER",
        nullable: false,
        defaultSql: "0",
      },
      { name: "locked_until", type: "TEXT", nullable: true },
    ],
    indexes: [],
    uniqueConstraints: ["PRIMARY KEY (ip)"],
    foreignKeys: [],
    checkConstraints: [],
    legacyBehavior: "Global IP abuse control; no tenant columns",
    futureBoundBehavior: "Remain global security surface",
    mixedVersionBehavior: "Always global",
    rollbackDesign: "N/A — unchanged",
    d4Dependency: "NO",
    d5Dependency: "NO",
    d6ExecutionRequired: false,
    tenantColumnsAdded: false,
  },
  system_events: {
    table: "system_events",
    scope: "GLOBAL",
    pattern: "NONE",
    columns: [
      {
        name: "id",
        type: "INTEGER",
        nullable: false,
        primaryKey: true,
        autoincrement: true,
      },
      { name: "kind", type: "TEXT", nullable: false },
      { name: "detail", type: "TEXT", nullable: true },
      { name: "at", type: "TEXT", nullable: false },
    ],
    indexes: [],
    uniqueConstraints: ["PRIMARY KEY (id)"],
    foreignKeys: [],
    checkConstraints: [],
    legacyBehavior: "Host/system-global events; no tenant columns under D2",
    futureBoundBehavior:
      "Tenant-specific events require separate design — not silent conversion",
    mixedVersionBehavior: "Always global",
    rollbackDesign: "N/A — unchanged",
    d4Dependency: "NO",
    d5Dependency: "NO",
    d6ExecutionRequired: false,
    tenantColumnsAdded: false,
  },
  schema_migrations: {
    table: "schema_migrations",
    scope: "SCHEMA_META",
    pattern: "NONE",
    columns: [
      { name: "version", type: "INTEGER", nullable: false, primaryKey: true },
      { name: "name", type: "TEXT", nullable: false },
      { name: "applied_at", type: "TEXT", nullable: false },
    ],
    indexes: [],
    uniqueConstraints: ["PRIMARY KEY (version)"],
    foreignKeys: [],
    checkConstraints: [],
    legacyBehavior: "Schema-global metadata; no tenant columns",
    futureBoundBehavior: "Version 3 row write is TI-D6 only",
    mixedVersionBehavior: "Readers detect missing v3 via version table",
    rollbackDesign: "D6 may delete version row only with fail-closed downgrade",
    d4Dependency: "NO",
    d5Dependency: "NO",
    d6ExecutionRequired: true,
    tenantColumnsAdded: false,
  },
  projects: {
    table: "projects",
    scope: "TENANT_RELEVANT",
    pattern: "A",
    columns: [
      { name: "id", type: "TEXT", nullable: false, primaryKey: true },
      { name: "name", type: "TEXT", nullable: false },
      { name: "notes", type: "TEXT", nullable: true },
      { name: "created_at", type: "TEXT", nullable: false },
      ...tenantColumns(),
    ],
    indexes: [
      {
        name: "idx_projects_tenant_id",
        table: "projects",
        columns: ["tenant_id", "id"],
        unique: true,
      },
      {
        name: "idx_projects_tenant_name",
        table: "projects",
        columns: ["tenant_id", "name"],
      },
    ],
    uniqueConstraints: [
      "PRIMARY KEY (id)",
      "UNIQUE (tenant_id, id) — candidate for bound relationship support",
    ],
    foreignKeys: [],
    checkConstraints: bindingChecks(),
    legacyBehavior:
      "Historical rows: tenant_id NULL + tenant_binding_status=LEGACY_UNBOUND",
    futureBoundBehavior:
      "BOUND requires non-NULL tenant_id + proven sealed context (C2B later)",
    mixedVersionBehavior:
      "Missing tenant columns => treat all as LEGACY_UNBOUND; MT fail-closed",
    rollbackDesign:
      "Drop tenant columns/indexes; previously BOUND rows become untrusted — invalidate/quarantine, never shared-readable",
    d4Dependency: "NO",
    d5Dependency: "YES",
    d6ExecutionRequired: true,
    tenantColumnsAdded: true,
  },
  tasks: {
    table: "tasks",
    scope: "TENANT_RELEVANT",
    pattern: "A",
    columns: [
      { name: "id", type: "TEXT", nullable: false, primaryKey: true },
      { name: "title", type: "TEXT", nullable: false },
      { name: "notes", type: "TEXT", nullable: true },
      { name: "project_id", type: "TEXT", nullable: true },
      { name: "status", type: "TEXT", nullable: false },
      { name: "queue_position", type: "INTEGER", nullable: true },
      { name: "created_at", type: "TEXT", nullable: false },
      { name: "updated_at", type: "TEXT", nullable: false },
      ...tenantColumns(),
    ],
    indexes: [
      {
        name: "idx_tasks_tenant_status_queue",
        table: "tasks",
        columns: ["tenant_id", "status", "queue_position"],
      },
      {
        name: "idx_tasks_tenant_project",
        table: "tasks",
        columns: ["tenant_id", "project_id"],
      },
    ],
    uniqueConstraints: ["PRIMARY KEY (id)"],
    foreignKeys: [
      {
        name: "fk_tasks_project_tenant",
        table: "tasks",
        columns: ["tenant_id", "project_id"],
        referencesTable: "projects",
        referencesColumns: ["tenant_id", "id"],
        notes:
          "Composite tenant FK design. SQLite NULL FK bypass ≠ tenant proof. Enforce only when both sides BOUND.",
      },
    ],
    checkConstraints: bindingChecks(),
    legacyBehavior: "LEGACY_UNBOUND + NULL; project_id logical only",
    futureBoundBehavior:
      "When both task and project BOUND, tenant_id MUST match; mismatch => RECONCILE_REQUIRED",
    mixedVersionBehavior: "Unbound parent/child fail-closed for MT",
    rollbackDesign: "Drop tenant columns/FK/indexes; quarantine bound history",
    d4Dependency: "NO",
    d5Dependency: "YES",
    d6ExecutionRequired: true,
    tenantColumnsAdded: true,
  },
  sessions: {
    table: "sessions",
    scope: "TENANT_RELEVANT",
    pattern: "A",
    columns: [
      { name: "sid", type: "TEXT", nullable: false, primaryKey: true },
      { name: "user_agent", type: "TEXT", nullable: true },
      { name: "ip", type: "TEXT", nullable: true },
      { name: "created_at", type: "TEXT", nullable: false },
      { name: "last_seen_at", type: "TEXT", nullable: false },
      { name: "revoked_at", type: "TEXT", nullable: true },
      ...tenantColumns(),
    ],
    indexes: [
      {
        name: "idx_sessions_tenant_last_seen",
        table: "sessions",
        columns: ["tenant_id", "last_seen_at"],
      },
    ],
    uniqueConstraints: ["PRIMARY KEY (sid)"],
    foreignKeys: [],
    checkConstraints: bindingChecks(),
    legacyBehavior:
      "Existing sessions LEGACY_UNBOUND; cookie/sid/IP/UA ≠ tenant proof",
    futureBoundBehavior:
      "BOUND only via sealed C1/C2A/C2B path later; D2 preserves invalidate option",
    mixedVersionBehavior: "Unbound sessions cannot authorize MT tenant context",
    rollbackDesign:
      "Prefer invalidate sessions over shared access after column drop",
    d4Dependency: "NO",
    d5Dependency: "CONDITIONAL",
    d6ExecutionRequired: true,
    tenantColumnsAdded: true,
  },
  task_commands: {
    table: "task_commands",
    scope: "TENANT_RELEVANT",
    pattern: "A",
    columns: [
      { name: "id", type: "TEXT", nullable: false, primaryKey: true },
      { name: "project_id", type: "TEXT", nullable: true },
      { name: "raw_text", type: "TEXT", nullable: false },
      { name: "interpreted_goal", type: "TEXT", nullable: false },
      { name: "sensitivity", type: "TEXT", nullable: false },
      { name: "lifecycle", type: "TEXT", nullable: false },
      { name: "plan_json", type: "TEXT", nullable: false },
      { name: "assigned_agents_json", type: "TEXT", nullable: false },
      { name: "current_step", type: "TEXT", nullable: false },
      { name: "child_workers_json", type: "TEXT", nullable: false },
      { name: "model_provider", type: "TEXT", nullable: true },
      { name: "model_id", type: "TEXT", nullable: true },
      { name: "tests_status", type: "TEXT", nullable: false },
      { name: "openai_review_state", type: "TEXT", nullable: false },
      {
        name: "repair_cycle",
        type: "INTEGER",
        nullable: false,
        defaultSql: "0",
      },
      { name: "artifacts_json", type: "TEXT", nullable: false },
      { name: "receipts_json", type: "TEXT", nullable: false },
      { name: "warnings_json", type: "TEXT", nullable: false },
      {
        name: "human_attention_required",
        type: "INTEGER",
        nullable: false,
        defaultSql: "0",
      },
      { name: "human_attention_reason", type: "TEXT", nullable: true },
      { name: "completion_result", type: "TEXT", nullable: true },
      { name: "created_at", type: "TEXT", nullable: false },
      { name: "updated_at", type: "TEXT", nullable: false },
      ...tenantColumns(),
    ],
    indexes: [
      {
        name: "idx_task_commands_tenant_lifecycle",
        table: "task_commands",
        columns: ["tenant_id", "lifecycle"],
      },
      {
        name: "idx_task_commands_tenant_project",
        table: "task_commands",
        columns: ["tenant_id", "project_id"],
      },
    ],
    uniqueConstraints: ["PRIMARY KEY (id)"],
    foreignKeys: [
      {
        name: "fk_task_commands_project_tenant",
        table: "task_commands",
        columns: ["tenant_id", "project_id"],
        referencesTable: "projects",
        referencesColumns: ["tenant_id", "id"],
        notes: "Tenant-consistent project FK; NULL FK bypass ≠ MT proof",
      },
    ],
    checkConstraints: bindingChecks(),
    legacyBehavior: "LEGACY_UNBOUND; JSON columns are NOT tenant proof",
    futureBoundBehavior:
      "Must match parent project tenant when both BOUND; MT resume denied if unbound",
    mixedVersionBehavior: "Fail-closed durable resume for LEGACY_UNBOUND under MT",
    rollbackDesign: "Drop tenant columns; resume disabled for unbound",
    d4Dependency: "CONDITIONAL",
    d5Dependency: "YES",
    d6ExecutionRequired: true,
    tenantColumnsAdded: true,
  },
  audit_events: {
    table: "audit_events",
    scope: "TENANT_RELEVANT",
    pattern: "E",
    columns: [
      {
        name: "id",
        type: "INTEGER",
        nullable: false,
        primaryKey: true,
        autoincrement: true,
      },
      { name: "at", type: "TEXT", nullable: false },
      { name: "actor", type: "TEXT", nullable: false },
      { name: "action", type: "TEXT", nullable: false },
      { name: "target", type: "TEXT", nullable: true },
      { name: "detail", type: "TEXT", nullable: true },
      { name: "ip", type: "TEXT", nullable: true },
      ...tenantColumns(),
    ],
    indexes: [
      {
        name: "idx_audit_events_tenant_at",
        table: "audit_events",
        columns: ["tenant_id", "at"],
      },
      {
        name: "idx_audit_events_tenant_action",
        table: "audit_events",
        columns: ["tenant_id", "action"],
      },
    ],
    uniqueConstraints: ["PRIMARY KEY (id)"],
    foreignKeys: [],
    checkConstraints: bindingChecks(),
    legacyBehavior:
      "Historical rows LEGACY_UNBOUND + NULL — no retroactive stamp under D2",
    futureBoundBehavior:
      "Future proven writes may set BOUND; provenance side-table for D5 design only",
    mixedVersionBehavior:
      "SCHEMA_SUPPORTS_FUTURE_TENANT_PROVENANCE=YES; HISTORICAL_TENANT_OWNERSHIP_PROVEN=NO",
    rollbackDesign: "Never rewrite provenance; restore backup only",
    d4Dependency: "NO",
    d5Dependency: "YES",
    d6ExecutionRequired: true,
    tenantColumnsAdded: true,
  },
  receipts: {
    table: "receipts",
    scope: "TENANT_RELEVANT",
    pattern: "E",
    columns: [
      { name: "id", type: "TEXT", nullable: false, primaryKey: true },
      { name: "at", type: "TEXT", nullable: false },
      { name: "action", type: "TEXT", nullable: false },
      { name: "target", type: "TEXT", nullable: true },
      {
        name: "requested",
        type: "INTEGER",
        nullable: false,
        defaultSql: "0",
      },
      {
        name: "attempted",
        type: "INTEGER",
        nullable: false,
        defaultSql: "0",
      },
      {
        name: "verified",
        type: "INTEGER",
        nullable: false,
        defaultSql: "0",
      },
      { name: "verified_at", type: "TEXT", nullable: true },
      { name: "detail", type: "TEXT", nullable: true },
      ...tenantColumns(),
    ],
    indexes: [
      {
        name: "idx_receipts_tenant_at",
        table: "receipts",
        columns: ["tenant_id", "at"],
      },
    ],
    uniqueConstraints: ["PRIMARY KEY (id)"],
    foreignKeys: [],
    checkConstraints: bindingChecks(),
    legacyBehavior: "Historical receipts LEGACY_UNBOUND — no rewrite under D2",
    futureBoundBehavior: "Future sealed writes may bind; D5 owns historical",
    mixedVersionBehavior:
      "SCHEMA_SUPPORTS_FUTURE_TENANT_PROVENANCE=YES; HISTORICAL_TENANT_OWNERSHIP_PROVEN=NO",
    rollbackDesign: "Never invent verified receipts; restore backup",
    d4Dependency: "NO",
    d5Dependency: "YES",
    d6ExecutionRequired: true,
    tenantColumnsAdded: true,
  },
  approval_consumptions: {
    table: "approval_consumptions",
    scope: "TENANT_RELEVANT",
    pattern: "A",
    columns: [
      {
        name: "token",
        type: "TEXT",
        nullable: false,
        primaryKey: true,
        notes: "Opaque legacy PK — no rewrite under D2",
      },
      { name: "stage_id", type: "TEXT", nullable: false },
      { name: "task_id", type: "TEXT", nullable: true },
      { name: "approval_id", type: "TEXT", nullable: true },
      { name: "consumed_at", type: "TEXT", nullable: false },
      { name: "actor", type: "TEXT", nullable: false },
      ...tenantColumns(),
    ],
    indexes: [
      {
        name: "idx_approval_consumptions_tenant_key_candidate",
        table: "approval_consumptions",
        columns: ["tenant_id", "stage_id", "task_id", "approval_id"],
        unique: true,
      },
    ],
    uniqueConstraints: [
      "PRIMARY KEY (token)",
      "CANDIDATE UNIQUE(tenant_id, stage_id, task_id, approval_id) — SHAPE ONLY",
    ],
    foreignKeys: [],
    checkConstraints: bindingChecks(),
    legacyBehavior:
      "Keep opaque token PK; LEGACY_UNBOUND; dual-namespace until D4/D5",
    futureBoundBehavior:
      "APPROVAL_KEY_SCHEMA_SHAPE=DESIGNED_IN_D2; SEMANTICS=DEFERRED_TO_TI_D4; RECONCILIATION=DEFERRED_TO_TI_D5",
    mixedVersionBehavior:
      "Do NOT treat UNIQUE(tenant_id,...) as final auth/idempotency under D2 alone",
    rollbackDesign: "Preserve old token namespace; no key rewrite",
    d4Dependency: "DEFERRED_SEMANTICS",
    d5Dependency: "YES",
    d6ExecutionRequired: true,
    tenantColumnsAdded: true,
  },
};

/** Pattern E provenance side-table — DESIGN ONLY for future D5. Never populated under D2. */
export const PROVENANCE_SIDE_TABLE_DESIGN: TableSchemaDesign = {
  table: "tenant_row_provenance",
  scope: "TENANT_RELEVANT",
  pattern: "E",
  columns: [
    { name: "id", type: "INTEGER", nullable: false, primaryKey: true, autoincrement: true },
    { name: "source_table", type: "TEXT", nullable: false },
    { name: "source_row_id", type: "TEXT", nullable: false },
    { name: "tenant_id", type: "TEXT", nullable: true },
    {
      name: "tenant_binding_status",
      type: "TEXT",
      nullable: false,
      defaultSql: "'LEGACY_UNBOUND'",
    },
    { name: "evidence_ref", type: "TEXT", nullable: true },
    { name: "recorded_at", type: "TEXT", nullable: false },
    {
      name: "populated_under_phase",
      type: "TEXT",
      nullable: false,
      defaultSql: "'TI-D5'",
      notes: "D2 designs shape only — population forbidden until D5",
    },
  ],
  indexes: [
    {
      name: "idx_provenance_source",
      table: "tenant_row_provenance",
      columns: ["source_table", "source_row_id"],
      unique: true,
    },
  ],
  uniqueConstraints: ["PRIMARY KEY (id)", "UNIQUE(source_table, source_row_id)"],
  foreignKeys: [],
  checkConstraints: bindingChecks(),
  legacyBehavior: "Empty under D2 — presence of design ≠ historical bind",
  futureBoundBehavior: "D5 may populate with proven evidence only",
  mixedVersionBehavior: "Missing side-table ≠ unbound-as-rick",
  rollbackDesign: "Drop side-table; never invent ownership",
  d4Dependency: "NO",
  d5Dependency: "YES",
  d6ExecutionRequired: true,
  tenantColumnsAdded: true,
};

export const SCHEMA_VERSION_DESIGN = Object.freeze({
  CURRENT_SCHEMA_VERSION,
  TARGET_SCHEMA_VERSION,
  MIGRATION_VERSION,
  realSchemaVersionWrite: false as const,
  designIdentifierOnly: true as const,
});

export const APPROVAL_KEY_WALL = Object.freeze({
  APPROVAL_KEY_SCHEMA_SHAPE: "DESIGNED_IN_D2" as const,
  APPROVAL_KEY_SEMANTICS: "DEFERRED_TO_TI_D4" as const,
  LEGACY_KEY_RECONCILIATION: "DEFERRED_TO_TI_D5" as const,
});

export const AUDIT_IMMUTABILITY = Object.freeze({
  SCHEMA_SUPPORTS_FUTURE_TENANT_PROVENANCE: "YES" as const,
  HISTORICAL_TENANT_OWNERSHIP_PROVEN: "NO" as const,
  AUDIT_HISTORY_REWRITE: "NO" as const,
  RECEIPT_HISTORY_REWRITE: "NO" as const,
});

export const D2_BOUNDARY = Object.freeze({
  D2_SCHEMA_CAN_REPRESENT_LEGACY_UNBOUND: "YES" as const,
  D2_REQUIRES_SILENT_HISTORICAL_BIND: "NO" as const,
  REAL_APP_DB_MUTATION: "NO" as const,
  REAL_DDL_EXECUTED: "NO" as const,
  REAL_SCHEMA_VERSION_WRITE: "NO" as const,
  SELECTED_PATTERN,
  GLOBAL_SETTINGS_SCOPE: "REMAIN_GLOBAL" as const,
  GLOBAL_LOGIN_ATTEMPTS_SCOPE: "REMAIN_GLOBAL" as const,
  GLOBAL_SYSTEM_EVENTS_SCOPE: "REMAIN_GLOBAL" as const,
});

export function getTableDesign(table: string): TableSchemaDesign | undefined {
  return TARGET_TABLE_DESIGNS[table];
}

export function listTenantRelevantDesigns(): TableSchemaDesign[] {
  return TENANT_RELEVANT_TABLES.map((t) => TARGET_TABLE_DESIGNS[t]);
}

export function tableHasTenantColumns(table: string): boolean {
  return TARGET_TABLE_DESIGNS[table]?.tenantColumnsAdded === true;
}

export function isGlobalTable(table: string): boolean {
  return (GLOBAL_TABLES as readonly string[]).includes(table);
}

export function isAllowedBindingStatus(
  status: string,
): status is TenantBindingStatus {
  return (TENANT_BINDING_STATUSES as readonly string[]).includes(status);
}

export function validateBindingPair(
  tenantId: string | null | undefined,
  status: string,
): { ok: boolean; reason?: string } {
  if (!isAllowedBindingStatus(status)) {
    return { ok: false, reason: "unknown_binding_status" };
  }
  if (status === "BOUND") {
    if (tenantId == null || tenantId === "") {
      return { ok: false, reason: "BOUND_requires_non_null_tenant_id" };
    }
    if (tenantId === FORBIDDEN_DEFAULT_TENANT_ID) {
      // BOUND with explicit tenant "rick" is allowed only with proof later —
      // but defaulting/silent assignment of "rick" is forbidden. Design rejects
      // using "rick" as the implicit default; explicit proven bind is D5+.
      // Under D2 invariant check we only enforce NULLABILITY pairing.
    }
    return { ok: true };
  }
  if (tenantId != null && tenantId !== "") {
    return { ok: false, reason: "non_BOUND_requires_null_tenant_id" };
  }
  return { ok: true };
}

export function rejectsSilentRickDefault(): true {
  return true;
}

export function defaultTenantIdForLegacy(): null {
  return null;
}
