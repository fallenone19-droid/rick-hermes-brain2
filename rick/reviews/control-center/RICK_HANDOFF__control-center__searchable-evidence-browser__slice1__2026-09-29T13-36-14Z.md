# RICK HANDOFF — Control Center Searchable Evidence Browser — Slice-1 IMPLEMENTATION (Roadmap Item #9)

```
STAGE_ID=control-center
RUN_ID=searchable-evidence-browser-slice1
TIMESTAMP=2026-09-29T13-36-14Z
ROADMAP_ITEM=9
RESULT=PASS
MODE=IMPLEMENTATION_SLICE1
HUMAN_ATTENTION_REQUIRED=YES
BASE_COMMIT=3bf0ac94389bf51f6293bdfbeef81e18f9c8b12c
BRANCH=cursor/searchable-evidence-browser-slice1-1195
PR_NUMBER=372
FINAL_REMOTE_HEAD=a5edb4b4450c137538215047ce461860823909b8
FINAL_DIFF_HASH=9aa251f8fa5b8035bc747dc3264afcbdaadfa6ccb6e6da95d25eee7f16882de6
FINAL_DIFF_BYTES=115798
FINAL_DIFF_LINES=2804
BASE64_ARTIFACT=/opt/cursor/artifacts/RICK_ITEM9_SLICE1_COMPLETE_DIFF__a5edb4b4450c.b64
NOTE=FINAL_* = pre-annotation content tip (Slice-1 code + handoff body). COMPLETE remote tip after metadata annotation is the branch HEAD at push time; regenerate COMPLETE hash with: git diff --binary --full-index BASE...HEAD | sha256sum
DISCOVERY_HANDOFF=rick/reviews/control-center/RICK_HANDOFF__control-center__searchable-evidence-browser__discovery__2026-09-29T13-20-05Z.md
IMPLEMENTATION_STARTED=YES
MERGED=NO
AUTHORITY_EXPANSION=NO
HOURLY_UNATTENDED_POLLING=OFF
BUSINESS_OPERATIONS_GATE=CLOSED
LIVE_AUTHORITY_DECISION_D=NOT_AUTHORIZED
LIVE_SECRET_ROTATION=NO
LIVE_SPEND_EXECUTION=NO
LIVE_PUBLISH_EXECUTION=NO
NIGHT_SHIFT_AUTONOMOUS_MERGE_CAPABILITY=PARKED_HUMAN
ROADMAP_ITEM_4_STARTED=NO
ROADMAP_ITEM_4_STATUS=PARKED
ROADMAP_ITEM_9_STARTED=YES
ROADMAP_ITEM_10_STARTED=NO
ROADMAP_ITEM_11_STARTED=NO
ARBITRARY_SHELL_ADDED=NO
ARBITRARY_POWERSHELL_ADDED=NO
AUTO_MERGE_ADDED=NO
MIGRATIONS_ADDED=NO
FTS_ADDED=NO
EVIDENCE_MUTATION_ADDED=NO
MIRROR_TABLE_ADDED=NO
EXPORT_ADDED=NO
READ_ONLY_BROWSER=YES
Q1_HOST=D1_/evidence
Q2_WAKE_INTENTS=YES_LIVE_PROJECTION
```

**Mode:** Slice-1 implementation only. Discovery accepted. Do **not** merge until OpenAI Supervisor binds exact head + complete diff.

---

## Product decisions applied

| Q | Decision |
|---|----------|
| Q1 host | **D1** — `GET /evidence`, `GET /evidence/:sourceType/:id`, System nav “Evidence” |
| Q2 wake_intents | **YES** — included as **LIVE_PROJECTION** only |
| Tenant | Runtime feature-detect; LEGACY_SHARED_UNSCOPED when binding writes disabled; fail-closed when BOUND |
| Deferred | Slice-2 correlation UI, Slice-3 files, FTS, export, Control Deck, opportunity product-Evidence |

---

## What shipped

### Modules
- `control-center/lib/evidence-browser.js` — SELECT-only adapters + federation + redaction + keyset
- `control-center/lib/evidence-browser-pages.js` — list/detail HTML (`escapeHtml`, classification badges, DESCRIPTIVE_UI labels)
- `control-center/test/searchable-evidence-browser.test.js` — failure-class suite

### Wiring
- `control-center/server.js` — GET handlers; non-GET → 405
- `control-center/lib/nav.js` — System “Evidence” + advanced link
- `control-center/lib/stage-a-pages.js` — System hub ops link

### Sources

