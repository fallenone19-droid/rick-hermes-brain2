# TI-C4 FINAL HUMAN DECISION PACKET — TENANT-AWARE ACCESS WRAPPERS

**Status:** `PARKED_HUMAN` — awaiting named Michael decision  
**Stage:** `rick-tenant-isolation-verification-stage1` (sequence 605)  
**Classification:** `SENSITIVE_HUMAN_REQUIRED`  
**Packet class:** FINAL DECISION PACKET (authorization / review only)  
**Prepared:** 2026-09-19 (post TI-C3 PASS/DONE; against CURRENT MAIN)  
**CURRENT_MAIN (analysis base):** `62ce32ed9ae602a7a3cfaa7ab59bfe311e4f5900`  
**Prior C3 implementation:** `#249` @ `acc6157` · fingerprint `fp-pr-249`  
**Canonical handoff for this analysis run:**  
`rick/reviews/rick-tenant-isolation-verification-stage1/RICK_HANDOFF__rick-ti-c4-final-decision-packet__postmerge__c4-packet-62ce32e__2026-09-19T19-24-39-000Z.md`

```
TI_C1_STATUS                       = PASS
TI_C2A_STATUS                      = PASS
TI_C2B_STATUS                      = PASS / DONE (fp-pr-244; repair #246)
TI_C3_STATUS                       = PASS / DONE (fp-pr-249)
TI_D6A_STATUS                      = PASS (fp-pr-155)
TI_D6B_STATUS                      = PASS (fp-pr-158)
TI_D6C_STATUS                      = PASS (fp-pr-233)
TI_D6D_STATUS                      = PASS (fp-pr-237)
TI_D6E_STATUS                      = PASS (fp-pr-240)

TI_C4_STATUS                       = NOT_AUTHORIZED
TI_C4_STARTED                      = NO
TI_C4_DECISION_REQUIRED            = YES
TI_C4_PRECONDITIONS                = PASS

TI_C5_STATUS                       = NOT_AUTHORIZED
TI_C5_STARTED                      = NO
TI_E_STATUS                        = NOT_AUTHORIZED
TI_E_STARTED                       = NO
TI_F_STATUS                        = NOT_AUTHORIZED
TI_F_STARTED                       = NO

TENANT_ISOLATION_VERIFIED          = NO
BUSINESS_OPERATIONS_GATE           = CLOSED
GATE_OPEN_DECISION_C               = KEEP_CLOSED
LIVE_AUTHORITY_DECISION_D          = NOT_AUTHORIZED
AUTHORITY_EXPANSION                = NO
BOG_CHANGE                         = NO
CREDENTIAL_CHANGE                  = NO
MULTI_AGENT_SYSTEM_COMPLETION_STARTED = NO
NIGHT_SHIFT_ACTIVE                 = NO
RICK_MODE                          = NORMAL_DEVELOPMENT
STAGE_605_STATUS                   = PARKED_HUMAN
HUMAN_ATTENTION_REQUIRED           = YES
AUTO_MERGE                         = false
DRY_RUN_MUTATION                   = NO
```

---

## 0. Purpose (authorization packet ONLY)

TI-C4 is **tenant-aware access wrappers / data-access enforcement**.

```
C3 = WHO may act for a tenant (DONE)
C4 = WHICH tenant-owned resources that authorized actor may read/write/delete/list/query
```

```
THIS PACKET = REVIEW / AUTHORIZATION ONLY
TI_C4_STATUS = NOT_AUTHORIZED
Packet preparation ≠ authorization
C2A/C2B/C3 PASS did NOT authorize C4
Completing this packet does NOT start TI-C4
Do **not** implement TI-C4 from this packet alone.
Named decision required: APPROVE_TI_C4_IMPLEMENTATION | DEFER_TI_C4 | REJECT_TI_C4 | REQUEST_CHANGES
```

### Prerequisite evidence (read-only)

