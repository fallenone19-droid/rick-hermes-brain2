# RICK HANDOFF — Control Center Searchable Evidence Browser — DISCOVERY ONLY (Roadmap Item #9)

```
STAGE_ID=control-center
RUN_ID=searchable-evidence-browser-discovery
TIMESTAMP=2026-09-29T13-20-05Z
ROADMAP_ITEM=9
RESULT=PASS
MODE=DISCOVERY_ONLY
HUMAN_ATTENTION_REQUIRED=YES
BASE_COMMIT=3bf0ac94389bf51f6293bdfbeef81e18f9c8b12c
BRANCH=cursor/searchable-evidence-browser-discovery-1195
PR_NUMBER=371
FINAL_REMOTE_HEAD=31bde4bf3b6bd6d4dbca3e7a9cec2f49877b819a
FINAL_DIFF_HASH=ab42d8886dc38be841971de42a2bb32cbc7c87fdb7c071972c7a4feae5ca6f71
NOTE=FINAL_* = discovery handoff commit tip. Canonicalization: sha256 of `git diff --binary --full-index BASE_COMMIT..FINAL_REMOTE_HEAD`.
PRODUCTION_CODE_CHANGES=0
IMPLEMENTATION_STARTED=NO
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
ROADMAP_ITEM_8_STATUS=MERGED_AND_REAL_MACHINE_PASS
ROADMAP_ITEM_9_STARTED=NO
ROADMAP_ITEM_10_STARTED=NO
ROADMAP_ITEM_11_STARTED=NO
ARBITRARY_SHELL_ADDED=NO
ARBITRARY_POWERSHELL_ADDED=NO
AUTO_MERGE_ADDED=NO
MIGRATIONS_ADDED=NO
FTS_ADDED=NO
EVIDENCE_MUTATION_ADDED=NO
READ_ONLY_BROWSER_DESIGN=YES
```

**Mode:** DISCOVERY ONLY. No production JS/TS/PowerShell/schema/config/migrations.  
**Predecessor:** Roadmap Item #8 Agent Wake Triggers — human merged; Windows + WSL synced; packaged/installed; real-machine acceptance PASS; restart durability PASS; duplicate suppression PASS; trusted durable evidence verified from `wake_intents`, `wake_evaluation_results`, and `audit_events`.

---

## Executive summary

Rick Control Center already stores rich durable evidence across **SQLite tables**, **Hermes file ledgers**, and **status manifests**, but it is **federated across many routes** with **no unified searchable browser**. Closest surfaces today: `/activity` (filtered feed), `/logs` (audit, limit 80), `/audits` (stage AUDIT.json), `/receipts`, `/approvals` (mutative), `/runtime-sync` (read-only status), opportunity detail Evidence section (claim/source objects — not the same as CC audit receipts).

**Recommended direction:** a **read-only, System-nav Evidence Browser** that federates a **bounded first slice of CC SQLite append-only / receipt sources** behind one GET list + GET detail surface, with exact-field filters + keyset pagination, `escapeHtml` + secret redaction, explicit **durable vs descriptive** labeling, and **no write paths**. Defer FTS, file-tree indexing of `rick/reviews/**`, and Hermes JSONL federation until Slice-1 proves value and threat walls hold.

---

## A. Current-state architecture map

```
                 HUMAN (Michael)
                        |
                        v
            Rick Control Center (Node SSR)
            control-center/server.js :8788
            + Electron desktop packager
                        |
        +---------------+---------------+----------------+
        |               |               |                |
   SQLite app.db   Hermes files    Runtime manifests   Repo reviews
   (migrations     (.hermes/…)     (RICK_RUNTIME_      (rick/reviews/**
    001–009)                        SYNC_MANIFEST)      handoffs — not
        |               |               |                live-queried)
        v               v               v
  audit_events     AUDIT.json       /runtime-sync
  activity_events  RUN_HISTORY      /tenant-isolation
  wake_intents     opportunity.json /system/sync
  wake_eval_results JSONL audits
  bound_approvals  local-*-audit.jsonl
  task_transitions
  receipts
  …
        |
        v
   TODAY: separate pages (/activity /logs /audits /receipts /approvals /opportunities/:id)
   MISSING: unified Evidence Browser route + cross-source read adapter
```

