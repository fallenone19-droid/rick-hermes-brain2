# GAP-03 TARGETED REMEDIATION PACKET — hermes_flat_historical_residue (+ host_runtime separation)

**Status:** `PARKED_HUMAN` — decision / implementation packet ONLY (no implementation)  
**Stage:** `rick-tenant-isolation-verification-stage1` (sequence 605)  
**Classification:** `SENSITIVE_HUMAN_REQUIRED`  
**Human decision:** `REQUEST_GAP_03_RESIDUAL_REMEDIATION` (targeted; do **not** reopen completed broad hermes_tree/audit_logs remediation)  
**Prepared:** 2026-09-20  
**CANONICAL_REPO:** `michael-hall/rick-hermes-brain2`  
**CURRENT_MAIN:** `bc66bd0f6f10af6f098c9e01e14fc1a88ab27282`  
**Analysis artifact:** `/opt/cursor/artifacts/gap03_flat_historical_analysis.json`

```
THIS_PACKET                        = GAP_03_FLAT_HISTORICAL_REMEDIATION_DECISION_ONLY
IMPLEMENTATION_STARTED             = NO
RESIDUAL_ACCEPTANCE_EXECUTED       = NO
GAP_04_STARTED                     = NO
TENANT_ISOLATION_VERIFIED          = NO
ACCEPT_TENANT_ISOLATION_VERIFIED   = NOT_AUTHORIZED
BUSINESS_OPERATIONS_GATE           = CLOSED
LIVE_AUTHORITY_DECISION_D          = NOT_AUTHORIZED
MULTI_AGENT_SYSTEM_COMPLETION_STARTED = NO
AUTO_MERGE                         = false
```

---

## 0. Scope (narrow)

**In scope**

1. `hermes_flat_historical_residue` (exact live probe: `.hermes/memory/workers`)  
2. `hermes_host_runtime` **only** as needed to separate it cleanly from historical residue  

**Out of scope (already completed / do not reopen)**

- Broad hermes_tree rollup remediation (already `SHARED_BUT_SCOPED`)  
- Broad audit_logs structure remediation (already separated from CC B; inventory done)  
- monitoring_history / recovery_artifacts / tool_registries / transport_metadata remediation  

**Hard rule:** `ACCEPT_GAP_03_RESIDUAL_hermes_tree` must **not** silently clear tenant-bearing flat historical content unless remediation proves that content is safely isolated (quarantined / migrated / non-tenant-bearing with receipts).

---

## 1. hermes_flat_historical_residue — exact analysis

### 1.1 Status

```
HERMES_FLAT_HISTORICAL_RESIDUE_STATUS = SHARED_UNSCOPED (classifier live)
HERMES_FLAT_HISTORICAL_EXACT_PATHS    = .hermes/memory/workers/events.jsonl
  (directory .hermes/memory/workers exists; store.json ABSENT on flat path)
```

### 1.2 Exact files + tenant-bearing scan (CURRENT MAIN live)

| File | Exists | Lines/bytes | Tenant-field hints (`tenantId`, `TENANT_*`, `tenants/`, …) | Content summary |
|---|---|---|---|---|
| `.hermes/memory/workers/events.jsonl` | YES | 29 lines / 6148 B | **0 matches** | Worker events, kind=`NO_CAPABLE_WORKER` only; no `tenantId` field |
| `.hermes/memory/workers/store.json` | **NO** | — | — | Live worker store is under `legacy-unbound/workers/store.json` |

```
TENANT_BEARING_FILE_COUNT          = 0   (under exact flat workers path)
TENANT_BEARING_DATA_SUMMARY        = NONE in flat workers files.
  Note: earlier whole-tree inventory TENANT_BEARING tags were elsewhere under .hermes/,
  not in .hermes/memory/workers. This packet scopes the residue to the classifier path.
```

### 1.3 Partition / ownership

```
TENANT_OWNERSHIP_DETERMINABLE      = NO
  - No tenantId / tenants/{id} markers in flat events.jsonl
  - Not bindable to an identifiable customer tenant partition from content alone
LEGACY_UNBOUND_APPLICABLE          = YES (as disposition class for pre-C2B SO host events)
  - Parallel live partitioned store already at:
      .hermes/memory/legacy-unbound/workers/{store.json,events.jsonl}
  - Flat file is historical leftover, not the NEW-write target
```

### 1.4 Runtime readers / NEW writes

```
CURRENT_RUNTIME_READERS =
  - src/lib/rick-workers/events.ts → listWorkerEvents → readC2bHermesText("workers/events.jsonl")
  - src/lib/rick-workers/persistence.ts → load → readC2bHermesText("workers/store.json")
  Behavior (c2b-hermes-io.ts):
    1) read partitioned path (tenants/{id}/ or legacy-unbound/) first
    2) if miss AND (LEGACY_UNBOUND binding OR allowHistoricalFlatFallback):
       fall back to historical flat .hermes/memory/<relativeFile>
  Default module opts: allowLegacyUnbound=true ⇒ LEGACY_UNBOUND binding ⇒
  flat historical fallback CAN still be read after partitioned miss.

NEW_FLAT_WRITES_POSSIBLE           = NO (for C2B NEW-write path)
  - writeC2bHermesText / appendC2bHermesLine hard-forbid writing historicalFlatAbs
  - Proof surface already in C2B smokes (no flat NEW write)
  - Residual risk is READ fallback + classifier SHARED_UNSCOPED, not new flat writes
```

