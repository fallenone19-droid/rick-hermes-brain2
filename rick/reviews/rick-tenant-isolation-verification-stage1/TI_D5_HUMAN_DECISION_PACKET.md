# TI-D5 HUMAN DECISION PACKET — HISTORICAL RECONCILIATION DESIGN ONLY

**Status:** WAITING_HUMAN  
**Stage:** `rick-tenant-isolation-verification-stage1` (sequence 605)  
**Classification:** SENSITIVE_HUMAN_REQUIRED  
**Prepared:** 2026-09-18 (post TI-D4 PASS / PR #151 merge)  
**Prerequisite:** TI-A APPROVED · TI-B PASS · TI-C1 PASS · TI-C2A PASS · TI-C2B = `DEFERRED_BLOCKED_BY_TI_D` · TI-D1–D4 PASS · `TENANT_ISOLATION_VERIFIED=NO`

```
TI_D1_MIGRATION_ARCHITECTURE       = APPROVED
TI_D1_IMPLEMENTATION_RESULT        = PASS
TI_D1_CLOSEOUT_STATUS              = PASS
TI_D2_APP_DB_SCHEMA_DESIGN         = APPROVED
TI_D3_HERMES_PARTITION_DESIGN      = APPROVED
TI_D3_STATUS                       = PASS
TI_D3_CLOSEOUT_STATUS              = PASS
TI_D4_LEDGER_IDEMPOTENCY_DESIGN    = APPROVED
TI_D4_STATUS                       = PASS
TI_D4_CLOSEOUT_STATUS              = PASS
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
REAL_HERMES_MUTATION               = NO
STAGE_605_STATUS                   = WAITING_HUMAN
HUMAN_ATTENTION_REQUIRED           = YES
AUTO_MERGE                         = false
```

---

## 0. Purpose (design only if approved)

TI-D5 designs how **unprovable historical** durable records are dispositioned honestly — without silent ownership invention — before any live migration (TI-D6).

```
TI-D5 = HISTORICAL RECONCILIATION DESIGN ONLY (if APPROVED)
REAL_HISTORICAL_BACKFILL = NO
REAL_HERMES_MUTATION = NO
REAL_APP_DB_MUTATION = NO
REAL_LEDGER_REWRITE = NO
SILENT tenantId="rick" assignment = FORBIDDEN
```

Approving D5 must **not** itself: backfill rows, stamp `"rick"`, rewrite audit/receipt provenance, bind LEGACY_UNBOUND keys, or execute D6.

---

## 1. Why D5 is next

| Prior | Delivered |
|---|---|
| TI-D1 | Migration architecture + fixture dry-run tooling |
| TI-D2 | app.db tenant schema **shape** (Pattern A+E); legacy unbound representable |
| TI-D3 | Hermes JSON/JSONL **partition** design (`DIRECTORY_PER_TENANT_PLUS_LEGACY_BUCKET`) |
| TI-D4 | Ledger/idempotency **key namespaces** (`TENANT_PREFIXED_KEY_NAMESPACE_PLUS_LEGACY_UNBOUND_BUCKET`) |

Still unresolved: which historical SHARED_UNSCOPED / LEGACY_UNBOUND records (if any) can ever become BOUND, and under what evidence — **without** inventing ownership.

---

## 2. Authorized surfaces (design only, if APPROVED)

Canonical TI inventory only — do not broaden:

- Control Center historical rows lacking proven tenant binding (sessions/tasks/task_commands/audit/receipts/approvals)
- Hermes SHARED_UNSCOPED historical JSON/JSONL records already inventoried
- AGO / processedKeys / recovery LEGACY_UNBOUND ledgers designed under TI-D4
- Related provenance / reconcile receipts **models**

Not authorized: live rewrite, production backfill, D6 execution, C2B reopen.

---

## 3. Design requirements (minimum)

If Michael issues `APPROVE_TI_D5_DESIGN_ONLY`, the design must cover:

1. Allowed dispositions for unprovable history (`LEGACY_UNBOUND`, `TENANT_BINDING_UNKNOWN`, `QUARANTINED_LEGACY`, `SINGLE_OPERATOR_LEGACY_PARTITION`, `RECONCILE_REQUIRED`)
2. Explicit prohibition on silent `"rick"` bind / default-namespace inference
3. Evidence classes that **can** prove BOUND (and what cannot)
4. Dual-namespace / dual-trust handling until reconcile completes
5. Audit/receipt **immutability** (no retroactive stamp)
6. Approval-key / processedKeys / AGO / recovery historical reconcile rules
7. Ask-queue leave-unbound default vs later APPROVE stamp
8. Mixed-trust detection → fail-closed / RECONCILE_REQUIRED
9. Dry-run / fixture-only validation of disposition models
10. Exact prerequisites for future TI-D6 (still separate APPROVE)
11. Rollback / access-envelope: reconcile design must not widen access
12. Partial-reconcile + idempotent re-run models
13. Cross-tenant reference handling
14. Version markers for reconcile plans (fixture-only under D5)

---

## 4. Named decision options

Michael chooses **one**:

| Decision | Effect |
|---|---|
| `APPROVE_TI_D5_DESIGN_ONLY` | Authorize historical reconciliation **design / fixtures only** |
| `REVISE_TI_D5_*` | Return with required revisions |
| `DEFER_TI_D5` | Keep `NOT_AUTHORIZED`; Stage 605 remains WAITING_HUMAN |
| `APPROVE_TI_D6_*` | **Not valid from this packet** — D6 requires separate execution packet |

Forbidden: treating D5 approval as D6 execution, C2B reopen, BOG open, Decision D, or `TENANT_ISOLATION_VERIFIED=YES`.

---

## 5. Hard walls (unchanged by this packet)

```
BUSINESS_OPERATIONS_GATE = CLOSED
GATE_OPEN_DECISION_C = KEEP_CLOSED
LIVE_AUTHORITY_DECISION_D = NOT_AUTHORIZED
AUTHORITY_EXPANSION = NO
TENANT_ISOLATION_VERIFIED = NO
REAL_TENANT_MUTATIONS_EXECUTED = NO
REAL_HERMES_MUTATION = NO
TI_D3_STATUS = PASS
TI_D4_STATUS = PASS
TI_D5_STATUS = NOT_AUTHORIZED (until named APPROVE)
TI_D6_STATUS = NOT_AUTHORIZED
TI_C2B_STATUS = DEFERRED_BLOCKED_BY_TI_D
AUTO_MERGE = false
```

---

## 6. Exact next action

**STOP at WAITING_HUMAN for TI-D5.**

Michael reviews this packet and issues a named decision.  
Do **not** implement TI-D5 until `APPROVE_TI_D5_DESIGN_ONLY`.  
Do **not** implement TI-D6.  
Do **not** reopen TI-C2B.
