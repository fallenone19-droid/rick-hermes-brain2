# RICK HANDOFF — Control Center Searchable Evidence Browser — PR #372 WHOLE-SYSTEM REPAIR 1

```
STAGE_ID=control-center
RUN_ID=searchable-evidence-browser-slice1-repair-1
TIMESTAMP=2026-09-29T13-55-16Z
ROADMAP_ITEM=9
RESULT=PASS
MODE=WHOLE_SYSTEM_REPAIR_1
VERDICT_PREVIOUS=REQUEST_CHANGES
FAILURE_CLASS=TENANT_SCOPE_SCHEMA_SKEW_FAIL_OPEN
HUMAN_ATTENTION_REQUIRED=YES
BASE_COMMIT=3bf0ac94389bf51f6293bdfbeef81e18f9c8b12c
REVIEWED_HEAD_PREVIOUS=0bdd41ac262620125e106f7edb5013911aaf079b
REVIEWED_DIFF_SHA256_PREVIOUS=2ce84611b0d8bf038491f4d0eabf7db5af2f978453f175a5e9c4e48df42e0627
BRANCH=cursor/searchable-evidence-browser-slice1-1195
PR_NUMBER=372
FINAL_REMOTE_HEAD=d6f3e861a8c55c910ad6ba19e176e6deee8a8c93
FINAL_DIFF_HASH=dfb64890c4e7a270fadbd66a918c015bb49368f3292e95cd32a3853d3c284213
FINAL_DIFF_BYTES=146534
FINAL_DIFF_LINES=3700
BASE64_ARTIFACT=/opt/cursor/artifacts/RICK_ITEM9_SLICE1_REPAIR1_COMPLETE_DIFF__d6f3e861a8c5.b64
NOTE=FINAL_* binds Supervisor to content tip before this annotation commit; COMPLETE tip is branch HEAD after annotation — regenerate with git diff --binary --full-index BASE...HEAD | sha256sum
IMPLEMENTATION_STARTED=YES
MERGED=NO
AUTHORITY_EXPANSION=NO
HOURLY_UNATTENDED_POLLING=OFF
BUSINESS_OPERATIONS_GATE=CLOSED
LIVE_AUTHORITY_DECISION_D=NOT_AUTHORIZED
ROADMAP_ITEM_4_STATUS=PARKED
ROADMAP_ITEM_9_STARTED=YES
ROADMAP_ITEM_10_STARTED=NO
ROADMAP_ITEM_11_STARTED=NO
MIGRATIONS_ADDED=NO
FTS_ADDED=NO
EVIDENCE_MUTATION_ADDED=NO
TENANT_SCOPE_SCHEMA_SKEW_FAIL_OPEN=REPAIRED
```

**Mode:** Whole-system Repair 1 for PR #372. Do **not** merge until OpenAI Supervisor rebinds to the **new** COMPLETE head + diff.

---

## Why did our process fail to catch this?

Supervisor REQUEST_CHANGES was correct: we reviewed **F1 tenant leakage** and **F13/F14 schema skew** independently, not compositionally.

1. **Tenant isolation tests assumed a fully migrated v3 schema** — `allowTenantSchemaV3: true` so `tenant_id` / `tenant_binding_status` / `tenant_bind_key` were always present when `useTenantBindingWrites()` was true.
2. **Schema-skew tests only exercised missing tables** (`DROP TABLE wake_intents`) — never “table present + tenant writes ON + required tenant column(s) absent.”
3. **No cross-product matrix** of `TENANT_MODE × TABLE_PRESENT × TENANT_COLUMNS_PRESENT` existed before SQL was built.
4. Therefore the fail-open path was invisible: `useTenantBindingWrites() && hasTenant` short-circuited to **unscoped SELECT** when the column was missing (audit), and wake adapters could **reference a missing `tenant_bind_key`** or skip filtering inconsistently.

Process correction: every adapter now answers the same capability questions via `resolveSourceQueryPlan` **before** SQL is constructed. Frozen rule:

> IF TENANT-BINDING WRITES ARE ENABLED, NO ADAPTER MAY FALL BACK TO AN UNSCOPED QUERY BECAUSE A TENANT COLUMN IS MISSING.

---

## Structural repair

### Central abstraction
- `SOURCE_CAPABILITIES` — per-source base columns, `tenantScopeKind` (`tenant_id_pair` | `tenant_bind_key` | `none`), required tenant columns, min schema version
- `resolveSourceQueryPlan(sourceType, tenantOpts)` — returns `canSafelyQuery`, `denyReason`, `tenantFilter`, `selectTenantColumns`
- List **and** detail adapters for all five sources gate on the same plan (no sibling drift)

### Deny reasons (fail closed)
| Reason | When |
|--------|------|
| `SOURCE_TABLE_UNAVAILABLE` | table/min version missing |
| `SOURCE_BASE_COLUMNS_MISSING` | required base cols absent |
| `TENANT_SCOPE_COLUMNS_MISSING` | tenant writes ON + capable source + tenant cols incomplete |
| `UNSCOPED_SOURCE_HIDDEN_UNDER_TENANT_BINDING` | tenant writes ON + `tenantScopeKind: none` (any request mode) |
| `SOURCE_QUERY_ERROR` | unexpected SQLite error caught (no raw throw to page) |

### Forbidden outcomes eliminated
- Unscoped SELECT under tenant writes because a tenant column is missing
- Silent ignore of tenant filter
- Raw SQLite missing-column exceptions from Evidence adapters
- Cross-tenant / unscoped row exposure under tenant writes ON

---

## Test matrix (exact)

| Suite | Tests | Pass | Fail |
|-------|------:|-----:|-----:|
| `test/searchable-evidence-browser.test.js` | 25 | 25 | 0 |
| honesty + evidence | 26 | 26 | 0 |
| Item #8 `agent-wake-triggers.test.js` | 74 | 74 | 0 |
| **Full Control Center** `test/*.test.js` | **615** | **615** | **0** |

Matrix cases A–J covered in suite `Item #9 Repair-1 — TENANT_MODE × SCHEMA_SKEW matrix`.

Preserved: GET-only, redaction, XSS, malformed JSON, keyset pagination, LIVE_PROJECTION honesty, authority walls.

---

## Authority walls

| Wall | Result |
|------|--------|
| BUSINESS_OPERATIONS_GATE | CLOSED |
| LIVE_AUTHORITY_DECISION_D | NOT_AUTHORIZED |
| HOURLY_UNATTENDED_POLLING | OFF |
| AUTHORITY_EXPANSION | NO |
| Migrations / FTS / mutation / export | NO |
| Roadmap #4 / #10 / #11 | PARKED / not started |
| MERGED | NO |

---

## OpenAI Supervisor rebinding

Must bind to **NEW** COMPLETE remote HEAD and **NEW** complete BASE…HEAD diff (filled in annotation / STOP binding). Previous reviewed tip `0bdd41a…` / hash `2ce84611…` is **superseded**.

```
HANDOFF FILE: rick/reviews/control-center/RICK_HANDOFF__control-center__searchable-evidence-browser__slice1-repair-1__2026-09-29T13-55-16Z.md
HUMAN ATTENTION REQUIRED: YES
CURRENT STAGE: control-center / Roadmap #9 Slice-1 / REPAIR_1 PASS awaiting Supervisor rebind
NEXT ACTION: OpenAI Supervisor review on NEW COMPLETE head+diff; human merge decision — MERGED=NO
```
