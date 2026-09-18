# TI-D4 APPROVED — LEDGER / IDEMPOTENCY DESIGN ONLY

**Status:** APPROVED (Michael human decision — ledger/idempotency design / fixtures only)  
**Stage:** `rick-tenant-isolation-verification-stage1` (sequence 605)  
**Classification:** SENSITIVE_HUMAN_REQUIRED  
**Decision:** `APPROVE_TI_D4_DESIGN_ONLY`  
**Recorded:** 2026-09-18

```
TI_D1_MIGRATION_ARCHITECTURE       = APPROVED
TI_D1_IMPLEMENTATION_RESULT        = PASS
TI_D1_CLOSEOUT_STATUS              = PASS
TI_D2_APP_DB_SCHEMA_DESIGN         = APPROVED
TI_D3_HERMES_PARTITION_DESIGN      = APPROVED
TI_D3_STATUS                       = PASS
TI_D3_IMPLEMENTATION_STATUS        = COMPLETED
TI_D3_CLOSEOUT_STATUS              = PASS
TI_D4_LEDGER_IDEMPOTENCY_DESIGN    = APPROVED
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

- **TENANT_PREFIXED_KEY_NAMESPACE_PLUS_LEGACY_UNBOUND_BUCKET**
  - Bound: `tenant/{tenantId}::{rawKey}`
  - Legacy: `legacy-unbound::{rawKey}`
  - Unknown: `tenant-binding-unknown::{rawKey}`
  - Quarantine: `quarantined-legacy::{rawKey}`
  - Never silent-bind unproven keys to `"rick"`

## Surfaces

- `.hermes/memory/rick-ordered-execution-claims.json` (AGO durable claims)
- `.hermes/memory/workers/store.json#processedKeys`
- `.hermes/development/recovery/*`
- `control-center/**/app.db#approval_consumptions` (semantics designed; shape from D2)

## Binding / claim invariants

```
BOUND => tenant_id IS NOT NULL (proven)
status != BOUND => tenant_id IS NULL
Default legacy = LEGACY_UNBOUND + NULL
Never default / silently bind tenant_id = "rick"
Never infer tenant from default namespace "rick"
tenantA+opKey ≠ tenantB+opKey (durable namespace)
Crash-after-claim → RECONCILE_REQUIRED (no blind replay)
Partial migration → RECONCILE_REQUIRED
```

## Walls

```
REAL_HERMES_MUTATION = NO
REAL_LEDGER_REWRITE = NO
REAL_HISTORICAL_BACKFILL = NO
TI_D5_STATUS = NOT_AUTHORIZED
TI_D6_STATUS = NOT_AUTHORIZED
TI_C2B_STATUS = DEFERRED_BLOCKED_BY_TI_D
TENANT_ISOLATION_VERIFIED = NO
REPLAY_PROTECTION_WEAKENED = NO
```

Authorization scope: **TI-D4 ledger/idempotency design + synthetic fixtures + dry-run/validation/rollback/reconcile models only**.  
Does **not** authorize D5/D6 execution, C2B, C3–C5, TI-E/F, BOG open, Decision D, live `.hermes` rewrite, live ledger rewrite, or real durable mutation.

TI-D3 closeout durability preserved: `TI_D3_STATUS=PASS`, `TI_D3_IMPLEMENTATION_STATUS=COMPLETED`, `TI_D3_CLOSEOUT_STATUS=PASS`, `fp-pr-149`.
