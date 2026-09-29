# RICK HANDOFF — Control Center Searchable Evidence Browser — PR #372 WHOLE-SYSTEM REPAIR 2

```
STAGE_ID=control-center
RUN_ID=searchable-evidence-browser-slice1-repair-2
TIMESTAMP=2026-09-29T19-56-56Z
ROADMAP_ITEM=9
RESULT=PASS
MODE=WHOLE_SYSTEM_REPAIR_2
VERDICT_PREVIOUS=REQUEST_CHANGES
FAILURE_CLASS=KEYSET_TOTAL_ORDER_MISMATCH
HUMAN_ATTENTION_REQUIRED=YES
BASE_COMMIT=3bf0ac94389bf51f6293bdfbeef81e18f9c8b12c
REVIEWED_HEAD_PREVIOUS=ef3267a476d573c33d727cb5e2bb3c2e9e0b89f1
REVIEWED_DIFF_SHA256_PREVIOUS=1275ded1ccda9ba9c850c713b964ca65d3519881a8310e228d7fab906bd8ae44
REVIEWED_DIFF_BYTES_PREVIOUS=146889
REVIEWED_DIFF_LINES_PREVIOUS=3701
BRANCH=cursor/searchable-evidence-browser-slice1-1195
PR_NUMBER=372
FINAL_REMOTE_HEAD=ESTABLISHED_EXTERNALLY_AFTER_BRANCH_FREEZE
FINAL_DIFF_HASH=ESTABLISHED_EXTERNALLY_AFTER_BRANCH_FREEZE
FINAL_DIFF_BYTES=ESTABLISHED_EXTERNALLY_AFTER_BRANCH_FREEZE
FINAL_DIFF_LINES=ESTABLISHED_EXTERNALLY_AFTER_BRANCH_FREEZE
BASE64_ARTIFACT=ESTABLISHED_EXTERNALLY_AFTER_BRANCH_FREEZE
NOTE=This committed handoff MUST NOT claim an authoritative COMPLETE Supervisor binding. Self-referential FINAL_* hashes inside a commit are structurally stale once any later commit lands. After the binding-repair commit freezes the branch, generate git diff --binary --full-index BASE...REMOTE_HEAD and report COMPLETE_* externally (run message / artifact). Do not treat any FINAL_* value in this file as the current COMPLETE bind.
IMPLEMENTATION_TIP=c9e765812cb24cfba98a024bc50aa6023ce1dc5d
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
KEYSET_TOTAL_ORDER_MISMATCH=REPAIRED
```

**Mode:** Whole-system Repair 2 for PR #372. Do **not** merge until OpenAI Supervisor rebinds to the **new** COMPLETE head + diff.

Previous Supervisor binding (`ef3267a…` / `1275ded1…`) is **superseded**.

---

## Why did 25/25 Evidence tests and 615/615 full Control Center tests fail to detect the pagination defect?

Supervisor REQUEST_CHANGES was correct. Root-cause analysis:

1. **Pagination fixture timestamps were distinct** — each seed row used a unique `at` / `created_at`, so the primary sort key alone determined order.
2. **Tie-break ID comparator was therefore not exercised meaningfully** — lexical vs numeric ID disagreement never appeared in page boundaries.
3. **Tests checked bounds/continuation but not whole-dataset exact-once traversal** — they asserted `hasMore`, cursor decode, and page size, not that the union of all pages equaled the full expected set with multiplicity one.
4. **SQL ORDER BY and in-memory comparator were reviewed independently**, not as one formal total-order contract — audit ordered by numeric `id DESC` while federation/`CAST(id AS TEXT)` used string order.
5. **Numeric-vs-text identifier semantics were not represented in source capability metadata** — `SOURCE_CAPABILITIES` lacked `idType`, so adapters could drift.

**Process correction:** every keyset implementation must be tested as a **complete traversal invariant**, including equal primary sort keys and source-specific ID types. A helper must page until `nextCursor` is null and reject repeated cursors, repeated row identities, omissions, and non-canonical order.

---

## Structural repair

### Canonical per-source sort contract (`SOURCE_CAPABILITIES[].sort`)

For every source:

| Field | Role |
|-------|------|
| `timestampColumn` | primary sort key |
| `idColumn` | tertiary sort / cursor `i` |
| `idType` | `integer` \| `text` — drives SQL ORDER BY, keyset predicate, in-memory `compareIds`, cursor semantics |

**Chosen model for `audit_events` (A — source-native INTEGER):**

```
timestamp DESC, sourceType ASC, audit integer id DESC
```

- SQL: `ORDER BY at DESC, id DESC` (no `CAST`)
- Keyset same-source: numeric `id < ?` when timestamps equal
- Global comparator: `compareIds(..., idType: "integer")`
- Cursor stores stringified integer; decode uses `Number` for audit

