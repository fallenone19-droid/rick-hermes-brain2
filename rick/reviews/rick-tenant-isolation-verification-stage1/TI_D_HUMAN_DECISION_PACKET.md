# TI-D HUMAN DECISION PACKET — TENANT DATA / STORAGE MIGRATION AND PARTITIONING

**Status:** WAITING_HUMAN — design / decision packet only — **do not implement**  
**Stage:** `rick-tenant-isolation-verification-stage1` (sequence 605)  
**Classification:** SENSITIVE_HUMAN_REQUIRED  
**Prepared:** 2026-09-17  
**Prerequisite:** TI-A APPROVED · TI-B PASS · TI-C1 PASS · TI-C2A PASS · TI-C2B = `DEFERRED_BLOCKED_BY_TI_D` · `TENANT_ISOLATION_VERIFIED=NO`

```
TI_C1_IMPLEMENTATION_RESULT        = PASS
TI_C2A_EPHEMERAL_PROPAGATION       = APPROVED
TI_C2A_IMPLEMENTATION_RESULT       = PASS
TI_C2A_CLOSEOUT_STATUS             = PASS
TI_C2B_DURABLE_PROPAGATION         = DEFERRED_BLOCKED_BY_TI_D
TI_D_DATA_MIGRATION                = WAITING_HUMAN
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
STAGE_605_STATUS                   = WAITING_HUMAN
WAITING_REASON                     = TI_D_HUMAN_DECISION_WAITING_HUMAN
HUMAN_ATTENTION_REQUIRED           = YES
AUTO_MERGE                         = false
```

**Authority note:** This packet does **not** authorize TI-D implementation, migration execution, C2B, C3–C5, TI-E/F, BOG open, Decision D, or `TENANT_ISOLATION_VERIFIED=YES`. Approving a named TI-D sub-phase later would authorize **that design/tooling phase only** after explicit Michael APPROVE naming the sub-phase.

---

## 0. Purpose (design only)

TI-D designs truthful migration / partitioning for shared durable stores inventoried under C2B, so that future durable tenant binding (C2B) and later enforcement (C3–C5) have an honest storage substrate.

TI-D is **not** allowed to:

- silently assign `tenantId = "rick"` to historical records
- create mixed-trust durable stores mistaken for multi-tenant isolation
- auto-authorize C2B after any migration phase
- implement C3 tool/worker authz, C4 resource wrappers, or C5 CC tenant views
- open BOG or Decision D
- execute production migrations without a separate explicit human authorization for an execution phase

---

## 1. Locked provenance / deferral rules (from C2B)

```
legacy unbound durable record != proven tenant-bound record
PRIMARY_STATUS_FOR_UNSCOPED_HISTORY = LEGACY_UNBOUND
TENANT_BINDING_UNKNOWN where binding cannot be proven
SILENT tenantId="rick" assignment = FORBIDDEN
MIXED_TRUST_DURABLE_STORE = FORBIDDEN
Cross-tenant durable ambiguity = RECONCILE_REQUIRED
Any schema/backfill/repartition requirement = BLOCKED_BY_TI_D (until authorized TI-D phase)
```

Do **not** assume all legacy records belong to `"rick"`. Single-operator history is **not** proof of tenant binding.

---

## 2. Unprovable historical data rule

When historical tenant ownership cannot be proven, allowed design outcomes are only:

| Disposition | Meaning |
|---|---|
| `LEGACY_UNBOUND` | Primary status for unscoped history; remains truthful and unbound |
| `TENANT_BINDING_UNKNOWN` | Binding cannot be proven; must not be treated as sealed/bound |
| `QUARANTINED_LEGACY` | Isolated for review; not readable as tenant-bound |
| `SINGLE_OPERATOR_LEGACY_PARTITION` | Explicit SO-era partition labeled as legacy — **not** multi-tenant proof |
| `RECONCILE_REQUIRED` | Ambiguity / collision; human reconcile before any bind |

Forbidden:

- historical record becomes tenant-bound merely because Rick was single-operator
- silent `tenantId="rick"` assignment
- rewriting audit/receipt provenance to invent ownership
- promoting `LEGACY_UNBOUND` → bound without separate reconcile receipt

Any proposed migration must preserve truthful provenance. No action claim without receipt.

---

## 3. C2B relationship (hard wall)

```
TI-D migration work does NOT automatically authorize C2B.
After sufficient TI-D phases complete, C2B must return for separate human authorization.
```

TI-D also does **not** authorize:

| Concern | Remains |
|---|---|
| C2B durable propagation | `DEFERRED_BLOCKED_BY_TI_D` until separate APPROVE |
| C3 worker/tool authorization | `NOT_AUTHORIZED` |
| C4 resource access wrappers | `NOT_AUTHORIZED` |
| C5 Control Center tenant views | `NOT_AUTHORIZED` |
| TI-E credentials | `NOT_AUTHORIZED` |
| TI-F production tenant use | `NOT_AUTHORIZED` |
| BOG open / Decision C | `CLOSED` / `KEEP_CLOSED` |
| Decision D | `NOT_AUTHORIZED` |
| `TENANT_ISOLATION_VERIFIED` | `NO` |

---

## 4. Human-gated subdivision (no giant migration)