**App location:** `/workspace/control-center/` (plain Node HTTP + HTML templates + SQLite). Not Next.js. Not Control Deck (`/workspace/control-deck/` — separate analytics DB).

**Stack facts:**
- Schema canon: `control-center/migrations/index.js` (v1–v9)
- Design twin (TI, not live DDL by default): `src/lib/rick-tenant-data-migration/*`
- Tenant DDL v3 (`tenant_id` / `tenant_binding_status` on audit/receipts/tasks/…): **gated** — requires `RICK_TI_D6B_LIVE_DDL=1` or `allowTenantSchemaV3`; default CC boot does **not** auto-apply to live `app.db`
- HTML escape helper: `control-center/lib/html.js` `escapeHtml` (used on Activity/Logs/Receipts)
- Secret redaction helper: `control-center/lib/gates.js` `redactValue` / `looksLikeSecretKey`

---

## B. Evidence-source inventory

### B1. Control Center SQLite (primary structured evidence)

| Source | Migration | Role | Mutable? | Existing list UI/API |
|--------|-----------|------|----------|----------------------|
| `audit_events` | v1 + v3 tenant cols (gated) | Privileged action audit | **Append-only** | `listAudit` / `listAuditForTenant` → `GET /logs` (limit 80) |
| `activity_events` | v4 + v5 filter cols | User-facing activity feed | **Append-only** | `listActivity` → `GET /activity` (limit ≤200) |
| `wake_intents` | v9 | Item #8 wake projection / state machine | **Mutable** | Internal `wake-intents.js` only — **no browse UI** |
| `wake_evaluation_results` | v9 | Claim-fenced evaluation receipts | **Insert-once** per `event_id` | Internal only — **no browse UI** |
| `task_transitions` | v5 | Task state change trail | **Append-only** | `listTaskTransitions` (task detail flows) |
| `receipts` | v1 + v3 | Honest action claims | Flags **mutable**; row retained | `listReceiptsForTenant` → `GET /receipts` |
| `approval_consumptions` | v1 + v3 | Consumed approval tokens | **Insert-once** | `approvals.js` / `c4-access.js` |
| `bound_approvals` | v5 | Bound approval records | **Mutable** status | `listBoundApprovals` / batch view → `GET /approvals` (**mutative POSTs exist**) |
| `prepared_action_packets` | v6–v7 | Prepared action lifecycle | **Mutable** | `prepared-actions.js` |
| `system_events` | v1 | Low-level kind/detail/at | **Append-only** | `insertSystemEvent` — minimal UI |
| `tenant_row_provenance` | v3 gated | Side-table `evidence_ref` | Insert design | TI-D5 |
| `provider_sync_runs` | v5 | Provider sync history | Insert runs | Income/sync pages |
| `financial_metric_provenance` | v6 | Metric provenance | Insert | Reporting |
| `report_snapshots` | v7 | Report result snapshots | Insert | Reporting |
| `chat_requests` | v8 | Chat request lifecycle | **Mutable** | Chat lifecycle APIs |
| `chat_messages` | v4 | Chat transcript | Messages append | Chat UI |
| `tasks` / `task_commands` / `projects` | v1–v5 | Operational + artifact JSON | **Mutable** | Tasks hub / command |
| `login_attempts` / `sessions` | v1 | Auth evidence | Mutable / session | Settings |

### B2. Runtime sync / certification (file + display, not SQLite)

| Source | Path / module | Browse today |
|--------|---------------|--------------|
| Runtime sync STATUS | `GET /runtime-sync` ← `runtime-sync-status.js` reads `RICK_RUNTIME_SYNC_MANIFEST.json` | Read-only page |
| TI cert snapshot | `control-center/lib/tenant-isolation-cert-snapshot.json` + `tenant-isolation-cert.js` | Status surfaces |
| GAP_04 / HRS | `rick/reviews/rick-tenant-isolation-verification-stage1/*` | Repo artifacts |
| Local diagnostics audit | `control-center/data/local-diagnostics-audit.jsonl` | Consumed by last-probed ages; **no browse UI** |
| Local actions audit | `control-center/data/local-actions-audit.jsonl` | Tail helpers only |