| source_type | classification |
|-------------|----------------|
| audit_events | DURABLE_EVIDENCE |
| activity_events | DURABLE_EVIDENCE |
| wake_evaluation_results | DURABLE_EVIDENCE |
| wake_intents | LIVE_PROJECTION |
| task_transitions | DURABLE_EVIDENCE |

### Filters (exact-field)
`source_type`, `since`/`until`, `action`/`kind`/`event_type`, `event_id`, `wake_intent_id`, `resource_id`, `task_id`, `project_id`, `tenant_bind_key`, `state`/`status`, `actor`, `limit`, `cursor`

### Pagination
Keyset cursor `(timestamp, sourceType, id)`; default **50**; max **100**; per-adapter `LIMIT` before merge.

---

## Tests run (exact counts)

| Suite | Tests | Pass | Fail |
|-------|------:|-----:|-----:|
| `test/searchable-evidence-browser.test.js` | 16 | 16 | 0 |
| `test/honesty.test.js` (with evidence) | 1 | 1 | 0 |
| Combined honesty+evidence run | 17 | 17 | 0 |
| `test/agent-wake-triggers.test.js` (Item #8) | 74 | 74 | 0 |

Commands:

```bash
cd control-center
node --test --test-concurrency=1 test/searchable-evidence-browser.test.js
node --test --test-concurrency=1 test/honesty.test.js test/searchable-evidence-browser.test.js
node --test --test-concurrency=1 test/agent-wake-triggers.test.js
```

### Failure-class coverage map

| # | Class | Covered by |
|---|-------|------------|
| 1 | Adapter purity (SELECT-only) | walls & purity #1 |
| 2 | GET-only route wall | HTTP #2 |
| 3 | Secret redaction | unit #3 |
| 4 | XSS escape | unit #4 |
| 5 | Malformed JSON | unit #5 |
| 6 | Pagination bounds/keyset | unit #6 |
| 7 | Tenant isolation / zero leakage | tenant #7 |
| 8 | Legacy honesty | unit #8 |
| 9 | Classification honesty | unit #9 |
| 10 | Schema skew | unit #10 |
| 11 | /activity /logs /runtime-sync regression | HTTP #11 |
| 12 | Authority walls + no mutation controls | walls #12 + HTTP #12b |

---

## Authority-wall results

| Wall | Result |
|------|--------|
| BUSINESS_OPERATIONS_GATE | CLOSED (`EVIDENCE_BROWSER_WALLS` + page kv + honesty) |
| LIVE_AUTHORITY_DECISION_D | NOT_AUTHORIZED |
| HOURLY_UNATTENDED_POLLING | OFF |
| AUTHORITY_EXPANSION | NO |
| Evidence mutation / approve / wake / spend / publish / shell | NO paths added |
| Migrations / FTS / mirror table / export | NO |
| Roadmap #4 | PARKED |
| Roadmap #10 / #11 | NOT STARTED |
| MERGED | NO |

---

## Process question — Why could our implementation process fail to catch a production defect here?

Happy-path list rendering alone would miss defects that only appear on **sibling adapters**, **schema skew**, or **tenant mode transitions**. Concrete process failure modes reviewed before declaring Slice-1 complete:

### 1. Tenant scoping incomplete across adapters (class F1)
**Risk:** Fixing only `audit_events` while `wake_*` still returns cross-tenant rows.  
**What we did:** Same `tenantScopeMode` + `tenantBindKeyFromOpts` / `tenant_id` rules applied in **every** list+get adapter. Unscoped tables (`activity_events`, `task_transitions`) **fail closed** (empty/404) under `TENANT_SCOPED` rather than leaking. Two-tenant negative fixture asserts ZERO leakage for audit + wake list/detail.  
**Residual risk:** `tenant_bind_key` opaque equality depends on writers using `tenantBindKeyFromOpts` format (`BOUND:id` / `LEGACY_UNBOUND:`). Mismatched historical keys would look like “missing,” not leak — acceptable fail-closed.

### 2. Redaction incomplete across structured fields (class F2)
**Risk:** Redacting list summary but leaving `claim_token` in detail JSON; or missing `claim_owner_instance_id` because key regex lacks `owner`.  
**What we did:** Central `redactEvidenceValue` + `ALWAYS_REDACT_KEYS` for claim fields; `presentEvidenceRecord` runs before HTML; pages only render via `escapeHtml` of redacted text. Nested `OPENAI_API_KEY` / `api_key` covered.  
**Residual risk:** Secrets embedded in free-text `summary`/`detail` strings without key-shaped names may still display (pre-existing audit/activity write policy says secrets must not be written — browser does not invent new scrubbing of arbitrary opaque strings beyond `redactValue` heuristics).

### 3. GET-only wall missing sibling routes (class F7)
**Risk:** List rejects POST but detail `/evidence/:type/:id` still accepts POST.  
**What we did:** Single gate `p === "/evidence" \|\| p.startsWith("/evidence/")` rejects all non-GET before dispatch. Tests hit both list and detail with POST.  
**Residual risk:** Future routes under `/evidence/...` must stay inside this prefix gate — documented in handoff.

### 4. Schema-version skew (class F13/F14)
**Risk:** CI has wake tables; older pack without v9 crashes on SELECT. Or code `SELECT tenant_id` when v3 gated off.  
**What we did:** `tableExists` / `columnExists` allowlists; missing wake → `SOURCE_TABLE_UNAVAILABLE`; audit tenant columns selected only if present. Drop-table test proves no throw.  
**Residual risk:** Exotic partial migrations (table exists, required NOT NULL column missing) not simulated — would surface as SQLite error; adapters do not catch all prepare failures. Acceptable for Slice-1; widen try/catch only if real packs show it.

### 5. Pagination edge cases (class F3/F8)
**Risk:** `limit=999999` unbounded; OFFSET drift; federation without per-source bounds.  
**What we did:** `clampPageSize` max 100; each adapter `LIMIT ?`; merge then slice; keyset SQL per source. Oversize + continuation tested.  
**Residual risk:** Full-page nextCursor may yield empty next page (harmless). Deep federation still pulls up to `limit` per source (≤500 rows) — bounded, not unbounded.

### 6. Malformed JSON siblings (class F4)
**Risk:** Fixing only `activity_events.detail_json` while `wake_evaluation_results.result_json` / wake `payload` still throw.  
**What we did:** Shared `safeParseJson` used for activity detail, wake payload, and evaluation result_json.  
**Residual risk:** Extremely large JSON may still allocate before truncate — mitigated by `MAX_DETAIL_CHARS` on display path after parse.

### 7. Classification correctness (class F6/F9)
**Risk:** UI shows wake intents without LIVE_PROJECTION; descriptive lede mistaken for receipt.  
**What we did:** `CLASSIFICATION` map; badge on list+detail; warn banner for LIVE_PROJECTION; `data-ui-class="DESCRIPTIVE_UI"` on prose; no LLM summary generation.  
**Residual risk:** Operators may still psychologically treat LIVE_PROJECTION as history — labeling is mandatory but cannot force judgment.

### 8. Process meta-failure — exception stacking
**Risk:** Patching one fixture repeatedly instead of fixing the adapter abstraction.  
**What we did:** Single federation module owns all five sources; pages only present; tests attack classes not one golden HTML snapshot. No exception-patch loop required after initial login cookie helper fix (test harness, not production adapter).

**Verdict:** Process would fail if we stopped at “page renders 200.” We did not. Remaining residuals are documented, fail-closed, or deferred by design — not silent happy-path holes.

---

## OpenAI Supervisor review binding

Exact values filled in annotation commit (must match remote tip):

- **PR:** #372
- **BASE:** `3bf0ac94389bf51f6293bdfbeef81e18f9c8b12c` (`origin/main`)
- **HEAD / FINAL_REMOTE_HEAD:** see header after annotation
- **Complete diff SHA256:** `git diff --binary --full-index BASE...HEAD | sha256sum`
- **Base64 artifact:** `/opt/cursor/artifacts/RICK_ITEM9_SLICE1_COMPLETE_DIFF__*.b64`

Supervisor must bind approval to **exact final head** and **exact complete BASE…HEAD diff hash**.

---

## Human attention

**YES** — review PR #372; OpenAI Supervisor bind; do **not** merge until approved. After merge: Windows sync + package acceptance as with Item #8.

Windows (post-merge only):

```powershell
cd "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
powershell -ExecutionPolicy Bypass -File .\scripts\sync-hermes.ps1
powershell -ExecutionPolicy Bypass -File .\scripts\rick-status.ps1
```

```
HANDOFF FILE: rick/reviews/control-center/RICK_HANDOFF__control-center__searchable-evidence-browser__slice1__2026-09-29T13-36-14Z.md
HUMAN ATTENTION REQUIRED: YES
CURRENT STAGE: control-center / Roadmap #9 Slice-1 / IMPLEMENTATION PASS awaiting Supervisor + human merge
NEXT ACTION: OpenAI Supervisor review on exact head+diff; human merge decision — MERGED=NO
```