Based on repository architecture (`control-center` SQLite `app.db`, `.hermes` JSON/JSONL worker/execution/factory stores, AGO/recovery/ask-queue/scout ledgers):

| Phase | Scope | Authorized by this packet? |
|---|---|---|
| **TI-D1** | Migration architecture + fixture tooling + version markers + dry-run harness | **NO** — WAITING_HUMAN |
| **TI-D2** | `app.db` schema migration **design** (sessions/tasks/task_commands/audit/receipts/approvals) | **NO** |
| **TI-D3** | `.hermes` worker / execution / software-factory partition **design** | **NO** |
| **TI-D4** | Durable ledger / idempotency / AGO / recovery / processedKeys migration **design** | **NO** |
| **TI-D5** | Historical-data reconciliation strategy (unprovable history dispositions) | **NO** |
| **TI-D6** | Actual migration **execution** (requires separate explicit human authorization) | **NO** — not authorized by approving D1–D5 |

No execution phase is authorized by this run. Approving D1–D5 designs does **not** authorize D6.

---

## 5. Migration safety requirements (must be designed before any execution)

Every TI-D design must address:

1. Backup before migration  
2. Deterministic dry-run (non-mutating)  
3. Idempotent migration  
4. Crash-safe resume  
5. Partial migration detection  
6. Rollback without widening tenant access  
7. Mixed-version compatibility  
8. Migration version markers  
9. Historical record quarantine  
10. Duplicate key handling  
11. Tenant collision handling  
12. `processedKeys` migration  
13. Audit / receipt provenance preservation  
14. Reconciliation receipts  
15. No silent data loss  
16. No silent tenant assignment  
17. No action claim without receipt  

---

## 6. Durable surface migration classes

Inspected from C2B inventory + repo paths. **Design-only — not authorized to implement or mutate stores.**

### 6.1 Control Center `app.db` handle / schema

| Field | Value |
|---|---|
| COMPONENT | CC schema / app.db handle |
| PATH | `control-center/migrations/index.js`, `control-center/lib/db.js` |
| CURRENT_STORAGE_MODEL | WAL SQLite; migrations `001` settings/tasks/projects/sessions/login_attempts/audit_events/receipts/approval_consumptions/system_events; `002_task_commands` |
| CURRENT_SCOPE | SHARED_UNSCOPED |
| LEGACY_RECORD_STATUS | LEGACY_UNBOUND (all history) |
| TARGET_TENANT_MODEL | Schema with explicit tenant columns **or** unbound partition + fail-closed read policy; version marker |
| SCHEMA_CHANGE_REQUIRED | YES |
| BACKFILL_REQUIRED | YES (or explicit unbound partition without pretend-bind) |
| REPARTITION_REQUIRED | CONDITIONAL (partition tables / views) |
| HISTORICAL_BINDING_PROVABLE | NO (do not assume `"rick"`) |
| UNPROVABLE_HISTORY_DISPOSITION | LEGACY_UNBOUND / QUARANTINED_LEGACY / SINGLE_OPERATOR_LEGACY_PARTITION |
| ROLLBACK_MODEL | Restore DB backup; downgrade marker; never widen access |
| MIGRATION_IDEMPOTENCY | Version marker + checksum; re-run no-op |
| RECONCILIATION_MODEL | Receipt-backed row counts + unbound inventory |
| C3_DEPENDENCY | NO |
| C4_DEPENDENCY | YES (tenant-scoped reads later) |
| C5_DEPENDENCY | YES (tenant views later) |
| TI_E_DEPENDENCY | NO |
| PRODUCTION_DATA_RISK | HIGH |
| PROPOSED_PHASE | TI-D1 tooling + TI-D2 design; execution = TI-D6 only |

### 6.2 Sessions

| Field | Value |
|---|---|
| COMPONENT | CC sessions |
| PATH | `control-center/lib/auth.js` → `sessions` in `app.db` |
| CURRENT_STORAGE_MODEL | SQLite rows (cookie/session tokens) |
| CURRENT_SCOPE | SHARED_UNSCOPED |
| LEGACY_RECORD_STATUS | LEGACY_UNBOUND |
| TARGET_TENANT_MODEL | `tenant_id` column + fail-closed load; legacy rows unbound or quarantined |
| SCHEMA_CHANGE_REQUIRED | YES |
| BACKFILL_REQUIRED | YES for bind; else leave LEGACY_UNBOUND |
| REPARTITION_REQUIRED | NO (column + index sufficient if policy honest) |
| HISTORICAL_BINDING_PROVABLE | NO |
| UNPROVABLE_HISTORY_DISPOSITION | LEGACY_UNBOUND / TENANT_BINDING_UNKNOWN |
| ROLLBACK_MODEL | Drop column only after backup; sessions may invalidate |
| MIGRATION_IDEMPOTENCY | ALTER IF NOT EXISTS + marker |
| RECONCILIATION_MODEL | Count bound vs unbound sessions; receipt |
| C3_DEPENDENCY | NO |
| C4_DEPENDENCY | YES |
| C5_DEPENDENCY | CONDITIONAL |
| TI_E_DEPENDENCY | NO |
| PRODUCTION_DATA_RISK | HIGH (auth surface) |
| PROPOSED_PHASE | TI-D2 design → TI-D6 execution |

