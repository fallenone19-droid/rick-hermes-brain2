# Run Identity

- **Stage:** `rick-tenant-isolation-verification-stage1` (sequence 605)
- **Letter:** TI-D2
- **RunId:** `da8bcb67`
- **Timestamp:** `2026-09-17T22-55-21Z`
- **Branch:** `cursor/ti-d2-app-db-schema-design-8b32`
- **Classification:** SENSITIVE_HUMAN_REQUIRED
- **AUTO_MERGE:** false

# Human Decision

```
DECISION = APPROVE TI-D2 APP.DB SCHEMA DESIGN ONLY
NO REAL DDL
NO REAL APP.DB MUTATION
NO MIGRATION EXECUTION
```

# Selected Pattern A/E

```
SELECTED_PATTERN = A_PLUS_E
PATTERN_A = projects, tasks, sessions, task_commands, approval_consumptions
  - nullable tenant_id
  - explicit tenant_binding_status
PATTERN_E = audit_events, receipts
  - Pattern A fields baseline
  - provenance side-table tenant_row_provenance DESIGNED for future D5
  - no historical provenance population under D2
```

# Global Tables

```
settings         = REMAIN_GLOBAL (no tenant columns)
login_attempts   = REMAIN_GLOBAL (no tenant columns)
system_events    = REMAIN_GLOBAL (no tenant columns)
schema_migrations = SCHEMA_META (no tenant columns; version write = D6 only)
```

# Target Schema

```
CURRENT_SCHEMA_VERSION = 2
TARGET_SCHEMA_VERSION  = 3
MIGRATION_VERSION      = 003_tenant_schema_design (design identifier only)
Tenant-relevant: projects, tasks, sessions, task_commands, audit_events, receipts, approval_consumptions
Modules: schema-design.ts, sqlite-schema-model.ts, sqlite-fixtures.ts,
         schema-compatibility.ts, schema-rollback-design.ts, binding-invariants.ts,
         d2-facade.ts, d2-dependency-audit.ts
```

# Binding Status Invariants

```
Allowed: LEGACY_UNBOUND | TENANT_BINDING_UNKNOWN | BOUND | QUARANTINED_LEGACY | RECONCILE_REQUIRED
BOUND => tenant_id IS NOT NULL
status != BOUND => tenant_id IS NULL
Default legacy = LEGACY_UNBOUND + NULL
Never default tenant_id = "rick"
BOUND is never the default
```

# Projects / Tasks / Task Commands

- Explicit `tenant_id` on each tenant-relevant row (not parent-join-only)
- `projects`: PK `id`; candidate UNIQUE(tenant_id, id); indexes (tenant_id, id), (tenant_id, name)
- `tasks`: PK `id`; composite FK design (tenant_id, project_id) → projects(tenant_id, id)
- `task_commands`: PK `id`; tenant-consistent project_id; indexes (tenant_id, lifecycle), (tenant_id, project_id)
- When both BOUND: child.tenant_id MUST equal parent.tenant_id
- Cross-tenant → RECONCILE_REQUIRED / reject
- Either side LEGACY_UNBOUND → not tenant-safe; MT fail-closed
- SQLite NULL FK bypass ≠ tenant proof

# Sessions

```
sessions.tenant_id NULLABLE + tenant_binding_status
Existing = LEGACY_UNBOUND
Cookie/sid/IP/user_agent/session existence ≠ tenant proof
Future BOUND requires sealed C1/C2A/C2B path later
D2 preserves invalidate-legacy option; no real session invalidation in D2
```

# Audit / Receipts

```
PATTERN_E baseline fields + empty provenance side-table design
SCHEMA_SUPPORTS_FUTURE_TENANT_PROVENANCE = YES
HISTORICAL_TENANT_OWNERSHIP_PROVEN = NO
AUDIT_HISTORY_REWRITE = NO
RECEIPT_HISTORY_REWRITE = NO
No retroactive stamp; no D2 population of provenance
```

# Approval Consumption D4 Wall

```
APPROVAL_KEY_SCHEMA_SHAPE = DESIGNED_IN_D2
APPROVAL_KEY_SEMANTICS = DEFERRED_TO_TI_D4
LEGACY_KEY_RECONCILIATION = DEFERRED_TO_TI_D5
Opaque token PK preserved — no rewrite
UNIQUE(tenant_id, stage_id, task_id, approval_id) = candidate SHAPE only — not final auth semantics
```

# Index Design