| Artifact | Path |
|---|---|
| TI-C3 CLOSEOUT / APPROVED | `…/TI_C3_CLOSEOUT.md` / `TI_C3_APPROVED.md` |
| TI-C3 postmerge handoff | `…/RICK_HANDOFF__rick-ti-c3-implementation__postmerge__c3-impl-acc6157__2026-09-19T18-54-07-000Z.md` |
| C2B hermes I/O | `src/lib/rick-tenant-isolation-propagation/c2b-hermes-io.ts` |
| C2B CC binding | `control-center/lib/c2b-binding.js` |
| C3 worker-authz | `src/lib/rick-tenant-isolation-worker-authz/` |
| Letter locks | `src/lib/rick-tenant-isolation-propagation/letter-lock.ts` |
| Forbidden C4 module (correctly absent) | `src/lib/rick-tenant-isolation-resource-wrappers/` |

---

## 1. TI-C4 purpose (exact)

```
C4_SCOPE =
  Tenant-aware data/resource access wrappers:
  - tenant-bound read / write / update / delete / list / query / search
  - deny cross-tenant access by id, path, SQL, or cache
  - explicit safe legacy-unbound access policy (not silent promotion)
  - protect _migration metadata
  - consume C3 authorization (never replace it)
  - tenant-bound receipts/audit on access

NOT_C4 =
  Worker/tool who-may-act (C3 — DONE)
  Durable NEW-write partition/bind (C2B — DONE)
  Control Center tenant views / UI visibility (C5)
  Credential changes (E) / production tenant use (F)
  Unrelated app.db schema DDL (unless separately approved as C4-required)
```

Hard invariants (required under any future APPROVE):

```
AUTHORIZATION_DOES_NOT_IMPLY_RESOURCE_ACCESS = YES
RESOURCE_ID_DOES_NOT_IMPLY_TENANT            = YES
PATH_DOES_NOT_IMPLY_TENANT                   = YES
C4_CAN_BYPASS_C3                             = NO
```

Required production pipeline after future APPROVE:

```
TRUSTED TENANT CONTEXT
→ C3 TENANT AUTHORIZATION
→ C4 RESOURCE ACCESS CHECK
→ AUTHORITY / BOG / APPROVAL / MUTATION SCOPE
→ ACCESS
→ VERIFY
→ TENANT-BOUND RECEIPT
```

---

## 2. Inventory — tenant-sensitive data access paths (CURRENT MAIN)

Read-only audit. Counts:

```
DATA_ACCESS_PATHS_FOUND            = 50
FULLY_WRAPPED (C4 R/W/L)           = 0
PARTIALLY_WRAPPED                  = 16
UNWRAPPED                          = 34
DIRECT_BYPASSES (significant)      = 14
HIGH_RISK_GAPS                     = 10
CROSS_TENANT_DATA_RISK_FOUND       = YES
```

**PARTIAL** = C2B write-bind / C2B hermes path / C3 memory key partition present, but **no C4 access wrapper** on read/list/update/delete.  
**FULLY_WRAPPED** = C4 resource API enforcing tenant match on all ops — **absent**.

### Path table (unified)

