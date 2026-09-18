# TI-D6B HUMAN DECISION PACKET — CONTROL CENTER app.db SCHEMA MIGRATION ONLY

**Status:** WAITING_HUMAN  
**Stage:** `rick-tenant-isolation-verification-stage1` (sequence 605)  
**Classification:** SENSITIVE_HUMAN_REQUIRED  
**Prepared:** 2026-09-18 (post TI-D6A PASS / PR #155 merge)  
**Prerequisite:** TI-A APPROVED · TI-B PASS · TI-C1 PASS · TI-C2A PASS · TI-C2B = `DEFERRED_BLOCKED_BY_TI_D` · TI-D1–D5 PASS · **TI-D6A PASS** · `TENANT_ISOLATION_VERIFIED=NO`

```
TI_D1_STATUS                       = PASS
TI_D2_STATUS                       = PASS
TI_D3_STATUS                       = PASS
TI_D4_STATUS                       = PASS
TI_D5_STATUS                       = PASS
TI_D6A_STATUS                      = PASS
TI_D6A_CLOSEOUT_STATUS             = PASS
TI_D6A_AUTHORIZATION               = APPROVED_BACKUP_MARKERS_ONLY
TI_D6B_STATUS                      = NOT_AUTHORIZED
TI_D6C_STATUS                      = NOT_AUTHORIZED
TI_D6D_STATUS                      = NOT_AUTHORIZED
TI_D6E_STATUS                      = NOT_AUTHORIZED
TI_D6_MIGRATION_EXECUTION          = NOT_AUTHORIZED
TI_C2B_DURABLE_PROPAGATION         = DEFERRED_BLOCKED_BY_TI_D
TENANT_ISOLATION_VERIFIED          = NO
BUSINESS_OPERATIONS_GATE           = CLOSED
GATE_OPEN_DECISION_C               = KEEP_CLOSED
LIVE_AUTHORITY_DECISION_D          = NOT_AUTHORIZED
AUTHORITY_EXPANSION                = NO
REAL_APP_DB_SCHEMA_MUTATION        = would become YES only under authorized D6B
REAL_HERMES_REPARTITION            = NO (D6C)
REAL_LEDGER_MIGRATION              = NO (D6D)
REAL_HISTORICAL_BACKFILL           = NO (D6E)
STAGE_605_STATUS                   = WAITING_HUMAN
HUMAN_ATTENTION_REQUIRED           = YES
AUTO_MERGE                         = false
```

---

## 0. Purpose (authorization packet ONLY)

TI-D6B would be the **first live Control Center `app.db` schema DDL** — adding tenant columns/indexes/check constraints designed in TI-D2. It does **not** assign historical ownership (that is TI-D6E).

```
THIS PACKET = REVIEW / AUTHORIZATION ONLY
TI_D6B_STATUS = NOT_AUTHORIZED (until named APPROVE_TI_D6B_*)
REAL_APP_DB_SCHEMA_MUTATION = would become YES only under authorized D6B
ROW_DATA_OWNERSHIP_REWRITE = FORBIDDEN under D6B
TI_D6E_HISTORICAL_BINDING = SEPARATE (not authorized by D6B)
```

**Do not treat this packet as permission to execute.**  
Approving D6A did **not** authorize D6B.

---

## 1. Exact live files

| Path | Role |
|---|---|
| `control-center/data/app.db` | Primary Control Center SQLite DB (gitignored live file) |
| `control-center/data/app.db-wal` | SQLite WAL sidecar (if present under WAL mode) |
| `control-center/data/app.db-shm` | SQLite shared-memory sidecar (if present) |

No other DB files. Hermes / ledger / recovery paths are **out of scope** for D6B.

---

## 2. Schema migration version

```
CURRENT_SCHEMA_VERSION (design) = 2
TARGET_SCHEMA_VERSION           = 3
MIGRATION_VERSION               = 003_tenant_schema_design
SELECTED_PATTERN                = A_PLUS_E
```

`schema_migrations` row write (version=3, name=`003_tenant_schema_design`) is part of D6B execution only after DDL succeeds and validates.

---

## 3. Exact DDL (from TI-D2 design — `designMigration003AlterSql`)

### 3.1 Columns added (Pattern A + Pattern E tables)

For each of: `projects`, `tasks`, `sessions`, `task_commands`, `audit_events`, `receipts`, `approval_consumptions`:

```sql
ALTER TABLE <table> ADD COLUMN tenant_id TEXT;
ALTER TABLE <table> ADD COLUMN tenant_binding_status TEXT NOT NULL DEFAULT 'LEGACY_UNBOUND';
```

**Critical:** `DEFAULT 'LEGACY_UNBOUND'` is a **binding-status default**, not a tenant ownership assignment. `tenant_id` remains `NULL`. Silent `tenant_id='rick'` is **FORBIDDEN**.

### 3.2 Check constraints (design — enforce on create/rebuild or via app validation)

```sql
CHECK (
  (tenant_binding_status = 'BOUND' AND tenant_id IS NOT NULL)
  OR
  (tenant_binding_status <> 'BOUND' AND tenant_id IS NULL)
)

CHECK (
  tenant_binding_status IN (
    'LEGACY_UNBOUND',
    'TENANT_BINDING_UNKNOWN',
    'BOUND',
    'QUARANTINED_LEGACY',
    'RECONCILE_REQUIRED'
  )
)
```

Note: SQLite `ALTER TABLE` cannot always add CHECK constraints to existing tables; D6B implementation must document whether CHECKs are applied via table rebuild, triggers, or application-layer enforcement with schema_migrations gate. Fail closed if chosen mechanism is incomplete.

### 3.3 Indexes (design)

| Index | Table | Columns |
|---|---|---|
| `idx_projects_tenant_id` | projects | (tenant_id, id) UNIQUE |
| `idx_projects_tenant_name` | projects | (tenant_id, name) |
| `idx_tasks_tenant_status_queue` | tasks | (tenant_id, status, queue_position) |
| `idx_tasks_tenant_project` | tasks | (tenant_id, project_id) |
| `idx_sessions_tenant_last_seen` | sessions | (tenant_id, last_seen_at) |
| `idx_task_commands_tenant_lifecycle` | task_commands | (tenant_id, lifecycle) |
| `idx_task_commands_tenant_project` | task_commands | (tenant_id, project_id) |
| `idx_audit_events_tenant_at` | audit_events | (tenant_id, at) |
| `idx_audit_events_tenant_action` | audit_events | (tenant_id, action) |
| `idx_receipts_tenant_at` | receipts | (tenant_id, at) |
| `idx_approval_consumptions_tenant_key_candidate` | approval_consumptions | (tenant_id, …) |

### 3.4 Pattern E provenance side-table (optional under D6B)

`tenant_row_provenance` — DESIGN exists; D6B may create empty table **without populating ownership**. Population / historical bind = **TI-D6E only**.

### 3.5 Global tables (untouched)

`settings`, `login_attempts`, `system_events` — **no tenant columns**.

---

## 4. Backup dependency on verified TI-D6A

```
D6A_PREREQUISITE                   = REQUIRED
BACKUP_STATUS                      = must be BACKUP_VERIFIED
CHECKSUM_VALIDATION                = PASS required
RESTORE_TEST_STATUS                = PASS required (to isolated copy)
D6A_MARKER                         = BACKUP_VERIFIED or READY_FOR_NEXT_SEGMENT
INCOMPLETE / PARTIAL / FAILED D6A  = BLOCK D6B (fail closed)
```

Before any DDL: re-verify D6A backup completeness against current live `app.db` (+ sidecars). If source drifted since D6A backup → `RECONCILE_REQUIRED`; do not proceed.

---

## 5. Transaction / WAL / shm handling

| Topic | Requirement |
|---|---|
| Transaction boundaries | Prefer single SQLite transaction for ALTER+index+schema_migrations when possible; document if multi-step |
| WAL mode | Checkpoint or briefly quiesce writers before DDL; include `-wal`/`-shm` in pre-DDL backup refresh |
| Concurrent writers | Control Center must not write during migration window; lock or stop service |
| Crash mid-DDL | Mark `PARTIAL` / `RECONCILE_REQUIRED`; restore from D6A (or refreshed) backup; no pretend complete |
| Blind retry | FORBIDDEN after uncertain external effect |

---

## 6. Crash behavior

1. Detect incomplete schema (missing columns on some tables, missing migration row, checksum drift).
2. Do **not** claim `SCHEMA_MIGRATED`.
3. Preserve evidence (partial marker + logs).
4. Restore from verified backup into recovery path, then re-apply only under fresh authorization if needed.
5. Require deterministic reconciliation before any further D6 segment.

---

## 7. Rollback procedure

From TI-D2 `SCHEMA_ROLLBACK_DESIGNS`:

- Prefer **restore DB file backup** over hand-crafted DROP COLUMN (SQLite limitations).
- Prefer **invalidate sessions** over widening shared access.
- Previously BOUND rows after downgrade → `UNTRUSTED_FAIL_CLOSED` (not shared-readable).
- **ROLLBACK MUST NOT WIDEN ACCESS.**
- Never rewrite audit/receipt provenance on rollback.

---

## 8. Compatibility with current Control Center

| Area | Expectation |
|---|---|
| Old readers (pre-columns) | Must fail closed or treat missing columns as all `LEGACY_UNBOUND` — never invent `rick` |
| New readers | Require columns; NULL `tenant_id` + `LEGACY_UNBOUND` is valid |
| Startup during transition | Block dual-version writes; single process migration window |
| Sessions | Cookie ≠ sealed tenant bind; may invalidate legacy sessions |
| Durable resume | `LEGACY_UNBOUND` task_commands resume denied under MT policy |

---

## 9. Null / legacy tenant handling

```
Historical rows after D6B:
  tenant_id               = NULL
  tenant_binding_status   = LEGACY_UNBOUND
Silent tenantId="rick"    = FORBIDDEN
Default namespace proof    = FORBIDDEN
Current operator proof    = FORBIDDEN
Ownership assignment      = NOT IN D6B (TI-D6E only)
```

**Proof that schema changes do not assign historical ownership:** DDL only adds nullable `tenant_id` + default `LEGACY_UNBOUND` status. No UPDATE that sets `tenant_id`. No backfill. No D5 disposition application. Association receipts for bind remain D6E.

---

## 10. Whether any row data is rewritten

```
ROW_CONTENT_REWRITE        = NO (required for D6B)
COLUMN_ADD_ONLY            = YES
UPDATE tenant_id / status = FORBIDDEN under D6B
AUDIT / RECEIPT PROVENANCE = IMMUTABLE (no rewrite)
APPROVAL token PK rewrite  = FORBIDDEN
```

---

## 11. Idempotent rerun

- If `schema_migrations.version >= 3` and all tenant columns present → **no-op PASS**.
- Re-adding existing columns must detect and skip (or fail closed cleanly).
- Same migration version write to markers = safe no-op.
- Version mismatch → FAIL CLOSED.

---

## 12. Validation queries (minimum)

```sql
-- columns present
PRAGMA table_info(projects);
-- … repeat for tasks, sessions, task_commands, audit_events, receipts, approval_consumptions

-- no silent rick
SELECT COUNT(*) FROM projects WHERE tenant_id = 'rick';  -- expect 0 unless later D6E proven bind
SELECT COUNT(*) FROM projects WHERE tenant_binding_status = 'BOUND' AND tenant_id IS NULL; -- expect 0

-- legacy default
SELECT COUNT(*) FROM projects WHERE tenant_id IS NOT NULL AND tenant_binding_status = 'LEGACY_UNBOUND'; -- expect 0

-- migration stamp
SELECT version, name FROM schema_migrations WHERE version = 3;
```

Also: D2 smoke/fixture compatibility tests; D1–D5 + D6A regressions; Control Center startup smoke against migrated fixture DB.

---

## 13. Downtime / locking risk

| Risk | Notes |
|---|---|
| Exclusive lock | SQLite DDL may lock DB; Control Center downtime window |
| WAL checkpoint | May block writers briefly |
| Index builds | Duration scales with row count |
| Failed mid-flight | Requires restore; longer downtime |

Estimate must be measured on a copy of live DB before approval — not guessed in this packet.

---

## 14. Failure behavior

```
Any incomplete DDL / checksum / validation fail → BLOCKED
No best-effort partial schema claim
No authorize D6C/D/E from failed D6B
Restore backup; mark RECONCILE_REQUIRED
```

---

## 15. Regression requirements (if APPROVED later)

- All D1–D6A smokes/audits
- Control Center DB open + critical queries
- security / autonomy / approval / mutation-scope / recovery / tenant C1/C2A
- Explicit assert: no historical bind; no Hermes repartition; no ledger rewrite
- `TENANT_ISOLATION_VERIFIED` remains NO
- BOG remains CLOSED

---

## 16. Confirmation: TI-D6E remains separate

```
TI_D6B = SCHEMA DDL ONLY
TI_D6E = HISTORICAL RECONCILIATION APPLICATION (separate gate)
D6B APPROVE does NOT authorize D6E
D6B MUST NOT apply D5 dispositions
D6B MUST NOT write association bind receipts as ownership proof
```

---

## 17. Explicit non-authorization (this packet)

```
TI_D6B implementation            = NOT AUTHORIZED by this packet alone
TI_D6C Hermes repartition        = NOT_AUTHORIZED
TI_D6D ledger/recovery           = NOT_AUTHORIZED
TI_D6E historical bind           = NOT_AUTHORIZED
TI_C2B reopen                    = DEFERRED_BLOCKED_BY_TI_D
TI_C3 / C4 / C5                  = NOT_AUTHORIZED
TI_E / TI_F                      = NOT_AUTHORIZED
BOG OPEN                         = KEEP_CLOSED
Decision D                       = NOT_AUTHORIZED
TENANT_ISOLATION_VERIFIED=YES    = FORBIDDEN
credentials / authority expand   = NO
```

---

## 18. Decision options for Michael

| Option | Effect |
|---|---|
| `APPROVE_TI_D6B_SCHEMA_MIGRATION_ONLY` | Authorize D6B implementation PR (schema DDL only) |
| `DEFER_TI_D6B` | Keep NOT_AUTHORIZED; remain WAITING_HUMAN |
| `REJECT_TI_D6B` | Record rejection; do not implement |
| Approve later segment instead | Still requires that segment’s own named APPROVE |

---

## Exact next action

Await Michael’s named decision.  
Do **not** implement TI-D6B until `APPROVE_TI_D6B_*`.  
Do **not** open BOG or set `TENANT_ISOLATION_VERIFIED=YES`.
