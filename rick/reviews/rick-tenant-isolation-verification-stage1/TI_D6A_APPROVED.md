# TI-D6A APPROVED — BACKUP / MARKERS ONLY

**Status:** APPROVED (backup / checksum / restore-to-copy / marker infrastructure)  
**Stage:** `rick-tenant-isolation-verification-stage1` (sequence 605)  
**Classification:** SENSITIVE_HUMAN_REQUIRED  
**Authorization:** `APPROVE_TI_D6A_BACKUP_MARKERS_ONLY`  
**Version:** `d6a-backup-markers-v1`

```
TI_D1_STATUS                       = PASS
TI_D2_STATUS                       = PASS
TI_D3_STATUS                       = PASS
TI_D4_STATUS                       = PASS
TI_D5_STATUS                       = PASS
TI_D6A_AUTHORIZATION               = APPROVED_BACKUP_MARKERS_ONLY
TI_D6A_IMPLEMENTATION_STATUS       = PASS (pending human merge)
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
REAL_APP_DB_SCHEMA_MUTATION        = NO
REAL_HERMES_REPARTITION            = NO
REAL_LEDGER_MIGRATION              = NO
REAL_RECOVERY_MIGRATION            = NO
REAL_HISTORICAL_BACKFILL           = NO
AUTO_MERGE                         = false
```

## Scope delivered

- Protected backup ops for inventoried TI-D6 surfaces (CC app.db + sidecars, Hermes JSON/JSONL, claims, processedKeys, recovery, marker roots)
- Checksum manifests (`SOURCE_*` / `BACKUP_*` / `CHECKSUM_MATCH` / access class)
- Completeness validation — incomplete / mismatch / corrupt → `BLOCKED` (no best effort)
- Restore validation **only** into temp / fixture / isolated copy (`RESTORE_TARGET_IS_LIVE=NO`)
- D6A marker model: `NOT_STARTED` | `BACKUP_IN_PROGRESS` | `BACKUP_VERIFIED` | `READY_FOR_NEXT_SEGMENT` | `PARTIAL` | `RECONCILE_REQUIRED` | `FAILED`
- Markers never imply `SCHEMA_MIGRATED` / `HERMES_REPARTITIONED` / `LEDGER_MIGRATED` / `HISTORICAL_RECONCILED` / `TENANT_ISOLATION_VERIFIED`
- Deny stubs for D6B–E executors; C2B remains deferred

## Hard walls preserved

- No app.db schema DDL
- No live Hermes repartition
- No ledger / recovery rewrite
- No historical bind / silent `tenantId="rick"`
- No audit/receipt provenance rewrite
- Full `TI_D6_MIGRATION_EXECUTION` remains `NOT_AUTHORIZED`
- BOG CLOSED; Decision D NOT_AUTHORIZED; `TENANT_ISOLATION_VERIFIED=NO`
- Does **not** claim overall TI-D6 PASS

## Rollback documentation (D6A)

1. If backup incomplete / checksum mismatch → status `BLOCKED` / `PARTIAL`; do not authorize D6B–E.
2. Do not overwrite a prior `BACKUP_VERIFIED` manifest blindly; mark `RECONCILE_REQUIRED`.
3. Restore for recovery uses isolated copy first; live restore is a later human-gated operation outside D6A validation.
4. Marker version/state mismatch → fail closed; require deterministic reconcile.
5. Access on backups must remain no broader than source; no external upload/publish.

## Next

STOP BEFORE MERGE. Michael performs human merge.  
TI-D6B–E each require a separate explicit named APPROVE.