### B3. Hermes / file-backed evidence

| Path pattern | What it stores |
|--------------|----------------|
| `.hermes/development/audits/<stageId>/AUDIT.json` (+ `.md`) | Stage audits — `GET /audits`, `/audits/:stageId` |
| `.hermes/development/APPROVAL_AUDIT.jsonl`, `AUTO_APPROVAL_LEDGER.jsonl`, `RUN_HISTORY.jsonl`, `WAKE_LEDGER.jsonl`, `SOAK_EVENTS.jsonl` | Dev automation ledgers |
| `.hermes/memory/rick-opportunity.json` (+ scans) | Opportunity store incl. intake `wakeEvent` markers |
| `.hermes/memory/**/events.jsonl` (workers, execution, software-factory, feedback, …) | Partition event streams |
| `rick/reviews/**/RICK_HANDOFF__*.md` | Canonical run handoffs (repo-tracked; not CC-queried) |
| Opportunity detail “Evidence” array | Claim/class/source/freshness objects inside opportunity JSON — **product evidence**, not CC audit receipts |

### B4. Control Deck SQLite (out of Control Center scope)

Separate DB (`control-deck/migrations/index.js`): `sync_runs`, `security_events`, `source_observations`, etc. **Do not federate into Item #9 Slice-1** without an explicit product decision.

---

## C. Schema / correlation matrix

### C1. Field map (core sources)

| Source | IDs | Timestamps | Tenant bind | Rel IDs | Kind/action | Status/state | Provenance | Immutable fields |
|--------|-----|------------|-------------|---------|-------------|--------------|------------|------------------|
| `audit_events` | `id` | `at` | `tenant_id`, `tenant_binding_status` (v3 gated) | `target` (free text) | `action` | — | `actor`, `ip`, `detail` | All row fields (insert-only) |
| `activity_events` | `event_id` | `created_at` | **none** | `project_id`, `task_id` | `kind` | `status` | `summary`, `detail_json` | All row fields (insert-only) |
| `wake_intents` | `id`, `event_id` UNIQUE, `dedupe_key` UNIQUE | `created_at`, `claimed_at`, `completed_at`, `claim_expires_at` | `tenant_bind_key` | `resource_type`/`resource_id` (opportunity), `target_key`, `result_ref` | `event_type` | `state` PENDING/CLAIMED/COMPLETED/FAILED/STALE | `payload`, `last_error`, claim fields | Identity + payload marker; **state/claim/coalesce mutable** |
| `wake_evaluation_results` | `event_id` PK | `completed_at` | `tenant_bind_key` | `wake_intent_id`, `target_key` | (in `result_json`) | (in `result_json`) | `result_json` | Entire row insert-once |
| `task_transitions` | `transition_id` | `created_at` | none | `task_id` | — | `old_state`→`new_state` | `actor`, `reason` | Entire row |
| `receipts` | `id` | `at`, `verified_at` | tenant pair (v3) | `target` | `action` | flags requested/attempted/verified | `detail` | Core identity; flags mutable |
| `bound_approvals` | `approval_id` | `requested_at`, `decided_at` | none on table | `project`, `task_id`, `resource_target`, `pr_*`, `review_id`, `diff_hash` | `action_type` | `status`/`decision` | `bounds_json`, `detail_json`, risk flags | Identity; status mutable |
| `approval_consumptions` | `token` | `consumed_at` | tenant pair (v3) | `stage_id`, `task_id`, `approval_id` | — | consumed | `actor` | Entire row |

### C2. Cross-source correlation rules (read-only join keys)

