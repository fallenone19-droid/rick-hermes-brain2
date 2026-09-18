# TI-D6B APPROVED — CONTROL CENTER app.db SCHEMA MIGRATION ONLY

**Status:** APPROVED_SCHEMA_MIGRATION_ONLY (implementation PR — live DDL deferred until post-merge)  
**Stage:** `rick-tenant-isolation-verification-stage1` (sequence 605)  
**Named approve:** `APPROVE_TI_D6B_SCHEMA_MIGRATION_ONLY`  
**Date:** 2026-09-18

```
TI_D6B_AUTHORIZATION               = APPROVED_SCHEMA_MIGRATION_ONLY
TI_D6B_CC_SCHEMA                   = APPROVED
TI_D6B_IMPLEMENTATION_STATUS       = READY_FOR_HUMAN_MERGE (live DDL NOT executed)
CHECK_ENFORCEMENT_MECHANISM        = APPLICATION_VALIDATION_PLUS_SCHEMA_GATE
LIVE_APP_DB_SCHEMA_MUTATION        = NO
REAL_APP_DB_SCHEMA_MUTATION        = NO
TI_D6A_STATUS                      = PASS
TI_D6C_STATUS                      = NOT_AUTHORIZED
TI_D6D_STATUS                      = NOT_AUTHORIZED
TI_D6E_STATUS                      = NOT_AUTHORIZED
TI_C2B_STATUS                      = DEFERRED_BLOCKED_BY_TI_D
TENANT_ISOLATION_VERIFIED          = NO
BUSINESS_OPERATIONS_GATE           = CLOSED
GATE_OPEN_DECISION_C               = KEEP_CLOSED
LIVE_AUTHORITY_DECISION_D          = NOT_AUTHORIZED
AUTHORITY_EXPANSION                = NO
```

## Scope

- Target: `control-center/data/app.db` (+ WAL/SHM when present)
- Schema v2 → v3 (`003_tenant_schema_design`)
- Columns: `tenant_id TEXT`, `tenant_binding_status TEXT NOT NULL DEFAULT 'LEGACY_UNBOUND'`
- Indexes per TI-D2 design
- Optional empty `tenant_row_provenance`
- Application validation + schema gate (fail-closed)

## Explicit non-authorization

This APPROVE does **not** authorize TI-D6C/D/E, C2B, historical bind, Hermes repartition, ledger/recovery migration, BOG open, Decision D, or `TENANT_ISOLATION_VERIFIED=YES`.

## Live execution (after human merge only)

1. Human-merge this implementation PR
2. Revalidate D6A backup/checksums; quiesce writers; inspect WAL/SHM
3. Arm `RICK_TI_D6B_LIVE_DDL=1` and run `executeD6BLiveSchemaMigrationAfterMerge`
4. Validate; emit receipts
5. Do not proceed to D6C without another named human decision

Until then: `LIVE_APP_DB_SCHEMA_MUTATION = NO`.
