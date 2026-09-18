# TI-D2 APPROVED — APP.DB SCHEMA DESIGN ONLY

**Status:** APPROVED (Michael human decision — schema design / fixtures only)  
**Stage:** `rick-tenant-isolation-verification-stage1` (sequence 605)  
**Classification:** SENSITIVE_HUMAN_REQUIRED  
**Recorded:** 2026-09-17

```
TI_D1_MIGRATION_ARCHITECTURE       = APPROVED
TI_D1_IMPLEMENTATION_RESULT        = PASS
TI_D1_CLOSEOUT_STATUS              = PASS
TI_D2_APP_DB_SCHEMA_DESIGN         = APPROVED
TI_D3_HERMES_PARTITION_DESIGN      = NOT_AUTHORIZED
TI_D4_LEDGER_IDEMPOTENCY_DESIGN    = NOT_AUTHORIZED
TI_D5_HISTORICAL_RECONCILIATION    = NOT_AUTHORIZED
TI_D6_MIGRATION_EXECUTION          = NOT_AUTHORIZED
TI_C2B_DURABLE_PROPAGATION         = DEFERRED_BLOCKED_BY_TI_D
TI_C3_WORKER_TOOL_AUTHORIZATION    = NOT_AUTHORIZED
TI_C4_RESOURCE_ACCESS_WRAPPERS     = NOT_AUTHORIZED
TI_C5_CONTROL_CENTER_TENANT_VIEWS  = NOT_AUTHORIZED
TI_E_CREDENTIAL_CHANGES            = NOT_AUTHORIZED
TI_F_PRODUCTION_TENANT_USE         = NOT_AUTHORIZED
TENANT_ISOLATION_VERIFIED          = NO
BUSINESS_OPERATIONS_GATE           = CLOSED
GATE_OPEN_DECISION_C               = KEEP_CLOSED
LIVE_AUTHORITY_DECISION_D          = NOT_AUTHORIZED
AUTHORITY_EXPANSION                = NO
REAL_TENANT_MUTATIONS_EXECUTED     = NO
```

## Selected patterns

- **Pattern A** for mutable tenant-relevant tables: `projects`, `tasks`, `sessions`, `task_commands`, `approval_consumptions`
  - nullable `tenant_id` + explicit `tenant_binding_status`
- **Pattern E** for `audit_events` / `receipts`
  - Pattern A fields as baseline
  - provenance side-table `tenant_row_provenance` **designed** for future D5 — **not populated** under D2

## Global tables (no tenant columns)

- `settings` = REMAIN GLOBAL
- `login_attempts` = REMAIN GLOBAL
- `system_events` = REMAIN GLOBAL

## Binding invariant

```
BOUND => tenant_id IS NOT NULL
status != BOUND => tenant_id IS NULL
Default legacy = LEGACY_UNBOUND + NULL
Never default tenant_id = "rick"
```

## Walls

```
REAL_APP_DB_MUTATION = NO
REAL_DDL_EXECUTED = NO
REAL_SCHEMA_VERSION_WRITE = NO
APPROVAL_KEY_SCHEMA_SHAPE = DESIGNED_IN_D2
APPROVAL_KEY_SEMANTICS = DEFERRED_TO_TI_D4
LEGACY_KEY_RECONCILIATION = DEFERRED_TO_TI_D5
```

Authorization scope: **TI-D2 schema design + synthetic fixtures + compatibility/rollback design only**.  
Does **not** authorize D3–D6 execution, C2B, C3–C5, TI-E/F, BOG open, Decision D, or real durable mutation.