| Correlation key | Links |
|-----------------|-------|
| `event_id` | `wake_intents.event_id` ↔ `wake_evaluation_results.event_id` ↔ intake `wakeEvent.eventId` in opportunity JSON ↔ may appear in `audit_events.detail` / `target` (not guaranteed FK) |
| `wake_intent_id` / `wake_intents.id` | `wake_evaluation_results.wake_intent_id` → intent row; `result_ref` may point at receipt |
| `resource_id` + `resource_type` | Wake → opportunity id in `.hermes/memory/rick-opportunity.json` |
| `task_id` | `activity_events`, `task_transitions`, `bound_approvals`, `approval_consumptions`, `tasks` |
| `project_id` / `project` | `activity_events.project_id`, `bound_approvals.project`, tasks/projects |
| `tenant_bind_key` / `tenant_id` | Wake tables use `tenant_bind_key`; audit/receipts use `tenant_id` + `tenant_binding_status` when v3 live — **different field names; must not silently equate without mapping rules** |
| `approval_id` | `bound_approvals` ↔ `approval_consumptions` |
| Timestamps | Soft correlation only (`at` / `created_at` / `completed_at`); never treat time-nearness as proof of causality |
| `diff_hash` / `review_id` / `pr_number` | Approvals ↔ supervisor review files / PR metadata |

### C3. What can safely unify (semantics preserved)

**Safe to present as “durable evidence” (read-only, labeled by source_type):**
1. `audit_events` — privileged audit
2. `activity_events` — activity feed events
3. `wake_evaluation_results` — evaluation receipts
4. `task_transitions` — transition trail
5. `approval_consumptions` — consumption receipts
6. Stage `AUDIT.json` inventory (file) — already treated as audit artifacts
7. Runtime/TI certification snapshots — read-fail-closed status evidence

**Present only as “live projection / operational state” (not immutable evidence):**
- `wake_intents` (mutable state machine — useful for correlation, must be labeled LIVE_PROJECTION)
- `bound_approvals`, `prepared_action_packets`, `chat_requests`, `tasks`/`task_commands`
- `receipts` verification flags (row useful; flag values are current, not historical rewrite)

**Defer / separate product evidence:**
- Opportunity claim/source “Evidence” arrays (not CC audit plane)
- `rick/reviews/**` handoffs (git-tracked process artifacts; huge; different trust domain)
- Control Deck DB
- Unbounded JSONL partition streams

**Do not unify into one mutable write plane.** Federation = **read adapters** over existing SoT; never copy-rewrite into a new evidence table in Slice-1.

---

## D. UI integration options

### Existing routes (evidence-adjacent)

| Route | Read/Write | Filters today | Detail pattern |
|-------|------------|---------------|----------------|
| `GET /activity` | Read | `project`, `task`, `kind` (UI); API also `since`/`until`/`status` | Inline `<details>` |
| `GET /logs` | Read | Limit 80 only | List cards |
| `GET /receipts` | Read | Slice 80 | List cards |
| `GET /audits`, `/audits/:stageId` | List/detail read; POST ask mutates ask-queue file | None | Full-page detail |
| `GET /runtime-sync`, `/system/sync` | Read-only | None | Status tables |
| `GET /approvals` | Read + **mutative POSTs** | Tabs + project/status/authority/action | In-page cards |
| `GET /tasks` | **Mutative** hub | Workflow tabs | Cards |
| `GET /opportunities`, `/:id` | Read + mutative POSTs | Status badges | Full-page + Evidence section |
| `GET /review`, `/status`, `/ops` | Read | None | Lists / kv |

**No** global `q=` search, **no** drawer/modal evidence pattern, **no** wake browse UI.

### Nav host options

| Option | Placement | Pros | Cons |
|--------|-----------|------|------|
| **D1 (recommended)** | System nav new item “Evidence” + `SYSTEM_ADVANCED_LINKS` | Matches Logs/Audits/Runtime cluster; away from mutative Mission flows | Duplicate Memory/Activity until Activity becomes a lens |
| D2 | Extend `/activity` (“Memory”) into Evidence Browser | Reuses existing feed UX | Activity is English summaries; mixing privileged audit + wake receipts may confuse trust labels |
| D3 | Hub under `/system` only (no primary nav) | Minimal IA change | Discoverability weak |
| D4 | Embed in Approvals/Opportunities | Bad — mutative surfaces; authority confusion | Reject |

### Detail UX

Reuse existing **full-page detail** pattern (`/audits/:stageId`, `/opportunities/:id`) rather than inventing drawers:
- List: `GET /evidence` (or `/system/evidence`)
- Detail: `GET /evidence/:sourceType/:id` — **GET-only**; reject POST/PUT/PATCH/DELETE