| PATH_ID | COMPONENT | RESOURCE | READ_OR_WRITE | TENANT_SENSITIVE | CURRENT_WRAPPER | TENANT_FILTER_ENFORCED | BOUND_TENANT_SOURCE | CAN_ACCESS_OTHER_TENANT | DIRECT_BYPASS_POSSIBLE | FAIL_CLOSED | IMPLEMENTATION_GAP | RISK_LEVEL |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| D01 | rick-workers | hermes workers/store.json | R+W | YES | C2B path | PARTIAL | module opts (often unbound) | YES | YES | PARTIAL | No C4; engines rarely set sealed opts | HIGH |
| D02 | rick-workers | workers/events.jsonl | R+W | YES | C2B path | PARTIAL | module opts | YES | YES | PARTIAL | Same | HIGH |
| D03 | rick-execution | execution/store.json | R+W | YES | C2B path | PARTIAL | module opts | YES | YES | PARTIAL | Same | HIGH |
| D04 | rick-execution | execution/events.jsonl | R+W | YES | C2B path | PARTIAL | module opts | YES | YES | PARTIAL | Same | HIGH |
| D05 | rick-software-factory | software-factory/store.json | R+W | YES | C2B path | PARTIAL | module opts | YES | YES | PARTIAL | Same | HIGH |
| D06 | rick-software-factory | software-factory/events.jsonl | R+W | YES | C2B path | PARTIAL | module opts | YES | YES | PARTIAL | Same | HIGH |
| D07 | AGO ledger | rick-ordered-execution-claims.json | R+W | YES | C2B key ns | PARTIAL | AgoC2bOpts / unbound default | YES | YES | PARTIAL | Shared file; full load; hook often unbound | HIGH |
| D08 | rick-core/memory | rick-core.json | R+W | YES | C3 key partition | PARTIAL | tenantId arg / SO unbound | YES via loadCoreMemory | YES | PARTIAL | Flat shared file; prompt bypass | HIGH |
| D09 | rick-scout | scout-runs/ | R+W+L | YES | none | NO | n/a | YES | YES | NO | Flat direct fs | HIGH |
| D10 | rick-research | research/ + queue JSON | R+W+L | YES | none | NO | n/a | YES | YES | NO | Flat | HIGH |
| D11 | rick-books | books/** | R+W+L | YES | none | NO | n/a | YES | YES | NO | Flat | HIGH |
| D12 | rick-core/tasks | rick-tasks.json | R+W+L | YES | none | NO | n/a | YES | YES | NO | Flat | HIGH |
| D13 | rick-core/approvals | rick-approvals.json | R+W+L | YES | none | NO | n/a | YES | YES | NO | Flat | HIGH |
| D14 | rick-autonomy | rick-autonomy.json | R+W | YES | none | NO | n/a | YES | YES | NO | Shared policy/level | HIGH |
| D15 | rick-execution sandbox | sandbox-work/execution/** | R+W | YES | path-root only | NO | n/a | YES | YES | NO | Shared sandbox tree | HIGH |
| D16 | c2b-hermes-io | tenants/ + historical flat fallback | R+W | YES | C2B resolver | PARTIAL | caller opts | YES (flat fallback) | YES | PARTIAL | Historical flat read ACL missing | HIGH |
| D17 | opportunity/feedback/analytics/trend | various JSON trees | R+W+L | YES | none | NO | n/a | YES | YES | NO | Flat shared | MED |
| D18 | rick-cyber security JSON | security/network/firewall stores | R+W | YES | none | NO | n/a | YES | YES | NO | Tenant-adjacent shared | HIGH |
| D19 | night-shift / recovery / supervisor | .hermes/development/** | R+W | MED–YES | none | NO | n/a | YES | YES | NO | Ops durable | MED |
| D20 | projects/progress/command/coding | flat core JSON | R+W | YES | none | NO | n/a | YES | YES | NO | Flat | MED |
| C01 | CC auth.issueSession | sessions | W | YES | C2B write bind | NO | UI→often unbound | YES later | YES | PARTIAL | Login unbound | HIGH |
| C02 | CC auth.getSession | sessions | R+U | YES | none | NO | cookie sid | YES | YES | NO | No tenant match | HIGH |
| C03 | CC listSessions | sessions | R | YES | none | NO | none | YES | YES | NO | Global list | HIGH |
| C04 | CC revokeSession(s) | sessions | U | YES | none | NO | none | YES | YES | NO | Cross-tenant revoke | HIGH |
| C05 | CC createTask | tasks | W | YES | C2B write bind | NO | UI→unbound | YES | YES | PARTIAL | | HIGH |
| C06 | CC get/listTasks | tasks | R | YES | none | NO | none | YES | YES | NO | No WHERE tenant_id | HIGH |
| C07 | CC updateTaskStatus | tasks | U | YES | none | NO | none | YES by id | YES | NO | | HIGH |
| C08 | CC task_commands create | task_commands | W | YES | C2B write bind | NO | UI→unbound | YES | YES | PARTIAL | | HIGH |
| C09 | CC list/get/advance commands | task_commands | R+U | YES | none | NO | none | YES | YES | NO | Full dump API | HIGH |
| C10 | CC approval consume | approval_consumptions | W+R | YES | C2B write bind | NO | UI→legacy-unbound:: | YES | YES | PARTIAL | CRITICAL approve path | CRITICAL |
| C11 | CC writeAudit / listAudit | audit_events | W+R | YES | C2B write / none read | NO on list | UI→unbound | YES | YES | PARTIAL | | HIGH |
| C12 | CC receipts create/list/get/mark | receipts | W+R+U | YES | C2B write / none read | NO | UI→unbound | YES | YES | PARTIAL | | HIGH |
| C13 | CC getDb export | all tables | R+W | YES | **none** | NO | N/A | YES | **YES** | NO | Raw SQL escape hatch | CRITICAL |
| C14 | CC projects | projects | W+R | YES | C2B write / none list | NO | UI→unbound | YES | YES | PARTIAL | | MED |
| L01 | AGO checkDurableRetryGuard | claims ledger | R(+W) | YES | C2B key ns | PARTIAL | often omit context | YES | YES | PARTIAL | | HIGH |
| L02 | AGO upsertDurableExecution | claims ledger | W | YES | C2B key ns | PARTIAL | opts | YES if wrong opts | YES | PARTIAL | | HIGH |
| L03 | AGO load/save entire ledger | claims file | R+W | YES | none | NO | N/A | YES | YES | NO | Full-file load | HIGH |
| M01 | remember/recall | core memory | W+R | YES | C3 key partition | PARTIAL | tenantId arg | NO for other BOUND keys via recall | YES (wrong id / loadCoreMemory) | PARTIAL | Not C4 API | MED |
| M02 | loadCoreMemory / system prompt | core memory | R | YES | none | NO | N/A | YES | YES | NO | Prompt injects all tenants | HIGH |
| Q01 | permanent-agent-team enqueue/run | in-memory queue | R+W | YES | C2A optional | PARTIAL | optional context | YES if omit | YES | PARTIAL | | HIGH |
| Q02 | agent-collaboration jobs | in-memory | R+W | YES | C2A optional | PARTIAL | optional | YES if omit | YES | PARTIAL | | HIGH |
| Q03 | research queue JSON | rick-research-queue.json | R+W | YES | none | NO | n/a | YES | YES | NO | | HIGH |
| R01 | C3 issueTenantBoundReceipt | ephemeral | W | YES | C3 receipt | YES if used | context | NO if checked | YES if skipped | YES when used | Not durable store | LOW |
| V01 | recovery-validation history | recovery files | R+W | YES | none | NO | n/a | YES | YES | NO | | MED |
| S01 | listWorkers/listTasks/listEvents | hermes stores | R | YES | C2B path via opts | NO row filter | activeOpts | YES | YES | NO | List = entire partition/flat | HIGH |
| S02 | CC list* helpers | app.db | R | YES | none | NO | none | YES | YES | NO | | HIGH |
| X01 | _migration/ metadata | hermes _migration | R+W | YES (ops) | D6 ops only | N/A | migration authority | MUST NOT treat as customer data | YES if misread as tenant data | PARTIAL | C4 must protect | HIGH |
| X02 | legacy-unbound/ tree | hermes legacy-unbound | R+W | YES | C2B path class | NO ACL beyond path | unbound | MUST NOT silent promote / leak to BOUND | YES | PARTIAL | Explicit special access required | HIGH |

---

## 3. Hard C4 access invariant

```
An authorized worker/tool may access tenant-sensitive data ONLY when:
  1. trusted tenant context exists
  2. C3 tenant authorization passed
  3. resource tenant matches authorized tenant
  4. access wrapper validates scope
  5. requested operation is permitted
  6. direct bypass paths are denied
  7. receipts/audit preserve tenant binding

AUTHORIZATION_DOES_NOT_IMPLY_RESOURCE_ACCESS = YES
RESOURCE_ID_DOES_NOT_IMPLY_TENANT            = YES
PATH_DOES_NOT_IMPLY_TENANT                   = YES
```

Today: C3 can authorize an actor while CC `getTask(id)` / hermes `listWorkers()` / `loadCoreMemory()` still return cross-tenant data — proving C4 is the missing layer.

---

## 4. Access wrapper model (design only)

```
WRAPPER_API_MODEL =
  module: src/lib/rick-tenant-isolation-resource-wrappers/ (FORBIDDEN until APPROVE)
  require: TrustedTenantSecurityContext + prior C3 requireTenantAuthorization receipt/grant
  ops: read | write | update | delete | list | query | search
  each op: assertC3 → assertResourceTenantMatch → execute → tenantBoundAccessReceipt

READ_POLICY =
  FAIL_CLOSED unless resource.tenantId == context.tenantId (BOUND)
  deny missing/stale/forged context
  deny guessed id belonging to other tenant
  deny load-full-store helpers in production agent paths

WRITE_POLICY =
  FAIL_CLOSED; stamp/verify tenant bind (consume C2B bind; do not weaken)
  deny write into other tenant partition/row
  deny silent default-to-rick

DELETE_POLICY =
  FAIL_CLOSED; same tenant match; no global wipe without special maintenance authority

LIST_QUERY_POLICY =
  ALWAYS filter by authorized tenant
  deny enumerate tenants/
  deny SELECT * without tenant predicate
  mixed-tenant batch → DENY or split under explicit policy (default DENY)

LEGACY_UNBOUND_POLICY =
  legacy-unbound is NOT a tenant
  BOUND actor does NOT silently receive unbound data
  access requires EXPLICIT_LEGACY_UNBOUND_SPECIAL_ACCESS grant (maintenance/reconcile)
  LEGACY_UNBOUND_TENANT_PROMOTION = FORBIDDEN
```

---

## 5. Direct bypass audit

```
DIRECT_BYPASS_PATHS_FOUND          = 14
HIGH_RISK_BYPASSES                 = 10
MEDIUM_RISK_BYPASSES               = 3
LOW_RISK_BYPASSES                  = 1
```

| BYPASS_ID | FILE | FUNCTION | RESOURCE | WHY_DANGEROUS | PROPOSED_C4_FIX |
|---|---|---|---|---|---|
| B01 | `rick-core/tools.ts` | `buildRickSystemPrompt` → `loadCoreMemory` | rick-core.json | Injects all tenants’ memory into prompt | Ban raw load; tenant-filtered recall only |
| B02 | `rick-core/memory.ts` | `loadCoreMemory` (exported) | same | Unfiltered store API | Private load; public C4 API only |
| B03 | `control-center/lib/db.js` | `getDb` (+ server re-export) | all CC tables | Arbitrary SQL, no tenant gate | Seal DB behind C4 repos; deny raw export in prod |
| B04 | `control-center/lib/tasks.js` | `listTasks` / `getTask` | tasks | Id/list without tenant WHERE | C4 repo with mandatory tenant predicate |
| B05 | `control-center/lib/audit.js` | `listAudit` / `listReceipts` | audit/receipts | Global dumps | Tenant-filtered list wrappers |
| B06 | `control-center/lib/approvals.js` | `approveBound` path | approval_consumptions | UI unbound consume; cross-tenant token risk | Require sealed context + C3 + C4 on consume |
| B07 | `c2b-hermes-io.ts` | `readC2bHermesText` flat fallback | historical flat hermes | Silent shared historical read | C4: historical only with explicit legacy grant + audit |
| B08 | workers/execution/factory engines | create/run without set*DurableTenantOpts | hermes stores | Auth’d actor still unbound I/O | Per-call C4 wrappers with sealed context |
| B09 | AGO `durable-execution-ledger.ts` | `load` / hook without context | claims JSON | Full ledger load; unbound default | Partition/filter; require context |
| B10 | execution `safeReadFile` / sandbox roots | sandbox-work | shared writable tree | Cross-tenant path resolve | Per-tenant sandbox root under C4 |
| B11 | scout/research/books persistence | direct fs | flat trees | No partition | Route through C4 hermes wrappers |
| B12 | permanent-agent-team / collaboration | enqueue optional context | queues | Omit context → unscoped | Mandatory context + C4 queue API |
| B13 | `listWorkers` / `listFactoryEvents` etc. | persistence list helpers | hermes | Entire store for active opts | C4 list with bind + record filter |
| B14 | TI-D / smoke scripts using getDb | ops | live DB if misused | Ops bypass | Keep ops-gated; never CC request path |

---

## 6. Hermes access (future C4 rules)

```
HERMES_READ_ISOLATION =
  tenant A may read only tenants/<A>/… (or explicit special legacy grant)
  deny tenants/<B>/; deny silent flat shared; deny path traversal

HERMES_WRITE_ISOLATION =
  NEW writes remain tenants/<A>/ or explicit legacy-unbound/ (C2B preserved)
  C4 verifies actor tenant matches write target

HERMES_LIST_ISOLATION =
  list/readdir scoped to authorized tenant root only
  deny enumerate sibling tenants

LEGACY_UNBOUND_ACCESS_POLICY =
  NOT a tenant; BOUND actors do not auto-read
  EXPLICIT_LEGACY_UNBOUND_SPECIAL_ACCESS required
  no silent promotion to BOUND

MIGRATION_METADATA_POLICY =
  _migration/ is ops metadata — not customer tenant data
  deny treating migration receipts as tenant-owned resources
  D6C/D6D/D6E history immutable under C4
```

---

## 7. Control Center / app.db

Schema v3 columns exist (`tenant_id`, `tenant_binding_status`) on sessions, tasks, task_commands, approval_consumptions, audit_events, receipts (+ projects). **C2B stamps NEW INSERTs; no production read/list/update filters by tenant.**

| TABLE | TENANT_FIELD | QUERY_FILTERED_BY_TENANT | WRITE_VALIDATES_TENANT | UPDATE_VALIDATES_TENANT | DELETE_VALIDATES_TENANT | LIST_FILTERED_BY_TENANT | DIRECT_SQL_BYPASS | GAP |
|---|---|---|---|---|---|---|---|---|
| sessions | tenant_id + binding | NO | YES (C2B INSERT) | NO | soft-revoke NO | NO | YES (getDb) | C4 read/list/revoke |
| tasks | same | NO | YES | NO | none | NO | YES | C4 get/list/update |
| task_commands | same | NO | YES | NO | none | NO | YES | C4 get/list/advance |
| approval_consumptions | same | NO | YES | none | none | N/A token | YES | C4 consume + UI context |
| audit_events | same | NO | YES | none | none | NO | YES | C4 list |
| receipts | same | NO | YES | NO | none | NO | YES | C4 get/list/mark |

**No unrelated DDL proposed in this packet.** If C4 later needs indexes/constraints for fail-closed queries, that must be identified for separate human approval.

---

## 8. Legacy-unbound access

```
LEGACY_UNBOUND_DEFAULT_ACCESS          = DENY for BOUND C3 actors
LEGACY_UNBOUND_SPECIAL_ACCESS_REQUIRED = YES (maintenance / reconcile / explicit grant)
LEGACY_UNBOUND_TENANT_PROMOTION        = FORBIDDEN
```

Rules: not a tenant; no silent merge into tenant A views; C3 authority ≠ unbound data access; D6 historical unbound preserved.

---

## 9. C3 compatibility

```
C3_AUTH_PRESERVED     = YES (required design)
C4_CAN_BYPASS_C3      = NO (required)
ACCESS_PIPELINE_STATUS = DESIGNED_NOT_IMPLEMENTED
```

C4 wrappers must call / require proof of `requireTenantAuthorization` (or equivalent grant) before resource ops. Context alone / C2B bind alone / resource id alone must not grant access.

---

## 10. Cross-tenant attack cases (fail-closed design)

```
CROSS_TENANT_READ_POLICY     = FAIL_CLOSED (deny)
CROSS_TENANT_WRITE_POLICY    = FAIL_CLOSED (deny)
CROSS_TENANT_DELETE_POLICY   = FAIL_CLOSED (deny)
CROSS_TENANT_LIST_POLICY     = FAIL_CLOSED (tenant-scoped only; no sibling enumerate)
MIXED_TENANT_BATCH_POLICY    = FAIL_CLOSED (DENY entire batch; no partial silent)
```

Covered cases: guessed id, list-all-tenants, update/delete other tenant, raw id collision, forged/stale/missing/conflicting context, path traversal, raw SQL without predicate, raw fs outside wrapper, cache reuse, unbound presented as owned, cross-tenant join, mixed batch.

---

## 11. Read-only current main audit summary

```
DATA_ACCESS_PATHS_FOUND            = 50
FULLY_WRAPPED                      = 0
PARTIALLY_WRAPPED                  = 16
UNWRAPPED                          = 34
DIRECT_BYPASSES                    = 14
HIGH_RISK_GAPS                     = 10
CROSS_TENANT_DATA_RISK_FOUND       = YES
```

`src/lib/rick-tenant-isolation-resource-wrappers/` = **ABSENT** (correct under lock).

---

## 12. Test plan (design only — not implemented)

```
C4_TEST_PLAN_STATUS                = DESIGNED_NOT_IMPLEMENTED
CURRENT_TEST_COVERAGE              = 0 (C4 wrappers absent)
MISSING_TESTS                      = 30
```

Required deterministic tests (1–30 as specified in authorization request): own/cross read/write/update/delete/list; guessed id; raw id isolation; forged/stale/missing/conflicting; SQL/fs/path traversal bypass; legacy-unbound exposure & special access; migration metadata; C3-before-C4; C3/C4 mismatch; mixed batch; cache; join; receipts/audit; retry/repair resource tenant; D6 untouched; no authority expansion.

---

## 13. C4 / C5 boundary

```
C4_SCOPE = tenant-aware data/resource access wrappers (server/lib)
C5_SCOPE = Control Center tenant views / UI visibility
BOUNDARY_CLEAR = YES
```

Do not implement C5 in a C4 authorization. UI may remain unbound until C5; C4 must still make APIs fail-closed under MT.

---

## 14. Authority walls (unchanged)

```
TI_C5_STARTED                      = NO
TI_E_STARTED                       = NO
TI_F_STARTED                       = NO
BOG_CHANGE                         = NO
AUTHORITY_EXPANSION                = NO
CREDENTIAL_CHANGE                  = NO
TENANT_ISOLATION_VERIFIED_SET_YES  = NO
MULTI_AGENT_SYSTEM_COMPLETION_START = NO
```

Letter lock today: `TI_C4_RESOURCE_ACCESS_WRAPPERS = NOT_AUTHORIZED`.

---

## 15. Human decision

```
TI_C4_DECISION_REQUIRED = YES

OPTIONS:
  APPROVE_TI_C4_IMPLEMENTATION
  DEFER_TI_C4
  REJECT_TI_C4
  REQUEST_CHANGES
```

Packet preparation is **NOT** implementation authorization.

Recommended decision framing for Michael:
- Preconditions PASS (C2A/C2B/C3/D6* DONE; BOG CLOSED; TI verified NO).
- Cross-tenant data risk is real: C2B columns/paths exist; **reads/lists/updates unscoped**; `getDb` + `loadCoreMemory` are critical bypasses.
- Approving C4 authorizes wrappers + 30 tests + OpenAI hash bind + merge + postmerge + one handoff — **not** C5/E/F/BOG/TI-verified.

---

## 16. Canonical handoff

Exactly one for this analysis run:

`rick/reviews/rick-tenant-isolation-verification-stage1/RICK_HANDOFF__rick-ti-c4-final-decision-packet__postmerge__c4-packet-62ce32e__2026-09-19T19-24-39-000Z.md`

```
HANDOFF_COUNT_FOR_CURRENT_RUN      = 1
HANDOFF_VISIBLE_IN_FILES_CHANGED   = YES
```

---

## FINAL PACKET RETURN (analysis)

```
CURRENT_MAIN                       = 62ce32ed9ae602a7a3cfaa7ab59bfe311e4f5900
TI_C4_PRECONDITIONS                = PASS

DATA_ACCESS_PATHS_FOUND            = 50
FULLY_WRAPPED                      = 0
PARTIALLY_WRAPPED                  = 16
UNWRAPPED                          = 34
DIRECT_BYPASSES                    = 14
HIGH_RISK_GAPS                     = 10

HERMES_READ_ISOLATION              = NOT_ENFORCED (C4 absent; C2B path partial)
HERMES_WRITE_ISOLATION             = PARTIAL (C2B NEW writes; no C4 verify)
HERMES_LIST_ISOLATION              = NOT_ENFORCED

C3_AUTH_PRESERVED                  = YES (design / current C3 intact)
C4_CAN_BYPASS_C3                   = NO (required; not implemented)

C4_TEST_PLAN_STATUS                = DESIGNED_NOT_IMPLEMENTED
MISSING_TESTS                      = 30

CROSS_TENANT_DATA_RISK_FOUND       = YES

TI_C4_STATUS                       = NOT_AUTHORIZED
TI_C4_DECISION_REQUIRED            = YES
TI_C5_STATUS                       = NOT_AUTHORIZED
TI_E_STATUS                        = NOT_AUTHORIZED
TI_F_STATUS                        = NOT_AUTHORIZED
STAGE_605_STATUS                   = PARKED_HUMAN
TENANT_ISOLATION_VERIFIED          = NO
```

STOP. DO NOT IMPLEMENT TI-C4.
