# TI-D3 APPROVED — HERMES PARTITION DESIGN ONLY

**Status:** APPROVED (Michael human decision — hermes partition design / fixtures only)  
**Stage:** `rick-tenant-isolation-verification-stage1` (sequence 605)  
**Classification:** SENSITIVE_HUMAN_REQUIRED  
**Decision:** `APPROVE_TI_D3_HERMES_PARTITION_DESIGN`  
**Recorded:** 2026-09-18

```
TI_D1_MIGRATION_ARCHITECTURE       = APPROVED
TI_D1_IMPLEMENTATION_RESULT        = PASS
TI_D1_CLOSEOUT_STATUS              = PASS
TI_D2_APP_DB_SCHEMA_DESIGN         = APPROVED
TI_D3_HERMES_PARTITION_DESIGN      = APPROVED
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

## Selected pattern

- **DIRECTORY_PER_TENANT_PLUS_LEGACY_BUCKET**
  - `tenants/<tenantId>/…` for proven BOUND records only
  - `legacy-unbound/…` for unprovable historical SHARED_UNSCOPED records
  - No mixed-trust stores (bound + unbound in same file → RECONCILE_REQUIRED)

## Surfaces

- `.hermes/memory/workers/store.json` (JSON)
- `.hermes/memory/workers/events.jsonl` (JSONL)
- `.hermes/memory/execution/store.json` (JSON)
- `.hermes/memory/software-factory/store.json` (JSON)
- `.hermes/memory/scout-runs/*` + related `.hermes/development/*` ledgers (JSONL / file tree)

## Binding invariant

```
BOUND => tenant_id IS NOT NULL (proven)
status != BOUND => tenant_id IS NULL
Default legacy = LEGACY_UNBOUND + NULL
Never default / silently bind tenant_id = "rick"
Never infer tenant from default namespace "rick"
```

## Walls

```
REAL_HERMES_MUTATION = NO
REAL_TENANT_REPARTITION = NO
REAL_HISTORICAL_BACKFILL = NO
TI_D6_STATUS = NOT_AUTHORIZED
TI_C2B_STATUS = DEFERRED_BLOCKED_BY_TI_D
TENANT_ISOLATION_VERIFIED = NO
```

Authorization scope: **TI-D3 hermes partition design + synthetic fixtures + dry-run/validation/rollback/reconcile models only**.  
Does **not** authorize D4–D6 execution, C2B, C3–C5, TI-E/F, BOG open, Decision D, live `.hermes` rewrite, or real durable mutation.
