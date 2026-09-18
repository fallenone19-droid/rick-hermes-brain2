# TI-D6 HUMAN DECISION PACKET — ACTUAL MIGRATION / REPARTITION / BACKFILL EXECUTION

**Status:** WAITING_HUMAN  
**Stage:** `rick-tenant-isolation-verification-stage1` (sequence 605)  
**Classification:** SENSITIVE_HUMAN_REQUIRED  
**Prepared:** 2026-09-18 (post TI-D5 PASS / PR #153 merge)  
**Prerequisite:** TI-A APPROVED · TI-B PASS · TI-C1 PASS · TI-C2A PASS · TI-C2B = `DEFERRED_BLOCKED_BY_TI_D` · TI-D1–D5 PASS · `TENANT_ISOLATION_VERIFIED=NO`

```
TI_D1_STATUS                       = PASS
TI_D2_STATUS                       = PASS
TI_D3_STATUS                       = PASS
TI_D4_STATUS                       = PASS
TI_D5_STATUS                       = PASS
TI_D5_CLOSEOUT_STATUS              = PASS
TI_D5_AUTHORIZATION                = APPROVED_DESIGN_ONLY
TI_D6_MIGRATION_EXECUTION          = NOT_AUTHORIZED
TI_C2B_DURABLE_PROPAGATION         = DEFERRED_BLOCKED_BY_TI_D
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

## 0. Purpose (authorization packet ONLY)

TI-D6 would be the **first live execution** of durable tenant migration — schema/data changes, Hermes repartition, ledger namespace migration, and application of TI-D5 historical dispositions.

```
THIS PACKET = REVIEW / AUTHORIZATION ONLY
TI_D6_STATUS = NOT_AUTHORIZED (until named APPROVE)
REAL_APP_DB_MUTATION = would become YES only under authorized D6 segment
REAL_HERMES_MUTATION = would become YES only under authorized D6 segment
REAL_LEDGER_REWRITE = would become YES only under authorized D6 segment
REAL_HISTORICAL_BACKFILL = would become YES only under authorized D6 segment
```

**Do not treat this packet as permission to execute.**  
Approving D5 did **not** authorize D6.

---

## 1. Why segmentation is recommended

Live mutation classes differ in blast radius, rollback shape, and user-data risk. A single `APPROVE_TI_D6_ALL` would authorize incompatible risk classes together.

**Recommended segmentation (separate human gates):**

| Segment | Class | Primary risk |
|---|---|---|
| **TI-D6A** | Backup + version-marker infrastructure | Prerequisite; still touches live marker paths |
| **TI-D6B** | Control Center `app.db` schema DDL | Schema breakage / downtime |
| **TI-D6C** | Hermes JSON/JSONL directory repartition | Operator memory/store layout |
| **TI-D6D** | Claim / idempotency / processedKeys / recovery ledgers | Replay / duplicate / cross-tenant suppress |
| **TI-D6E** | Historical reconciliation application (TI-D5 dispositions) | Ownership invention / audit immutability |

Michael may authorize **zero, one, or several** segments — never assume all together.

Forbidden: treating D6A backup prep as D6E historical bind; treating D6B DDL as tenant ownership proof.

---

## 2. Surface inventory (minimum A–I)

For each surface: live targets, mutation type, backup/rollback, reconcile, idempotency, crash behavior, version markers, binding source, unresolved legacy, cross-tenant protections, dry-run evidence, validation, failure behavior, customer-data risk.

### A. Control Center `app.db` schema/data migration

| Field | Design (from TI-D2) |
|---|---|
| Live files | `control-center/**/app.db` (+ SQLite sidecars `-wal`/`-shm`) |
| Mutation type | DDL (Pattern A+E columns/indexes); optional later row binding |
| Backup | Full DB file copy + checksum **REQUIRED** before any DDL |
| Rollback | Restore DB backup; prefer invalidate sessions over shared access widen |
| Reconciliation | Unbound rows stay `LEGACY_UNBOUND`; no silent `"rick"` |
| Idempotency | Schema version gate; re-run must no-op if already at target |
| Crash-after-mutation | `RECONCILE_REQUIRED` / partial marker; no pretend complete |
| Version markers | Live `schema_migrations` write only under D6 (blocked under D2) |
| Tenant binding source | Future rows: explicit tenant context; historical: TI-D5 evidence only |
| Unresolved legacy | Leave unbound; do not force assign |
| Cross-tenant | Parent/child same-tenant invariants; null FK ≠ proof |
| Dry-run evidence | D2 synthetic SQLite fixtures + D5 disposition dry-runs |
| Expected validation | Column presence, binding-status CHECK, no silent defaults |
| Failure | Fail closed; restore backup |
| User/customer data | **YES risk** — Control Center operational DB |

**Suggested gate:** TI-D6B (schema) separate from any historical row bind (TI-D6E).

### B. Hermes directory / JSON / JSONL repartition

| Field | Design (from TI-D3) |
|---|---|
| Live files | `.hermes/memory/**/*.json`, `**/*.jsonl` (SHARED_UNSCOPED inventory) |
| Mutation type | Directory-per-tenant + `legacy-unbound/` bucket; move/copy records |
| Backup | Tree snapshot + per-file checksum **REQUIRED** |
| Rollback | Restore pre-migration tree layout |
| Reconciliation | Mixed-trust streams → `RECONCILE_REQUIRED` |
| Idempotency | Deterministic partition plan hash; re-run no-op |
| Crash-after-mutation | Partial outputs → `RECONCILE_REQUIRED` |
| Version markers | Fixture-only under D3; live markers under D6 only |
| Tenant binding source | Proven evidence only; default namespace ≠ proof |
| Unresolved legacy | Remain in `legacy-unbound/` |
| Cross-tenant | Path alias / tenant dir collision fail closed |
| Dry-run evidence | D3 partition dry-runs |
| Expected validation | Ordering preserved for JSONL; source preserved until verified |
| Failure | Fail closed; restore backup |
| User/customer data | **YES risk** — operator Hermes durable memory |

**Suggested gate:** TI-D6C.

### C. Claim / idempotency / processedKeys ledger migration

| Field | Design (from TI-D4) |
|---|---|
| Live files | `.hermes/memory/rick-ordered-execution-claims.json`; `.hermes/memory/workers/store.json#processedKeys`; CC `approval_consumptions` |
| Mutation type | Tenant-prefixed key namespaces + `LEGACY_UNBOUND` bucket |
| Backup | File/ledger snapshot + checksum **REQUIRED** |
| Rollback | Restore dual-namespace layout |
| Reconciliation | Crash-after-claim → `RECONCILE_REQUIRED`; no blind replay |
| Idempotency | Per-namespace set membership; re-run safe |
| Crash-after-mutation | No blind replay; `RECONCILE_REQUIRED` |
| Version markers | Live ledger version marker only under D6 |
| Tenant binding source | Proven binding; unproven keys stay `legacy-unbound::` |
| Unresolved legacy | Never silently copy into tenant set |
| Cross-tenant | `tenantA+opKey` ≠ `tenantB+opKey`; legacy cannot suppress tenants |
| Dry-run evidence | D4 ledger dry-runs |
| Expected validation | Collision checks; replay guard intact |
| Failure | Fail closed; restore backup |
| User/customer data | **YES risk** — execution claims / worker idempotency |

**Suggested gate:** TI-D6D.

### D. Recovery-state migration

| Field | Design (from TI-D4) |
|---|---|
| Live files | `.hermes/development/recovery/` |
| Mutation type | Per-tenant recovery dirs + legacy unbound archive |
| Backup | Directory snapshot **REQUIRED** |
| Rollback | Restore prior recovery tree |
| Reconciliation | Unknown last-effect → `RECONCILE_REQUIRED` |
| Idempotency | Deterministic copy plan |
| Crash-after-mutation | No lose-provenance retry; reconcile required |
| Version markers | Under D6 only |
| Tenant binding source | Proven only |
| Unresolved legacy | `legacy-unbound/recovery/` |
| Cross-tenant | Cross-tenant recovery mutation FORBIDDEN |
| Dry-run evidence | D4 recovery fixtures |
| Expected validation | Provenance retained |
| Failure | Fail closed |
| User/customer data | **YES risk** — recovery history |

**Suggested gate:** TI-D6D (with ledgers) or separate if desired.

### E. Historical reconciliation application (TI-D5)

| Field | Design (from TI-D5) |
|---|---|
| Live files | CC sessions/tasks/commands/audits/receipts/approvals; Hermes unbound; ledger unbound keys |
| Mutation type | Apply dispositions; write **separate** association receipts; **never** rewrite original audit/receipt provenance |
| Backup | Source snapshot **REQUIRED** before any bind |
| Rollback | Restore sources; association receipts may remain as evidence of attempt |
| Reconciliation | Contradictory/mixed/cross-tenant → `RECONCILE_REQUIRED`; default `LEAVE_UNBOUND` |
| Idempotency | Same plan hash → same dispositions; re-run safe |
| Crash-after-mutation | `PARTIAL_RECONCILE` — cannot claim complete |
| Version markers | `d5-historical-reconciliation-design-v1` plan version; live markers under D6 |
| Tenant binding source | Explicit evidence classes only; never default namespace / current operator |
| Unresolved legacy | Remain `LEGACY_UNBOUND` |
| Cross-tenant | Fail closed; no auto tie-break |
| Dry-run evidence | D5 dry-run disposition counts + plan hash |
| Expected validation | Original audit/receipt hashes unchanged; association receipts separate |
| Failure | Fail closed; leave unbound |
| User/customer data | **YES risk** — ownership classification of historical ops |

**Suggested gate:** TI-D6E (strictest human review).

### F. Version-marker writes

| Field | Design |
|---|---|
| Live files | `_migration/*-version.json`, schema stamps, reconcile-plan markers under live roots |
| Mutation type | Write version / partial-state markers |
| Backup | Marker dir snapshot |
| Rollback | Delete/restore markers with tree restore |
| Reconciliation | Version mismatch → fail closed |
| Idempotency | Same version write is no-op |
| Crash-after-mutation | Partial marker → `RECONCILE_REQUIRED` |
| Version markers | Self |
| Tenant binding source | N/A |
| Unresolved legacy | N/A |
| Cross-tenant | N/A |
| Dry-run evidence | Fixture markers under D1–D5 |
| Expected validation | Live write denied until D6 |
| Failure | Fail closed |
| User/customer data | Indirect — controls migration state machine |

**Suggested gate:** TI-D6A (prerequisite for other segments).

### G. Backup / rollback creation

| Field | Design |
|---|---|
| Live files | Backup targets for A–E surfaces |
| Mutation type | Copy-only (should not mutate sources) |
| Backup | N/A (this **is** the backup) |
| Rollback | Use created backups |
| Reconciliation | Checksum mismatch → fail closed |
| Idempotency | Re-run may refresh backup with new timestamp |
| Crash-after-mutation | Incomplete backup → do not proceed |
| Version markers | Backup manifest with checksums |
| Tenant binding source | N/A |
| Unresolved legacy | N/A |
| Cross-tenant | N/A |
| Dry-run evidence | Fixture backup/restore in D3/D4 |
| Expected validation | Checksum match after restore test on copy |
| Failure | Block subsequent mutation segments |
| User/customer data | Copy contains user/operator data — protect access |

**Suggested gate:** TI-D6A.

### H. Partial-migration / crash recovery

| Field | Design |
|---|---|
| Live files | Partial markers + half-written outputs under live roots |
| Mutation type | Detect / quarantine / resume-or-restore |
| Backup | Required before resume |
| Rollback | Prefer restore over blind resume |
| Reconciliation | `PARTIAL_RECONCILE` / `RECONCILE_REQUIRED` |
| Idempotency | Detection deterministic |
| Crash-after-mutation | Self |
| Version markers | Partial-state markers |
| Tenant binding source | Never invent during recovery |
| Unresolved legacy | Leave unbound |
| Cross-tenant | Fail closed |
| Dry-run evidence | D3/D4/D5 partial models |
| Expected validation | No false completion |
| Failure | Stop; human review |
| User/customer data | **YES risk** if resume invents bindings |

**Suggested gate:** policy embedded in each segment; explicit human review on any live partial.

### I. Validation and post-migration verification

| Field | Design |
|---|---|
| Live files | Read-mostly across migrated surfaces |
| Mutation type | Ideally none (verify-only); may write verification receipts |
| Backup | N/A |
| Rollback | N/A |
| Reconciliation | Failures → `RECONCILE_REQUIRED` |
| Idempotency | Re-run safe |
| Crash-after-mutation | N/A |
| Version markers | May record verification receipt |
| Tenant binding source | Must not invent |
| Unresolved legacy | Must still report unbound honestly |
| Cross-tenant | Must still detect |
| Dry-run evidence | Prior dry-runs + post checks |
| Expected validation | Counts, hashes, walls, TI still NO until explicit certify stage |
| Failure | Do not claim `TENANT_ISOLATION_VERIFIED=YES` |
| User/customer data | Read access — no expansion of authority |

**Suggested gate:** required after each authorized segment; never alone as “verified multi-tenant.”

---

## 3. Named decision options

Michael chooses **one** (or a segmented list):

| Decision | Effect |
|---|---|
| `DEFER_TI_D6` | Keep `NOT_AUTHORIZED`; Stage 605 remains WAITING_HUMAN |
| `APPROVE_TI_D6A_BACKUP_MARKERS_ONLY` | Authorize backup + version-marker infrastructure only |
| `APPROVE_TI_D6B_CC_SCHEMA_ONLY` | Authorize Control Center schema DDL only |
| `APPROVE_TI_D6C_HERMES_REPARTITION_ONLY` | Authorize Hermes repartition only |
| `APPROVE_TI_D6D_LEDGER_RECOVERY_ONLY` | Authorize ledger/idempotency/recovery migration only |
| `APPROVE_TI_D6E_HISTORICAL_RECONCILE_APPLY_ONLY` | Authorize applying TI-D5 dispositions live (strictest) |
| `REVISE_TI_D6_*` | Return with required revisions |
| `APPROVE_TI_D6_ALL` | **Discouraged** — authorizes all live mutation classes together |

Forbidden from this packet:

- Reopening TI-C2B
- Opening BOG / Decision D
- Setting `TENANT_ISOLATION_VERIFIED=YES`
- Silent `tenantId="rick"` assignment
- Rewriting audit/receipt original provenance

---

## 4. Hard walls (unchanged by this packet)

```
BUSINESS_OPERATIONS_GATE = CLOSED
GATE_OPEN_DECISION_C = KEEP_CLOSED
LIVE_AUTHORITY_DECISION_D = NOT_AUTHORIZED
AUTHORITY_EXPANSION = NO
TENANT_ISOLATION_VERIFIED = NO
REAL_TENANT_MUTATIONS_EXECUTED = NO
REAL_HERMES_MUTATION = NO
TI_D5_STATUS = PASS
TI_D6_STATUS = NOT_AUTHORIZED
TI_C2B_STATUS = DEFERRED_BLOCKED_BY_TI_D
AUTO_MERGE = false
```

---

## 5. Exact next action

**STOP at WAITING_HUMAN for TI-D6.**

Michael reviews this packet and issues a **named** decision (preferably a single segment).  
Do **not** implement TI-D6 until `APPROVE_TI_D6*`.  
Do **not** reopen TI-C2B.  
Do **not** implement TI-C3/C4/C5/TI-E/TI-F.
