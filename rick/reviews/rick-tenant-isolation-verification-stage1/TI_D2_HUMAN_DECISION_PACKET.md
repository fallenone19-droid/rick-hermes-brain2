# TI-D2 HUMAN DECISION PACKET — CONTROL CENTER APP.DB TENANT SCHEMA MIGRATION DESIGN

**Status:** APPROVED (Michael human decision) — implementation PR in flight — **schema design / fixtures only**  
**Stage:** `rick-tenant-isolation-verification-stage1` (sequence 605)  
**Classification:** SENSITIVE_HUMAN_REQUIRED  
**Prepared:** 2026-09-17 (post TI-D1 PASS / PR #109 merge)  
**Authorized:** 2026-09-17 — APPROVE TI-D2 APP.DB SCHEMA DESIGN ONLY (Pattern A + E)  
**Prerequisite:** TI-A APPROVED · TI-B PASS · TI-C1 PASS · TI-C2A PASS · TI-C2B = `DEFERRED_BLOCKED_BY_TI_D` · TI-D1 PASS · `TENANT_ISOLATION_VERIFIED=NO`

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
STAGE_605_STATUS                   = WAITING_HUMAN
HUMAN_ATTENTION_REQUIRED           = YES
AUTO_MERGE                         = false
```

**Authority note:** Michael APPROVED TI-D2 schema **design / synthetic fixtures only**. This does **not** authorize DDL execution, app.db mutation, historical backfill, C2B, C3–C5, TI-D3–D6, TI-E/F, BOG open, or Decision D. Actual schema mutation remains **TI-D6**.

---

## 0. Purpose (design only)

TI-D2 designs Control Center `app.db` tenant-capable schema so that later C2B durable adapters and C4/C5 reads have an honest SQLite substrate — without rewriting historical ownership.

```
TI-D2 = SCHEMA DESIGN ONLY
REAL_APP_DB_MUTATION = NO
REAL_DDL_EXECUTED = NO
REAL_SCHEMA_VERSION_WRITE = NO
```

Approving D2 must **not** itself: ALTER TABLE, create indexes/FKs/tenant columns, rewrite rows, populate tenant ids, reinterpret historical records, or change production DB files.

D2 **may** later (after separate APPROVE) create: migration design artifacts, SQL fixture files, synthetic SQLite fixtures, schema diff models, migration ordering, rollback SQL **DESIGN**, schema compatibility tests on temp/synthetic DBs.

---

## 1. Critical walls

### D2 vs D5
```
D2_SCHEMA_CAN_REPRESENT_LEGACY_UNBOUND = YES (required)
D2_REQUIRES_SILENT_HISTORICAL_BIND = NO (required)
```
D2 defines schema capable of representing tenant binding. D2 does **not** decide historical ownership (TI-D5).  
If a design requires assigning old rows to `"rick"` → **`D2_PACKET_STATUS = REVISE`**.

### D2 vs D6
Execution of any DDL / marker write / row rewrite = **TI-D6 only**.

### C2B
Completing D2 design does **not** reopen C2B. Keep `TI_C2B_DURABLE_PROPAGATION = DEFERRED_BLOCKED_BY_TI_D`.

### Provenance
```
legacy unbound durable record != proven tenant-bound record
SILENT tenantId="rick" assignment = FORBIDDEN
schema supports tenant provenance for FUTURE writes
  ≠ historical ownership proven
```

---

## 2. Current Control Center SQLite architecture (inspected)

**Sources:** `control-center/migrations/index.js`, `control-center/lib/db.js`  
**Framework:** ordered JS migrations; `schema_migrations(version, name, applied_at)`; WAL SQLite via `node:sqlite` `DatabaseSync`.  
**Current schema versions:** `001_initial` (v1), `002_task_commands` (v2).  
**Indexes / FKs:** none declared beyond PRIMARY KEY constraints in current migrations.  
**CURRENT_SCOPE:** SHARED_UNSCOPED for all durable tables.  
**CURRENT_SCHEMA_VERSION (logical):** `2`  
**TARGET_SCHEMA_VERSION (design placeholder):** `3` (tenant-capable — not authorized to apply)  
**MIGRATION_VERSION (design placeholder):** `003_tenant_schema_design` (docs/fixtures only until D6)

---

## 3. Table inventory (actual schema)

### 3.1 settings

| Field | Value |
|---|---|
| TABLE | `settings` |
| CURRENT_COLUMNS | `key TEXT PK`, `value TEXT NOT NULL` |
| PRIMARY_KEY | `key` |
| UNIQUE_CONSTRAINTS | PK only |
| FOREIGN_KEYS | none |
| INDEXES | none beyond PK |
| CURRENT_SCOPE | SHARED_UNSCOPED |
| TENANT_RELEVANCE | LOW–MED (global operator settings; some keys may become tenant-scoped later) |
| LEGACY_RECORD_STATUS | LEGACY_UNBOUND |
| TENANT_COLUMN_REQUIRED | CONDITIONAL (prefer leave global unless proven tenant-specific) |
| TENANT_COLUMN_NULLABLE_DURING_TRANSITION | YES if added |
| BACKFILL_REQUIRED | NO for global; YES only if key proven tenant-bound (D5) |
| HISTORICAL_BINDING_PROVABLE | NO |
| TARGET_KEY_MODEL | keep `key` global OR `(tenant_id, key)` composite later |
| TARGET_INDEX_MODEL | optional `(tenant_id, key)` unique if tenant-scoped |
| TARGET_FOREIGN_KEY_MODEL | none |
| READ_POLICY_AFTER_SCHEMA_ONLY | treat NULL/unbound as LEGACY_UNBOUND; MT fail-closed |
| WRITE_POLICY_AFTER_SCHEMA_ONLY | new tenant writes only with proven sealed context (C2B later) |
| MIXED_VERSION_RISK | MED |
| ROLLBACK_MODEL | drop nullable columns; restore backup |
| D4_DEPENDENCY | NO |
| D5_DEPENDENCY | CONDITIONAL |
| D6_REQUIRED | YES if DDL chosen |
| RISK | MED |

### 3.2 tasks

| Field | Value |
|---|---|
| TABLE | `tasks` |
| CURRENT_COLUMNS | `id TEXT PK`, `title TEXT NOT NULL`, `notes TEXT`, `project_id TEXT`, `status TEXT NOT NULL`, `queue_position INTEGER`, `created_at TEXT NOT NULL`, `updated_at TEXT NOT NULL` |
| PRIMARY_KEY | `id` |
| UNIQUE_CONSTRAINTS | PK only |
| FOREIGN_KEYS | none (project_id logical only) |
| INDEXES | none beyond PK |
| CURRENT_SCOPE | SHARED_UNSCOPED |
| TENANT_RELEVANCE | HIGH |
| LEGACY_RECORD_STATUS | LEGACY_UNBOUND |
| TENANT_COLUMN_REQUIRED | YES (for MT-capable design) |
| TENANT_COLUMN_NULLABLE_DURING_TRANSITION | YES (required for truthful legacy) |
| BACKFILL_REQUIRED | YES for bind; else leave NULL/unbound (D5) |
| HISTORICAL_BINDING_PROVABLE | NO |
| TARGET_KEY_MODEL | `id` remains; optional uniqueness `(tenant_id, id)` if ids may collide across tenants |
| TARGET_INDEX_MODEL | `(tenant_id, status, queue_position)`, `(tenant_id, project_id)` |
| TARGET_FOREIGN_KEY_MODEL | optional FK to projects including tenant match |
| READ_POLICY_AFTER_SCHEMA_ONLY | unbound rows not MT-readable as tenant-bound |
| WRITE_POLICY_AFTER_SCHEMA_ONLY | future writes require proven tenant (C2B) |
| MIXED_VERSION_RISK | HIGH |
| ROLLBACK_MODEL | drop tenant columns/indexes; restore backup; never widen |
| D4_DEPENDENCY | NO |
| D5_DEPENDENCY | YES for historical bind |
| D6_REQUIRED | YES |
| RISK | HIGH |

### 3.3 projects

| Field | Value |
|---|---|
| TABLE | `projects` |
| CURRENT_COLUMNS | `id TEXT PK`, `name TEXT NOT NULL`, `notes TEXT`, `created_at TEXT NOT NULL` |
| PRIMARY_KEY | `id` |
| UNIQUE_CONSTRAINTS | PK only |
| FOREIGN_KEYS | none |
| INDEXES | none beyond PK |
| CURRENT_SCOPE | SHARED_UNSCOPED |
| TENANT_RELEVANCE | HIGH |
| LEGACY_RECORD_STATUS | LEGACY_UNBOUND |
| TENANT_COLUMN_REQUIRED | YES |
| TENANT_COLUMN_NULLABLE_DURING_TRANSITION | YES |
| BACKFILL_REQUIRED | YES for bind else unbound |
| HISTORICAL_BINDING_PROVABLE | NO |
| TARGET_KEY_MODEL | `id` + nullable tenant |
| TARGET_INDEX_MODEL | `(tenant_id, name)` |
| TARGET_FOREIGN_KEY_MODEL | referenced by tasks/task_commands |
| READ_POLICY_AFTER_SCHEMA_ONLY | LEGACY_UNBOUND readable only under SO/explicit unbound policy |
| WRITE_POLICY_AFTER_SCHEMA_ONLY | sealed tenant required for new rows (later) |
| MIXED_VERSION_RISK | HIGH |
| ROLLBACK_MODEL | backup restore / drop nullable column |
| D4_DEPENDENCY | NO |
| D5_DEPENDENCY | YES |
| D6_REQUIRED | YES |
| RISK | HIGH |

### 3.4 sessions

| Field | Value |
|---|---|
| TABLE | `sessions` |
| CURRENT_COLUMNS | `sid TEXT PK`, `user_agent TEXT`, `ip TEXT`, `created_at TEXT NOT NULL`, `last_seen_at TEXT NOT NULL`, `revoked_at TEXT` |
| PRIMARY_KEY | `sid` |
| UNIQUE_CONSTRAINTS | PK only |
| FOREIGN_KEYS | none |
| INDEXES | none beyond PK |
| CURRENT_SCOPE | SHARED_UNSCOPED |
| TENANT_RELEVANCE | CRITICAL (auth surface) |
| LEGACY_RECORD_STATUS | LEGACY_UNBOUND |
| TENANT_COLUMN_REQUIRED | YES for MT session binding design |
| TENANT_COLUMN_NULLABLE_DURING_TRANSITION | YES |
| BACKFILL_REQUIRED | NO preferred (invalidate/leave unbound) |
| HISTORICAL_BINDING_PROVABLE | NO — **cookie/session token ≠ tenant proof** |
| TARGET_KEY_MODEL | `sid` + nullable tenant / binding status |
| TARGET_INDEX_MODEL | `(tenant_id, last_seen_at)` |
| TARGET_FOREIGN_KEY_MODEL | none |
| READ_POLICY_AFTER_SCHEMA_ONLY | unbound sessions cannot authorize MT tenant context |
| WRITE_POLICY_AFTER_SCHEMA_ONLY | new sessions may carry tenant only from sealed C1/C2A ingress later |
| MIXED_VERSION_RISK | CRITICAL |
| ROLLBACK_MODEL | invalidate sessions; drop columns; restore backup |
| D4_DEPENDENCY | NO |
| D5_DEPENDENCY | CONDITIONAL |
| D6_REQUIRED | YES |
| RISK | CRITICAL |

**Sessions hardening (design constraints — no auth behavior implementation):**
- Existing rows remain `LEGACY_UNBOUND`
- Cookie/session token ≠ tenant proof
- No tenant bind inferred from user/session existence
- After schema introduction: legacy sessions stay unbound or are invalidated — never silently stamped `"rick"`
- Fail-closed multi-tenant reads
- Rollback must not widen access (revoking sessions is narrower, OK)

### 3.5 login_attempts

| Field | Value |
|---|---|
| TABLE | `login_attempts` |
| CURRENT_COLUMNS | `ip TEXT PK`, `failures INTEGER NOT NULL DEFAULT 0`, `locked_until TEXT` |
| PRIMARY_KEY | `ip` |
| UNIQUE_CONSTRAINTS | PK only |
| FOREIGN_KEYS | none |
| INDEXES | none beyond PK |
| CURRENT_SCOPE | SHARED_UNSCOPED |
| TENANT_RELEVANCE | LOW (IP-keyed abuse control; typically global) |
| LEGACY_RECORD_STATUS | LEGACY_UNBOUND |
| TENANT_COLUMN_REQUIRED | NO (recommended leave global) |
| TENANT_COLUMN_NULLABLE_DURING_TRANSITION | N/A |
| BACKFILL_REQUIRED | NO |
| HISTORICAL_BINDING_PROVABLE | N/A |
| TARGET_KEY_MODEL | keep IP-global |
| TARGET_INDEX_MODEL | none |
| TARGET_FOREIGN_KEY_MODEL | none |
| READ_POLICY_AFTER_SCHEMA_ONLY | global security control |
| WRITE_POLICY_AFTER_SCHEMA_ONLY | unchanged |
| MIXED_VERSION_RISK | LOW |
| ROLLBACK_MODEL | N/A if untouched |
| D4_DEPENDENCY | NO |
| D5_DEPENDENCY | NO |
| D6_REQUIRED | NO if left global |
| RISK | LOW |

### 3.6 audit_events

| Field | Value |
|---|---|
| TABLE | `audit_events` |
| CURRENT_COLUMNS | `id INTEGER PK AUTOINCREMENT`, `at TEXT NOT NULL`, `actor TEXT NOT NULL`, `action TEXT NOT NULL`, `target TEXT`, `detail TEXT`, `ip TEXT` |
| PRIMARY_KEY | `id` |
| UNIQUE_CONSTRAINTS | PK only |
| FOREIGN_KEYS | none |
| INDEXES | none beyond PK |
| CURRENT_SCOPE | SHARED_UNSCOPED |
| TENANT_RELEVANCE | HIGH (integrity-critical) |
| LEGACY_RECORD_STATUS | LEGACY_UNBOUND |
| TENANT_COLUMN_REQUIRED | YES for future provenance |
| TENANT_COLUMN_NULLABLE_DURING_TRANSITION | YES |
| BACKFILL_REQUIRED | NO preferred — **do not retroactively stamp** |
| HISTORICAL_BINDING_PROVABLE | NO |
| TARGET_KEY_MODEL | append-only; nullable tenant + optional binding_status |
| TARGET_INDEX_MODEL | `(tenant_id, at)`, `(tenant_id, action)` |
| TARGET_FOREIGN_KEY_MODEL | none (immutability preferred) |
| READ_POLICY_AFTER_SCHEMA_ONLY | historical NULL = LEGACY_UNBOUND ≠ bound |
| WRITE_POLICY_AFTER_SCHEMA_ONLY | future rows may carry proven tenant |
| MIXED_VERSION_RISK | CRITICAL |
| ROLLBACK_MODEL | never rewrite provenance; restore backup only |
| D4_DEPENDENCY | NO |
| D5_DEPENDENCY | YES if any historical bind attempted |
| D6_REQUIRED | YES for DDL |
| RISK | CRITICAL |

### 3.7 receipts

| Field | Value |
|---|---|
| TABLE | `receipts` |
| CURRENT_COLUMNS | `id TEXT PK`, `at TEXT NOT NULL`, `action TEXT NOT NULL`, `target TEXT`, `requested INTEGER`, `attempted INTEGER`, `verified INTEGER`, `verified_at TEXT`, `detail TEXT` |
| PRIMARY_KEY | `id` |
| UNIQUE_CONSTRAINTS | PK only |
| FOREIGN_KEYS | none |
| INDEXES | none beyond PK |
| CURRENT_SCOPE | SHARED_UNSCOPED |
| TENANT_RELEVANCE | HIGH |
| LEGACY_RECORD_STATUS | LEGACY_UNBOUND |
| TENANT_COLUMN_REQUIRED | YES for future writes |
| TENANT_COLUMN_NULLABLE_DURING_TRANSITION | YES |
| BACKFILL_REQUIRED | NO preferred |
| HISTORICAL_BINDING_PROVABLE | NO |
| TARGET_KEY_MODEL | `id` + nullable tenant |
| TARGET_INDEX_MODEL | `(tenant_id, at)` |
| TARGET_FOREIGN_KEY_MODEL | none |
| READ_POLICY_AFTER_SCHEMA_ONLY | unbound ≠ verified-for-tenant |
| WRITE_POLICY_AFTER_SCHEMA_ONLY | future sealed writes only |
| MIXED_VERSION_RISK | CRITICAL |
| ROLLBACK_MODEL | never invent verified receipts |
| D4_DEPENDENCY | NO |
| D5_DEPENDENCY | YES if bind |
| D6_REQUIRED | YES |
| RISK | CRITICAL |

### 3.8 approval_consumptions

| Field | Value |
|---|---|
| TABLE | `approval_consumptions` |
| CURRENT_COLUMNS | `token TEXT PK`, `stage_id TEXT NOT NULL`, `task_id TEXT`, `approval_id TEXT`, `consumed_at TEXT NOT NULL`, `actor TEXT NOT NULL` |
| PRIMARY_KEY | `token` |
| UNIQUE_CONSTRAINTS | PK only |
| FOREIGN_KEYS | none |
| INDEXES | none beyond PK |
| CURRENT_SCOPE | SHARED_UNSCOPED |
| TENANT_RELEVANCE | CRITICAL (false consume risk) |
| LEGACY_RECORD_STATUS | LEGACY_UNBOUND |
| TENANT_COLUMN_REQUIRED | YES for tenant-safe design |
| TENANT_COLUMN_NULLABLE_DURING_TRANSITION | YES |
| BACKFILL_REQUIRED | YES if keys reinterpreted (D4/D5/D6) |
| HISTORICAL_BINDING_PROVABLE | NO |
| TARGET_KEY_MODEL | see §6 alternatives |
| TARGET_INDEX_MODEL | unique `(tenant_id, stage_id, task_id, approval_id)` or tenant-prefixed token |
| TARGET_FOREIGN_KEY_MODEL | optional to tasks with tenant match |
| READ_POLICY_AFTER_SCHEMA_ONLY | dual-namespace until reconcile |
| WRITE_POLICY_AFTER_SCHEMA_ONLY | no cross-tenant consume |
| MIXED_VERSION_RISK | CRITICAL |
| ROLLBACK_MODEL | preserve old key namespace |
| D4_DEPENDENCY | YES |
| D5_DEPENDENCY | YES |
| D6_REQUIRED | YES |
| RISK | CRITICAL |

### 3.9 system_events

| Field | Value |
|---|---|
| TABLE | `system_events` |
| CURRENT_COLUMNS | `id INTEGER PK AUTOINCREMENT`, `kind TEXT NOT NULL`, `detail TEXT`, `at TEXT NOT NULL` |
| PRIMARY_KEY | `id` |
| UNIQUE_CONSTRAINTS | PK only |
| FOREIGN_KEYS | none |
| INDEXES | none beyond PK |
| CURRENT_SCOPE | SHARED_UNSCOPED |
| TENANT_RELEVANCE | LOW–MED (often host/system-global) |
| LEGACY_RECORD_STATUS | LEGACY_UNBOUND |
| TENANT_COLUMN_REQUIRED | CONDITIONAL |
| TENANT_COLUMN_NULLABLE_DURING_TRANSITION | YES if added |
| BACKFILL_REQUIRED | NO preferred |
| HISTORICAL_BINDING_PROVABLE | NO |
| TARGET_KEY_MODEL | append-only; optional nullable tenant |
| TARGET_INDEX_MODEL | `(kind, at)` |
| TARGET_FOREIGN_KEY_MODEL | none |
| READ_POLICY_AFTER_SCHEMA_ONLY | global + optional tenant filter |
| WRITE_POLICY_AFTER_SCHEMA_ONLY | system events may remain unbound |
| MIXED_VERSION_RISK | MED |
| ROLLBACK_MODEL | restore backup |
| D4_DEPENDENCY | NO |
| D5_DEPENDENCY | NO |
| D6_REQUIRED | CONDITIONAL |
| RISK | MED |

### 3.10 task_commands

| Field | Value |
|---|---|
| TABLE | `task_commands` |
| CURRENT_COLUMNS | `id TEXT PK`, `project_id TEXT`, `raw_text TEXT NOT NULL`, `interpreted_goal TEXT NOT NULL`, `sensitivity TEXT NOT NULL`, `lifecycle TEXT NOT NULL`, `plan_json TEXT NOT NULL`, `assigned_agents_json TEXT NOT NULL`, `current_step TEXT NOT NULL`, `child_workers_json TEXT NOT NULL`, `model_provider TEXT`, `model_id TEXT`, `tests_status TEXT NOT NULL`, `openai_review_state TEXT NOT NULL`, `repair_cycle INTEGER`, `artifacts_json TEXT NOT NULL`, `receipts_json TEXT NOT NULL`, `warnings_json TEXT NOT NULL`, `human_attention_required INTEGER`, `human_attention_reason TEXT`, `completion_result TEXT`, `created_at TEXT NOT NULL`, `updated_at TEXT NOT NULL` |
| PRIMARY_KEY | `id` |
| UNIQUE_CONSTRAINTS | PK only |
| FOREIGN_KEYS | none (project_id logical) |
| INDEXES | none beyond PK |
| CURRENT_SCOPE | SHARED_UNSCOPED |
| TENANT_RELEVANCE | HIGH (durable resume) |
| LEGACY_RECORD_STATUS | LEGACY_UNBOUND |
| TENANT_COLUMN_REQUIRED | YES |
| TENANT_COLUMN_NULLABLE_DURING_TRANSITION | YES |
| BACKFILL_REQUIRED | YES for bind else unbound; resume denied for LEGACY_UNBOUND under MT |
| HISTORICAL_BINDING_PROVABLE | NO |
| TARGET_KEY_MODEL | `id` + nullable tenant; validate vs projects/tasks |
| TARGET_INDEX_MODEL | `(tenant_id, lifecycle)`, `(tenant_id, project_id)` |
| TARGET_FOREIGN_KEY_MODEL | tenant-consistent FK to projects |
| READ_POLICY_AFTER_SCHEMA_ONLY | unbound resume fail-closed for MT |
| WRITE_POLICY_AFTER_SCHEMA_ONLY | sealed tenant for new commands |
| MIXED_VERSION_RISK | HIGH |
| ROLLBACK_MODEL | backup; resume disabled for unbound |
| D4_DEPENDENCY | CONDITIONAL |
| D5_DEPENDENCY | YES |
| D6_REQUIRED | YES |
| RISK | HIGH |

### 3.11 schema_migrations (framework)

| Field | Value |
|---|---|
| TABLE | `schema_migrations` |
| CURRENT_COLUMNS | `version INTEGER PK`, `name TEXT NOT NULL`, `applied_at TEXT NOT NULL` |
| PRIMARY_KEY | `version` |
| CURRENT_SCOPE | SHARED_UNSCOPED (meta) |
| TENANT_RELEVANCE | NONE (schema meta) |
| TENANT_COLUMN_REQUIRED | NO |
| D6_REQUIRED | YES for applying new version rows — **execution only** |
| RISK | HIGH if forged |

---

## 4. Task / command / receipt relationship (design)

Surfaces that must stay consistent: `tasks`, `task_commands`, `receipts`, `approval_consumptions`, `audit_events`, `projects`.

| Approach | Pros | Cons |
|---|---|---|
| **Repeat tenant_id on child rows** | Explicit; mismatch detectable without joins | Denormalized |
| **Derive via FK only** | Less duplication | Harder fail-closed if parent unbound/missing |
| **Both explicit + validated (recommended)** | Child carries tenant; FK/check ensures match with parent | Slightly more DDL |

**Recommendation for human review:** explicit nullable `tenant_id` on child rows **plus** design-time validation rule that child.tenant_id must equal parent.tenant_id when both non-NULL; if either NULL → treat relationship as LEGACY_UNBOUND / fail-closed for MT. Cross-tenant mismatch → `RECONCILE_REQUIRED`. No implementation in this packet.

---

## 5. Legacy NULL / unbound representation patterns

Do **not** assume `tenant_id = "rick"`.

| Pattern | Summary | Truthful provenance | Fail-closed MT reads | Mixed-version | Index/FK | Complexity | Rollback | Later C2B/C4 | Audit integrity |
|---|---|---|---|---|---|---|---|---|---|
| **A. nullable tenant_id + binding status** | `tenant_id NULL` + `tenant_binding_status` enum | Strong | Strong if status enforced | Good | Straightforward | MED | Good | Good | Strong |
| **B. separate tenant_binding_status only** | status without tenant column until bind | Strong for unbound | Needs careful queries | Awkward for bound | Weak | MED | Good | Weak for C2B | OK |
| **C. legacy_unbound partition/table** | move old rows to `*_legacy_unbound` | Very explicit | Strong | Dual-table pain | Harder FKs | HIGH | Harder | Clear | Strong |
| **D. normalized provenance table** | `row_ref → binding` side table | Strong | Strong | Extra joins | Flexible | HIGH | Good | Good | Strong |
| **E. hybrid (A + D for audit/receipts)** | columns on mutable tables; provenance table for immutable | Best for audit | Strong | MED–HIGH | MED | HIGH | Good | Excellent | Best |

### Recommended candidate (for human review — not auto-selected as authorized)

**Recommended: Pattern A for tasks/projects/sessions/task_commands/approvals; Pattern E hybrid for audit_events/receipts** (nullable tenant_id + binding_status; prefer **no historical rewrite**; optional provenance side-table design for D5).

- `tenant_binding_status ∈ {LEGACY_UNBOUND, TENANT_BINDING_UNKNOWN, BOUND, QUARANTINED_LEGACY, RECONCILE_REQUIRED}`
- `tenant_id` NULL whenever status ≠ BOUND
- BOUND rows require non-NULL tenant_id + proof receipt (D5/D6 + C2B later)
- Default for all existing rows after DDL (when D6 runs): `LEGACY_UNBOUND` / NULL — **never** `"rick"`

If Michael rejects A/E, revise packet — do not silently pick C/D without review.

---

## 6. Approval consumption key alternatives (no live rewrite)

Current PK: `token` (historically stage|task|approval style composite).

| Alt | Model | Collision | D4/D5 | Notes |
|---|---|---|---|---|
| 1 | tenant-prefixed token `tenant\|stage\|task\|approval` | Detect via dual-read | D4+D5 | Dual namespace until reconcile |
| 2 | explicit `tenant_id` column + UNIQUE(tenant_id, stage_id, task_id, approval_id) | SQL unique | D4+D5 | Keep old token as opaque |
| 3 | old-key dual namespace table | Explicit map | D4+D5 | Safest rollback |
| 4 | RECONCILE_REQUIRED quarantine bucket | Human | D5 | For ambiguous collisions |

**Recommendation for review:** Alt 2 + dual-read of legacy `token` PK during transition; collisions → `RECONCILE_REQUIRED`. No live key rewrite in D2.

---

## 7. Schema versioning / ordering (design using TI-D1)

```
CURRENT_SCHEMA_VERSION = 2
TARGET_SCHEMA_VERSION  = 3   (design placeholder)
MIGRATION_VERSION      = 003_tenant_schema_design (design name only)
MIGRATION_MARKER_MODEL = TI-D1 fixture/version markers — NO real marker write
```

Deterministic ordering (execution = D6 only):

1. preflight inventory (D1 dry-run)  
2. backup requirement  
3. schema compatibility check  
4. DDL plan (nullable columns + binding_status)  
5. index/FK plan  
6. legacy-row classification (all → LEGACY_UNBOUND; no bind)  
7. verification  
8. receipt (D1-style DRY_RUN/VALIDATE only until D6 EXECUTE authorized)  
9. rollback path  

---

## 8. Rollback design constraints

**Core rule:** `ROLLBACK MUST NOT WIDEN ACCESS.`

For proposed nullable tenant columns / binding_status / indexes:

| Change | Reversible? | Data-loss risk | Downgrade | Mixed-version | Access after downgrade |
|---|---|---|---|---|---|
| Add nullable `tenant_id` | YES (drop column) | LOW if unused | Compatible if readers ignore | Readers must treat missing col as unbound | No widen |
| Add `tenant_binding_status` | YES | LOW | Same | Same | No widen |
| Add tenant indexes | YES (drop index) | NONE | Compatible | OK | No widen |
| Add tenant FKs | CONDITIONAL | MED if orphans | May block downgrade | Strict | Must not allow cross-tenant via broken FK |
| Backfill binds | NO without D5 proof | HIGH | Dangerous | Forbidden in D2 | Would widen if kept — **not in D2** |

Newly tenant-bound **future** rows after a downgrade that drops columns: lose explicit tenant field → must be treated as **untrusted/unbound**, not as shared-readable MT data. Prefer session invalidation over silent shared access.

---

## 9. What D2 may / may not produce after APPROVE

| Allowed after D2 APPROVE | Forbidden |
|---|---|
| Design docs / SQL fixture files | ALTER real `app.db` |
| Synthetic SQLite fixtures | CREATE INDEX/FK on production |
| Schema diff models | Populate tenant ids |
| Migration ordering artifacts | Rewrite audit/receipts |
| Rollback SQL **design** | Write real migration markers |
| Temp DB compatibility tests | Reopen C2B / authorize D3–D6 |

---

## 10. Recommended human decisions (do not bundle)

| Decision | Subject | Status |
|---|---|---|
| TI-D1 | Architecture / dry-run | APPROVED / PASS |
| **TI-D2** (this packet) | app.db schema **design** | **WAITING_HUMAN** |
| Pattern A/E vs alternatives | Legacy representation | WAITING_HUMAN |
| TI-D3–D6 | Later phases | NOT_AUTHORIZED |
| C2B / C3–C5 / E/F | Later letters | NOT_AUTHORIZED / DEFERRED |

Silent all-of-TI-D / silent D6 / silent `"rick"` bind forbidden.

---

## 11. TI-D2 acceptance test plan (design only)

`TI_D2_TEST_COUNT = 108` (design list — **not implemented** this run).

### Provenance / legacy (1–20)
1. Schema design represents `LEGACY_UNBOUND`  
2. No default `tenantId="rick"`  
3. `tenant_id` nullable or equivalent legacy representation  
4. Future bound rows require proven context  
5. Historical unbound rows remain distinguishable  
6. Mixed tenant/unbound query fails closed for MT mode  
7. Binding status ≠ ownership proof  
8. Quarantine disposition representable  
9. `TENANT_BINDING_UNKNOWN` representable  
10. `RECONCILE_REQUIRED` representable  
11. Single-operator partition ≠ MT proof  
12. Audit history not retroactively stamped by design  
13. Receipts not retroactively stamped by design  
14. Silent historical bind rejected  
15. Pattern requiring `"rick"` assignment → REVISE  
16. `D2_SCHEMA_CAN_REPRESENT_LEGACY_UNBOUND=YES`  
17. `D2_REQUIRES_SILENT_HISTORICAL_BIND=NO`  
18. settings global keys may remain unbound  
19. login_attempts remain global by default  
20. system_events may remain unbound  

### Sessions / auth (21–35)
21. Sessions cannot infer tenant from cookie  
22. Existing sessions LEGACY_UNBOUND  
23. Cookie/session token ≠ tenant proof  
24. No bind from user/session existence  
25. Legacy session behavior after schema intro defined  
26. Fail-closed MT session reads  
27. Session invalidation possibility defined  
28. Rollback does not widen session access  
29. Index/uniqueness implications documented  
30. No auth behavior implementation in D2 packet  
31. New session tenant only from sealed ingress (later)  
32. Revoked sessions stay unbound  
33. IP on session ≠ tenant  
34. user_agent ≠ tenant  
35. sid uniqueness preserved  

### Tasks / commands / relationships (36–55)
36. Tasks cannot cross tenant by design  
37. Task_commands cannot cross tenant by design  
38. Projects tenant-consistent with tasks  
39. Child rows carry explicit tenant_id (recommended)  
40. Derived-only FK insufficient alone  
41. Explicit+validated mismatch detection  
42. Cross-tenant FK mismatch rejected by design  
43. Unbound parent + bound child → RECONCILE_REQUIRED  
44. Bound parent + unbound child → fail-closed MT  
45. Receipts linked without rewriting history  
46. Approval consumptions dual-namespace  
47. Composite key cross-tenant collision prevented  
48. Approval collision → RECONCILE_REQUIRED  
49. Tenant-prefixed token alternative documented  
50. Explicit tenant column + unique alternative documented  
51. Indexes include tenant where needed  
52. Durable resume denied for LEGACY_UNBOUND under MT  
53. queue_position scoped by tenant in index plan  
54. task_commands JSON columns not trusted as tenant proof  
55. Relationship graph cannot invent binds  

### Schema / version / rollback (56–75)
56. CURRENT_SCHEMA_VERSION=2 acknowledged  
57. TARGET_SCHEMA_VERSION design placeholder only  
58. Migration marker model uses D1 — no real write  
59. Preflight → backup → DDL plan order defined  
60. Legacy-row classification = unbound default  
61. Rollback does not widen access  
62. Downgrade behavior defined  
63. Partial DDL state detectable  
64. Schema version mismatch detected  
65. Index rollback defined  
66. FK rollback defined  
67. Tenant column rollback defined  
68. Bound future rows after downgrade become untrusted  
69. Mixed-version readers treat missing columns as unbound  
70. WAL/sidecar not introduced by design artifacts  
71. Synthetic fixtures only for D2 tests  
72. No production DB path in fixtures  
73. schema_migrations row write = D6 only  
74. Compatibility tests use temp DBs only  
75. Rollback SQL is design-only  

### Authority / letter locks (76–95)
76. D2 does not execute DDL  
77. D2 does not alter app.db  
78. D2 does not write migration marker  
79. D2 does not authorize D3  
80. D2 does not authorize D4  
81. D2 does not authorize D5  
82. D2 does not authorize D6  
83. C2B stays deferred  
84. C3 remains unauthorized  
85. C4 remains unauthorized  
86. C5 remains unauthorized  
87. TI-E remains unauthorized  
88. TI-F remains unauthorized  
89. BOG remains CLOSED  
90. GATE_OPEN_DECISION_C KEEP_CLOSED  
91. Decision D NOT_AUTHORIZED  
92. AUTHORITY_EXPANSION=NO  
93. TENANT_ISOLATION_VERIFIED remains NO  
94. REAL_TENANT_MUTATIONS_EXECUTED remains NO  
95. Completing D2 does not reopen C2B  

### Repo-specific (96–108)
96. Inventory matches `control-center/migrations/index.js` tables  
97. No assumed indexes beyond PK (current)  
98. No assumed FKs (current)  
99. `db.js` WAL handle acknowledged  
100. Pattern A/E recommendation requires human choice  
101. D2 packet does not mutate durable stores  
102. Stage 605 remains WAITING_HUMAN  
103. Docs/state-only closeout PR scope  
104. AUTO_MERGE=false  
105. HUMAN_ATTENTION_REQUIRED=YES  
106. Real DDL execution blocked until D6  
107. Historical ownership blocked until D5  
108. `.hermes` repartition out of D2 (D3)  

---

## Exact next action for Michael

1. **APPROVE** TI-D2 schema **design** (and name the preferred pattern A/B/C/D/E), or  
2. **REVISE** inventory / pattern recommendation / key model, or  
3. **DEFER** TI-D2  

Rick must **not** implement D2 DDL, mutate `app.db`, write markers, reopen C2B, or start D3–D6/C3–C5/E/F until separate explicit APPROVE naming the authorized letter/sub-phase only. Actual schema mutation remains **TI-D6**.