Tenant-aware indexes designed for tenant-relevant tables only (see TARGET_TABLE_DESIGNS).  
Not created on real app.db. NULL/legacy rows do not appear tenant-bound via indexes.

# FK Design

Composite tenant FK designs for tasks/task_commands → projects.  
NULL disables SQLite FK comparison — explicitly fail-closed for MT (not tenant proof).

# Synthetic Fixtures

Temp-only under `rick-ti-d2-fixtures-*`:
- schema v2 legacy, proposed v3
- all binding statuses
- parent/child same-tenant, cross-tenant, mixed bound/unbound
- legacy sessions, audit/receipt history, approval collisions
- empty provenance side-table
NO production paths / secrets / copied production records

# Schema Version Design

```
CURRENT=2 TARGET=3 MIGRATION=003_tenant_schema_design
realSchemaVersionWrite = false
No schema_migrations INSERT under D2
```

# Rollback Design

```
ROLLBACK MUST NOT WIDEN ACCESS
Prefer invalidate / quarantine / deny over shared access after metadata loss
boundRowsAfterDowngradeBecome = UNTRUSTED_FAIL_CLOSED
designRollbackSql = DESIGN ONLY
```

# Mixed-Version Design

Old reader + new schema / new reader + old schema / partial schema / mismatch / missing columns / unknown status → MT FAIL_CLOSED.  
Missing tenant columns NEVER mean default tenant = rick.

# D2 vs D3-D6 Boundary

```
TI_D2_APP_DB_SCHEMA_DESIGN = APPROVED
TI_D3..D6 = NOT_AUTHORIZED
REAL_DDL / REAL_APP_DB_MUTATION / REAL_SCHEMA_VERSION_WRITE = NO
Deny stubs throw BLOCKED_BY_TI_D6
```

# C2B Boundary

```
TI_C2B_DURABLE_PROPAGATION = DEFERRED_BLOCKED_BY_TI_D
d2ReopensC2B() = false
```

# Tests

```
TI_D2 smoke ≥108 (recorded 171 PASS)
npm run smoke:rick-tenant-data-migration-d2
npm run audit:rick-tenant-data-migration-d2
```

# Regressions

Required suite run after commit/push (see artifacts `ti-d2-regressions.log`).  
Includes security, autonomy, BOG, tenant C1/C2A, D1 smoke, handoff, AC.

# Scope Audit

```
D2_ONLY_BOUNDARY = PASS
D3_D6_BOUNDARY = PASS
C2B_BOUNDARY = PASS
No control-center tenant DDL
No forbidden C3–C5/E module dirs
```

# OpenAI Review

Pending live OpenAI Development Supervisor after this handoff is committed.  
Final binding recorded in `/opt/cursor/artifacts` only (no post-review tracked source edits).

# Exact Hash Binding

Filled after live OpenAI review in artifact output:
`REVIEWED_HEAD` / `REVIEWED_DIFF_HASH` / `FINAL_DIFF_HASH` / `HASH_MATCH`

# Real DB Mutation Evidence

```
REAL_APP_DB_MUTATION = NO
REAL_DDL_EXECUTED = NO
REAL_SCHEMA_VERSION_WRITE = NO
REAL_DB_HASH_UNCHANGED = YES (fixture harness checks)
REAL_SQLITE_SIDECAR_MUTATION = NO
control-center/migrations/index.js hash unchanged by D2 tests
```

# Security / Authority

```
TENANT_ISOLATION_VERIFIED = NO
BUSINESS_OPERATIONS_GATE = CLOSED
GATE_OPEN_DECISION_C = KEEP_CLOSED
LIVE_AUTHORITY_DECISION_D = NOT_AUTHORIZED
AUTHORITY_EXPANSION = NO
REAL_TENANT_MUTATIONS_EXECUTED = NO
```

# Merge State

```
PR_STATE = DRAFT / READY_FOR_HUMAN_MERGE (after OpenAI APPROVE)
MERGE_ELIGIBILITY = READY_FOR_HUMAN_MERGE only
AUTO_MERGE = false
STOP BEFORE MERGE
```

# Human Attention Required

**YES** — Michael reviews sensitive TI-D2 PR; merges manually if clean.

# Exact Next Action

1. Complete regressions + live OpenAI review (hash bind).
2. Michael reviews draft PR — **STOP BEFORE MERGE**.
3. Do **not** authorize TI-D3 / D4 / D5 / D6 / C2B / C3–C5 / E / F from this PR.