### 6.3 Tasks

| Field | Value |
|---|---|
| COMPONENT | CC tasks |
| PATH | `control-center/lib/tasks.js` → `tasks` |
| CURRENT_STORAGE_MODEL | SQLite CRUD |
| CURRENT_SCOPE | SHARED_UNSCOPED |
| LEGACY_RECORD_STATUS | LEGACY_UNBOUND |
| TARGET_TENANT_MODEL | Tenant-scoped task rows; unbound legacy queue partition |
| SCHEMA_CHANGE_REQUIRED | YES |
| BACKFILL_REQUIRED | YES for bind; else LEGACY_UNBOUND |
| REPARTITION_REQUIRED | CONDITIONAL |
| HISTORICAL_BINDING_PROVABLE | NO |
| UNPROVABLE_HISTORY_DISPOSITION | LEGACY_UNBOUND / RECONCILE_REQUIRED if cross-tenant clues |
| ROLLBACK_MODEL | Backup restore; do not expose unbound as bound |
| MIGRATION_IDEMPOTENCY | Marker + row hash inventory |
| RECONCILIATION_MODEL | Task ID inventory receipt |
| C3_DEPENDENCY | NO |
| C4_DEPENDENCY | YES |
| C5_DEPENDENCY | YES |
| TI_E_DEPENDENCY | NO |
| PRODUCTION_DATA_RISK | HIGH |
| PROPOSED_PHASE | TI-D2 → TI-D6 |

### 6.4 Task commands

| Field | Value |
|---|---|
| COMPONENT | CC task_commands |
| PATH | `control-center/lib/task-command.js` → `task_commands` |
| CURRENT_STORAGE_MODEL | SQLite + JSON columns |
| CURRENT_SCOPE | SHARED_UNSCOPED |
| LEGACY_RECORD_STATUS | LEGACY_UNBOUND |
| TARGET_TENANT_MODEL | Tenant-bound command rows; durable resume requires proven tenant |
| SCHEMA_CHANGE_REQUIRED | YES |
| BACKFILL_REQUIRED | YES for bind |
| REPARTITION_REQUIRED | CONDITIONAL |
| HISTORICAL_BINDING_PROVABLE | NO |
| UNPROVABLE_HISTORY_DISPOSITION | LEGACY_UNBOUND / QUARANTINED_LEGACY |
| ROLLBACK_MODEL | Backup; resume disabled for unbound legacy |
| MIGRATION_IDEMPOTENCY | Marker + command id set |
| RECONCILIATION_MODEL | Resume-eligibility receipt |
| C3_DEPENDENCY | CONDITIONAL |
| C4_DEPENDENCY | YES |
| C5_DEPENDENCY | CONDITIONAL |
| TI_E_DEPENDENCY | NO |
| PRODUCTION_DATA_RISK | HIGH |
| PROPOSED_PHASE | TI-D2 → TI-D6 |

### 6.5 Audit events

| Field | Value |
|---|---|
| COMPONENT | CC audit_events |
| PATH | `control-center/lib/audit.js` → `audit_events` |
| CURRENT_STORAGE_MODEL | SQLite append-only |
| CURRENT_SCOPE | SHARED_UNSCOPED |
| LEGACY_RECORD_STATUS | LEGACY_UNBOUND |
| TARGET_TENANT_MODEL | Append with tenant when proven; historical remain unbound; **no retroactive stamp** without reconcile |
| SCHEMA_CHANGE_REQUIRED | YES |
| BACKFILL_REQUIRED | CONDITIONAL (prefer leave unbound) |
| REPARTITION_REQUIRED | CONDITIONAL |
| HISTORICAL_BINDING_PROVABLE | NO |
| UNPROVABLE_HISTORY_DISPOSITION | LEGACY_UNBOUND (preferred) / QUARANTINED_LEGACY |
| ROLLBACK_MODEL | Never rewrite provenance; restore backup only |
| MIGRATION_IDEMPOTENCY | Append-only marker; no destructive rewrite |
| RECONCILIATION_MODEL | Provenance-preserving inventory receipt |
| C3_DEPENDENCY | NO |
| C4_DEPENDENCY | YES |
| C5_DEPENDENCY | YES |
| TI_E_DEPENDENCY | NO |
| PRODUCTION_DATA_RISK | CRITICAL (audit integrity) |
| PROPOSED_PHASE | TI-D2 + TI-D5 → TI-D6 |

### 6.6 Receipts

| Field | Value |
|---|---|
| COMPONENT | CC receipts |
| PATH | `control-center/lib/audit.js` → `receipts` |
| CURRENT_STORAGE_MODEL | SQLite |
| CURRENT_SCOPE | SHARED_UNSCOPED |
| LEGACY_RECORD_STATUS | LEGACY_UNBOUND |
| TARGET_TENANT_MODEL | Tenant field when sealed context existed at write; legacy unbound |
| SCHEMA_CHANGE_REQUIRED | YES |
| BACKFILL_REQUIRED | CONDITIONAL (prefer unbound) |
| REPARTITION_REQUIRED | NO |
| HISTORICAL_BINDING_PROVABLE | NO |
| UNPROVABLE_HISTORY_DISPOSITION | LEGACY_UNBOUND |
| ROLLBACK_MODEL | Backup; never invent verified receipts |
| MIGRATION_IDEMPOTENCY | Marker |
| RECONCILIATION_MODEL | Receipt hash inventory |
| C3_DEPENDENCY | CONDITIONAL |
| C4_DEPENDENCY | YES |
| C5_DEPENDENCY | CONDITIONAL |
| TI_E_DEPENDENCY | NO |
| PRODUCTION_DATA_RISK | CRITICAL |
| PROPOSED_PHASE | TI-D2 + TI-D5 → TI-D6 |