UI must visually distinguish:
- **DURABLE_EVIDENCE** (append-only / insert-once receipts)
- **LIVE_PROJECTION** (mutable wake/approval/task state)
- **DESCRIPTIVE_UI** (lede text, empty states, help copy — never claim these are receipts)

---

## E. Search / filter design options

### Dimensions (candidates → Slice-1 recommendation)

| Dimension | Slice-1? | Notes |
|-----------|----------|-------|
| Source type/table | **YES** | Required discriminator |
| Date/time range | **YES** | `since`/`until` on indexed timestamp cols |
| Event/action/kind | **YES** | Exact match first (`action`/`kind`/`event_type`) |
| Actor | **YES** for audit/transitions | Exact / prefix; not free-text blob |
| Target / resource ID | **YES** | Exact `target`, `resource_id`, `event_id` |
| Task ID / project ID | **YES** where columns exist | Already on activity |
| Opportunity ID | **YES** via wake `resource_id` when `resource_type` matches | |
| Wake intent ID | **YES** | |
| Event ID | **YES** | Primary cross-wake key |
| Tenant binding | **YES when v3/wake fields present** | Fail closed if tenant context required; do not leak cross-tenant when binding writes enabled |
| State/status | **YES** for projections | Label LIVE_PROJECTION |
| Authority-related flags | **OPTIONAL later** | On `bound_approvals` (`costs_money`, `publishes`, …) — keep Approvals as SoT for decisions |
| Free text across summary/detail | **DEFER** | Optional bounded `LIKE` on `summary`/`action` with hard limit; **not FTS** in Slice-1 |

### Query strategy comparison

| Approach | Fit | Verdict |
|----------|-----|---------|
| Indexed-column equality + range + `LIMIT`/`ORDER BY` | Matches actual filters and indexes | **Slice-1 default** |
| `LIKE '%q%'` on text | Works for tiny local DB; table scans | Allow only with **hard max rows**, required time bound, and source_type selected — or omit until needed |
| SQLite FTS5 | Extra migration, sync triggers, ranking complexity | **Not warranted** for current single-operator local volumes; revisit only if LIKE scans prove painful on real `app.db` |

### Pagination

- Prefer **keyset** (`created_at DESC, id DESC` / source-specific tie-break) over `OFFSET` for append-heavy tables
- Hard caps: page size default **50**, max **100** (align with activity’s ≤200 ceiling but start stricter for federated union)
- Never unbounded `SELECT *` across all sources in one response
- Federated union: query each adapter with same time window + per-source limit, merge-sort in memory **only within the page budget**

---

## F. Security / authority walls

```
BUSINESS_OPERATIONS_GATE = CLOSED
LIVE_AUTHORITY_DECISION_D = NOT_AUTHORIZED
AUTHORITY_EXPANSION = NO
LIVE_SECRET_ROTATION = NO
LIVE_SPEND_EXECUTION = NO
LIVE_PUBLISH_EXECUTION = NO
NIGHT_SHIFT_AUTONOMOUS_MERGE_CAPABILITY = PARKED_HUMAN
HOURLY_UNATTENDED_POLLING = OFF
ROADMAP_ITEM_4 = PARKED
ROADMAP_ITEM_10/11 = NOT STARTED
NO arbitrary shell / PowerShell / generic executable execution
NO auto merge
NO evidence edit/delete/rewrite controls
NO mutation through search/detail routes (GET-only)
NO generated prose presented as trusted evidence
```

### Display walls

1. **`claim_token` / `claim_owner_instance_id`:** always redact in Evidence Browser (treat as secrets) — even though wake internals need them.
2. **Payload / detail_json / result_json:** parse fail-soft; render via `escapeHtml`; run `redactValue` on objects before stringify.
3. **Tenant:** when `useTenantBindingWrites()` is true, reuse `listAuditForTenant`-style scoping; never return other tenants’ rows. When false (default single-operator LEGACY), document SHARED_UNSCOPED honestly — do not invent tenant isolation.
4. **Authn:** same session gate as `/logs` / `/activity` — no anonymous evidence API.
5. **Mutative UI bleed:** Evidence pages must not embed Approve/Deny, task transition, opportunity disposition, or audit-ask forms.
6. **Authority:** browsing evidence grants **zero** new authority classes; does not consume approvals; does not wake agents; does not open BOG.

