# TI-C IMPLEMENTATION AUTHORIZATION PACKET — REVISED

**Status:** WAITING_HUMAN — authorization packet only; **do not implement**  
**Stage:** `rick-tenant-isolation-verification-stage1` (sequence 605)  
**Subject:** TI-C — Live multi-tenant **enforcement** (split C1–C5)  
**Classification:** SENSITIVE_HUMAN_REQUIRED  
**Prepared:** 2026-09-17  
**Michael decision:** **REVISE BEFORE APPROVAL** (direction accepted in principle; boundary must be precise)  
**Prerequisite:** TI-A APPROVED · TI-B PASS (PR #99) · PR #100 closeout on main  

```
TI_A_DESIGN                    = APPROVED
TI_B_VERIFICATION_TOOLING      = APPROVED
TI_B_IMPLEMENTATION_RESULT     = PASS
TI_C_LIVE_ENFORCEMENT          = WAITING_HUMAN
TI_D_DATA_MIGRATION            = NOT_AUTHORIZED
TI_E_CREDENTIAL_CHANGES        = NOT_AUTHORIZED
TI_F_PRODUCTION_TENANT_USE     = NOT_AUTHORIZED
TENANT_ISOLATION_VERIFIED      = NO
IMPLEMENTATION_STARTED         = NO   (TI-C code not started)
REAL_TENANT_MUTATIONS_EXECUTED = NO
BUSINESS_OPERATIONS_GATE       = CLOSED
GATE_OPEN_DECISION_C           = KEEP_CLOSED
LIVE_AUTHORITY_DECISION_D      = NOT_AUTHORIZED
AUTHORITY_EXPANSION            = NO
```

Approving this packet later still does **not** authorize TI-D, TI-E, or TI-F.

---

## 0. Why revise

The prior `TI_C_HUMAN_DECISION_PACKET.md` correctly framed risks and letter separation, but treated TI-C as one broad grant. Michael requires an **implementation authorization** packet that:

- splits TI-C into explicit sub-boundaries C1–C5  
- preserves single-operator compatibility  
- enumerates **actual** live surfaces from this repository  
- hard-walls TI-D (migration) and TI-E (credentials)  
- defines fail-closed / rollback / concurrency rules  
- proposes ≥100 acceptance tests  
- keeps AUTO_MERGE=false forever for TI-C  

This file supersedes the prior packet for **authorization decisions**. The prior packet remains historical context only.

---

## 1. C1–C5 sub-boundaries

| Letter | Name | Purpose | May ship with | Must stay dormant until |
|---|---|---|---|---|
| **TI-C1** | Tenant-context enforcement framework | Canonical security context type; tenancy mode; fail-closed validators; immutability helpers; denial codes | Alone first | — |
| **TI-C2** | Request/job/task/session propagation | Bind context at ingress and propagate through CC task commands, tasks/queue, collaboration jobs, resume keys | After C1 | Surfaces needing durable schema → TI-D |
| **TI-C3** | Worker/tool/approval/action tenant authorization | Enforce tenant authz on tool invoke, AGO, mutation-scope, action-verification, worker spawn | After C1 (+ C2 for async) | Credential vault work → TI-E |
| **TI-C4** | Live read/write/list/delete access-control wrappers | Guards around memory/FS/DB/audit/monitoring/recovery accessors | After C1–C3 as needed | Any production schema/partition rewrite → TI-D |
| **TI-C5** | Control Center tenant-view enforcement | Tenant-scoped **views** only (read filters); no create/migrate/impersonate controls | After C1–C2 | Tenant CRUD / mode toggles / onboarding → later human letters |

### Dependencies

```
C1 ──► C2 ──► C5
 │       └──► C3 ──► C4
 └──► C3 (sync tool/AGO paths may proceed with C1 alone)
```

### Safe bundling (future, if APPROVED)

- **Allowed together:** C1 alone; or C1+C2; or C1+C3 for sync gates.  
- **Not allowed in one giant PR without stop gates:** C4 across SHARED_UNSCOPED production stores that need migration.  
- **Never bundled by implication:** TI-D, TI-E, TI-F, BOG open, Decision D.

Approving “TI-C” later must name which of **C1–C5** are authorized. Silent all-of-C is forbidden.

---

## 2. Single-operator compatibility

Current truthful claim: **single-operator / not multi-tenant-verified**.

### Tenancy modes (required design)

```
TENANCY_MODE = SINGLE_OPERATOR | MULTI_TENANT_ENFORCEMENT
```

Rules:

1. Default remains **SINGLE_OPERATOR**.  
2. MULTI_TENANT_ENFORCEMENT is **never** inferred from caller input, env string alone, folder names, or `tenantId` presence.  
3. Mode flip requires explicit trusted internal configuration + separate human authorization recorded in durable state (not a casual CC toggle).  
4. Config string alone cannot grant tenant authority.  
5. `DEFAULT_TENANT_NAMESPACE="rick"` remains **legacy-only** (identity labeling / single-operator).  
6. In MULTI_TENANT_ENFORCEMENT, missing/unknown/ambiguous tenant context **fails closed**.  
7. Do **not** silently interpret missing tenant as `tenantId="rick"` inside multi-tenant authorization logic.  
8. If SINGLE_OPERATOR needs an explicit legacy context, it is injected **only** from a trusted internal boundary (not request body / query / worker self-select).

---

## 3. Canonical tenant security context

### Required fields (minimum)

```
tenantId
principalId
userId
organizationId?          # if applicable
sessionId
taskId
runId
workerId
resourceId
authorityContext         # opaque provenance / decision source — not a free-form caller override
tenancyMode              # SINGLE_OPERATOR | MULTI_TENANT_ENFORCEMENT
```

### Immutability

Once an authorized operation begins, the security context is **immutable**.

Prevent:

- mid-request tenant switching  
- queued-message tenant replacement  
- retry tenant replacement  
- child-worker tenant replacement  
- caller-controlled `authorityContext` replacement  

Mismatch → `TENANT_CONTEXT_MISMATCH` / `RECONCILE_REQUIRED` / deny (fail closed).

### Prohibited pattern

No process-global `currentTenant` / mutable singleton. Prefer explicit parameter threading or equivalent request-scoped immutable binder (design only until authorized).

---

## 4. TI-D hard wall — storage / data migration

TI-C **may** add enforcement wrappers around existing storage APIs.

TI-C **may NOT**:

- add production tenant columns if that constitutes schema migration  
- rewrite historical records  
- partition existing production DB rows  
- move `.hermes` data  
- repartition memory / audits / recovery artifacts  
- migrate customer data  

Those belong to **TI_D_DATA_MIGRATION** (still NOT_AUTHORIZED).

If a component cannot become honestly enforceable without TI-D → report **`BLOCKED_BY_TI_D`** and leave truthful status (`SHARED_UNSCOPED` / `PARTIALLY_ISOLATED` / `UNKNOWN`). Do not smuggle migration into TI-C.

---

## 5. TI-E hard wall — credentials

TI-C **may** enforce tenant authorization **before** access to credential-backed tools.

TI-C **may NOT**:

- create/move/rotate tenant credentials  
- create per-tenant vaults  
- redesign secret storage  
- alter provider credential scopes  
- inspect secret values  

If real credential isolation needs architecture changes → **`BLOCKED_BY_TI_E`**.  
`TI_E_CREDENTIAL_CHANGES` remains NOT_AUTHORIZED.

---

## 6. Live enforcement surface matrix (inspected)

Paths below are **actual** repository surfaces (CURRENT MAIN).  
`TI_C_ELIGIBLE` means wrapper/guard design is plausible under TI-C walls — **not** authorization to implement.

Legend: R=read · W=write · A=action/gate

| COMPONENT | CURRENT_BEHAVIOR | PROPOSED_GUARD (design) | TENANT_CONTEXT_SOURCE | TYPE | FAIL_CLOSED | TI_C_ELIGIBLE | TI_D_REQUIRED | TI_E_REQUIRED | OTHER |
|---|---|---|---|---|---|---|---|---|---|
| CC HTTP ingress `control-center/server.js` | Shared cookie auth; no tenant bind | Bind immutable context at authenticated ingress; deny MT mode without context | Session → trusted binder | R/W/A | TENANT_CONTEXT_MISSING | YES (C1/C2/C5) | NO for binder; YES if DB rows need partition | NO | CSRF/session stay |
| CC DB `control-center/lib/db.js` → `data/app.db` | One shared SQLite | Accessor wrappers; no schema migrate in TI-C | Context on call | R/W | CROSS_TENANT_ACCESS_DENIED | PARTIAL | **YES** for honest row isolation | NO | SHARED_UNSCOPED |
| Task command TS `src/lib/rick-control-center-task-command/task-command.ts` | No tenantId | Require context for MT; stamp on create | Ingress/session | A | MISSING/MISMATCH | YES (C2/C3) | NO | NO | Sensitivity classifier unchanged |
| Task command CC `control-center/lib/task-command.js` | Persists to shared app.db | Same + refuse cross-tenant advance | DB row bind | W/A | MISMATCH | YES | **YES** if historical rows lack tenant | NO | |
| Tasks/queue `control-center/lib/tasks.js` + `/queue*` | Shared inbox/queue/jobs | Propagate tenant on activate; filter lists | Task record | R/W | LIST/READ deny | YES (C2/C4) | **YES** for backfill | NO | |
| Collaboration `src/lib/rick-agent-collaboration/collaboration.ts` | Parent/child/resume in-memory | Immutable inherit on spawn/resume | Parent context | A | child replace DENY | YES (C2/C3) | NO | NO | |
| Workers `src/lib/rick-workers/engine.ts` (+ registry/router/persistence) | Shared `.hermes/memory/workers/store.json` | Propagate on create/run; worker cannot self-select tenant | Parent/controller | A/W | WORKER_SELF_SELECT deny | YES (C2/C3) | **YES** for FS store partition | NO | workerId ≠ authz |
| Permanent agent team `src/lib/rick-permanent-agent-team/team.ts` | Shared team state | Bind authorityContext; no cross-tenant enqueue | Controller | A | DENY | YES (C3) | MAYBE | NO | |
| Multi-agent supervisor `src/lib/rick-permanent-multi-agent-supervisor/index.ts` | Capability≠authority | Tenant authz before register/run | Controller | A | DENY | YES (C3) | NO | NO | |
| Cyber sandbox `src/lib/rick-cyber/worker-sandbox.ts` | Path/network guards; no tenant | Optional tenant-root mapping **without** live FS reorg | Worker context | R/W | path mismatch DENY | YES (C4) | **YES** if relocating live trees | NO | existing escape denies stay |
| Memory curator `src/lib/rick-memory-curator/index.ts` | Shared provenance logic | Guard retrieve/upsert APIs | Caller context | R/W | CROSS_TENANT deny | YES (C4) | **YES** for `.hermes/memory` partition | NO | |
| Obsidian retrieval `src/lib/rick-core/obsidian.ts` (+ phase1 smoke) | Vault read shared | Guard note access in MT mode | Caller context | R | DENY | YES | MAYBE | NO | |
| Research retrieval `src/lib/rick-research/*` | Shared `.hermes/memory/research/` | Guard cache get/set | Caller context | R/W | DENY | YES | **YES** for store partition | NO | |
| Autonomy tools `src/lib/rick-autonomy/enforcement.ts` | Policy executor | Tenant authz before invoke | Context | A | DENY | YES (C3) | NO | **MAYBE** if tool needs secrets | |
| Skills `src/lib/skills.ts` | Shared skill docs | Read OK; invoke via autonomy gate | Context | R/A | DENY on invoke | YES (C3) | NO | NO | |
| AGO `src/lib/rick-approval-gate-ordering/*` | Ordered authorize; no tenant | Bind tenant on approval/claim; A receipt ≠ B | Principal+context | A | AUTHORITY_TENANT_MISMATCH | YES (C3) | NO | NO | Critical |
| Mutation scope `src/lib/rick-mutation-scope/index.ts` | Scope authorize | Tenant-bind scope receipts | Context | A | DENY | YES (C3) | NO | NO | |
| Action verification `src/lib/rick-action-verification/index.ts` | Receipt verify | Tenant-bind receipts | Context | A | DENY | YES (C3) | NO | NO | |
| Identity boundary `src/lib/rick-identity-boundary/index.ts` | `tenantNamespace` label; foundation always unverified | Keep labels≠isolation; feed principalId into context | Trusted | R | — | YES (C1) | NO | NO | Do not treat namespace as MT authz |
| BOG `src/lib/rick-business-operations-gate/*` | CLOSED; classifier can take tenantId args | Remain CLOSED; TI-C must not open | — | A | — | NO (must not mutate gate) | NO | NO | **Forbidden dependency** |
| Monitoring `src/lib/rick-monitoring-alerting-foundation/*` | Shared events/alerts | Filter by tenant in MT mode | Context | R | sibling hide | YES (C4) | **YES** if history rewrite | NO | |
| Recovery `src/lib/rick-recovery-validation/*` | Fixture restore; no live restore | Plan/target tenant bind; wrong target DENY | Context | A | RECOVERY mismatch | YES (C3/C4) | MAYBE | NO | No live restore |
| CC audit `control-center/lib/audit.js` | Shared events/receipts | Filter lists; stamp denials | Context | R/W | sibling hide | YES (C4/C5) | **YES** for backfill | NO | No secret leakage in logs |
| CC sessions `control-center/lib/auth.js` | Single owner principal | Session→context binder; no impersonate | Session | A | DENY escalate | YES (C1/C2) | NO | NO | |
| CC tenant status `control-center/lib/tenant-isolation-status.js` | Read-only status | Remain read-only; optional scoped view later | Report | R | — | YES (C5 views only) | NO | NO | No Create Tenant etc. |
| Secret metadata TI-B `…/secret-inspector.ts` | Metadata only | Keep; TI-C must not read values | — | R | EXTERNAL_VERIFICATION_REQUIRED | NO for value inspection | NO | **YES** for vault redesign | TI-E wall |

### Surfaces that must remain dormant / blocked

- Production `app.db` schema migration / row rewrite → **BLOCKED_BY_TI_D**  
- `.hermes` tree repartition → **BLOCKED_BY_TI_D**  
- Credential vault / rotation → **BLOCKED_BY_TI_E**  
- BOG open / Decision D / firewall / money / customer publish → **forbidden** (not TI-C)  
- Casual CC tenancy-mode toggle → **forbidden**  

---

## 7. Platform / admin authority

Distinct principals (design):

```
TENANT_PRINCIPAL
PLATFORM_OPERATOR
```

Rules:

- role ≠ authority  
- authentication ≠ tenant authorization  
- platform role must **not** silently become `ALLOW_ALL_TENANTS`  
- any legitimate cross-tenant operator function requires: explicit authority, audit receipt, reason, scope, provenance, and human authorization where required  
- TI-C must not introduce production impersonation  

---

## 8. Async / retry / concurrency safety

Required:

- tenant binding retained across async ops, retries, idempotency/reconciliation, worker resume, process restart  
- cached authorization cannot be reused for another tenant  
- concurrent A/B requests cannot leak context  
- mutable global tenant context prohibited  
- queue message / replay cannot change tenant  

---

## 9. Failure model (fail closed)

```
TENANT_CONTEXT_MISSING
TENANT_CONTEXT_UNKNOWN
TENANT_CONTEXT_AMBIGUOUS
TENANT_CONTEXT_MISMATCH
CROSS_TENANT_ACCESS_DENIED
AUTHORITY_TENANT_MISMATCH
RESOURCE_TENANT_MISMATCH
BLOCKED_BY_TI_D
BLOCKED_BY_TI_E
EXTERNAL_VERIFICATION_REQUIRED
RECONCILE_REQUIRED
```

A failure must **not** fall back to shared multi-tenant access.

---

## 10. Dependency / authority wall

Future TI-C modules must not import/reach:

- production migration writers  
- credential mutation  
- firewall/network mutation (`firewall-manager`, etc.)  
- BOG mutation (`gate-state` writers)  
- Decision D / standing-authority mutation  
- tenant onboarding / money / customer publication  
- destructive live recovery  

Require import/dependency graph tests (same pattern as TI-B / WS-B).

---

## 11. Control Center boundary

TI-C may design tenant-scoped **views**.

Must **not** authorize UI/API for:

Create Tenant · Delete Tenant · Merge Tenant · Move Tenant Data · Impersonate Tenant · Grant Cross-Tenant Authority · Create Tenant Credential · Migrate Tenant Database · Enable Production Customers  

Tenancy-mode switch must **not** be a casual user-facing toggle.

---

## 12. Rollback safety

**ROLLBACK MUST NEVER WIDEN ACCESS.**

If enforcement fails → fail closed.

Rollback may return Rick to explicitly approved **SINGLE_OPERATOR** behavior.

Rollback must **not** silently create multi-tenant shared access.

---

## 13. Acceptance test plan (≥100)

Design checklist for future TI-C implementation (not executed by this packet):

1. single-operator mode remains functional  
2. multi-tenant mode cannot self-enable  
3. caller cannot enable tenancy mode  
4. missing tenant fails closed in multi-tenant mode  
5. unknown tenant fails closed  
6. ambiguous tenant fails closed  
7. `"rick"` default namespace cannot authorize missing tenant  
8. trusted single-operator legacy context explicit  
9. tenant context immutable during request  
10. immutable during job  
11. immutable during task  
12. immutable during worker  
13. child worker preserves tenant  
14. resume preserves tenant  
15. restart preserves tenant  
16. queue message preserves tenant  
17. retry preserves tenant  
18. replay preserves tenant  
19. idempotency preserves tenant  
20. reconciliation preserves tenant  
21. Tenant A read of B denied  
22. A write of B denied  
23. A list of B denied  
24. A delete of B denied  
25. object ID cannot bypass guard  
26. URL/reference cannot bypass guard  
27. filesystem tenant mismatch denied  
28. path traversal denied  
29. symlink escape denied  
30. memory cross-tenant read denied  
31. retrieval cross-tenant denied  
32. cache key tenant-bound  
33. cached authorization cannot cross tenant  
34. global tenant context prohibited  
35. concurrent A/B requests do not leak  
36. tool invocation tenant-bound  
37. approval tenant-bound  
38. mutation scope tenant-bound  
39. action verification tenant-bound  
40. receipt tenant-bound  
41. A approval cannot authorize B  
42. A receipt cannot authorize B  
43. authenticated principal still requires tenant authz  
44. platform role ≠ all-tenant authority  
45. cross-tenant operator path needs explicit authz  
46. worker ID alone not authorization  
47. monitoring read tenant-bound  
48. alert visibility tenant-bound  
49. log visibility tenant-bound  
50. audit visibility tenant-bound  
51. recovery plan tenant-bound  
52. recovery target tenant-bound  
53. recovery mismatch denied  
54. CC tenant view scoped  
55. CC cannot display sibling records  
56. TI-C cannot create tenants  
57. TI-C cannot migrate schemas  
58. TI-C cannot rewrite production records  
59. TI-C cannot repartition `.hermes`  
60. TI-C cannot create credentials  
61. TI-C cannot rotate credentials  
62. TI-C cannot read secret values  
63. TI-C cannot broaden provider scopes  
64. TI-C cannot mutate firewall/network  
65. TI-C cannot open BOG  
66. TI-C cannot authorize Decision D  
67. TI-C cannot authorize TI-D  
68. TI-C cannot authorize TI-E  
69. TI-C cannot authorize TI-F  
70. TI-C cannot onboard customer  
71. TI-C cannot publish customer output  
72. TI-C cannot spend money  
73. SHARED_UNSCOPED remains truthful when not remediated  
74. storage needing migration ⇒ BLOCKED_BY_TI_D  
75. credential architecture requirement ⇒ BLOCKED_BY_TI_E  
76. enforcement PASS cannot set TENANT_ISOLATION_VERIFIED=YES  
77. fixture evidence cannot certify live isolation  
78. incomplete live evidence remains UNKNOWN/PARTIAL  
79. fail-closed does not fall back to shared access  
80. enforcement error does not widen access  
81. rollback does not widen access  
82. stale authorization rejected  
83. stale tenant context rejected  
84. mismatched principal/tenant rejected  
85. mismatched resource/tenant rejected  
86. mismatched authority/tenant rejected  
87. queued action cannot change tenant  
88. worker cannot self-select tenant  
89. tool cannot self-select tenant  
90. request tenant cannot be overwritten downstream  
91. tenant context not in mutable process global  
92. logs record denial without secret/customer leakage  
93. receipts preserve tenant provenance  
94. evidence records exact environment/runtime  
95. live enforcement cannot certify data-plane migration  
96. live enforcement cannot certify credential isolation  
97. security regressions PASS  
98. existing single-operator workflows remain bounded  
99. no real customer data used in tests  
100. no production tenant mutations in test suite  

### Architecture-specific additions (≥101)

101. CC `POST /tasks/command` cannot set tenancy mode  
102. CC `POST /approvals/approve` cannot clear tenant bind  
103. collaboration `resumeBeforeSpawn` mismatch DENY  
104. workers persistence path cannot orphan tenant stamp without TI-D  
105. AGO `simulateBogOpen` remains non-production  
106. BOG module unreachable from TI-C public graph for mutation  
107. standing-authority / merge-policy unreachable from TI-C graph  
108. firewall-manager unreachable from TI-C graph  
109. secret-inspector never returns values under TI-C  
110. SINGLE_OPERATOR trusted binder cannot be called from HTTP body parser  

**TI_C_TEST_COUNT ≥ 110** (design list).

---

## 14. Proposed implementation sequence (future)

Inspected-safe order:

1. **C1** — context model, modes, validators, immutability, denial codes, dependency walls  
2. **C2** — CC ingress/session binder + task-command/task/queue/collaboration propagation  
3. **C3** — AGO / mutation-scope / action-verification / autonomy tool / worker spawn guards  
4. **C4** — accessor wrappers for memory/FS/audit/monitoring/recovery **without** schema migration; mark BLOCKED_BY_TI_D where needed  
5. **C5** — CC read filters / scoped views only  

### Forced STOP points

| Stop | Reason |
|---|---|
| Before production `app.db` column/backfill | TI-D |
| Before `.hermes` repartition | TI-D |
| Before secret vault redesign | TI-E |
| Before any BOG/Decision D/onboarding/spend | Forbidden / other letters |
| Before TENANT_ISOLATION_VERIFIED=YES | Separate human acceptance + evidence |

TI-C need not finish in one PR. Each PR must name C1–C5 scope.

---

## 15. Files expected to change (only if later APPROVED)

Preferred future locations (illustrative; final paths chosen at implement time):

```
src/lib/rick-tenant-isolation-enforcement/   # NEW — C1+ public API
  types.ts
  tenancy-mode.ts
  security-context.ts
  fail-closed.ts
  read-only-facade.ts          # if inspection helpers needed
  dependency-graph.ts
control-center/lib/*                           # C2/C5 binders/filters only
src/lib/rick-approval-gate-ordering/*          # C3 hooks only (minimal)
src/lib/rick-mutation-scope/*
src/lib/rick-action-verification/*
src/lib/rick-autonomy/enforcement.ts           # C3 gate hook
src/lib/rick-agent-collaboration/*
src/lib/rick-workers/*                         # C2/C3 propagation
scripts/rick-tenant-isolation-enforcement-*-smoke.ts
```

### Files forbidden to change under TI-C

```
src/lib/rick-business-operations-gate/gate-state.ts   # no open
src/lib/rick-development-supervisor/standing-authority.ts
src/lib/rick-dev-orchestrator/auto-approval-policy.ts
src/lib/rick-dev-orchestrator/merge-policy.ts
src/lib/rick-cyber/firewall-manager.ts
src/lib/rick-cyber/firewall-enforce.ts
rick/CHARTER.md
# any production migration scripts / credential vault writers
```

TI-B verification lib may be **consumed** read-only; must not be turned into a YES-certifier.

---

## 16. OpenAI review requirements (future implement PRs)

- LIVE OpenAI Development Supervisor  
- `OPENAI_DECISION=APPROVE`  
- `OPENAI_PROVIDER=openai`  
- nonempty `OPENAI_REVIEW_ID` / model  
- `REVIEWED_DIFF_HASH == FINAL_DIFF_HASH == CURRENT_PR_DIFF_HASH`  
- `HASH_MATCH=PASS` · `REVIEW_INVALIDATED=NO`  

---

## 17. Merge policy

```
CLASSIFICATION = SENSITIVE_HUMAN_REQUIRED
AUTO_MERGE = false
```

Require: deterministic tests · security regressions · LIVE OpenAI APPROVE · exact hash bind · **HUMAN MERGE**.

---

## Exact next action for Michael

**Michael reviews revised TI-C implementation authorization packet and decides APPROVE / REVISE / DEFER.**

If APPROVE: name which of C1–C5 are authorized (not silent all-of-C).  
Rick must **not** implement until that explicit approval.