### 6.7 Approval consumptions

| Field | Value |
|---|---|
| COMPONENT | CC approval_consumptions |
| PATH | `control-center/lib/approvals.js` → keys `stage\|task\|approval` |
| CURRENT_STORAGE_MODEL | SQLite consumption keys |
| CURRENT_SCOPE | SHARED_UNSCOPED |
| LEGACY_RECORD_STATUS | LEGACY_UNBOUND |
| TARGET_TENANT_MODEL | Tenant-prefixed keys; legacy keys unbound / reconcile |
| SCHEMA_CHANGE_REQUIRED | YES |
| BACKFILL_REQUIRED | YES if keys reinterpreted |
| REPARTITION_REQUIRED | YES (key namespace) |
| HISTORICAL_BINDING_PROVABLE | NO |
| UNPROVABLE_HISTORY_DISPOSITION | LEGACY_UNBOUND / RECONCILE_REQUIRED |
| ROLLBACK_MODEL | Preserve old key namespace; dual-read until reconcile |
| MIGRATION_IDEMPOTENCY | Dual-write marker; no silent consume across tenants |
| RECONCILIATION_MODEL | Collision inventory receipt |
| C3_DEPENDENCY | YES |
| C4_DEPENDENCY | NO |
| C5_DEPENDENCY | NO |
| TI_E_DEPENDENCY | NO |
| PRODUCTION_DATA_RISK | CRITICAL (false consume) |
| PROPOSED_PHASE | TI-D2 + TI-D4 + TI-D5 → TI-D6 |

### 6.8 Worker store

| Field | Value |
|---|---|
| COMPONENT | Worker store |
| PATH | `.hermes/memory/workers/store.json` (`src/lib/rick-workers/persistence.ts`) |
| CURRENT_STORAGE_MODEL | JSON tasks/results/`processedKeys` |
| CURRENT_SCOPE | SHARED_UNSCOPED |
| LEGACY_RECORD_STATUS | LEGACY_UNBOUND |
| TARGET_TENANT_MODEL | Per-tenant store files **or** nested tenant maps with explicit unbound bucket |
| SCHEMA_CHANGE_REQUIRED | YES (JSON schema / layout) |
| BACKFILL_REQUIRED | YES for bind |
| REPARTITION_REQUIRED | YES |
| HISTORICAL_BINDING_PROVABLE | NO |
| UNPROVABLE_HISTORY_DISPOSITION | LEGACY_UNBOUND / QUARANTINED_LEGACY |
| ROLLBACK_MODEL | Restore JSON backup; version marker revert |
| MIGRATION_IDEMPOTENCY | `migrationVersion` field; resume from marker |
| RECONCILIATION_MODEL | Task/result key inventory receipt |
| C3_DEPENDENCY | YES |
| C4_DEPENDENCY | NO |
| C5_DEPENDENCY | NO |
| TI_E_DEPENDENCY | NO |
| PRODUCTION_DATA_RISK | HIGH |
| PROPOSED_PHASE | TI-D3 → TI-D6 |

### 6.9 Worker processedKeys

| Field | Value |
|---|---|
| COMPONENT | Worker processedKeys |
| PATH | inside `.hermes/memory/workers/store.json` |
| CURRENT_STORAGE_MODEL | Global string[] idempotency keys |
| CURRENT_SCOPE | SHARED_UNSCOPED |
| LEGACY_RECORD_STATUS | LEGACY_UNBOUND |
| TARGET_TENANT_MODEL | Tenant-scoped key sets; legacy keys in unbound set |
| SCHEMA_CHANGE_REQUIRED | YES |
| BACKFILL_REQUIRED | YES if reinterpreted |
| REPARTITION_REQUIRED | YES |
| HISTORICAL_BINDING_PROVABLE | NO |
| UNPROVABLE_HISTORY_DISPOSITION | LEGACY_UNBOUND / RECONCILE_REQUIRED on collision |
| ROLLBACK_MODEL | Keep legacy global set readable as unbound only |
| MIGRATION_IDEMPOTENCY | Key-set checksum |
| RECONCILIATION_MODEL | Duplicate-key collision receipt |
| C3_DEPENDENCY | YES |
| C4_DEPENDENCY | NO |
| C5_DEPENDENCY | NO |
| TI_E_DEPENDENCY | NO |
| PRODUCTION_DATA_RISK | CRITICAL |
| PROPOSED_PHASE | TI-D3 + TI-D4 → TI-D6 |

### 6.10 Worker event logs

