# TI-D6B PREFLIGHT — COPY-ONLY SCHEMA REHEARSAL

**Status:** PASS (pre-authorization evidence only)  
**Stage:** `rick-tenant-isolation-verification-stage1` (sequence 605)  
**Classification:** SENSITIVE_HUMAN_REQUIRED  
**Prepared:** 2026-09-18  
**Authorization:** COPY REHEARSAL ONLY — `TI_D6B_STATUS = NOT_AUTHORIZED`

```
D6B_PREFLIGHT_STATUS               = PASS
LIVE_APP_DB_MUTATED                = NO
LIVE_DB_CHECKSUM_UNCHANGED         = PASS
REAL_APP_DB_SCHEMA_MUTATION        = NO
TI_D6A_STATUS                      = PASS
TI_D6B_STATUS                      = NOT_AUTHORIZED
TI_D6C_STATUS                      = NOT_AUTHORIZED
TI_D6D_STATUS                      = NOT_AUTHORIZED
TI_D6E_STATUS                      = NOT_AUTHORIZED
TI_C2B_STATUS                      = DEFERRED_BLOCKED_BY_TI_D
TENANT_ISOLATION_VERIFIED          = NO
BUSINESS_OPERATIONS_GATE           = CLOSED
GATE_OPEN_DECISION_C               = KEEP_CLOSED
LIVE_AUTHORITY_DECISION_D          = NOT_AUTHORIZED
AUTHORITY_EXPANSION                = NO
CHECK_ENFORCEMENT_MECHANISM        = APPLICATION_VALIDATION_PLUS_SCHEMA_GATE
```

## What this is

Isolated rehearsal of the proposed TI-D6B Control Center `app.db` schema migration on a **filesystem copy** of live `control-center/data/app.db`. Live DDL was never applied.

## Live DB safety

```
LIVE_DB_PATH                       = control-center/data/app.db
LIVE_DB_SIZE                       = 86016
LIVE_DB_CHECKSUM_BEFORE            = 456758db4e63a0e504f8576abd7f33c9822d7fd02dfe516a24a162a6d7d06f13
LIVE_DB_CHECKSUM_AFTER             = 456758db4e63a0e504f8576abd7f33c9822d7fd02dfe516a24a162a6d7d06f13
LIVE_DB_CHECKSUM_UNCHANGED         = PASS
WAL_PRESENT (at copy time)         = false
SHM_PRESENT (at copy time)         = false
WAL_CHECKPOINT_STRATEGY            = FILESYSTEM_MAIN_DB_COPY_ONLY (no live SQLite open)
```

Live SQLite was **not** opened for metadata (opening creates `-wal`/`-shm`). Copy used `fs.copyFileSync` only.

## Copy rehearsal

```
COPY_CREATED_SUCCESSFULLY          = true
COPY_CONSISTENCY_STATUS            = PASS
COPY_SOURCE_CHECKSUM               = 456758db4e63a0e504f8576abd7f33c9822d7fd02dfe516a24a162a6d7d06f13
COPY_INITIAL_CHECKSUM              = 456758db4e63a0e504f8576abd7f33c9822d7fd02dfe516a24a162a6d7d06f13
COPY_DB_SIZE                       = 86016 (before migration)
```

## CHECK enforcement decision

```
CHECK_ENFORCEMENT_MECHANISM = APPLICATION_VALIDATION_PLUS_SCHEMA_GATE
```

**Why (complete / fail-closed):** SQLite `ALTER TABLE` cannot reliably ADD CHECK constraints to existing tables. Table rebuild raises downtime/crash surface. Selected mechanism:

1. Application `validateBindingPair()` on all tenant-aware writes
2. `schema_migrations.version >= 3` gate before tenant-aware writers
3. Fail-closed rejects: BOUND + NULL tenant_id; non-BOUND + non-NULL tenant_id; unknown status; silent `tenant_id='rick'` default
4. Greenfield `designV3TenantSchemaSql` still embeds design CHECKs for new DBs

**Proofs exercised in preflight:** BOUND requires tenant_id NOT NULL; non-BOUND requires tenant_id NULL; status enum enforced via `validateBindingPair`.

## Migration on copy (measured)

```
COPY_DB_ROW_COUNTS                 = all tenant-relevant tables 0 (live empty)
DDL_DURATION_MS                    = 1
INDEX_BUILD_DURATION_MS            = 0
TOTAL_MIGRATION_DURATION_MS        = 3
MAX_LOCK_WINDOW_ESTIMATE_MS        = 3
DB_SIZE_BEFORE                     = 86016
DB_SIZE_AFTER                      = 147456
EXPECTED_LIVE_DOWNTIME_CLASS       = SUB_SECOND_MEASURED
```

**Label:** Measured on this environment’s empty live copy only — not extrapolated to large production row counts.

Applied on copy: nullable `tenant_id`, `tenant_binding_status NOT NULL DEFAULT 'LEGACY_UNBOUND'`, required indexes, empty `tenant_row_provenance`, `schema_migrations` version 3. No ownership population. No D5 dispositions.

## Validation

```
TENANT_COLUMNS_PRESENT             = PASS
TENANT_STATUS_COLUMNS_PRESENT      = PASS
INDEXES_PRESENT                    = PASS
SCHEMA_VERSION_3_PRESENT           = PASS
NO_SILENT_RICK_BIND                = PASS
```

Per target table: `tenant_id='rick'` count = 0; BOUND+NULL = 0; LEGACY_UNBOUND+non-NULL = 0.

## Control Center compatibility (migrated copy)

```
CONTROL_CENTER_COPY_STARTUP        = PASS
CRITICAL_QUERY_COMPATIBILITY       = PASS
OLD_SCHEMA_TO_NEW_SCHEMA_TRANSITION = PASS
```

## Rollback / partial

```
ROLLBACK_REHEARSAL                 = PASS
RESTORED_COPY_CHECKSUM_MATCH       = PASS
ROLLBACK_ACCESS_WIDENED            = NO
PARTIAL_MIGRATION_TEST             = PASS
RECONCILE_BEHAVIOR                 = PARTIAL => RECONCILE_REQUIRED; no SCHEMA_MIGRATED claim; no blind retry; no D6C/D/E enablement
```

## Explicit non-authorization

This preflight does **not** authorize live TI-D6B.  
`executeD6BSchemaMigration` / `applyControlCenterSchemaMigration` remain `BLOCKED_BY_TI_D6B`.

## Evidence files

- `TI_D6B_PREFLIGHT_EVIDENCE.json`
- `src/lib/rick-tenant-data-migration/d6b-preflight.ts`
- `scripts/rick-tenant-data-migration-d6b-preflight-smoke.ts`
- `scripts/rick-tenant-data-migration-d6b-preflight-audit.ts`

## Next human decision

```
NEXT_HUMAN_DECISION options:
  APPROVE_TI_D6B_SCHEMA_MIGRATION_ONLY
  REVISE
  DEFER
```

Await named decision. Do not implement live D6B without `APPROVE_TI_D6B_*`.