---

## G. Performance / index findings

### Existing indexes (relevant)

| Index | Table | Columns |
|-------|-------|---------|
| `idx_audit_events_tenant_at` | audit_events | (tenant_id, at) — **only if v3 applied** |
| `idx_audit_events_tenant_action` | audit_events | (tenant_id, action) — v3 |
| `idx_activity_events_at` | activity_events | (created_at) |
| `idx_activity_project` / `_task` | activity_events | project_id / task_id |
| `idx_wake_intents_event_id` UNIQUE | wake_intents | event_id |
| `idx_wake_intents_dedupe` UNIQUE | wake_intents | dedupe_key |
| `idx_wake_intents_state` | wake_intents | (state, created_at, id) |
| `idx_wake_intents_target_active` | wake_intents | (target_key, state, claim_expires_at) |
| `idx_task_transitions_task` | task_transitions | (task_id, created_at) |
| `idx_bound_approvals_status` | bound_approvals | (status, requested_at) |
| `idx_receipts_tenant_at` | receipts | (tenant_id, at) — v3 |
| PK only | wake_evaluation_results | event_id |

### Gaps (document only — **do not migrate in discovery**)

| Potential index | Why it might help | Slice-1 stance |
|-----------------|-------------------|----------------|
| `wake_evaluation_results(completed_at)` / `(tenant_bind_key, completed_at)` | Time-range browse of receipts | Add **only if** real-machine EXPLAIN shows scans after Slice-1 ships |
| `audit_events(at)` without tenant (when v3 not live) | `/logs` currently `ORDER BY id DESC` — id≈time; OK for now | No change |
| `activity_events(kind, created_at)` | Kind + time filter | Optional later |
| FTS tables | Free-text | Reject for Slice-1 |

**Minimal index policy:** implement browser using **existing** indexes; measure on Michael’s real `app.db`; propose a **separate, additive, human-gated** migration PR only if needed. Discovery adds **zero** migrations.

---

## H. Recommended bounded implementation slices

### Slice-1 (first implementation when authorized) — READ-ONLY CC SQLite federation

**In scope:**
- New GET list + GET detail routes under System (“Evidence”)
- Read adapters for: `audit_events`, `activity_events`, `wake_evaluation_results`, `wake_intents` (as LIVE_PROJECTION), `task_transitions`
- Filters: source_type, time range, kind/action/event_type, event_id, wake_intent_id, resource_id, task_id, project_id, tenant_bind_key/tenant_id (when present), state (projections)
- Keyset pagination + hard limits
- `escapeHtml` + `redactValue`; redact claim tokens
- Explicit DURABLE vs LIVE_PROJECTION vs DESCRIPTIVE_UI labels
- Nav link + System advanced link
- Tests: unit for adapters/filters/redaction/tenant scoping; route GET-only; no write SQL in evidence modules

**Out of scope for Slice-1:**
- FTS / new migrations (unless later proven)
- File JSONL / `rick/reviews` indexing
- Approvals mutation, opportunity disposition, chat, spend, publish
- Control Deck
- Auto-refresh polling loops that expand authority
- Generated LLM summaries of evidence

### Slice-2 — Correlation UX

- Detail page “Related evidence” panel using correlation matrix (event_id, wake_intent_id, resource_id, task_id)
- Deep links to existing `/opportunities/:id`, `/audits/:stageId`, `/activity?…` **without** mutating those surfaces

### Slice-3 — File-backed adapters (opt-in)

- Stage AUDIT.json inventory (extend `/audits` into Evidence source_type)
- Bounded local `*-audit.jsonl` tails
- Still GET-only; still redaction; still caps

### Explicit non-slices

- Roadmap #4 standing scopes — PARKED
- Roadmap #10 / #11 — not started
- Any write-back “evidence repair” tooling
- Unifying opportunity product-evidence claims into audit SoT

---

## I. Test strategy (for future implementation — not run as implementation here)