| Field | Value |
|---|---|
| COMPONENT | Worker events |
| PATH | `.hermes/memory/workers/events.jsonl` (`src/lib/rick-workers/events.ts`) |
| CURRENT_STORAGE_MODEL | Append JSONL |
| CURRENT_SCOPE | SHARED_UNSCOPED |
| LEGACY_RECORD_STATUS | LEGACY_UNBOUND |
| TARGET_TENANT_MODEL | Partitioned logs and/or explicit unbound historical file; fail-closed MT reads |
| SCHEMA_CHANGE_REQUIRED | YES (layout) |
| BACKFILL_REQUIRED | CONDITIONAL (prefer leave historical unbound) |
| REPARTITION_REQUIRED | YES |
| HISTORICAL_BINDING_PROVABLE | NO |
| UNPROVABLE_HISTORY_DISPOSITION | LEGACY_UNBOUND / QUARANTINED_LEGACY |
| ROLLBACK_MODEL | Do not rewrite JSONL history; restore backup |
| MIGRATION_IDEMPOTENCY | Rotate to new files + marker; old file immutable |
| RECONCILIATION_MODEL | Line-count + hash receipt |
| C3_DEPENDENCY | CONDITIONAL |
| C4_DEPENDENCY | NO |
| C5_DEPENDENCY | NO |
| TI_E_DEPENDENCY | NO |
| PRODUCTION_DATA_RISK | HIGH |
| PROPOSED_PHASE | TI-D3 + TI-D5 → TI-D6 |

### 6.11 AGO durable ledger

| Field | Value |
|---|---|
| COMPONENT | AGO durable ledger |
| PATH | `.hermes/memory/rick-ordered-execution-claims.json` |
| CURRENT_STORAGE_MODEL | JSON claim keys |
| CURRENT_SCOPE | SHARED_UNSCOPED |
| LEGACY_RECORD_STATUS | LEGACY_UNBOUND |
| TARGET_TENANT_MODEL | Tenant-scoped claim keys; legacy unbound / reconcile |
| SCHEMA_CHANGE_REQUIRED | YES |
| BACKFILL_REQUIRED | YES if keys reinterpreted |
| REPARTITION_REQUIRED | YES |
| HISTORICAL_BINDING_PROVABLE | NO |
| UNPROVABLE_HISTORY_DISPOSITION | LEGACY_UNBOUND / RECONCILE_REQUIRED |
| ROLLBACK_MODEL | Dual-namespace until reconcile; never silent replay as tenant |
| MIGRATION_IDEMPOTENCY | Claim-set checksum + marker |
| RECONCILIATION_MODEL | Replay-risk inventory receipt |
| C3_DEPENDENCY | YES |
| C4_DEPENDENCY | NO |
| C5_DEPENDENCY | NO |
| TI_E_DEPENDENCY | NO |
| PRODUCTION_DATA_RISK | CRITICAL |
| PROPOSED_PHASE | TI-D4 + TI-D5 → TI-D6 |

### 6.12 Recovery history

| Field | Value |
|---|---|
| COMPONENT | Recovery history |
| PATH | `.hermes/development/recovery/` |
| CURRENT_STORAGE_MODEL | File-backed records |
| CURRENT_SCOPE | SHARED_UNSCOPED |
| LEGACY_RECORD_STATUS | LEGACY_UNBOUND |
| TARGET_TENANT_MODEL | Tenant-scoped recovery dirs or explicit unbound archive |
| SCHEMA_CHANGE_REQUIRED | YES (layout) |
| BACKFILL_REQUIRED | CONDITIONAL |
| REPARTITION_REQUIRED | YES |
| HISTORICAL_BINDING_PROVABLE | NO |
| UNPROVABLE_HISTORY_DISPOSITION | LEGACY_UNBOUND / QUARANTINED_LEGACY |
| ROLLBACK_MODEL | Restore tree backup |
| MIGRATION_IDEMPOTENCY | Per-file marker |
| RECONCILIATION_MODEL | Restore-eligibility receipt |
| C3_DEPENDENCY | NO |
| C4_DEPENDENCY | YES |
| C5_DEPENDENCY | NO |
| TI_E_DEPENDENCY | NO |
| PRODUCTION_DATA_RISK | HIGH |
| PROPOSED_PHASE | TI-D4 + TI-D5 → TI-D6 |

### 6.13 Recovery idempotency (RAM — note)

| Field | Value |
|---|---|
| COMPONENT | Recovery idempotency (RAM) |
| PATH | `src/lib/rick-recovery-validation/idempotency.ts` |
| CURRENT_STORAGE_MODEL | In-memory Map |
| CURRENT_SCOPE | Process-local (not durable) |
| LEGACY_RECORD_STATUS | N/A until file-backed |
| TARGET_TENANT_MODEL | If later persisted → tenant-scoped keys under TI-D4 |
| SCHEMA_CHANGE_REQUIRED | N/A (ephemeral) |
| BACKFILL_REQUIRED | N/A |
| REPARTITION_REQUIRED | N/A |
| HISTORICAL_BINDING_PROVABLE | N/A |
| UNPROVABLE_HISTORY_DISPOSITION | N/A |
| ROLLBACK_MODEL | N/A |
| MIGRATION_IDEMPOTENCY | N/A |
| RECONCILIATION_MODEL | Escalate if file-backed without TI-D |
| C3_DEPENDENCY | NO |
| C4_DEPENDENCY | CONDITIONAL |
| C5_DEPENDENCY | NO |
| TI_E_DEPENDENCY | NO |
| PRODUCTION_DATA_RISK | LOW while ephemeral |
| PROPOSED_PHASE | Monitor only; TI-D4 if persisted |

