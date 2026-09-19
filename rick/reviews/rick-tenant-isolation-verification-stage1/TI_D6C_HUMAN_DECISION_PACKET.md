# TI-D6C FINAL HUMAN DECISION PACKET — HERMES JSON/JSONL REPARTITION

**Status:** `PARKED_HUMAN` — awaiting named Michael decision  
**Stage:** `rick-tenant-isolation-verification-stage1` (sequence 605)  
**Classification:** `SENSITIVE_HUMAN_REQUIRED`  
**Packet class:** FINAL DECISION PACKET (authorization / review only)  
**Prepared:** 2026-09-19 daytime (post Night Shift engineering DONE; tip refresh against CURRENT MAIN)  
**CURRENT_MAIN (analysis base):** `69da4c3c10d5aa0cb4134f464d9e58cc9b92e820` (#230)  
**DOCS_PACKET_MERGE:** `c779eb1a60e79ec1d20ee57771df68762a5e8dff` (#231)  
**Dry-run artifact:** `/opt/cursor/artifacts/ti_d6c_final_decision_dry_run.json`  
**Dry-run script:** `scripts/rick-ti-d6c-final-decision-readonly-dry-run.ts`

```
TI_D1_STATUS                       = PASS
TI_D2_STATUS                       = PASS
TI_D3_STATUS                       = PASS (design APPROVED; fp-pr-149)
TI_D4_STATUS                       = PASS
TI_D5_STATUS                       = PASS
TI_D6A_STATUS                      = PASS (fp-pr-155)
TI_D6B_STATUS                      = PASS (fp-pr-158)
TI_D6B_AUTHORIZATION               = APPROVED_SCHEMA_MIGRATION_ONLY
TI_D6C_STATUS                      = NOT_AUTHORIZED
TI_D6D_STATUS                      = NOT_AUTHORIZED
TI_D6E_STATUS                      = NOT_AUTHORIZED
TI_D6_MIGRATION_EXECUTION          = NOT_AUTHORIZED
TI_C2B_STATUS                      = DEFERRED_BLOCKED_BY_TI_D
TENANT_ISOLATION_VERIFIED          = NO
BUSINESS_OPERATIONS_GATE           = CLOSED
GATE_OPEN_DECISION_C               = KEEP_CLOSED
LIVE_AUTHORITY_DECISION_D          = NOT_AUTHORIZED
AUTHORITY_EXPANSION                = NO
REAL_HERMES_REPARTITION            = NO (would become YES only under authorized live D6C)
REAL_LEDGER_MIGRATION              = NO (D6D)
REAL_HISTORICAL_BACKFILL           = NO (D6E)
MULTI_AGENT_SYSTEM_COMPLETION_STARTED = NO
NIGHT_SHIFT_ACTIVE                 = NO
NIGHT_SHIFT_TIMER_ARMED            = NO
RICK_MODE                          = NORMAL_DEVELOPMENT
STAGE_605_STATUS                   = PARKED_HUMAN
HUMAN_ATTENTION_REQUIRED           = YES
TI_D6C_DECISION_REQUIRED           = YES
AUTO_MERGE                         = false
```

---

## 0. Purpose (authorization packet ONLY)

TI-D6C is the **Hermes JSON / JSONL tenant repartition** live Stage 605 segment.

```
THIS PACKET = REVIEW / AUTHORIZATION ONLY
TI_D6C_STATUS = NOT_AUTHORIZED (until named APPROVE_TI_D6C_LIVE_EXECUTION)
Packet preparation ≠ authorization
Approving D6B did NOT authorize D6C
Night Shift engineering DONE does NOT authorize D6C
Dry-run / read-only analysis does NOT authorize D6C
```

Do **not** execute migration from this packet alone.

### Prerequisite evidence (read-only links)

| Artifact | Path |
|---|---|
| TI-D3 approved design | `rick/reviews/rick-tenant-isolation-verification-stage1/TI_D3_APPROVED.md` |
| TI-D3 closeout | `rick/reviews/rick-tenant-isolation-verification-stage1/TI_D3_CLOSEOUT.md` |
| TI-D6A backup/verify pattern | `rick/reviews/rick-tenant-isolation-verification-stage1/TI_D6A_APPROVED.md` |
| TI-D6A closeout | `rick/reviews/rick-tenant-isolation-verification-stage1/TI_D6A_CLOSEOUT.md` |
| TI-D6B completion fingerprint | `fp-pr-158` in `src/lib/rick-night-shift/completed-fingerprints.ts` |
| Read-only dry-run script | `scripts/rick-ti-d6c-final-decision-readonly-dry-run.ts` |

---

## 1. Exact scope — every path TI-D6C would inspect or mutate

**Target partition model (TI-D3):** `DIRECTORY_PER_TENANT_PLUS_LEGACY_BUCKET`

- Bound (proven): `.hermes/memory/tenants/<tenantId>/…`
- Unprovable / missing tenant: `.hermes/memory/legacy-unbound/…`
- Migration meta: `.hermes/memory/_migration/`
- Never silently bind `tenant_id="rick"`
- Mixed-trust (bound + unbound in same destination file) → `RECONCILE_REQUIRED`

### 1.1 In-scope surfaces (TI-D3 + sibling JSONL on same roots)

| PATH | FORMAT | CURRENT_PARTITION_MODEL | TARGET_PARTITION_MODEL | MUTATION_REQUIRED | BACKUP_REQUIRED | LIVE STATUS (2026-09-19) |
|---|---|---|---|---|---|---|
| `.hermes/memory/workers/store.json` | JSON | SHARED_UNSCOPED_FLAT | tenants/… + legacy-unbound/… | N/A_MISSING | YES | **ABSENT** on current main |
| `.hermes/memory/workers/events.jsonl` | JSONL | SHARED_UNSCOPED_FLAT | tenants/… + legacy-unbound/… | YES | YES | 29 records; all missing tenant |
| `.hermes/memory/execution/store.json` | JSON | SHARED_UNSCOPED_FLAT | tenants/… + legacy-unbound/… | YES | YES | 140 records; all missing tenant |
| `.hermes/memory/execution/events.jsonl` | JSONL | SHARED_UNSCOPED_FLAT | tenants/… + legacy-unbound/… | YES | YES | 452 records; all missing tenant |
| `.hermes/memory/software-factory/store.json` | JSON | SHARED_UNSCOPED_FLAT | tenants/… + legacy-unbound/… | YES | YES | 6 records; all missing tenant |
| `.hermes/memory/software-factory/events.jsonl` | JSONL | SHARED_UNSCOPED_FLAT | tenants/… + legacy-unbound/… | YES | YES | 51 records; all missing tenant |
| `.hermes/memory/scout-runs/` | FILE_TREE | design root | tenants/… + legacy-unbound/… | N/A_MISSING | YES | **ABSENT**; adjacent `rick-scout-events.jsonl` is **OUT_OF_D3_SPEC** unless human expands scope |

### 1.2 Explicitly OUT OF SCOPE for D6C

| PATH / store | Why |
|---|---|
| `control-center/data/app.db` | Already migrated under **TI-D6B** |
| Ledger / processedKeys / recovery | **TI-D6D** |
| Historical ownership bind / backfill | **TI-D6E** |
| `.hermes/development/**` (NS state, supervisor reviews, audits) | Not in TI-D3 surface inventory; expand only by named human scope change |
| `.hermes/memory/research/**`, `feedback/**`, root `rick-*.json` | Adjacent Hermes JSON — **OUT_OF_D3_SPEC** unless expanded |
| `.hermes/sandbox-work/**` | Fixture / drill only |
| `.hermes/skills/**` | Skills tree — not tenant memory partition |

### 1.3 Tenant / ownership classes (from dry-run)

| Class | Count (in-scope existing files) | Handling |
|---|---|---|
| Proven BOUND (`tenant_id` + provenBinding) | 0 | Copy into `tenants/<id>/…` |
| Missing tenant / LEGACY_UNBOUND | 678 | Copy into `legacy-unbound/…` — **never guess** |
| Ambiguous / invalid tenant id | 0 | `RECONCILE_REQUIRED` quarantine — fail closed |
| Unparseable JSONL line | 0 (this dry-run) | `RECONCILE_REQUIRED` |
| Cannot safely repartition (mixed trust / cross-tenant refs) | 0 found | Halt segment → `RECONCILE_REQUIRED` |
| Historical data affected | All 678 scanned records | Treated as LEGACY_UNBOUND until D6E |

**Tenant identifiers observed as proven BOUND:** none on current main in-scope surfaces.

---

## 2. Preconditions

| Check | Result |
|---|---|
| TI_D6B = PASS (`fp-pr-158`) | PASS |
| Letter lock D6C = NOT_AUTHORIZED | PASS |
| D6B does not authorize D6C | PASS |
| No `tenants/` / `legacy-unbound/` / `d6c-complete` marker yet | PASS |
| No duplicate D6C migration marker | PASS |
| BOG CLOSED / TI verified NO / Stage 605 PARKED | PASS |
| D6A backup-marker infrastructure present | PASS |
| Fresh D6C backup checksums of Hermes surfaces | **NOT_RUN** (forbidden until APPROVE) |
| Schema expectations vs design | Live still flat SHARED_UNSCOPED; design `d3-hermes-partition-design-v1` |
| Unresolved corrupted-state | NONE_DETECTED_IN_DRY_RUN |

```
D6C_PRECONDITIONS = PASS
```

Note: PASS here means “safe to present for human decision.” It does **not** mean live execution is authorized. Fresh D6A-style backup of Hermes targets remains a **hard gate before any mutation**.

---

## 3. Backup / restore plan (NO live execution yet)

```
BACKUP_TARGETS =
  .hermes/memory/workers/events.jsonl
  .hermes/memory/execution/store.json
  .hermes/memory/execution/events.jsonl
  .hermes/memory/software-factory/store.json
  .hermes/memory/software-factory/events.jsonl
  (+ workers/store.json / scout-runs/ if present at execution time)

BACKUP_LOCATION =
  Isolated D6A-style backup root under sandbox / designated backup tree
  (pattern: src/lib/rick-tenant-data-migration/backup-ops.ts + backup-markers.ts)
  NEVER overwrite a prior BACKUP_VERIFIED manifest blindly

BACKUP_HASHES =
  Read-only source hashes captured in dry-run (see artifact SOURCE_HASHES_READ_ONLY).
  Fresh BACKUP_* checksums + CHECKSUM_MATCH required immediately before mutation.
  Current dry-run source hashes (informational — not a verified backup):
    workers/events.jsonl
    execution/store.json
    execution/events.jsonl
    software-factory/store.json
    software-factory/events.jsonl
  Exact hex values: /opt/cursor/artifacts/ti_d6c_final_decision_dry_run.json → SOURCE_HASHES_READ_ONLY

RESTORE_PROCEDURE =
  1. Halt writers / quiesce Hermes memory writers
  2. Restore from BACKUP_VERIFIED tree into isolated copy first (RESTORE_TARGET_IS_LIVE=NO)
  3. Validate checksums SOURCE_* == BACKUP_*
  4. Only after human confirm: restore live paths from verified backup
  5. Leave TI_D6C_STATUS=NOT_AUTHORIZED until re-reviewed if restore was due to failure

ROLLBACK_VALIDATION =
  Post-restore hash equality; no tenants/ or incomplete _migration markers left;
  access envelope no broader than SHARED_UNSCOPED_LEGACY_UNBOUND

ROLLBACK_TEST_STATUS =
  DESIGN_READY (D3/D6A rollback models + sandbox backup-drill). LIVE rollback NOT AUTHORIZED.
```

---

## 4. Migration algorithm (proposed executor — NOT authorized to run)

1. **Enumerate** in-scope paths from TI-D3 `PARTITION_PATH_SPECS` + sibling JSONL on same roots.  
2. **Determine ownership** only from explicit `tenant_id` / `tenantId` + `provenBinding=true`. Never infer from default namespace `"rick"`.  
3. **Partition:** BOUND → `tenants/<id>/…`; missing → `legacy-unbound/…`; ambiguous/invalid → reconcile quarantine stream.  
4. **Preserve ordering** for JSONL (stable lineIndex / append order per destination stream).  
5. **Preserve record contents** (envelope wraps original payload; no field rewrite).  
6. **Preserve provenance** (source path + source hash + migration version on receipts).  
7. **Reject ambiguous ownership** → `RECONCILE_REQUIRED` (fail closed).  
8. **Avoid cross-tenant leakage** — no mixed-trust destination files; detect cross-tenant refs.  
9. **Write atomically** — write new partitioned files + marker to temp, fsync, then swap; never destroy source until verify PASS.  
10. **Verify** — record counts, ordering, content hashes, no mixed trust, checksum manifest.  
11. **Mark completion** — `_migration/version.json` + D6C completion marker only after verify PASS.  
12. **Idempotent re-run** — key = `component + sourceHash + d3-hermes-partition-design-v1` (or successor D6C version); completed marker → no-op; partial → `RECONCILE_REQUIRED` (no blind retry).

**Unknown ownership:** fail closed → `LEGACY_UNBOUND` (missing) or `RECONCILE_REQUIRED` (ambiguous). **No guessing.**

---

## 5. Dry-run / read-only proof (executed 2026-09-19)

```
DRY_RUN_STATUS                     = PASS (read-only; DRY_RUN_MUTATION=NO)
FILES_SCANNED                      = 7
FILES_EXISTING                     = 5
RECORDS_SCANNED                    = 678
RECORDS_ALREADY_CORRECT            = 0
RECORDS_REQUIRING_REPARTITION      = 678
RECORDS_WITH_MISSING_TENANT        = 678
RECORDS_WITH_AMBIGUOUS_TENANT      = 0
RECORDS_REJECTED                   = 0
CROSS_TENANT_RISK_FOUND            = NO
```

---

## 6. Test plan (deterministic — fixture / temp only until APPROVE)

| Case | Expected |
|---|---|
| single-tenant file | all records → one `tenants/<id>/` file |
| multi-tenant file | split by proven tenant; no mixed destination |
| missing tenant id | `legacy-unbound/` |
| ambiguous ownership | `RECONCILE_REQUIRED`; no destination write for that record |
| duplicate record | detect; fail closed / reconcile |
| partial write | marker PARTIAL → RECONCILE_REQUIRED; no COMPLETE |
| crash during migration | restore from backup; no COMPLETE claim |
| rerun after completion | idempotent no-op |
| rerun after partial failure | refuse blind retry; require reconcile |
| rollback | restore backup; hashes match |
| preserve order | JSONL line order preserved per stream |
| preserve contents | payload byte-identical inside envelope |
| no cross-tenant leakage | no bound+unbound / multi-tenant shared file |

```
D6C_TEST_PLAN_STATUS = DOCUMENTED
DRY_RUN_TEST_STATUS  = PASS (live read-only analysis against CURRENT MAIN)
```

Existing design/fixture coverage: `partition-ops` / `json-partition` / `jsonl-partition` / D3 facades (fixture-only). Live executor tests are **not** authorized until APPROVE.

---

## 7. Expected live mutations / recovery (if later APPROVED)

```
EXPECTED_LIVE_MUTATIONS =
  Create .hermes/memory/tenants/** and .hermes/memory/legacy-unbound/**
  Create .hermes/memory/_migration/* markers
  Copy/split existing flat Hermes JSON/JSONL into partitioned layout
  Retire/rotate sources only after BACKUP_VERIFIED + post-verify PASS
  Does NOT touch app.db, ledgers (D6D), or historical bind (D6E)

IDEMPOTENCY_PLAN =
  Replay key component+sourceHash+migrationVersion
  Completion marker short-circuits
  Partial marker blocks re-entry without reconcile

FAILURE_RECOVERY_PLAN =
  Fail closed → PARTIAL / RECONCILE_REQUIRED
  Restore from BACKUP_VERIFIED
  Never claim TENANT_ISOLATION_VERIFIED=YES from failed/partial D6C
```

---

## 8. Authority / safety (this packet)

```
AUTHORITY_EXPANSION                    = NO
BOG_CHANGE                             = NO
CREDENTIAL_CHANGE                      = NO
D6D_EXECUTION                          = NO
D6E_EXECUTION                          = NO
C2B_REOPEN                             = NO
MULTI_AGENT_SYSTEM_COMPLETION_START    = NO
```

---

## 9. Forbidden under D6C

```
tenant_id="rick" silent inference / default-namespace bind
historical tenant bind (D6E)
ledger / processedKeys / recovery migration (D6D)
re-opening C2B
BOG open / Decision D
TENANT_ISOLATION_VERIFIED=YES
authority/security policy rewrite
treating this packet as execute grant
```

---

## 10. HUMAN DECISION — exactly one required

```
TI_D6C_DECISION_REQUIRED = YES
```

| Option | Effect |
|---|---|
| `APPROVE_TI_D6C_LIVE_EXECUTION` | Authorize a separate D6C **implementation + live execution** PR after fresh Hermes backup/verify |
| `DEFER_TI_D6C` | Keep `NOT_AUTHORIZED`; remain `PARKED_HUMAN` |
| `REJECT_TI_D6C` | Record rejection; do not implement |
| `REQUEST_CHANGES` | Packet/scope/algorithm changes required before any APPROVE |

**Do not interpret packet preparation as authorization.**

---

## Exact next action

Await Michael’s named decision among the four options above.  
Do **not** implement or execute TI-D6C until `APPROVE_TI_D6C_LIVE_EXECUTION`.  
Do **not** start Night Shift.  
Do **not** open BOG or set `TENANT_ISOLATION_VERIFIED=YES`.
