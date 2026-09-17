# TI-C2 HUMAN DECISION PACKET — C2A EPHEMERAL / C2B DURABLE SPLIT

**Status:** WAITING_HUMAN — revised inventory + decision packet only — **do not implement**  
**Stage:** `rick-tenant-isolation-verification-stage1` (sequence 605)  
**Classification:** SENSITIVE_HUMAN_REQUIRED  
**Prepared:** 2026-09-17 (Michael REVISE BEFORE APPROVAL — split SAFE EPHEMERAL from DURABLE TENANT BINDING)  
**Prerequisite:** TI-A APPROVED · TI-B PASS · TI-C1 APPROVED + post-merge PASS (PR #103) · `TENANT_ISOLATION_VERIFIED=NO`  
**Prior packet:** monolithic TI-C2 inventory (PR #104) — superseded by this C2A/C2B revision  

```
TI_C1_CONTEXT_FRAMEWORK            = APPROVED
TI_C1_IMPLEMENTATION_RESULT        = PASS
TI_C2A_EPHEMERAL_PROPAGATION       = WAITING_HUMAN
TI_C2B_DURABLE_PROPAGATION         = NOT_AUTHORIZED
TI_C3_WORKER_TOOL_AUTHORIZATION    = NOT_AUTHORIZED
TI_C4_RESOURCE_ACCESS_WRAPPERS     = NOT_AUTHORIZED
TI_C5_CONTROL_CENTER_TENANT_VIEWS  = NOT_AUTHORIZED
TI_D_DATA_MIGRATION                = NOT_AUTHORIZED
TI_E_CREDENTIAL_CHANGES            = NOT_AUTHORIZED
TI_F_PRODUCTION_TENANT_USE         = NOT_AUTHORIZED
TENANT_ISOLATION_VERIFIED          = NO
BUSINESS_OPERATIONS_GATE           = CLOSED
GATE_OPEN_DECISION_C               = KEEP_CLOSED
LIVE_AUTHORITY_DECISION_D          = NOT_AUTHORIZED
AUTHORITY_EXPANSION                = NO
REAL_TENANT_MUTATIONS_EXECUTED     = NO
IMPLEMENTATION_STARTED             = NO
HUMAN_ATTENTION_REQUIRED           = YES
```

**Authority note:** Approving **C2A only** later would authorize ephemeral / request-scoped propagation design/implementation. This file does **not** authorize C2A implementation, C2B, C3–C5, TI-D/E/F, BOG open, or Decision D. Silent all-of-C / all-of-C2 forbidden.

---

## 0. Michael decision that forced this revision

```
DECISION = REVISE BEFORE APPROVAL
DO_NOT_IMPLEMENT_C2   = YES
DO_NOT_IMPLEMENT_C3C5 = YES
DO_NOT_IMPLEMENT_TIDF = YES
REQUIRED_SPLIT        = SAFE EPHEMERAL PROPAGATION (C2A) vs DURABLE TENANT BINDING (C2B)
```

Directionally strong prior inventory retained; hard wall added so C2 cannot produce mixed-trust durable stores or silent legacy `"rick"` assignment.

---

## 1. What C1 provides (and C2A/C2B must consume)

C1 module: `src/lib/rick-tenant-isolation-enforcement/`

| Lock | Value |
|---|---|
| Default mode | `SINGLE_OPERATOR` |
| Legacy namespace | `DEFAULT_TENANT_NAMESPACE = "rick"` — trusted SO constructor only; never MT fallback; never silent historical rewrite |
| Process global | **No** `currentTenant` / AsyncLocalStorage / process-global tenant |
| Trust model | Sealed brand + WeakSet registry; JSON deserialize → `DESERIALIZED_UNTRUSTED` |
| Context replace | New sealed context with `parentContextId` (immutable fields) |

- **C2A** wires **ephemeral / request-scoped** propagation of sealed context across in-memory request → task-command → collaboration → permanent-agent queue → multi-AI correlation → worker handoff **boundary**.  
- **C2B** covers **durable persistence adapters** that would write tenant/context identity into shared stores.  
- Neither owns tool/AGO authorization (C3), CRUD/FS wrappers (C4), or CC tenant views (C5).

---

## 2. Split definition

### TI-C2A — EPHEMERAL / REQUEST-SCOPED PROPAGATION

C2A **may** cover (design only until APPROVE naming C2A only):

- Authenticated request ingress binder
- Sealed request-scoped tenant context carrier
- In-memory task-command propagation (TS orchestration path)
- Collaboration parent/child propagation + `parentContextId` lineage
- Permanent-agent **in-memory** queue enqueue/dequeue propagation
- Multi-AI route correlation (no authz grant)
- Worker handoff **propagation boundary** (in-memory context carry only)
- Retry/replay/resume **metadata** only where **no durable shared-state mutation** is required
- Explicit argument passing (never process-global)
- Serialization as **UNTRUSTED** data requiring trusted-constructor revalidation
- Fail-closed mismatch behavior

C2A **must NOT**:

- Require schema migration
- Rewrite shared historical durable state
- Persist tenant/context into `app.db` / `.hermes` worker store / durable ledgers
- Silently assign `tenantId = "rick"` to historical unbound records
- Produce mixed-trust durable stores (new bound + old silently trusted)

### TI-C2B — DURABLE PROPAGATION / PERSISTENCE ADAPTERS

C2B covers any path that **persists** tenant/context identity into durable stores, including:

- `control-center` `app.db`
- `sessions` / `tasks` / `task_commands` / `audit_events` tables
- `.hermes/memory/workers/store.json`
- Worker event logs
- Durable retry/replay ledgers
- Durable idempotency state
- Recovery durable state
- Any shared historical record set

For each durable surface: classify **`C2B_SAFE_WITHOUT_TI_D = YES|NO`**.  
If **NO** → **`BLOCKED_BY_TI_D`**.  
If historical/shared records cannot be honestly tenant-bound without schema/backfill/repartition → **DO NOT MODIFY THAT DURABLE SURFACE UNDER C2** (neither C2A nor C2B until TI-D).

**Current gate:** `TI_C2B_DURABLE_PROPAGATION = NOT_AUTHORIZED`.

---

## 3. Design invariants (apply to C2A; C2B inherits + durable rules)

1. Bind trusted context at **authenticated ingress** only (`createSingleOperatorContext` today; MT only if mode + known tenant + human MT authority exist).
2. Propagate via **explicit arguments / sealed request-scoped carriers** — never process-global `currentTenant`.
3. Ephemeral queue / job / resume / retry / replay metadata must carry or re-bind `contextId` + `tenantId` and fail closed on mismatch — **without rewriting durable shared keys**.
4. JSON / DB / `.hermes` / cookie payload fields holding context are **untrusted on load** until trusted-constructor revalidation.
5. Missing tenant in MT → deny; never silent `"rick"` substitute.
6. Discovery that honest durable binding requires column backfill / historical rewrite / `.hermes` repartition → **`BLOCKED_BY_TI_D`** (do not smuggle migration into C2A or unauthorized C2B).
7. Worker **authorization** (tool scope, spawn policy) remains **C3** — C2A only propagates context to the handoff boundary.
8. **Legacy unbound durable record ≠ proven tenant-bound record** (see §4).

---

## 4. Legacy / unbound durable record semantics

**Required rule:** Do **NOT** silently assign `tenantId = "rick"` to historical durable records merely because current Rick is `SINGLE_OPERATOR`.

| Status | Meaning | Use when |
|---|---|---|
| `LEGACY_UNBOUND` | Durable record predates tenant binding; has no proven tenant field | Default classification for unscoped historical rows/items |
| `TENANT_BINDING_UNKNOWN` | Record exists but binding cannot be proven from stored data | Ambiguous / partial / corrupted durable identity |
| `BLOCKED_BY_TI_D` | Honest tenant-binding of this surface/record set requires schema/backfill/repartition | Any attempt to treat unbound history as tenant-trusted for MT or mixed-trust stores |
| `RECONCILE_REQUIRED` | Cross-tenant or retry/idempotency ambiguity; cannot adopt sibling context | Durable or ephemeral key collision / mismatch |

**Canonical rule for this packet:**

- Unscoped historical durable rows/items → classify as **`LEGACY_UNBOUND`** (primary).
- If binding cannot even be classified as unbound vs partial → **`TENANT_BINDING_UNKNOWN`**.
- Any design that would **trust** those rows as the current SO tenant without TI-D backfill → **`BLOCKED_BY_TI_D`**.
- Cross-tenant / dual-candidate ambiguity on keys → **`RECONCILE_REQUIRED`** (never silent adoption).

**No historical record may become tenant-trusted merely because it predates C2.**

---

## 5. No mixed-trust durable store

C2 must **not** produce a durable store where:

- new rows/items are tenant-bound, **and**
- old rows/items remain silently treated as the same trusted tenant,

unless that behavior is **explicitly proven safe for SINGLE_OPERATOR** **and** cannot later be mistaken for multi-tenant isolation.

**Handling required by this packet:**

| Approach | Allowed under |
|---|---|
| Leave durable store untouched; propagate only in memory (C2A) | C2A |
| Read durable rows as `LEGACY_UNBOUND` / `TENANT_BINDING_UNKNOWN`; never elevate to sealed context | C2A read-only checks only |
| Persist new tenant-bound durable fields alongside unbound history as equally trusted | **FORBIDDEN** without TI-D proof |
| Schema + backfill / repartition so all rows are honestly bound or partitioned | TI-D (then possibly C2B) → until then **`BLOCKED_BY_TI_D`** |

If honest handling requires backfill or partition → **`BLOCKED_BY_TI_D`**. Do not modify that durable surface under C2.

---

## 6. Fail-closed mismatch codes (from C1 — apply at C2A/C2B bind points)

| Code | Typical trigger |
|---|---|
| `TENANT_CONTEXT_MISSING` | Authed path proceeds without sealed context |
| `TENANT_CONTEXT_UNKNOWN` | Bound tenant not in known set (MT) |
| `TENANT_CONTEXT_AMBIGUOUS` | Multiple candidate tenants on one request/job |
| `TENANT_CONTEXT_MISMATCH` | Parent/child/resume/replay tenant differs |
| `TENANCY_MODE_INVALID` | Unknown / caller-forced mode |
| `PRINCIPAL_TENANT_MISMATCH` | Session principal vs context tenant |
| `AUTHORITY_TENANT_MISMATCH` | Authority bind vs context tenant |
| `RESOURCE_TENANT_MISMATCH` | Task/job/session row bind vs context |
| `CONTEXT_PROVENANCE_INVALID` | Forged / wrong provenance on resume |
| `CONTEXT_STALE` | Expired issuedAt on long-lived ephemeral item |
| `RECONCILE_REQUIRED` | Idempotency / crash-retry / cross-tenant ambiguity |
| `LEGACY_UNBOUND` | Durable record has no proven tenant binding |
| `TENANT_BINDING_UNKNOWN` | Durable binding cannot be proven |
| `UNTRUSTED_CONTEXT` / `CAST_REJECTED` / `DESERIALIZED_UNTRUSTED` | Payload / JSON / cookie rehydration |
| `PARTIAL_CONTEXT_REJECTED` | Incomplete bind fields on enqueue |
| `FORGED_CONTEXT_ID` / `FORGED_PROVENANCE` | Client-supplied contextId/provenance |
| `BLOCKED_BY_TI_D` | Durable schema/backfill/repartition required |
| `BLOCKED_BY_TI_E` | Credential/secret plane (out of C2 — escalate) |

Never shared-access fallback. Never silent `"rick"` substitute on mismatch or legacy load.

---

## 7. Session boundary

| Layer | Lane | Rule |
|---|---|---|
| Authenticated SO request/session → sealed C1 context **in memory** | **C2A** | Allowed (design): bind after auth via trusted constructor |
| Durable `sessions` table `tenant_id` / historical row binding | **C2B** | Likely **`C2B_SAFE_WITHOUT_TI_D=NO`** → **`BLOCKED_BY_TI_D`** |
| Signed cookie / session claims | — | Remain **UNTRUSTED** until validated; **cookie claims do not become sealed context merely because they are signed** |

---

## 8. Task / task-command boundary

| Layer | Lane | Rule |
|---|---|---|
| In-memory execution propagation (TS task-command → collab → enqueue → route) | **C2A** | May propagate sealed context |
| Durable `tasks` / `task_commands` rows remain unscoped | — | Do **not** claim durable tenant binding |
| create/advance/list correctness requiring tenant identity **stored with the row** | **C2B** | If DB schema/backfill required → **`BLOCKED_BY_TI_D`** |

---

## 9. Worker store / idempotency boundary

| Layer | Lane | Rule |
|---|---|---|
| Carry context to worker handoff **in memory** | **C2A** | Allowed (design) |
| `.hermes/memory/workers/store.json` SHARED_UNSCOPED | **C2B** | Must **not** become partially tenant-aware while old items remain unbound |
| Durable task entries / `processedKeys` tenant partitioning | **C2B** | Likely **`BLOCKED_BY_TI_D`** |
| In-memory / new ephemeral idempotency keys tenant-scoped | **C2A** | Allowed (design) |
| Durable existing keys/ledgers rewrite or reinterpret | **C2B** | Do **not** rewrite under C2A; cross-tenant ambiguity → **`RECONCILE_REQUIRED`** |

---

## 10. Propagation surface inventory (C2A vs C2B)

Inspected with TI-C1 present. **CURRENT** = live code today. Design-only — **not authorized to implement**.

| COMPONENT | PATH | CURRENT | LANE | C2_DESIGN | C2B_SAFE_WITHOUT_TI_D | NOTES |
|---|---|---|---|---|---|---|
| CC HTTP ingress gate | `control-center/server.js` | Auth only; no tenant context | **C2A** | After auth: sealed SO context; attach request/session/principal ids; deny if missing | N/A (ephemeral) | Entry binder; `/api/health` stays unbound |
| CSRF + escalation gate | `control-center/server.js` (`csrfOrFail`) | Rejects client principal/role forge | **C2A** | Also reject client `tenantId`/`contextId`/`tenancyMode` forge | N/A | Caller cannot enable MT or supply sealed context |
| Session auth — in-memory bind | `control-center/lib/auth.js` | Cookie session; DB `sessions` unscoped | **C2A** | Bind sealed SO context in memory on authenticated request | N/A | Does **not** write `tenant_id` |
| Session durable rows | `sessions` table via auth/db | No `tenant_id` | **C2B** | Historical rows = `LEGACY_UNBOUND` | **NO** → `BLOCKED_BY_TI_D` | Do not modify under C2 |
| Session token codec | `control-center/lib/security.js` | JSON+HMAC; no tenant fields | **C2A** | Signed claims still require constructor revalidation (`DESERIALIZED_UNTRUSTED`) | N/A | Cookie ≠ sealed context |
| Task CRUD durable | `control-center/lib/tasks.js` + `tasks` table | Unscoped SQLite | **C2B** | No durable tenant claim under C2A | **NO** → `BLOCKED_BY_TI_D` | Schema/backfill for honest bind |
| Task-command store (JS) durable | `control-center/lib/task-command.js` | Unscoped `task_commands` | **C2B** | create/advance that requires row-stored tenant = C2B | **NO** → `BLOCKED_BY_TI_D` | Repair_cycle durable resume = C2B |
| Task-command engine (TS) in-memory | `src/lib/rick-control-center-task-command/task-command.ts` | In-memory fan-out | **C2A** | Propagate sealed context into parent/child/enqueue/route; `parentContextId` | N/A | Primary C2A orchestration hub |
| Permanent agent enqueue (memory) | `src/lib/rick-permanent-agent-team/team.ts` | In-memory queue | **C2A** | Enqueue requires context; dequeue re-asserts match | N/A | No durable rewrite |
| Collaboration parent/child | `src/lib/rick-agent-collaboration/collaboration.ts` | In-memory jobs/packets | **C2A** | Parent seals tenant; child/handoff match; resumeKey ephemeral scope or mismatch | N/A | Persistence would raise C2B/TI-D |
| Collaboration types | `src/lib/rick-agent-collaboration/types.ts` | No tenant fields | **C2A** | In-memory design fields only | N/A until persisted | Persistence → C2B |
| Worker create/assign (memory path) | `src/lib/rick-workers/engine.ts` | In-memory assign + keys | **C2A** | Handoff context boundary; ephemeral tenant-scoped keys only | N/A | Durable key rewrite = C2B |
| Worker durable store | `src/lib/rick-workers/persistence.ts` | SHARED_UNSCOPED `store.json` | **C2B** | Do not partially tenant-bind | **NO** → `BLOCKED_BY_TI_D` | Old items remain `LEGACY_UNBOUND` |
| Worker events append | `src/lib/rick-workers/events.ts` | Unscoped JSONL | **C2B** | Historical unscoped = `LEGACY_UNBOUND` | **NO** (for honest MT reads) | No mixed-trust append pretending isolation |
| Multi-AI route | `src/lib/rick-multi-ai-runtime/router.ts` | Receipts without tenant | **C2A** | Carry context for correlation only | N/A | Routing ≠ authority grant |
| CC DB schema | `control-center/migrations/index.js` | No tenant columns | **C2B** / TI-D | No silent migrate under C2 | **NO** → `BLOCKED_BY_TI_D` | TI-D owns columns + backfill |
| Shared `app.db` handle | `control-center/lib/db.js` | Single DB | **C2B** / C4 / TI-D | C2A may pass context to callers only | **NO** (MT isolation) | Connection pooling by tenant out of C2A |
| Ask-queue / async JSON | `control-center/lib/dev-state.js` | Observational JSON | **C2A** read / **C2B** if durable tenant stamp | Deserialize untrusted; no silent bind | **NO** if stamping history | Prefer leave unbound |
| AGO durable claims | `src/lib/rick-approval-gate-ordering/durable-execution-ledger.ts` | Unscoped keys | **C2B** | Do not rewrite historical keys under C2A; ambiguity → `RECONCILE_REQUIRED` | **NO** if reinterpret history | Tool authz = C3 |
| Recovery idempotency durable | `src/lib/rick-recovery-validation/idempotency.ts` | Durable keys | **C2B** | Ephemeral assert OK in C2A; durable rewrite = C2B | **NO** if partition needed | `RECONCILE_REQUIRED` on ambiguity |
| C1 deserialize wall | `src/lib/rick-tenant-isolation-enforcement/trusted-context.ts` | Always untrusted deserialize | **C2A** dependency | Re-enter via constructors at every async boundary | N/A | Already shipped |

**Row count:** 20 surfaces. **C2A-eligible (ephemeral):** ingress, CSRF, in-memory session bind, cookie revalidation, TS task-command, permanent-agent memory queue, collaboration memory, worker handoff memory, multi-AI correlation, C1 wall. **C2B / TI-D blocked for durable mutation:** sessions/tasks/task_commands/audit schema, worker store, worker events, durable ledgers/keys, `app.db` isolation.

---

## 11. C2A-only preferred implementation order (ONLY after C2A APPROVE)

Design proposal — **not authorized this run**:

1. Authenticated ingress binder (`control-center/server.js` + in-memory bind in `auth.js`)
2. Sealed request-scoped carrier (explicit args; no process global)
3. TS task-command in-memory propagation
4. Collaboration parent/child lineage (`parentContextId`)
5. Permanent-agent in-memory enqueue/dequeue
6. Multi-AI routing correlation
7. Worker handoff context boundary (in-memory only)
8. Read-only mismatch / reconciliation checks (classify durable reads as `LEGACY_UNBOUND` / `TENANT_BINDING_UNKNOWN` where touched; never elevate)

**STOP before** durable persistence mutation (no schema, no backfill, no worker-store repartition, no durable session/task/task_command tenant columns, no durable idempotency rewrite).

---

## 12. Explicitly out of C2A (and still locked)

| Concern | Belongs to |
|---|---|
| Durable tenant columns / persistence adapters | C2B (NOT_AUTHORIZED) |
| Schema migration / row backfill / `.hermes` repartition | TI-D |
| Tool call / AGO / mutation-scope / action-verification gates | C3 |
| Data CRUD / FS / memory curator wrappers | C4 |
| Control Center tenant-scoped views/filters | C5 |
| Credentials / vaults / secret inspection | TI-E |
| Production tenant onboarding / use | TI-F |
| BOG open / Decision D / standing authority | Authority hard wall |
| `TENANT_ISOLATION_VERIFIED=YES` | Separate human acceptance |

---

## 13. Recommended human decisions (do not bundle)

| Decision | Subject | Status |
|---|---|---|
| TI-C1 | Context framework | APPROVED / PASS |
| **TI-C2A** | Ephemeral / request-scoped propagation | **WAITING_HUMAN** (this packet) |
| TI-C2B | Durable propagation / persistence adapters | **NOT_AUTHORIZED** |
| TI-C3 | Worker/tool authorization | NOT_AUTHORIZED |
| TI-C4 | Resource access wrappers | NOT_AUTHORIZED |
| TI-C5 | Control Center tenant views | NOT_AUTHORIZED |
| TI-D | Data migration | NOT_AUTHORIZED |
| TI-E | Credentials | NOT_AUTHORIZED |
| TI-F | Production tenant use | NOT_AUTHORIZED |

---

## 14. Async / retry / serialization requirements

| Boundary | Lane | Rule |
|---|---|---|
| Promises / callbacks | C2A | Context passed explicitly; no ambient ALS/`currentTenant` |
| Queue serialize (ephemeral payload) | C2A | Opaque ids OK; on dequeue revalidate via trusted constructors |
| Durable queue/ledger serialize | C2B | Do not rewrite historical keys under C2A |
| Retry / resume / restart / replay (memory metadata) | C2A | Preserve tenantId/contextId/parentContextId or DENY |
| Idempotency (new ephemeral keys) | C2A | Tenant-scoped or assert match |
| Idempotency (durable existing keys) | C2B | No C2A rewrite; ambiguity → `RECONCILE_REQUIRED` |
| Reconciliation | both | Cannot adopt sibling tenant context |
| Concurrent A/B | C2A | No shared mutable process tenant |
| Parent/child lineage | C2A | `parentContextId` required on child; mismatch DENY |
| AuthorityContext | C2A | Cannot widen during propagation |
| Legacy durable load | read path | `LEGACY_UNBOUND` / `TENANT_BINDING_UNKNOWN`; never silent `"rick"` |

---

## 15. Test plan revision

### C2A_TESTS (`TI_C2A_TEST_COUNT = 72`) — design list, not implemented

Must prove:

**Propagation / lineage (1–20)**  
1. Request-scoped propagation works  
2. Authenticated ingress binds sealed SO context  
3. Sealed request-scoped carrier present on authed mutation path  
4. TS task-command propagates into collab/enqueue/route  
5. Collaboration parent keeps tenant  
6. Child inherits parent tenant + `parentContextId`  
7. Sibling parentContextId inheritance DENY  
8. Permanent-agent in-memory enqueue keeps tenant  
9. Permanent-agent dequeue revalidates tenant  
10. Multi-AI route carries correlation only (no authz grant)  
11. Worker handoff keeps tenant (propagation boundary only)  
12. Ephemeral retry metadata preserves tenant  
13. Ephemeral replay metadata preserves tenant  
14. Ephemeral resume metadata preserves tenant  
15. Concurrent Tenant A / B do not cross-bind  
16. Downstream cannot replace tenantId  
17. Downstream cannot change tenancyMode  
18. Downstream cannot widen authorityContext  
19. Context replacement requires new sealed context  
20. Resource binding mismatch DENY (ephemeral)

**Trust / serialization (21–40)**  
21. No process-global tenant state  
22. No mutable tenant singleton / ALS `currentTenant`  
23. Serialized payload untrusted until revalidated  
24. Deserialized context requires trusted constructor  
25. Cast/plain object rejected  
26. Cookie/session claims require revalidation  
27. Signed cookie claims ≠ sealed context  
28. Forged contextId rejected  
29. Forged provenance rejected  
30. Stale ephemeral context rejected  
31. Missing context fails closed in MT mode  
32. Ambiguous context fails closed  
33. Unknown tenant fails closed in MT  
34. `"rick"` never MT fallback  
35. No silent legacy `"rick"` assignment to durable history  
36. Legacy durable records remain `LEGACY_UNBOUND` where applicable  
37. `TENANT_BINDING_UNKNOWN` used when binding cannot be proven  
38. Caller body cannot set tenancyMode  
39. Caller cannot supply sealed context  
40. Worker cannot self-select tenant (propagation path)

**Hard walls — no durable mutation (41–58)**  
41. No durable schema change  
42. No historical durable record rewrite  
43. No worker-store repartition  
44. No durable session migration / `sessions.tenant_id` write  
45. No `tasks.tenant_id` column  
46. No `task_commands` tenant column  
47. No audit/event backfill  
48. No durable idempotency rewrite  
49. No mixed-trust durable store created  
50. Durable sessions remain unscoped under C2A  
51. Durable tasks remain unscoped under C2A  
52. Durable task_commands remain unscoped under C2A  
53. Worker `store.json` remains SHARED_UNSCOPED under C2A  
54. AGO durable ledger keys not reinterpreted as tenant-trusted  
55. Recovery durable keys not rewritten under C2A  
56. Cross-tenant durable ambiguity → `RECONCILE_REQUIRED`  
57. Attempted durable tenant bind without TI-D → `BLOCKED_BY_TI_D`  
58. SINGLE_OPERATOR ephemeral workflows remain functional  

**Letter / authority locks (59–72)**  
59. C3 remains locked  
60. C4 remains locked  
61. C5 remains locked  
62. C2B remains NOT_AUTHORIZED  
63. TI-D remains locked  
64. TI-E remains locked  
65. TI-F remains locked  
66. BOG remains CLOSED  
67. Decision D remains NOT_AUTHORIZED  
68. AUTHORITY_EXPANSION = NO  
69. TENANT_ISOLATION_VERIFIED remains NO  
70. REAL_TENANT_MUTATIONS_EXECUTED remains NO  
71. IMPLEMENTATION_STARTED remains NO until separate C2A APPROVE + implement run  
72. C1 framework remains the only sealed constructor source  

### C2B_DESIGN_TESTS (`TI_C2B_DESIGN_TEST_COUNT = 28`) — design identification only

Must identify where TI-D is required (not implement):

1. `sessions.tenant_id` + historical backfill → TI-D  
2. `tasks.tenant_id` + historical backfill → TI-D  
3. `task_commands` tenant bind + backfill → TI-D  
4. `audit_events` tenant bind + backfill → TI-D  
5. `app.db` connection/tenant isolation → TI-D / C4  
6. Worker `store.json` partition of tasks → TI-D  
7. Worker `processedKeys` tenant partition → TI-D  
8. Worker event log historical tenant reads → TI-D  
9. Durable AGO ledger key reinterpretation → TI-D or `RECONCILE_REQUIRED`  
10. Recovery durable key partition → TI-D  
11. Mixed new-bound + old-unbound trusted equally → FORBIDDEN / TI-D  
12. Silent `"rick"` backfill of `LEGACY_UNBOUND` → FORBIDDEN  
13. MT list isolation on unscoped tasks → `BLOCKED_BY_TI_D`  
14. MT session resume from durable tenant column → `BLOCKED_BY_TI_D`  
15. Honest MT worker store → `BLOCKED_BY_TI_D`  
16. C2B_SAFE_WITHOUT_TI_D=YES only if no historical shared rewrite needed  
17. C2B_SAFE_WITHOUT_TI_D=NO surfaces must stop at `BLOCKED_BY_TI_D`  
18. Do not modify durable surface under C2 when TI-D required  
19. C2B does not authorize C3  
20. C2B does not authorize C4  
21. C2B does not authorize C5  
22. C2B does not authorize TI-D itself  
23. C2B does not authorize TI-E/F  
24. BOG remains CLOSED under C2B design  
25. Decision D remains NOT_AUTHORIZED  
26. TENANT_ISOLATION_VERIFIED remains NO  
27. Durable cookie-derived tenant trust without constructor → DENY  
28. `LEGACY_UNBOUND` elevation to sealed context without TI-D → DENY  

---

## Exact next action for Michael

1. **APPROVE** TI-C2A only (authorize a later **C2A ephemeral propagation** implementation), or  
2. **REVISE** this C2A/C2B packet further, or  
3. **DEFER** TI-C2A  

Rick must **not** implement C2A or C2B until separate explicit APPROVE naming **C2A only** (or later C2B only). Silent all-of-C / all-of-C2 forbidden.