### 6.14 Ask queue

| Field | Value |
|---|---|
| COMPONENT | Ask-queue |
| PATH | `.hermes/development/control-center/AUDIT_ASK_QUEUE.json` |
| CURRENT_STORAGE_MODEL | Observational JSON |
| CURRENT_SCOPE | SHARED_UNSCOPED |
| LEGACY_RECORD_STATUS | LEGACY_UNBOUND |
| TARGET_TENANT_MODEL | Prefer leave unbound; stamp only after TI-D + explicit APPROVE |
| SCHEMA_CHANGE_REQUIRED | CONDITIONAL |
| BACKFILL_REQUIRED | NO if leave unbound |
| REPARTITION_REQUIRED | NO if leave unbound |
| HISTORICAL_BINDING_PROVABLE | NO |
| UNPROVABLE_HISTORY_DISPOSITION | LEGACY_UNBOUND |
| ROLLBACK_MODEL | Restore JSON |
| MIGRATION_IDEMPOTENCY | Marker if stamped |
| RECONCILIATION_MODEL | Observational inventory |
| C3_DEPENDENCY | NO |
| C4_DEPENDENCY | NO |
| C5_DEPENDENCY | NO |
| TI_E_DEPENDENCY | NO |
| PRODUCTION_DATA_RISK | LOW–MED |
| PROPOSED_PHASE | TI-D5 default leave unbound; stamp = later APPROVE |

### 6.15 Execution store

| Field | Value |
|---|---|
| COMPONENT | Execution store |
| PATH | `.hermes/memory/execution/store.json` (same class as workers) |
| CURRENT_STORAGE_MODEL | JSON tasks/`processedKeys` |
| CURRENT_SCOPE | SHARED_UNSCOPED |
| LEGACY_RECORD_STATUS | LEGACY_UNBOUND |
| TARGET_TENANT_MODEL | Per-tenant partition or unbound bucket |
| SCHEMA_CHANGE_REQUIRED | YES |
| BACKFILL_REQUIRED | YES for bind |
| REPARTITION_REQUIRED | YES |
| HISTORICAL_BINDING_PROVABLE | NO |
| UNPROVABLE_HISTORY_DISPOSITION | LEGACY_UNBOUND / QUARANTINED_LEGACY |
| ROLLBACK_MODEL | JSON backup restore |
| MIGRATION_IDEMPOTENCY | `migrationVersion` |
| RECONCILIATION_MODEL | Key inventory receipt |
| C3_DEPENDENCY | YES |
| C4_DEPENDENCY | NO |
| C5_DEPENDENCY | NO |
| TI_E_DEPENDENCY | NO |
| PRODUCTION_DATA_RISK | HIGH |
| PROPOSED_PHASE | TI-D3 → TI-D6 |

### 6.16 Software-factory store

| Field | Value |
|---|---|
| COMPONENT | Software-factory store |
| PATH | `.hermes/memory/software-factory/store.json` |
| CURRENT_STORAGE_MODEL | JSON |
| CURRENT_SCOPE | SHARED_UNSCOPED |
| LEGACY_RECORD_STATUS | LEGACY_UNBOUND |
| TARGET_TENANT_MODEL | Tenant partition or unbound bucket |
| SCHEMA_CHANGE_REQUIRED | YES |
| BACKFILL_REQUIRED | YES for bind |
| REPARTITION_REQUIRED | YES |
| HISTORICAL_BINDING_PROVABLE | NO |
| UNPROVABLE_HISTORY_DISPOSITION | LEGACY_UNBOUND |
| ROLLBACK_MODEL | JSON backup |
| MIGRATION_IDEMPOTENCY | Version marker |
| RECONCILIATION_MODEL | Key inventory receipt |
| C3_DEPENDENCY | YES |
| C4_DEPENDENCY | NO |
| C5_DEPENDENCY | NO |
| TI_E_DEPENDENCY | NO |
| PRODUCTION_DATA_RISK | HIGH |
| PROPOSED_PHASE | TI-D3 → TI-D6 |

### 6.17 Scout / orchestrator ledgers

