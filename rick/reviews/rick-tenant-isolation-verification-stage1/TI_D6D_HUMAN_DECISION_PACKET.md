# TI-D6D FINAL HUMAN DECISION PACKET — LEDGER / IDEMPOTENCY / RECOVERY LIVE APPLICATION

**Status:** `PARKED_HUMAN` — awaiting named Michael decision  
**Stage:** `rick-tenant-isolation-verification-stage1` (sequence 605)  
**Classification:** `SENSITIVE_HUMAN_REQUIRED`  
**Packet class:** FINAL DECISION PACKET (authorization / review only)  
**Prepared:** 2026-09-19 (post TI-D6C PASS; against CURRENT MAIN)  
**CURRENT_MAIN (analysis base):** `765ef3103d2e3c1d96907634e37864b909990c4d` (#235 tip)  
**Dry-run artifact:** `/opt/cursor/artifacts/ti_d6d_final_decision_dry_run.json`  
**Dry-run script:** `scripts/rick-ti-d6d-final-decision-readonly-dry-run.ts`

```
TI_D1_STATUS                       = PASS
TI_D2_STATUS                       = PASS
TI_D3_STATUS                       = PASS
TI_D4_STATUS                       = PASS (design APPROVED; fp-pr-151)
TI_D5_STATUS                       = PASS
TI_D6A_STATUS                      = PASS (fp-pr-155)
TI_D6B_STATUS                      = PASS (fp-pr-158)
TI_D6C_STATUS                      = PASS (fp-pr-233)
TI_D6D_STATUS                      = NOT_AUTHORIZED
TI_D6E_STATUS                      = NOT_AUTHORIZED
TI_D6_MIGRATION_EXECUTION          = NOT_AUTHORIZED
TI_C2B_STATUS                      = DEFERRED_BLOCKED_BY_TI_D
TENANT_ISOLATION_VERIFIED          = NO
BUSINESS_OPERATIONS_GATE           = CLOSED
GATE_OPEN_DECISION_C               = KEEP_CLOSED
LIVE_AUTHORITY_DECISION_D          = NOT_AUTHORIZED
AUTHORITY_EXPANSION                = NO
REAL_LEDGER_MIGRATION              = NO (would become YES only under authorized live D6D)
REAL_RECOVERY_MIGRATION            = NO
REAL_HISTORICAL_BACKFILL           = NO (D6E)
MULTI_AGENT_SYSTEM_COMPLETION_STARTED = NO
NIGHT_SHIFT_ACTIVE                 = NO
NIGHT_SHIFT_TIMER_ARMED            = NO
RICK_MODE                          = NORMAL_DEVELOPMENT
STAGE_605_STATUS                   = PARKED_HUMAN
HUMAN_ATTENTION_REQUIRED           = YES
TI_D6D_DECISION_REQUIRED           = YES
AUTO_MERGE                         = false
```

---

## 0. Purpose (authorization packet ONLY)

TI-D6D is the **ledger / idempotency / recovery live application** Stage 605 segment.

Design source of truth: **TI-D4** (`d4-ledger-idempotency-design-v1`, pattern `TENANT_PREFIXED_KEY_NAMESPACE_PLUS_LEGACY_UNBOUND_BUCKET`).

```
THIS PACKET = REVIEW / AUTHORIZATION ONLY
TI_D6D_STATUS = NOT_AUTHORIZED (until named APPROVE_TI_D6D_LIVE_EXECUTION)
Packet preparation ≠ authorization
Approving D6C did NOT authorize D6D
D6C PASS does NOT authorize D6D
Dry-run / read-only analysis does NOT authorize D6D
```

Do **not** execute ledger migration from this packet alone.

### Prerequisite evidence (read-only links)

| Artifact | Path |
|---|---|
| TI-D4 approved design | `rick/reviews/rick-tenant-isolation-verification-stage1/TI_D4_APPROVED.md` |
| TI-D4 closeout | `rick/reviews/rick-tenant-isolation-verification-stage1/TI_D4_CLOSEOUT.md` |
| TI-D6C canonical handoff | `rick/reviews/rick-tenant-isolation-verification-stage1/RICK_HANDOFF__rick-ti-d6c-live-execution__postmerge__d6c-live-mu8lrove__2026-09-19T16-29-33-482Z.md` |
| TI-D6C completion fingerprint | `fp-pr-233` |
| Umbrella D6 packet (segment C) | `rick/reviews/rick-tenant-isolation-verification-stage1/TI_D6_HUMAN_DECISION_PACKET.md` |
| Read-only dry-run script | `scripts/rick-ti-d6d-final-decision-readonly-dry-run.ts` |

---

## 1. Exact live scope — every store TI-D6D would create / modify / wrap / enforce

**Target ledger model (TI-D4):** `TENANT_PREFIXED_KEY_NAMESPACE_PLUS_LEGACY_UNBOUND_BUCKET`

- Bound: durable key `tenant/{tenantId}::{rawKey}`
- Unprovable / missing tenant: `legacy-unbound::{rawKey}`
- Migration meta: `.hermes/memory/_migration/ledger-version.json` (+ D6D complete/partial markers when implemented)
- Never silently bind `tenant_id="rick"`
- Crash / unknown-effect / partial → `RECONCILE_REQUIRED` (no blind retry)

### 1.1 In-scope surfaces (live inventory 2026-09-19)

| COMPONENT | PATH_OR_STORE | CURRENT_STATE | TARGET_STATE | LIVE_MUTATION_REQUIRED | BACKUP_REQUIRED | IDEMPOTENCY_KEY | RECOVERY_BEHAVIOR | LIVE STATUS |
|---|---|---|---|---|---|---|---|---|
| `ago_durable_ledger` | `.hermes/memory/rick-ordered-execution-claims.json` | SHARED_UNSCOPED_FLAT (173 rows; 0 tenant_id) | tenant-prefixed / legacy-unbound claim envelopes under D4 layout | **YES** | YES | `ago_durable_ledger\|<sourceHash>\|d4-ledger-idempotency-design-v1` | crash-after-claim / unknown-effect → RECONCILE_REQUIRED | 173 rows; 51 `state=UNKNOWN`; 0 dups; 0 corrupt |
| `worker_processed_keys` | `.hermes/memory/workers/store.json#processedKeys` | **ABSENT** | `tenants/{id}/workers/processedKeys.json` + `legacy-unbound/workers/processedKeys.json` | **N/A_MISSING** | YES | `worker_processed_keys\|<sourceHash>\|…` | partial set → RECONCILE_REQUIRED | flat store absent (also absent pre-D6C) |
| `recovery_history` | `.hermes/development/recovery/` | **ABSENT** | `tenants/{id}/recovery/` + `legacy-unbound/recovery/` | **N/A_MISSING** | YES | `recovery_history\|<treeHash>\|…` | RECONCILE_REQUIRED_NO_BLIND_REPLAY | dir absent |
| `cc_approval_consumptions` | `control-center/data/app.db#approval_consumptions` | D6B schema present; **0 rows** | D4 approval-key semantics / binding fill if rows appear | **N/A_EMPTY** | YES | `cc_approval_consumptions\|<dbChecksum>\|…` | unknown effect → RECONCILE_REQUIRED; **no schema DDL** | table exists; count=0 |

### 1.2 What D6D does / does not affect

| Concern | In D6D? |
|---|---|
| Hermes migration ledgers (AGO claims namespaces) | **YES** |
| Execution ledgers (`rick-ordered-execution-claims.json`) | **YES** |
| Idempotency receipts (claims / processedKeys / approval consumptions) | **YES** |
| Recovery markers / recovery tree | **YES** (when source exists) |
| Migration completion markers (`_migration/ledger-version.json`, D6D complete) | **YES** |
| Duplicate-action prevention (tenant in durable key) | **YES** |
| Unknown-effect / RECONCILE_REQUIRED state | **YES** |
| Tenant-partition metadata (ledger layouts under tenants/ + legacy-unbound/) | **YES** — must not undo D6C JSON/JSONL partition |
| `app.db` **schema DDL** | **NO** (TI-D6B already PASS) |
| `app.db` approval_consumptions **row semantics** | **YES** (if/when rows need binding fill) |
| TI-D6E historical ownership bind / backfill | **NO** |
| D6C Hermes JSON/JSONL repartition re-run | **NO** |

### 1.3 Explicitly OUT OF SCOPE for D6D

| PATH / store | Why |
|---|---|
| Full `app.db` schema migration | **TI-D6B** already done |
| Hermes JSON/JSONL memory repartition | **TI-D6C** already PASS |
| Historical ownership bind / provenance rewrite | **TI-D6E** |
| BOG / credentials / Multi-Agent start | Forbidden walls |
| Silent bind of unbound AGO rows to tenant `rick` | Forbidden by D4 |

---

## 2. Preconditions (verified read-only on CURRENT MAIN)

```
D6D_PRECONDITIONS                  = PASS

TI_D6B_STATUS                      = PASS (fp-pr-158)
TI_D6C_STATUS                      = PASS (fp-pr-233)
D6C_COMPLETE_MARKER                = YES (.hermes/memory/_migration/d6c-complete.json)
D6C_PARTIAL_MARKER                 = NO
D6C_SECOND_PASS                    = ALREADY_COMPLETE
D6C_RECORDS                        = 678 in / 678 out / 0 lost / 0 ambiguous / 678 legacy-unbound
D6C_SOURCE_HASH_STABLE             = YES (matches packet expected hashes)
D6C_TARGET_FILES_PRESENT           = YES
LEDGER_VERSION_MARKER              = ABSENT (expected pre-D6D)
LETTER_LOCK_D6D                    = NOT_AUTHORIZED
d6cAuthorizesD6D()                 = false
BOG                                = CLOSED
TENANT_ISOLATION_VERIFIED          = NO
STAGE_605_STATUS                   = PARKED_HUMAN
AGO_CORRUPT / DUPLICATE_KEYS       = 0 / 0
RECONCILE_REQUIRED_RECORDS         = 0 (pre-execution inventory)
```

If any future tip breaks these gates → `REVALIDATION_REQUIRED` before live D6D.

---

## 3. Ledger / idempotency design (actual intended D6D behavior)

### 3.1 Idempotency model

```
PATTERN            = TENANT_PREFIXED_KEY_NAMESPACE_PLUS_LEGACY_UNBOUND_BUCKET
BOUND_KEY          = tenant/{tenantId}::{rawKey}
LEGACY_KEY         = legacy-unbound::{rawKey}
UNKNOWN_KEY        = tenant-binding-unknown::{rawKey}
QUARANTINE_KEY     = quarantined-legacy::{rawKey}
MIGRATION_IDEMPOTENT_KEY = component + sourceHash + migrationVersion
SILENT_RICK_BIND   = FORBIDDEN
```

Required properties (from TI-D4; live only after APPROVE):

- stable idempotency keys (tenant part required for BOUND)
- no duplicate external/internal mutation claim across tenants
- durable attempt / success / failure receipts
- crash-after-claim / crash-after-write / crash-before-receipt → fail closed
- partial-write → RECONCILE_REQUIRED
- duplicate request replay → NO-OP when complete+identical source hash
- unknown-effect → RECONCILE_REQUIRED (no blind retry)
- completion marker integrity (`_migration/ledger-version.json` + D6D complete marker)

### 3.2 Failure-point matrix (design)

| FAILURE_POINT | DURABLE_STATE_BEFORE | DURABLE_STATE_AFTER | SAFE_RETRY_ALLOWED | RECONCILE_REQUIRED | DUPLICATE_MUTATION_POSSIBLE |
|---|---|---|---|---|---|
| Crash after claim, before write | CLAIMED | CRASH_AFTER_CLAIM | NO (blind) | YES | YES if blind replay |
| Crash after write, before success receipt | mutated + missing receipt | UNKNOWN_EFFECT | NO | YES | YES if blind replay |
| Crash before any durable receipt | unchanged / partial marker | PARTIALLY_MIGRATED | NO until reconcile | YES | YES if blind rerun |
| Partial write (subset of ledgers) | mixed old/new | PARTIALLY_MIGRATED | NO | YES | YES if continued blindly |
| Duplicate request after complete | COMPLETE + same sourceHash | ALREADY_COMPLETE | YES (NO-OP) | NO | NO |
| Duplicate completion callback | COMPLETE | COMPLETE | YES (NO-OP) | NO | NO |
| Source hash drift after complete | COMPLETE + different hash | REVALIDATION_REQUIRED | NO | YES | N/A |
| Corrupt ledger / marker | unknown | fail closed | NO | YES | N/A |
| Ambiguous / cross-tenant key | plan phase | RECONCILE_REQUIRED | NO | YES | YES if forced |

### 3.3 Recovery model

```
CRASH_AFTER_CLAIM              = RECONCILE_REQUIRED
UNKNOWN_EXTERNAL_EFFECT        = RECONCILE_REQUIRED
PARTIAL_MIGRATION              = RECONCILE_REQUIRED
BLIND_REPLAY                   = FORBIDDEN
CROSS_TENANT_CLAIM_ALIAS       = FORBIDDEN
LEGACY_REINTERPRET_AS_BOUND    = FORBIDDEN
```

---

## 4. Read-only audit results (CURRENT MAIN)

```
DRY_RUN_MUTATION               = NO
LEDGERS_FOUND                  = 2
  - ago_durable_ledger         = PRESENT (173 rows)
  - cc_approval_consumptions   = PRESENT (0 rows)
  - worker_processed_keys      = ABSENT
  - recovery_history           = ABSENT
IDEMPOTENCY_RECORDS_FOUND      = 173
MIGRATION_MARKERS_FOUND        = 2 (d6c-complete.json, version.json) + ledger-version ABSENT
INCOMPLETE_RECORDS             = 0
DUPLICATE_KEYS                 = 0
CORRUPT_RECORDS                = 0
UNKNOWN_EFFECT_RECORDS         = 51 (AGO rows with state=UNKNOWN — preserved provenance; not auto-COMPLETED)
RECONCILE_REQUIRED_RECORDS     = 0 (inventory; no D6D partial marker)
```

**Ownership:** all 173 AGO rows lack `tenant_id` → expected D6D placement = **legacy-unbound** durable namespace. No tenant guessing.

---

## 5. Backup / rollback plan (for future authorized live only)

```
BACKUP_TARGETS =
  - .hermes/memory/rick-ordered-execution-claims.json
  - .hermes/memory/workers/store.json (if present at execute time)
  - .hermes/development/recovery/ (if present)
  - control-center/data/app.db (approval_consumptions surface)
  - .hermes/memory/_migration/ (existing D6C markers — protect)

BACKUP_METHOD =
  Fresh D6D-specific protected copy (D6A-style checksummed backup) immediately before mutation.
  Do NOT rely solely on older D6A/D6C backups.

BACKUP_VERIFICATION =
  SHA-256 source == backup for every record; BACKUP_VERIFIED=YES required.

RESTORE_PROCEDURE =
  Restore to isolated copy first; refuse restore into live paths without explicit reconcile procedure.
  Live restore only per verified rollback runbook after RECONCILE_REQUIRED stop.

ROLLBACK_VALIDATION =
  Post-restore hash match to pre-migration backup; prove AGO/processedKeys/recovery/app.db row counts.

PARTIAL_FAILURE_RECOVERY =
  On any partial write / hash mismatch / unknown effect: STOP.
  TI_D6D_STATUS = RECONCILE_REQUIRED.
  No blind retry. No automatic D6E.
```

Do **not** create live backup mutation from this packet.

---

## 6. Deterministic test plan

### 6.1 Required coverage for live D6D (executor PR, when authorized)

| Case | Status under D4 design smoke | Live D6D executor |
|---|---|---|
| normal first execution | design/fixture covered | **MISSING** (no d6d-ops yet) |
| exact replay / second pass NO-OP | design covered | **MISSING** |
| duplicate request | design covered | **MISSING** |
| duplicate completion callback | design covered | **MISSING** |
| crash after claim | design covered → RECONCILE | **MISSING** live harness |
| crash after mutation | design covered | **MISSING** |
| crash before durable success receipt | design covered | **MISSING** |
| partial write | design covered | **MISSING** |
| stale idempotency key | design covered | **MISSING** |
| source hash drift | pattern exists (D6C) | **MISSING** for D6D |
| corrupt ledger | fail-closed design | **MISSING** live |
| unknown external effect | design covered | **MISSING** |
| RECONCILE_REQUIRED | design covered | **MISSING** |
| rollback | design plan BLOCKED_BY_TI_D6 | **MISSING** live |
| second pass idempotency | design covered | **MISSING** |
| D6C partition boundaries preserved | N/A | **MISSING** (must assert) |

```
D6D_TEST_PLAN_STATUS             = DESIGN_PASS_LIVE_EXECUTOR_ABSENT
CURRENT_TEST_COVERAGE            = TI-D4 smoke (≥100 asserts) + D6A/B/C walls deny D6D
MISSING_TESTS                    = all live D6D executor / backup / reconcile / second-pass harnesses
```

---

## 7. Tenant safety (must not weaken D6C)

```
CROSS_TENANT_LEDGER_KEY_COLLISION = PREVENTED by tenant-prefixed durable keys (design)
CROSS_TENANT_RECEIPT_COLLISION    = PREVENTED (same)
TENANT_ID_PART_OF_REQUIRED_KEY    = YES for BOUND keys
LEGACY_UNBOUND_HANDLING           = explicit legacy-unbound:: namespace; no silent bind
TENANT_BOUNDARY_RISK              = LOW if D4 rules enforced; HIGH if silent rick bind or flat shared keys reintroduced
D6C_PARTITION_PRESERVED           = REQUIRED (D6D must not rewrite D6C JSON/JSONL outputs except ledger namespaces)
NO_TENANT_OWNERSHIP_GUESSING      = REQUIRED (173 AGO unbound → legacy-unbound)
```

---

## 8. Authority walls

```
TI_D6E_EXECUTION                   = NO
TI_C2B_REOPEN                      = NO
BOG_CHANGE                         = NO
AUTHORITY_EXPANSION                = NO
CREDENTIAL_CHANGE                  = NO
TENANT_ISOLATION_VERIFIED_SET_YES  = NO
MULTI_AGENT_SYSTEM_COMPLETION_START = NO
```

---

## 9. Human decision

```
TI_D6D_DECISION_REQUIRED           = YES
```

### OPTIONS

| Option | Meaning |
|---|---|
| **APPROVE_TI_D6D_LIVE_EXECUTION** | Authorize implementing + executing D6D live ledger/idempotency/recovery migration under D4 rules, with fresh backup gates |
| **DEFER_TI_D6D** | Keep NOT_AUTHORIZED; Stage 605 remains PARKED_HUMAN |
| **REJECT_TI_D6D** | Explicit reject; remain locked |
| **REQUEST_CHANGES** | Require design/executor/test changes before re-packet |

```
Packet preparation is NOT authorization.
```

---

## 10. Recommended next action (if APPROVE later)

1. Implement armed-only D6D executor + backup + smokes (OpenAI hash-bind → merge)
2. Fresh backup + verify
3. Live migrate AGO 173 unbound rows → legacy-unbound durable namespace; skip absent processedKeys/recovery; no-op empty approval_consumptions unless rows appear
4. Preserve UNKNOWN AGO states as provenance (do not auto-COMPLETE)
5. Write `_migration/ledger-version.json` + D6D complete marker
6. Idempotent second pass = ALREADY_COMPLETE
7. Keep D6E / C2B / BOG / TI verified locked; STOP

---

## 11. RETURN snapshot

```
CURRENT_MAIN                       = 765ef3103d2e3c1d96907634e37864b909990c4d
D6D_PRECONDITIONS                  = PASS

LIVE_SCOPE                         = AGO claims (YES) + processedKeys (ABSENT) + recovery (ABSENT) + approval_consumptions (EMPTY)
LEDGER_COMPONENTS                  = ago_durable_ledger | worker_processed_keys | recovery_history | cc_approval_consumptions
IDEMPOTENCY_MODEL                  = tenant/{id}::rawKey + legacy-unbound::rawKey; component+sourceHash+version
RECOVERY_MODEL                     = RECONCILE_REQUIRED; no blind retry

DRY_RUN_STATUS                     = PASS (mutation=NO)
LEDGERS_FOUND                      = 2
DUPLICATE_KEYS                     = 0
CORRUPT_RECORDS                    = 0
RECONCILE_REQUIRED_RECORDS         = 0
UNKNOWN_EFFECT_RECORDS             = 51 (AGO state=UNKNOWN)

BACKUP_PLAN                        = fresh D6D checksummed backup of AGO + app.db + optional workers/recovery
ROLLBACK_PLAN                      = isolated restore proof; live restore only after reconcile stop

D6D_TEST_PLAN_STATUS               = DESIGN_PASS_LIVE_EXECUTOR_ABSENT
MISSING_TESTS                      = live D6D executor harnesses (see §6)

TENANT_BOUNDARY_RISK               = LOW under D4 enforcement; unbound→legacy only

TI_D6D_STATUS                      = NOT_AUTHORIZED
TI_D6E_STATUS                      = NOT_AUTHORIZED
TI_C2B_STATUS                      = DEFERRED_BLOCKED_BY_TI_D
STAGE_605_STATUS                   = PARKED_HUMAN
TENANT_ISOLATION_VERIFIED          = NO
TI_D6D_DECISION_REQUIRED           = YES
```

STOP. Do not execute TI-D6D.