1. **Adapter purity:** evidence modules contain only SELECT; grep-guard against INSERT/UPDATE/DELETE.
2. **Route method wall:** non-GET → 405/reject.
3. **Redaction:** fixtures with `claim_token`, `api_key`, `OPENAI_API_KEY` never appear in HTML.
4. **XSS:** malicious `summary`/`detail`/`result_json` strings rendered escaped (extend existing Activity/Logs patterns).
5. **Malformed JSON:** corrupt `detail_json` / `result_json` → safe fallback string, no throw to 500 that leaks stack.
6. **Pagination bounds:** oversize limit clamped; empty pages stable.
7. **Tenant:** when binding writes enabled, cross-tenant IDs return empty/404 not data; when disabled, document LEGACY behavior in assertions.
8. **Correlation:** known wake fixture → intent + evaluation_result + audit row linked by `event_id`.
9. **Immutability honesty:** UI marks wake_intents LIVE_PROJECTION; changing intent state in DB reflected on reload (proves not a copied immutable store).
10. **Regression:** existing `/activity`, `/logs`, Item #8 wake tests remain PASS; Evidence Browser adds tests alongside, does not weaken wake walls.
11. **No authority expansion:** SAFETY / BOG / Decision D flags unchanged; no new approval consume paths.

Discovery verification performed: **source inventory + schema/route reads only** (no Evidence Browser code shipped).

---

## J. Explicit unknowns / questions

1. **Product host:** Prefer D1 new `/evidence` under System, or evolve `/activity` (D2)?
2. **Mutable wake_intents in Slice-1:** Include as LIVE_PROJECTION for correlation, or receipts-only (`wake_evaluation_results`) until Slice-2?
3. **Tenant reality on Michael’s PC:** Is `RICK_TI_D6B_LIVE_DDL` enabled on the real machine? Affects whether audit tenant indexes/columns exist.
4. **Volume:** Approximate row counts for `audit_events` / `activity_events` / wake tables on the Windows `app.db` after Item #8 soak?
5. **File-backed scope:** Should Slice-3 include `rick/reviews/**` handoffs, or stay Hermes-runtime only?
6. **Opportunity “Evidence” arrays:** Keep strictly separate from Evidence Browser naming to avoid trust confusion?
7. **Multi-operator future:** Is SHARED_UNSCOPED single-operator assumed for the first year of Item #9?
8. **Export:** Is CSV/JSON export in scope later, or browse-only forever for Item #9?

**Blocking unknowns for starting Slice-1 code:** **None hard-block** if defaults are accepted:
- Default host = D1 `/evidence`
- Default include wake_intents as LIVE_PROJECTION
- Default assume LEGACY_UNBOUND unless v3 detected at runtime
- Default defer file federation to Slice-3

Human should still answer Q1–Q2 before implementation to avoid rework.

---

## Why could this design fail in production even if happy-path tests pass?

### Complete failure classes