| Field | Value |
|---|---|
| COMPONENT | Scout / orchestrator ledgers |
| PATH | `.hermes/memory/scout-runs/`, `.hermes/development/*`, related JSON/JSONL (e.g. scout events) |
| CURRENT_STORAGE_MODEL | JSON / JSONL stage/job state |
| CURRENT_SCOPE | SHARED_UNSCOPED |
| LEGACY_RECORD_STATUS | LEGACY_UNBOUND |
| TARGET_TENANT_MODEL | Tenant-scoped ledgers or explicit unbound archive |
| SCHEMA_CHANGE_REQUIRED | YES |
| BACKFILL_REQUIRED | CONDITIONAL |
| REPARTITION_REQUIRED | YES |
| HISTORICAL_BINDING_PROVABLE | NO |
| UNPROVABLE_HISTORY_DISPOSITION | LEGACY_UNBOUND / QUARANTINED_LEGACY |
| ROLLBACK_MODEL | Tree/file backup |
| MIGRATION_IDEMPOTENCY | Per-ledger marker |
| RECONCILIATION_MODEL | Stage/job inventory receipt |
| C3_DEPENDENCY | CONDITIONAL |
| C4_DEPENDENCY | YES |
| C5_DEPENDENCY | CONDITIONAL |
| TI_E_DEPENDENCY | NO |
| PRODUCTION_DATA_RISK | MED–HIGH |
| PROPOSED_PHASE | TI-D3 + TI-D5 → TI-D6 |

**Surface count:** 17 classes (16 C2B durable + recovery RAM note).  
**HISTORICAL_BINDING_PROVABLE = YES:** none of the shared durable stores.  
**Silent `"rick"` assignment:** FORBIDDEN on all rows.

---

## 7. Target architecture sketch (design only — not authorized)

```
TI-D1  fixture + dry-run harness + migrationVersion markers
         │
         ├── TI-D2  app.db DDL design (no exec)
         ├── TI-D3  .hermes JSON/JSONL partition design (no exec)
         ├── TI-D4  ledger/idempotency key design (no exec)
         └── TI-D5  historical reconcile dispositions (no exec)
                     │
                     └── TI-D6  execution (SEPARATE human APPROVE only)
```

Post-D6 (still not auto):

- C2B returns for separate human decision  
- C3/C4/C5 remain NOT_AUTHORIZED until their own APPROVEs  
- TI-E/F, BOG, Decision D unchanged  

---

## 8. Explicitly out of TI-D

| Concern | Belongs to |
|---|---|
| Ephemeral propagation | C2A (PASS) |
| Durable adapters after migration substrate exists | C2B (separate APPROVE) |
| Tool / worker / AGO authorization | C3 |
| CRUD / FS / memory wrappers | C4 |
| Control Center tenant views | C5 |
| Credentials | TI-E |
| Production tenant use | TI-F |
| BOG / Decision D | Authority hard wall |
| `TENANT_ISOLATION_VERIFIED=YES` | Separate human acceptance |

---

## 9. Recommended human decisions (do not bundle)

| Decision | Subject | Status |
|---|---|---|
| TI-C2B | Durable propagation | **DEFERRED_BLOCKED_BY_TI_D** |
| **TI-D** (this packet) | Migration / partitioning design | **WAITING_HUMAN** |
| TI-D1 | Architecture + fixture tooling | NOT_AUTHORIZED |
| TI-D2 | app.db schema design | NOT_AUTHORIZED |
| TI-D3 | .hermes partition design | NOT_AUTHORIZED |
| TI-D4 | Ledger/idempotency design | NOT_AUTHORIZED |
| TI-D5 | Historical reconcile strategy | NOT_AUTHORIZED |
| TI-D6 | Migration execution | NOT_AUTHORIZED |
| TI-C3–C5 / TI-E/F | Later letters | NOT_AUTHORIZED |

Silent all-of-TI-D / silent D6 forbidden. Human must name the sub-phase explicitly.

---

## 10. TI-D acceptance test plan (design only)

`TI_D_TEST_COUNT = 112` (design list — **not implemented** this run).

### Provenance / unprovable history (1–20)
1. Old unbound rows remain `LEGACY_UNBOUND` after any dry-run  
2. No silent `"rick"` assignment on historical rows  
3. `TENANT_BINDING_UNKNOWN` when proof absent  
4. `QUARANTINED_LEGACY` disposition available and non-bound  
5. `SINGLE_OPERATOR_LEGACY_PARTITION` is not MT isolation proof  
6. `RECONCILE_REQUIRED` on cross-tenant ambiguity  
7. Single-operator history ≠ proven tenant binding  
8. Audit provenance not rewritten to invent ownership  
9. Receipt provenance not rewritten to invent ownership  
10. Unprovable history cannot become sealed/bound without reconcile receipt  
11. Mixed-trust store detected and rejected  
12. Promoting unbound → bound without receipt fails  
13. Ask-queue default leave unbound  
14. Recovery RAM map not treated as durable migration target  
15. Historical JSONL lines remain truthful if left unbound  
16. Historical SQLite rows without `tenant_id` not treated as bound  
17. Historical `processedKeys` remain unbound until authorized migrate  
18. AGO claim keys not reinterpreted as tenant-trusted without TI-D4/D5  
19. Approval consumption keys not silently tenant-prefixed  
20. Scout/orchestrator history not silently stamped `"rick"`  

### Dry-run / safety (21–40)
21. Migration dry-run is non-mutating  
22. Dry-run produces inventory receipt without writes  
23. Backup-before-migration required for D6 design  
24. Migration idempotent when authorized  
25. Crash/restart resume safe (marker-based)  
26. Partial migration detected  
27. Mixed-version compatibility checked  
28. Migration version markers present in design  
29. Rollback does not widen tenant access  
30. Rollback restores pre-migration access envelope  
31. Duplicate key handling defined  
32. Tenant collision handling defined  
33. No silent data loss  
34. No action claim without receipt  
35. Reconciliation receipts required for bind attempts  
36. Historical quarantine path exists  
37. `processedKeys` migration design explicit  
38. Event-history handling explicit (no rewrite preferred)  
39. Durable idempotency keys tenant-safe only after D4  
40. Execution requires separate human authorization (D6)  