### 1.5 Remediation options (preferred order)

| Option | Feasible? | Notes |
|---|---|---|
| **A. Migrate to tenant partitions** | **NO** (not for this content) | Ownership not determinable; no tenant markers; would invent tenant binding |
| **B. Quarantine / fail-close MULTI reads of flat path** | **YES (preferred)** | Deny historical flat fallback under MULTI; keep SO optional read or also deny; leave files on disk (no delete) |
| **C. Explicit LEGACY_UNBOUND bind** | **PARTIAL** | NEW path already legacy-unbound; flat is historical leftover — label + quarantine better than “bind” into unbound |
| **D. Residual ACCEPT only** | Last resort | Only if B cannot ship; do **not** use ACCEPT_hermes_tree alone to cover flat residue |

```
MIGRATION_FEASIBLE                 = NO (no tenant ownership)
QUARANTINE_FEASIBLE                = YES
LEGACY_UNBOUND_APPLICABLE          = YES (context; not a substitute for flat quarantine)
DELETION_REQUIRED                  = NO
  DO NOT delete anything in this run or as default remediation.
```

### 1.6 Minimum safe remediation (Stage-605)

```
MINIMUM_SAFE_REMEDIATION =
  1) Fail-close historical flat fallback for workers surfaces under MULTI:
       readC2bHermesText / list paths: do not read .hermes/memory/workers/*
       when mode=MULTI (unless explicit ops override env that is fail-closed by default).
  2) Keep C2B NEW-write flat forbid (already true).
  3) Classifier: after quarantine proven, reclassify hermes_flat_historical_residue to
       SHARED_BUT_SCOPED (quarantined historical) OR NOT_CONFIGURED if empty —
       OR leave SHARED_UNSCOPED until separate residual ACCEPT of a dedicated id.
  4) Decouple residual successor map:
       ACCEPT_GAP_03_RESIDUAL_hermes_tree MUST NOT auto-clear
       hermes_flat_historical_residue until quarantine receipts PASS
       (or require ACCEPT_GAP_03_RESIDUAL_hermes_flat_historical_residue separately).
  5) hermes_host_runtime: reclassify as HOST_GLOBAL_BY_DESIGN pending accept
       (like tool_registries) WITHOUT implying flat historical is accepted.
  6) No D6 historical rewrite; no AGO mutation; no deletion.
```

---

## 2. hermes_host_runtime — separation

```
HERMES_HOST_RUNTIME_STATUS         = SHARED_UNSCOPED (live path .hermes/skills)
HOST_RUNTIME_CAN_BE_SEPARATED_FROM_HISTORICAL_RESIDUE = YES

Evidence:
  - Host runtime probes: skills/, development/, sandbox-work/
  - Same class as tool_registries (host capability / host ops), not tenant datastore
  - Does not contain the flat workers historical file
  - May be treated as HOST_GLOBAL_BY_DESIGN_PENDING_ACCEPTANCE independently
  - Must NOT be bundled with flat historical TENANT_BEARING risk in one ACCEPT
```

Recommended classifier/docs outcome (implementation later):

- `hermes_host_runtime` → residual class **C** (host-global) or keep D-successor but **exclude from hermes_tree ACCEPT auto-clear of flat**  
- Prefer: host_runtime aligned with `tool_registries` acceptance semantics; flat historical remains its own decision/remediation target  

---

## 3. audit_logs reassessment (no additional remediation)