Text sources (`activity_events`, `wake_*`, `task_transitions`) keep `idType: "text"` everywhere.

All six surfaces agree: (1) SQL ORDER BY (2) keyset predicate (3) federated comparator (4) encode (5) decode (6) detail/source ids.

### Federation honesty

- Per-source fetch uses `limit + 1`; `hasMore = pooled.length > limit` so the last page does not emit a false `nextCursor`.

### Blocker 2 — tenant pair semantics (C4-aligned)

`tenant_id_pair` SQL for BOUND tenants requires:

- `lower(tenant_id) = lower(?)` **AND** `tenant_binding_status = 'BOUND'`

LEGACY/unbound path excludes `tenant_binding_status = 'BOUND'` rows (inconsistent pairs with non-null tid + non-BOUND are not treated as visible BOUND rows). Matching `tenant_id` alone does **not** grant visibility. Applies to **list and detail**.

### Blocker 3 — detail uses same tenant plan

Detail adapters: `resolveSourceQueryPlan` → scoped `WHERE id=? AND <tenant predicate>` → optional JS `assertRowTenantAccess` / pair invariant. No unscoped SELECT then JS-only filter. Unscoped-by-design sources under tenant writes ON fail closed before read.

### Blocker 4 — honest failure reasons

Deny reasons from the plan/adapters are preserved through federator → detail page (not collapsed to `SOURCE_TABLE_UNAVAILABLE`). `safeQueryAll` / `safeQueryGet` distinguish query failure (`SOURCE_QUERY_ERROR`) from no-row (`NOT_FOUND`); no raw SQLite/stack to UI.

---

## Test matrix (exact)

| Suite | Tests | Pass | Fail |
|-------|------:|-----:|-----:|
| `test/searchable-evidence-browser.test.js` | 35 | 35 | 0 |
| honesty + evidence | 36 | 36 | 0 |
| Item #8 `agent-wake-triggers.test.js` | 74 | 74 | 0 |
| **Full Control Center** `test/*.test.js` | **625** | **625** | **0** |

Repair-2 additions:

- **P1–P8** KEYSET total-order pagination matrix (audit numeric/lexical boundary, same-ts activity/wake_intents/wake_evaluation_results/task_transitions, federated equal-ts collision, adjacent timestamps, page size 1)
- Exact-once traversal helper (rejects repeated cursor/row, excess pages, omissions, non-canonical order)
- Audit `tenant_binding_status` pair adversarial tests (list + detail)
- Honest deny-reason preservation test

Preserved from Repair 1: tenant × schema-skew A–J, GET-only, redaction, XSS, malformed JSON, LIVE_PROJECTION honesty, authority walls.

---

## Authority walls

| Wall | Result |
|------|--------|
| BUSINESS_OPERATIONS_GATE | CLOSED |
| LIVE_AUTHORITY_DECISION_D | NOT_AUTHORIZED |
| HOURLY_UNATTENDED_POLLING | OFF |
| AUTHORITY_EXPANSION | NO |
| Migrations / FTS / mutation / export / mirror | NO |
| Roadmap #4 / #10 / #11 | PARKED / not started |
| NIGHT_SHIFT_AUTONOMOUS_MERGE_CAPABILITY | PARKED_HUMAN |
| MERGED | NO |

---

## OpenAI Supervisor rebinding

**Authoritative COMPLETE binding is established externally after branch freeze** — not by `FINAL_*` fields inside this committed file.

Procedure (binding repair):

1. Push handoff-only correction (this file): remove stale self-referential `FINAL_*` claims.
2. Freeze the branch — **no further commits**.
3. `git fetch` the remote PR branch; take exact `REMOTE_HEAD`.
4. `git diff --binary --full-index 3bf0ac94389bf51f6293bdfbeef81e18f9c8b12c...REMOTE_HEAD`
5. Report `COMPLETE_DIFF_SHA256` / bytes / lines and Base64 artifact from that exact byte stream.
6. Independent Base64 decode must match reported SHA256 / bytes / lines.

Previous in-file claims (`6c11bbb…` / `5e87b814…`, `ef3267a…` / `1275ded1…`, and earlier tips) are **not** authoritative COMPLETE binds.

```
HANDOFF FILE: rick/reviews/control-center/RICK_HANDOFF__control-center__searchable-evidence-browser__slice1-repair-2__2026-09-29T19-56-56Z.md
HUMAN ATTENTION REQUIRED: YES
CURRENT STAGE: control-center / Roadmap #9 Slice-1 / REPAIR_2 binding repair — await external COMPLETE bind after freeze
NEXT ACTION: After freeze, Supervisor reviews COMPLETE BASE...REMOTE_HEAD artifact; human merge decision — MERGED=NO
```
