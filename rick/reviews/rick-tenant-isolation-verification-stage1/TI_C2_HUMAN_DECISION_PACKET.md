# TI-C2 HUMAN DECISION PACKET — REQUEST / JOB / TASK / SESSION PROPAGATION

**Status:** WAITING_HUMAN — inventory + decision packet only — **do not implement**  
**Stage:** `rick-tenant-isolation-verification-stage1` (sequence 605)  
**Classification:** SENSITIVE_HUMAN_REQUIRED  
**Prepared:** 2026-09-17 (post TI-C1 framework merge / PR #103)  
**Prerequisite:** TI-A APPROVED · TI-B PASS · TI-C1 APPROVED + post-merge PASS (PR #103) · `TENANT_ISOLATION_VERIFIED=NO`

```
TI_C1_CONTEXT_FRAMEWORK            = APPROVED
TI_C2_PROPAGATION                  = NOT_AUTHORIZED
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
```

Approving this packet later would authorize **design/implementation of C2 context propagation** only after explicit Michael APPROVE. This file does **not** authorize C2 implementation, C3–C5, TI-D/E/F, BOG open, or Decision D.

---

## 1. What C1 provides (and C2 must consume)

C1 module: `src/lib/rick-tenant-isolation-enforcement/`

| Lock | Value |
|---|---|
| Default mode | `SINGLE_OPERATOR` |
| Legacy namespace | `DEFAULT_TENANT_NAMESPACE = "rick"` — trusted SO constructor only; never MT fallback |
| Process global | **No** `currentTenant` / AsyncLocalStorage / process-global tenant |
| Trust model | Sealed brand + WeakSet registry; JSON deserialize → `DESERIALIZED_UNTRUSTED` |
| Context replace | New sealed context with `parentContextId` (immutable fields) |

C2 wires **propagation** of that context across request → session → task → job → collaboration → worker handoff boundaries. C2 does **not** own tool/AGO authorization (C3), CRUD/FS wrappers (C4), or CC tenant views (C5).

---

## 2. Design invariants for any future C2 implementation

1. Bind trusted context at **authenticated ingress** only (`createSingleOperatorContext` today; MT only if mode + known tenant + human MT authority exist).
2. Propagate via **explicit arguments / sealed request-scoped carriers** — never process-global `currentTenant`.
3. Queue / job / resume / retry / replay / idempotency keys must carry or re-bind `contextId` + `tenantId` and fail closed on mismatch.
4. JSON / DB / `.hermes` payload fields holding context are **untrusted on load** until trusted-constructor revalidation (`DESERIALIZED_UNTRUSTED` / `CAST_REJECTED` / `UNTRUSTED_CONTEXT`).
5. Missing tenant in MT → deny; never silent `"rick"` substitute.
6. Discovery that live MT enforcement requires column backfill / historical rewrite / `.hermes` repartition → stop with **`BLOCKED_BY_TI_D`** (do not smuggle migration into C2).
7. Worker **authorization** (tool scope, spawn policy) remains **C3** — C2 only propagates context to the handoff boundary.

---

## 3. Fail-closed mismatch codes (from C1 — apply at C2 bind points)

Primary codes C2 surfaces would emit:

| Code | Typical C2 trigger |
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
| `CONTEXT_STALE` | Expired issuedAt on long-lived queue item |
| `RECONCILE_REQUIRED` | Idempotency / crash-retry ambiguity |
| `UNTRUSTED_CONTEXT` / `CAST_REJECTED` / `DESERIALIZED_UNTRUSTED` | Payload / JSON / cookie rehydration |
| `PARTIAL_CONTEXT_REJECTED` | Incomplete bind fields on enqueue |
| `FORGED_CONTEXT_ID` / `FORGED_PROVENANCE` | Client-supplied contextId/provenance |
| `BLOCKED_BY_TI_D` | Durable schema/backfill required for honest MT |
| `BLOCKED_BY_TI_E` | Credential/secret plane (out of C2 — escalate) |

Never shared-access fallback. Never silent `"rick"` substitute on mismatch.

---

## 4. TI_D risk legend (for matrix)

| Risk | Meaning |
|---|---|
| **NO** | Request/in-memory only; SO trusted bind without durable tenant columns |
| **CONDITIONAL** | Durable store exists unscoped; SO bind OK without migration; **MT live enforcement on historical rows → `BLOCKED_BY_TI_D`** |
| **YES** | Honest MT (or durable tenant bind of existing data) **requires** schema/backfill/repartition → stop `BLOCKED_BY_TI_D` until TI-D |

---

## 5. Propagation surface inventory (table-ready matrix)

Inspected on workspace with TI-C1 present. **CURRENT** = live code today (no C1 wiring into these paths). **C2_PROPAGATION_DESIGN** = design-only — not authorized to implement.

| COMPONENT | PATH | CURRENT | C2_PROPAGATION_DESIGN | TI_D_RISK | NOTES |
|---|---|---|---|---|---|
| CC HTTP ingress gate | `control-center/server.js` | `requireAuth` / `isBrowserAuthed` only; no tenant context; task create/advance pass raw body | After auth: construct sealed SO context; attach `requestId`/`sessionId`/`principalId`; deny if missing (`TENANT_CONTEXT_MISSING`) | NO (SO) / CONDITIONAL (MT) | Entry binder for all CC mutations; `/api/health` stays unbound |
| CSRF + escalation gate | `control-center/server.js` (`csrfOrFail`) | CSRF + `rejectClientRoleEscalation`; rejects client principal/role forge | Also reject client `tenantId`/`contextId`/`tenancyMode` forge → `FORGED_*` / `UNTRUSTED_CONTEXT` | NO | Caller must not enable MT or supply context |
| Session auth / issue | `control-center/lib/auth.js` | Cookie session: `sub`/`sid`/`principalId=prin:rick/owner/...`; DB `sessions` has no tenant column | On `issueSession`/`getSession`: bind SO context (`tenantId=rick`, principal from session); resume must match `sid` | CONDITIONAL | MT needs `sessions.tenant_id` (+backfill) → `BLOCKED_BY_TI_D` |
| Session token codec | `control-center/lib/security.js` | `signSession`/`verifySession` JSON+HMAC; no tenant fields | Optional signed `tenantId`/`contextId` claims still require constructor revalidation on load (`DESERIALIZED_UNTRUSTED` if treated as sealed) | NO | Cookie payload ≠ trusted context |
| Task CRUD / queue | `control-center/lib/tasks.js` | `createTask`/`updateTaskStatus`/`listTasks` unscoped SQLite `tasks` | Require sealed context; stamp `taskId` via `replaceTenantContext`; queue/list fail closed on mismatch | YES (MT) | Schema has no `tenant_id`; MT list isolation needs migration |
| Task command store (JS) | `control-center/lib/task-command.js` | `createTaskCommand`/`advanceTaskCommand`; JSON columns for plan/agents/receipts; no tenant | Bind context at create; advance/repair must assert same `contextId`/`tenantId`; JSON hydrate untrusted | YES (MT) | `task_commands` table unscoped; repair_cycle = resume path |
| Task command engine (TS) | `src/lib/rick-control-center-task-command/task-command.ts` | `submitTaskCommand` fans out collab parent/child + `enqueueTask` + `routeTask`; in-memory state | Propagate sealed context into parent/child/enqueue/route opts; child inherits `parentContextId` | NO (memory) / CONDITIONAL if later durable | Primary C2 orchestration hub |
| Permanent agent enqueue | `src/lib/rick-permanent-agent-team/team.ts` | `enqueueTask`/`runNextTask`/`resumeAgent`; queue strings `taskId:task`; no tenant | Enqueue requires context; dequeue re-asserts match; resume-after-fail keeps same tenant | NO | In-memory team state today |
| Collaboration parent/child | `src/lib/rick-agent-collaboration/collaboration.ts` | `createParentJob`/`spawnChildJob`/`createHandoffPacket`/`resumeBeforeSpawn`/`resumeFailedJob`; `resumeKey` hash only | Parent seals tenant; child/handoff must match parent tenant; resumeKey scoped by tenant or mismatch → `TENANT_CONTEXT_MISMATCH` | NO | Handoff packet grantsAuthority=false; C2 bind ≠ C3 authz |
| Collaboration types | `src/lib/rick-agent-collaboration/types.ts` | Jobs/packets/receipts lack tenant/context fields | Design fields: `tenantId`, `contextId`, `parentContextId` (in-memory first) | NO until persisted | Persistence would raise TI_D |
| Worker create/assign/idempotency | `src/lib/rick-workers/engine.ts` | `createAndAssignWorkerTask` + `idempotencyKey`/`parentTaskId`/`resumeWorkerAssignments`; no tenant | Bind context on create; parent/child depth inherit; idempotency key must be tenant-scoped or deny `RESOURCE_TENANT_MISMATCH` | CONDITIONAL | Replay/retry mismatch → `RECONCILE_REQUIRED` |
| Worker durable store | `src/lib/rick-workers/persistence.ts` | `.hermes/memory/workers/store.json` SHARED_UNSCOPED; `processedKeys` global | Persist `tenantId`/`contextId` on tasks; load → revalidate; cross-tenant key hit deny | YES (MT) | Honest MT partition of store → `BLOCKED_BY_TI_D` |
| Worker events append | `src/lib/rick-workers/events.ts` | Append-only JSONL event log; no tenant | Stamp tenant/context on events; never trust replayed event as sealed context | CONDITIONAL | Historical unscoped events = TI_D for MT reads |
| Multi-AI route | `src/lib/rick-multi-ai-runtime/router.ts` | `routeTask` selects provider/model; receipts without tenant | Carry context into routing receipt correlation; no provider self-select of tenant | NO | Routing ≠ authority grant |
| CC DB schema | `control-center/migrations/index.js` | `tasks`/`sessions`/`task_commands`/`audit_events` — no tenant columns | C2 must not silently migrate; if MT durable bind required → `BLOCKED_BY_TI_D` | YES | TI-D owns column + backfill |
| Shared app.db handle | `control-center/lib/db.js` | Single `app.db`; no tenant connection scoping | C2 may pass context into callers only; DB-level isolation is C4/TI-D | YES (MT) | Connection pooling by tenant out of C2 |
| Ask-queue / async JSON | `control-center/lib/dev-state.js` | `AUDIT_ASK_QUEUE.json` serialize/append; observational; no tenant | If C2 observes queue items spanning tenants, bind or deny; deserialize untrusted | CONDITIONAL | Not a job executor; still async payload surface |
| AGO durable claims | `src/lib/rick-approval-gate-ordering/durable-execution-ledger.ts` | Crash/retry ledger JSON; keys approval\|tool\|paramHash; no tenant | C2: if retry path carries job context, key must include tenant or fail `RECONCILE_REQUIRED`; **tool authz = C3** | CONDITIONAL | Boundary note — do not implement C3 in C2 |
| Recovery idempotency | `src/lib/rick-recovery-validation/idempotency.ts` | Key = recoveryId+source+target; conflict → `RECONCILE_REQUIRED` | Design: tenant must participate in key or assert match; else `RESOURCE_TENANT_MISMATCH`/`RECONCILE_REQUIRED` | CONDITIONAL | Recovery targets may force TI_D if partitioned |
| C1 deserialize wall | `src/lib/rick-tenant-isolation-enforcement/trusted-context.ts` | `deserializeContextJson` always untrusted; no `currentTenant` | C2 must re-enter via constructors at every async boundary; never WeakSet-smuggle via JSON | NO | Framework dependency — already shipped |

**Row count:** 20 real surfaces.

---

## 6. Recommended C2 implementation order (only after APPROVE)

1. Ingress binder in `control-center/server.js` + `auth.js` (SO trusted context).  
2. Pass context into `tasks.js` / `task-command.js` create/advance (fail closed; **no schema change** in first SO slice).  
3. Propagate through `rick-control-center-task-command` → collaboration → permanent-agent enqueue → multi-AI route.  
4. Worker handoff bind in `createAndAssignWorkerTask` + tenant-scope idempotency keys (in-memory/new fields only).  
5. Stop and emit `BLOCKED_BY_TI_D` before any `app.db` column migration, historical backfill, or `.hermes/memory/workers` repartition for MT.

---

## 7. Explicitly out of C2

| Concern | Belongs to |
|---|---|
| Tool call / AGO / mutation-scope / action-verification gates | C3 |
| Data CRUD / FS / memory curator wrappers | C4 |
| Control Center tenant-scoped views/filters | C5 |
| Schema migration / row backfill / `.hermes` repartition | TI-D |
| Credentials / vaults / secret inspection | TI-E |
| Production tenant onboarding / use | TI-F |
| BOG open / Decision D / standing authority | Authority hard wall |
| `TENANT_ISOLATION_VERIFIED=YES` | Separate human acceptance |

---

## 8. Recommended human decisions (do not bundle)

| Decision | Subject | Status |
|---|---|---|
| TI-C1 | Context framework | APPROVED |
| **TI-C2** | Request/job/task/session propagation | **WAITING_HUMAN** (this packet) |
| TI-C3 | Worker/tool authorization | NOT_AUTHORIZED |
| TI-C4 | Resource access wrappers | NOT_AUTHORIZED |
| TI-C5 | Control Center tenant views | NOT_AUTHORIZED |
| TI-D | Data migration | NOT_AUTHORIZED |
| TI-E | Credentials | NOT_AUTHORIZED |
| TI-F | Production tenant use | NOT_AUTHORIZED |

---

---

## 9. Async / retry / serialization requirements (mandatory design)

Any future C2 implementation MUST address:

| Boundary | Rule |
|---|---|
| Promises / callbacks | Context passed explicitly; no ambient ALS/`currentTenant` |
| Queue serialize | Payload may store opaque ids; on dequeue revalidate via trusted constructors |
| Retry / resume / restart / replay | Preserve tenantId/contextId/parentContextId or DENY |
| Idempotency | Keys tenant-scoped or assert match; cross-tenant → DENY / `RECONCILE_REQUIRED` |
| Reconciliation | Cannot adopt sibling tenant context |
| Duplicate jobs | Same tenant only; sibling duplicate DENY |
| Concurrent A/B | No shared mutable process tenant |
| Stale context | `CONTEXT_STALE` / rebind |
| Parent/child lineage | `parentContextId` required on child; mismatch DENY |
| AuthorityContext | Cannot widen during propagation |

---

## 10. C2 acceptance test plan (≥80 deterministic design tests)

`TI_C2_TEST_COUNT = 85` (design list — not implemented this run).

### Binding preservation (1–20)
1. Request keeps tenant binding  
2. Session keeps tenant binding  
3. Task create keeps tenant binding  
4. Task advance keeps tenant binding  
5. Job/parent keeps tenant binding  
6. Child job inherits parent tenant  
7. Run keeps tenant binding  
8. Queue enqueue keeps tenant binding  
9. Queue dequeue revalidates tenant  
10. Collaboration handoff keeps tenant  
11. Worker handoff keeps tenant (propagation only)  
12. Retry preserves tenant  
13. Replay preserves tenant  
14. Resume preserves tenant  
15. Restart preserves tenant where supported  
16. Repair cycle preserves tenant  
17. Idempotency cannot cross tenant  
18. Reconciliation cannot cross tenant  
19. Duplicate job cannot adopt sibling tenant  
20. Concurrent Tenant A / B do not cross-bind  

### Serialization / trust (21–35)
21. Serialized context is untrusted on load  
22. Deserialized context requires trusted constructor  
23. Cast/plain object rejected  
24. Cookie/session claims require revalidation  
25. Queue JSON payload cannot replace tenant  
26. DB JSON column hydrate cannot replace tenant  
27. Worker store load cannot replace tenant  
28. Event log replay cannot mint sealed context  
29. Stale context rejected  
30. Forged contextId rejected  
31. Forged provenance rejected  
32. Missing context fails closed in MT mode  
33. Ambiguous context fails closed  
34. Unknown tenant fails closed in MT  
35. `"rick"` never MT fallback  

### Immutability / authority (36–50)
36. Downstream cannot replace tenantId  
37. Downstream cannot change tenancyMode  
38. Downstream cannot replace principal  
39. Downstream cannot widen authorityContext  
40. Downstream cannot strip provenance  
41. Caller body cannot set tenancyMode  
42. Caller cannot supply sealed context  
43. Worker cannot self-select tenant  
44. Tool path cannot self-select tenant (C2 propagation; C3 still locked)  
45. No process-global currentTenant  
46. No mutable tenant singleton  
47. Context replacement requires new sealed context  
48. Parent/child lineage records parentContextId  
49. Sibling parentContextId inheritance DENY  
50. Resource binding mismatch DENY  

### Surface-specific (51–70)
51. CC ingress bind after auth (SO)  
52. CSRF path rejects client tenant forge  
53. `auth.js` session issue binds SO legacy via trusted constructor  
54. `tasks.js` create requires context  
55. `task-command.js` advance mismatch DENY  
56. TS task-command propagates into collab/enqueue/route  
57. Permanent agent enqueue/dequeue match  
58. Collaboration resumeKey tenant-scoped or DENY  
59. Worker idempotency key tenant-scoped  
60. Multi-AI route carries correlation only (no authz grant)  
61. Ask-queue deserialize untrusted  
62. AGO retry ledger tenant participation or DENY (no C3 tool authz)  
63. Recovery idempotency tenant assert  
64. SINGLE_OPERATOR workflows remain functional  
65. MT mode missing context DENY  
66. Schema migration attempt → `BLOCKED_BY_TI_D`  
67. `.hermes` worker repartition → `BLOCKED_BY_TI_D`  
68. No credential mutation  
69. No production tenant create  
70. No Control Center tenant-view implementation  

### Letter / authority locks (71–85)
71. C2 does not authorize C3  
72. C2 does not authorize C4  
73. C2 does not authorize C5  
74. C2 does not authorize TI-D  
75. C2 does not authorize TI-E  
76. C2 does not authorize TI-F  
77. BOG remains CLOSED  
78. Decision D remains NOT_AUTHORIZED  
79. AUTHORITY_EXPANSION = NO  
80. TENANT_ISOLATION_VERIFIED remains NO  
81. REAL_TENANT_MUTATIONS_EXECUTED remains NO  
82. Dependency graph cannot reach BOG mutation modules  
83. Dependency graph cannot reach standing-authority / merge-policy  
84. No firewall/network mutation  
85. C1 framework remains the only sealed constructor source  

---

## Exact next action for Michael

1. **APPROVE** TI-C2 (authorize a later C2-only implementation), or  
2. **REVISE** this inventory / decision packet, or  
3. **DEFER** TI-C2  

Rick must **not** implement C2 until separate explicit APPROVE naming **C2 only** (silent all-of-C forbidden).