| # | Failure class | How happy-path misses it | Mitigation for implementation |
|---|---------------|--------------------------|-------------------------------|
| F1 | **Tenant / data leakage** | Tests run LEGACY_UNBOUND single DB; real later enablement of v3 + multi-tenant context leaks via unscoped UNION | Runtime branch on `useTenantBindingWrites()`; tenant-scoped adapters; negative tests with two tenants |
| F2 | **Secret / token display** | Fixtures omit `claim_token` / API keys in JSON blobs | Mandatory redact of claim fields + `redactValue` on all JSON details; adversarial fixtures |
| F3 | **Oversized result sets / DoS** | Small fixture DBs; real soak has huge activity/audit | Hard LIMIT, required time window for broad queries, reject unbounded free-text, statement timeouts if available |
| F4 | **Malformed JSON / detail blowups** | Well-formed fixtures only | try/catch parse; truncate display bytes; never `JSON.parse` unsafely into HTML |
| F5 | **XSS / HTML injection** | Tests check structure not rendered HTML | Always `escapeHtml`; forbid `innerHTML` of raw evidence; snapshot HTML contains escaped entities |
| F6 | **Stale / ambiguous provenance** | Test reads immediately after write | Label source_type + captured_at + LIVE vs DURABLE; never imply wake_intents snapshot is historical truth |
| F7 | **Accidental mutation controls** | Page looks read-only in unit test strings | No forms/POST routes; CSRF irrelevant because no POST; code review grep for method handlers |
| F8 | **Query abuse / expensive scans** | Indexed equality tests only | Disable leading-wildcard LIKE by default; EXPLAIN on real DB; no FTS sync bugs |
| F9 | **False trust — prose as evidence** | LLM/helper text adjacent to receipts | Separate CSS/labels; ban auto-summaries in Slice-1 |
| F10 | **SoT fork / dual-write drift** | Browser copies rows into new table “for search” | **Forbidden** — adapters only; no evidence mirror table in Slice-1 |
| F11 | **Correlation false positives** | Time-nearby events treated as same incident | Join only on explicit IDs; timestamp = soft hint |
| F12 | **Authority confusion** | User thinks viewing evidence = approving / waking | No approve/wake buttons; walls in page footer; no Item #8 drain triggers from browse |
| F13 | **Schema version skew** | CI has v9; older packaged CC missing wake tables | Adapter feature-detect tables/schema version; degrade source_type list honestly |
| F14 | **v3 gated columns absent** | Code assumes `tenant_id` always selected | SELECT lists must match live schema; detect columns |
| F15 | **Electron vs Node path drift** | Tests hit server.js; desktop pack resolves different Hermes roots | Use existing env path helpers; acceptance on real Windows pack |
| F16 | **Concurrent wake mutation while browsing** | Static fixture | Document LIVE_PROJECTION; ETag/reload; never cache intents as immutable |
| F17 | **Export/exfil via “search”** | Browse OK; later export ships secrets | If export added later, same redaction + tenant walls; out of Slice-1 |
| F18 | **Roadmap bleed** | “While we’re here” adds shell, polling, Item #4 scopes | Keep walls in handoff + tests asserting SAFETY flags unchanged |

Happy-path list/detail tests alone **do not** cover F1, F2, F3, F5, F10, F12, F13, F14. Implementation must include adversarial and schema-skew tests before claiming PASS.

---

## Hard walls checklist (unchanged)

- [x] BUSINESS_OPERATIONS_GATE = CLOSED
- [x] LIVE_AUTHORITY_DECISION_D = NOT_AUTHORIZED
- [x] AUTHORITY_EXPANSION = NO
- [x] No live secret rotation / spend / publish
- [x] NIGHT_SHIFT_AUTONOMOUS_MERGE_CAPABILITY = PARKED_HUMAN
- [x] HOURLY_UNATTENDED_POLLING = OFF
- [x] No arbitrary shell / PowerShell / generic executable execution
- [x] No auto merge
- [x] Roadmap #4 PARKED
- [x] Roadmap #10 / #11 not started
- [x] IMPLEMENTATION_STARTED = NO
- [x] MERGED = NO
- [x] No migrations added

---

## Discovery method (evidence of this pass)

- Read prior Item #8 discovery/repair handoffs under `rick/reviews/control-center/`
- Read `control-center/migrations/index.js` (v1–v9 schemas + indexes)
- Read `control-center/lib/{activity,audit,c4-access,nav,gates,wake-intents}.js`
- Read `control-center/server.js` logs/receipts pages; `stage-a-pages.js` activity UI
- Inventory Hermes/file evidence via descriptors + prior architecture maps
- Confirmed phrase “Searchable Evidence Browser” **not yet canonized in-repo**; Item #9 only appears as `ROADMAP_ITEM_9_STARTED=NO` wall

---

## Next action

Human reviews this discovery → answers Q1–Q2 (host route + wake_intents inclusion) → authorizes **Slice-1 implementation only** under a new run with `ROADMAP_ITEM_9_STARTED=YES` and production code changes allowed.

```
HANDOFF FILE: rick/reviews/control-center/RICK_HANDOFF__control-center__searchable-evidence-browser__discovery__2026-09-29T13-20-05Z.md
HUMAN ATTENTION REQUIRED: YES
CURRENT STAGE: control-center / Roadmap #9 Searchable Evidence Browser / DISCOVERY PASS
NEXT ACTION: Human review discovery; authorize Slice-1 read-only Evidence Browser (D1 /evidence) when ready — do not implement until authorized
```