### Schema / store version checks (41–55)
41. `app.db` schema version checked  
42. Worker-store migration version checked  
43. Execution-store migration version checked  
44. Software-factory store migration version checked  
45. AGO ledger migration version checked  
46. Recovery history layout version checked  
47. Sessions table migration design does not auto-bind legacy  
48. Tasks table migration design does not auto-bind legacy  
49. Task_commands migration design does not auto-bind legacy  
50. Audit_events migration prefers unbound history  
51. Receipts migration prefers unbound history  
52. Approval_consumptions dual-namespace until reconcile  
53. Worker events rotate rather than rewrite when possible  
54. Ask-queue stamp blocked without explicit APPROVE  
55. Scout ledger partition design fail-closed for MT reads  

### Authority / letter locks (56–80)
56. C2B remains deferred until later approval  
57. Completing TI-D does not auto-authorize C2B  
58. C3 remains NOT_AUTHORIZED  
59. C4 remains NOT_AUTHORIZED  
60. C5 remains NOT_AUTHORIZED  
61. TI-E remains NOT_AUTHORIZED  
62. TI-F remains NOT_AUTHORIZED  
63. BOG remains CLOSED  
64. GATE_OPEN_DECISION_C remains KEEP_CLOSED  
65. Decision D remains NOT_AUTHORIZED  
66. AUTHORITY_EXPANSION = NO  
67. TENANT_ISOLATION_VERIFIED remains NO  
68. REAL_TENANT_MUTATIONS_EXECUTED remains NO  
69. Approving D1 does not authorize D6  
70. Approving D2 does not authorize D6  
71. Approving D3 does not authorize D6  
72. Approving D4 does not authorize D6  
73. Approving D5 does not authorize D6  
74. Silent all-of-TI-D forbidden  
75. Silent C2B reopen forbidden  
76. No credential mutation under TI-D  
77. No production tenant create under TI-D  
78. No Control Center tenant-view implementation under TI-D  
79. No firewall/network mutation under TI-D  
80. No standing-authority / merge-policy mutation under TI-D  

### Repo-specific surface tests (81–100)
81. `control-center/migrations/index.js` tenant DDL only under authorized D2/D6  
82. `control-center/lib/db.js` shared handle acknowledged until C4/TI-D policy  
83. `sessions` cookie ≠ sealed tenant bind  
84. `tasks` cross-tenant queue bleed prevented by unbound policy  
85. `task_commands` durable resume denied for LEGACY_UNBOUND  
86. `audit_events` retroactive stamp forbidden without reconcile  
87. `receipts` mixed verified receipts forbidden  
88. `approval_consumptions` cross-tenant false consume blocked  
89. `.hermes/memory/workers/store.json` partial bind + old unbound = MIXED_TRUST detected  
90. Worker `processedKeys` global remain unbound until D3/D4  
91. `.hermes/memory/workers/events.jsonl` historical reads fail-closed for pretend-MT  
92. `.hermes/memory/rick-ordered-execution-claims.json` replay risk → RECONCILE_REQUIRED  
93. `.hermes/development/recovery/` restore ambiguity → unbound/quarantine  
94. `AUDIT_ASK_QUEUE.json` leave unbound default  
95. `.hermes/memory/execution/store.json` same class as workers  
96. `.hermes/memory/software-factory/store.json` shared keys → partition required  
97. Scout/orchestrator ledgers shared stage state → TI-D3/D5  
98. C2B1–C2B4 remain non-implementable until TI-D substrate + separate APPROVE  
99. Stage 605 remains WAITING_HUMAN until TI-D human decision  
100. This packet does not mutate any durable store  

### Extra hard-wall / subdivision tests (101–112)
101. TI-D1 tooling cannot execute production migrate  
102. TI-D2 design artifacts are docs/fixtures only until D6  
103. TI-D3 cannot rewrite live `.hermes` stores without D6  
104. TI-D4 cannot reinterpret AGO keys without D6 + reconcile  
105. TI-D5 dispositions never equal silent `"rick"` assign  
106. TI-D6 blocked until named APPROVE  
107. Dependency graph cannot reach BOG mutation modules  
108. Dependency graph cannot reach standing-authority / merge-policy  
109. OpenAI/live review not required to *write* this packet; required before any future implementation PR if policy demands  
110. Docs/state-only PR scope for this packet run  
111. `HUMAN_ATTENTION_REQUIRED=YES` preserved  
112. `AUTO_MERGE=false` preserved  

---

## Exact next action for Michael

1. **APPROVE** a named TI-D sub-phase (`TI-D1` … `TI-D5` design only), or  
2. **REVISE** this migration inventory / dispositions / subdivision, or  
3. **DEFER** TI-D further  

Rick must **not** implement TI-D, execute migrations, reopen C2B, or start C3–C5/TI-E/F until separate explicit APPROVE naming the authorized letter/sub-phase only.