Live inventory (post PR #271):

```
AUDIT_LOGS_TENANT_BEARING_COUNT    = 0
AUDIT_HOST_STAGE_ONLY_COUNT        = 25
AUDIT_LOGS_READY_FOR_RESIDUAL_ACCEPTANCE = YES
```

Structure already remediated (hermes development audits ≠ CC B plane).  
Suitable for **ordinary residual acceptance** without further remediation.  
Still `SHARED_UNSCOPED` until named `ACCEPT_GAP_03_RESIDUAL_audit_logs` (not issued this run).

---

## 4. Required tests (post-implementation — not this run)

```
REQUIRED_TESTS =
  T1  Historical-file inventory receipt for .hermes/memory/workers/** (exact paths, tags, hashes)
  T2  Tenant ownership determination receipt (expect: UNDETERMINABLE / no tenantId)
  T3  Quarantine/migration receipts (prefer quarantine; no delete)
  T4  Cross-tenant negative reads under MULTI:
        TENANT_A cannot obtain flat .hermes/memory/workers/events.jsonl via worker list APIs
        / readC2bHermesText historical fallback
  T5  NEW-write fail-closed: writeC2bHermesText still cannot write flat path
  T6  Legacy-unbound: partitioned legacy-unbound/workers reads/writes still work under SO/default opts
  T7  hermes_host_runtime classification separated; ACCEPT_hermes_tree does not clear flat without proof
  T8  GAP-03 composite regression (honest blockers; no false residual ACCEPT)
  T9  TI-B + C2A/C2B/C3/C4/C5/E/F regressions PASS
  T10 Walls: YES=NO; ACCEPT_TI=NOT_AUTHORIZED; BOG CLOSED; no Decision D / Multi-Agent
```

---

## 5. Exact implementation authorization

Packet preparation ≠ implement.

```
IMPLEMENTATION_AUTHORIZATION_REQUIRED =
  APPROVE_GAP_03_RESIDUAL_REMEDIATION_FLAT_HISTORICAL_WORKERS

SCOPE_WHEN_APPROVED =
  - quarantine/fail-close MULTI historical flat workers reads
  - classifier/successor-map separation (host_runtime vs flat historical)
  - receipts + tests T1–T10
  ONLY

FORBIDDEN_EVEN_AFTER_APPROVE =
  - residual ACCEPT_* for any id
  - GAP-04 / ACCEPT_TENANT_ISOLATION_VERIFIED / YES=true
  - deletion of historical files
  - D6 historical rebind / AGO mutation
  - remediating monitoring/recovery/tool_registries/transport beyond docs notes
  - reopening completed broad hermes_tree/audit structure work except successor-map fix

DEFER_STRING =
  DEFER_GAP_03_RESIDUAL_REMEDIATION_FLAT_HISTORICAL_WORKERS

REJECT_STRING =
  REJECT_GAP_03_RESIDUAL_REMEDIATION_FLAT_HISTORICAL_WORKERS
```

---

## 6. Walls / composite (unchanged this run)

```
RESIDUAL_ACCEPTANCE_EXECUTED       = NO
COMPOSITE_RESULT                   = BLOCKED_PENDING_HUMAN_RESIDUAL_DECISION
TENANT_ISOLATION_VERIFIED          = NO
ACCEPT_TENANT_ISOLATION_VERIFIED   = NOT_AUTHORIZED
BUSINESS_OPERATIONS_GATE           = CLOSED
LIVE_AUTHORITY_DECISION_D          = NOT_AUTHORIZED
MULTI_AGENT_SYSTEM_COMPLETION_STARTED = NO
GAP_04_STARTED                     = NO
IMPLEMENTATION_STARTED             = NO
```

---

## FINAL PACKET RETURN

```
HERMES_FLAT_HISTORICAL_RESIDUE_STATUS = SHARED_UNSCOPED
HERMES_FLAT_HISTORICAL_EXACT_PATHS    = .hermes/memory/workers/events.jsonl
TENANT_BEARING_FILE_COUNT             = 0
TENANT_BEARING_DATA_SUMMARY           = NONE (NO_CAPABLE_WORKER events only; no tenantId)
CURRENT_RUNTIME_READERS               = rick-workers events/persistence via readC2bHermesText (+ historical flat fallback when LEGACY_UNBOUND)
NEW_FLAT_WRITES_POSSIBLE              = NO (C2B)
TENANT_OWNERSHIP_DETERMINABLE         = NO
MIGRATION_FEASIBLE                    = NO
QUARANTINE_FEASIBLE                   = YES
LEGACY_UNBOUND_APPLICABLE             = YES
DELETION_REQUIRED                     = NO

HERMES_HOST_RUNTIME_STATUS            = SHARED_UNSCOPED (separable HOST_GLOBAL_BY_DESIGN)
HOST_RUNTIME_CAN_BE_SEPARATED_FROM_HISTORICAL_RESIDUE = YES

AUDIT_LOGS_TENANT_BEARING_COUNT       = 0
AUDIT_LOGS_READY_FOR_RESIDUAL_ACCEPTANCE = YES

MINIMUM_SAFE_REMEDIATION              = MULTI fail-close flat workers historical read fallback + successor-map decoupling + host_runtime host-global separation (no delete/migrate)
REQUIRED_TESTS                        = T1–T10
IMPLEMENTATION_AUTHORIZATION_REQUIRED = APPROVE_GAP_03_RESIDUAL_REMEDIATION_FLAT_HISTORICAL_WORKERS
IMPLEMENTATION_STARTED                = NO

DECISION_PACKET_STATUS                = READY_FOR_HUMAN_AUTHORIZATION
NEXT_ACTION = STOP. Await APPROVE_GAP_03_RESIDUAL_REMEDIATION_FLAT_HISTORICAL_WORKERS (or DEFER/REJECT). Do NOT implement. Do NOT accept residuals. Do NOT start GAP-04.
```

STOP. Do **not** implement. Do **not** accept residuals. Do **not** start GAP-04.
