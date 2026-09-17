# TI-C2B HUMAN DECISION PACKET — DURABLE TENANT CONTEXT PROPAGATION / PERSISTENCE ADAPTERS

**Status:** WAITING_HUMAN — inventory + decision packet only — **do not implement**  
**Stage:** `rick-tenant-isolation-verification-stage1` (sequence 605)  
**Classification:** SENSITIVE_HUMAN_REQUIRED  
**Prepared:** 2026-09-17 (post TI-C2A PASS / PR #106 merge)  
**Prerequisite:** TI-A APPROVED · TI-B PASS · TI-C1 PASS · TI-C2A APPROVED + post-merge PASS · `TENANT_ISOLATION_VERIFIED=NO`

```
TI_C1_IMPLEMENTATION_RESULT        = PASS
TI_C2A_EPHEMERAL_PROPAGATION       = APPROVED
TI_C2A_IMPLEMENTATION_RESULT       = PASS
TI_C2A_CLOSEOUT_STATUS             = PASS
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
STAGE_605_STATUS                   = WAITING_HUMAN
HUMAN_ATTENTION_REQUIRED           = YES
```

**Authority note:** C2A PASS does **not** authorize C2B. Approving this packet later would authorize **durable persistence adapter design/implementation** only after explicit Michael APPROVE naming C2B (or a named sub-candidate). This file does **not** authorize C2B implementation, C3–C5, TI-D/E/F, BOG open, or Decision D.

---

## 0. C2B purpose (design only)

C2B would cover **durable** adapters that persist tenant/context identity into shared stores, while preserving truthful provenance.

C2B is **not** allowed to:

- silently assign `tenantId = "rick"` to historical records
- create mixed-trust durable stores (new bound + old silently trusted)
- smuggle schema migration / backfill / repartition (those are **TI-D**)
- implement C3 tool/worker authz, C4 resource wrappers, or C5 CC tenant views

---

## 1. Core rule

```
legacy unbound durable record != proven tenant-bound record
PRIMARY_STATUS_FOR_UNSCOPED_HISTORY = LEGACY_UNBOUND
If binding cannot be proven: TENANT_BINDING_UNKNOWN
If honest binding requires migration/backfill/repartition: BLOCKED_BY_TI_D
Cross-tenant durable ambiguity: RECONCILE_REQUIRED
SILENT tenantId="rick" assignment = FORBIDDEN
MIXED_TRUST_DURABLE_STORE = FORBIDDEN without TI-D proof
```

If a surface requires schema migration, historical backfill, repartitioning, reinterpreting legacy records, or changing customer data boundaries → **`C2B_SAFE_WITHOUT_TI_D = NO`** → stop with **`BLOCKED_BY_TI_D`**. Do not modify that durable surface under C2B alone.

---

## 2. Mixed-trust analysis (applies to all shared stores)

Adding tenant metadata to **NEW** records while **OLD** records remain unbound creates a **MIXED_TRUST_DURABLE_STORE** unless TI-D proves SO-only safety that cannot later be mistaken for multi-tenant isolation.

**Packet rule for all shared durable stores below:** new-field append without historical partition/backfill → **`C2B_SAFE_WITHOUT_TI_D = NO`**.

What TI-D would have to solve (per store class):

| Store class | TI-D must solve |
|---|---|
| SQLite (`app.db`) | `tenant_id` columns + indexes/FKs + historical backfill or explicit unbound partition + read policy |
| JSON worker/execution stores | repartition or dual-trust schema + migrate `processedKeys` / tasks / results |
| JSONL event logs | historical event tenant annotation or partitioned logs + read fail-closed |
| Durable ledgers (AGO/recovery) | tenant-scoped key model + reconcile historical unscoped keys |

---

## 3. Durable surface inventory

Inspected on main with TI-C2A present. **Design-only — not authorized to implement.**

| COMPONENT | PATH | CURRENT_STORAGE_MODEL | CURRENT_TENANT_BINDING | LEGACY_RECORD_STATUS | NEW_RECORD_BINDING_POSSIBLE_WITHOUT_MIGRATION | HISTORICAL_BINDING_POSSIBLE_WITHOUT_BACKFILL | C2B_SAFE_WITHOUT_TI_D | TI_D_REQUIRED | C4_DEPENDENCY | C3_DEPENDENCY | RISK | PROPOSED_STOP_CONDITION |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| CC sessions | `control-center/lib/auth.js` → `sessions` in `app.db` | SQLite rows | SHARED_UNSCOPED | `LEGACY_UNBOUND` | NO | NO | NO | YES | YES | NO | Cookie≠sealed; silent bind forbidden | `BLOCKED_BY_TI_D` |
| CC tasks | `control-center/lib/tasks.js` | SQLite CRUD | SHARED_UNSCOPED | `LEGACY_UNBOUND` | NO | NO | NO | YES | YES | NO | Cross-tenant queue bleed if pretended bound | `BLOCKED_BY_TI_D` |
| CC task_commands | `control-center/lib/task-command.js` | SQLite + JSON columns | SHARED_UNSCOPED | `LEGACY_UNBOUND` | NO | NO | NO | YES | YES | CONDITIONAL | Durable resume without tenant | `BLOCKED_BY_TI_D` |
| CC audit_events | `control-center/lib/audit.js` | SQLite append | SHARED_UNSCOPED | `LEGACY_UNBOUND` | NO | NO | NO | YES | YES | NO | Retroactive stamp = rewrite | `BLOCKED_BY_TI_D` |
| CC receipts | `control-center/lib/audit.js` | SQLite | SHARED_UNSCOPED | `LEGACY_UNBOUND` | NO | NO | NO | YES | YES | CONDITIONAL | Mixed verified receipts | `BLOCKED_BY_TI_D` |
| CC approval_consumptions | `control-center/lib/approvals.js` | SQLite keys `stage\|task\|approval` | SHARED_UNSCOPED | `LEGACY_UNBOUND` | NO | NO | NO | YES | NO | YES | Cross-tenant false consume | `BLOCKED_BY_TI_D` / `RECONCILE_REQUIRED` |
| CC schema / app.db handle | `control-center/migrations/index.js`, `lib/db.js` | WAL SQLite; no tenant DDL | SHARED_UNSCOPED | all history unbound | NO | NO | NO | YES | YES | NO | Smuggling migrate into C2B | `BLOCKED_BY_TI_D` |
| Worker store | `.hermes/memory/workers/store.json` (`persistence.ts`) | JSON tasks/results/`processedKeys` | SHARED_UNSCOPED | `LEGACY_UNBOUND` | NO (mixed-trust) | NO | NO | YES | NO | YES | Partial bind + old unbound | `BLOCKED_BY_TI_D` |
| Worker events | `.hermes/memory/workers/events.jsonl` (`events.ts`) | Append JSONL | SHARED_UNSCOPED | `LEGACY_UNBOUND` | NO (mixed-trust) | NO | NO | YES | NO | CONDITIONAL | Pretend-isolated MT reads | `BLOCKED_BY_TI_D` |
| AGO durable ledger | `.hermes/memory/rick-ordered-execution-claims.json` | JSON claim keys | SHARED_UNSCOPED | `LEGACY_UNBOUND` | NO | NO | NO | YES | NO | YES | Replay if keys reinterpreted | `BLOCKED_BY_TI_D` / `RECONCILE_REQUIRED` |
| Recovery history | `.hermes/development/recovery/` | File-backed records | SHARED_UNSCOPED | `LEGACY_UNBOUND` | NO | NO | NO | YES | YES | NO | Cross-tenant restore ambiguity | `BLOCKED_BY_TI_D` |
| Recovery idempotency (RAM) | `src/lib/rick-recovery-validation/idempotency.ts` | In-memory Map | none (process-local) | N/A until file-backed | N/A ephemeral | N/A | N/A (not durable) | if persisted → YES | CONDITIONAL | NO | Mislabel as durable | Leave ephemeral / escalate if file-backed |
| Ask-queue | `.hermes/development/control-center/AUDIT_ASK_QUEUE.json` | Observational JSON | SHARED_UNSCOPED | `LEGACY_UNBOUND` | NO (mixed-trust) | NO | NO | YES if stamped | NO | NO | Prefer leave unbound | Leave unbound / `BLOCKED_BY_TI_D` if stamp |
| Execution store | `.hermes/memory/execution/store.json` | JSON tasks/`processedKeys` | SHARED_UNSCOPED | `LEGACY_UNBOUND` | NO | NO | NO | YES | NO | YES | Same class as workers | `BLOCKED_BY_TI_D` |
| Software-factory store | `.hermes/memory/software-factory/store.json` | JSON | SHARED_UNSCOPED | `LEGACY_UNBOUND` | NO | NO | NO | YES | NO | YES | Shared keys | `BLOCKED_BY_TI_D` |
| Scout / orchestrator ledgers | `.hermes/memory/scout-runs/`, `.hermes/development/*` | JSON/JSONL | SHARED_UNSCOPED | `LEGACY_UNBOUND` | NO | NO | NO | YES | YES | CONDITIONAL | Shared stage/job state | `BLOCKED_BY_TI_D` |

**Row count:** 16 durable / near-durable surfaces.  
**C2B_SAFE_WITHOUT_TI_D = YES:** none of the shared durable stores.  
**Recovery RAM map:** not a durable C2B candidate until persisted.

---

## 4. DB / schema boundary

C2B does **not** automatically authorize schema migrations.

If `app.db` requires `tenant_id` columns, indexes, foreign keys, row backfill, historical reassignment, or partition tables → **`BLOCKED_BY_TI_D`**. Do not implement under C2B.

---

## 5. Idempotency / recovery boundary

Do not silently reinterpret old durable keys as belonging to `"rick"`.

If tenant-safe durable keys require changing historical semantics → **`BLOCKED_BY_TI_D`** or **`RECONCILE_REQUIRED`**.

---

## 6. Optional C2B subdivision (not authorized)

| Candidate | Scope | Pre-TI-D feasible? |
|---|---|---|
| **C2B1** | append-only/new-record tenant provenance adapters | **NO** on shared stores (mixed-trust) without TI-D proof |
| **C2B2** | durable task/session binding (`app.db`) | **NO** — schema + backfill = TI-D |
| **C2B3** | worker/event durable binding | **NO** — repartition = TI-D |
| **C2B4** | idempotency/recovery durable binding | **NO** — historical key semantics = TI-D / `RECONCILE_REQUIRED` |

**Finding:** No C2B sub-candidate is safely implementable on current shared durable stores **before TI-D**. Any future “append-only provenance” claim must still prove mixed-trust cannot be mistaken for MT isolation — currently **FAIL**.

---

## 7. Explicitly out of C2B

| Concern | Belongs to |
|---|---|
| Ephemeral / request-scoped propagation | C2A (APPROVED / PASS) |
| Schema migration / backfill / `.hermes` repartition | TI-D |
| Tool / worker / AGO authorization | C3 |
| CRUD / FS / memory wrappers | C4 |
| Control Center tenant views | C5 |
| Credentials | TI-E |
| Production tenant use | TI-F |
| BOG / Decision D | Authority hard wall |
| `TENANT_ISOLATION_VERIFIED=YES` | Separate human acceptance |

---

## 8. Recommended human decisions (do not bundle)

| Decision | Subject | Status |
|---|---|---|
| TI-C2A | Ephemeral propagation | APPROVED / PASS |
| **TI-C2B** | Durable propagation / persistence adapters | **WAITING_HUMAN** (this packet) |
| TI-C3 | Worker/tool authorization | NOT_AUTHORIZED |
| TI-C4 | Resource access wrappers | NOT_AUTHORIZED |
| TI-C5 | Control Center tenant views | NOT_AUTHORIZED |
| TI-D | Data migration | NOT_AUTHORIZED |
| TI-E | Credentials | NOT_AUTHORIZED |
| TI-F | Production tenant use | NOT_AUTHORIZED |

---

## 9. C2B acceptance test plan (design only)

`TI_C2B_TEST_COUNT = 88` (design list — **not implemented** this run).

### Provenance / legacy (1–20)
1. New durable record provenance correct when authorized  
2. Old record stays `LEGACY_UNBOUND`  
3. `TENANT_BINDING_UNKNOWN` when proof absent  
4. No silent historical `"rick"` assignment  
5. Mixed-trust store rejected  
6. Cross-tenant durable ambiguity → `RECONCILE_REQUIRED`  
7. Cannot elevate `LEGACY_UNBOUND` to sealed without TI-D  
8. Cookie claims remain untrusted on durable load  
9. JSON hydrate cannot mint sealed context  
10. Worker store load cannot mint sealed context  
11. Event replay cannot mint sealed context  
12. AGO ledger load cannot mint sealed context  
13. Recovery history load cannot mint sealed context  
14. Ask-queue deserialize untrusted  
15. New+old equal-trust forbidden  
16. SO-only mixed-trust claim must be explicitly proven or denied  
17. Historical row without `tenant_id` not treated as bound  
18. Historical JSON item without tenant field not treated as bound  
19. `processedKeys` global remain unbound until TI-D  
20. Approval consumption keys remain unbound until TI-D  

### Schema / migration walls (21–40)
21. No schema migration without TI-D  
22. No `sessions.tenant_id` without TI-D  
23. No `tasks.tenant_id` without TI-D  
24. No `task_commands` tenant column without TI-D  
25. No `audit_events` tenant column without TI-D  
26. No row backfill  
27. No historical reassignment  
28. No partition tables under C2B alone  
29. No `.hermes` worker repartition  
30. No worker event log rewrite  
31. No durable idempotency rewrite  
32. No AGO key reinterpretation as tenant-trusted  
33. No recovery durable key rewrite  
34. Attempted migrate → `BLOCKED_BY_TI_D`  
35. Attempted backfill → `BLOCKED_BY_TI_D`  
36. Attempted repartition → `BLOCKED_BY_TI_D`  
37. `C2B_SAFE_WITHOUT_TI_D=NO` surfaces stop  
38. Do not modify durable surface under C2 when TI-D required  
39. `app.db` connection pooling by tenant out of C2B (C4/TI-D)  
40. Single shared DB handle remains acknowledged  

### Authority / letter locks (41–60)
41. C2B does not authorize C3  
42. C2B does not authorize C4  
43. C2B does not authorize C5  
44. C2B does not authorize TI-D itself  
45. TI-E remains NOT_AUTHORIZED  
46. TI-F remains NOT_AUTHORIZED  
47. BOG remains CLOSED  
48. Decision D remains NOT_AUTHORIZED  
49. AUTHORITY_EXPANSION = NO  
50. TENANT_ISOLATION_VERIFIED remains NO  
51. REAL_TENANT_MUTATIONS_EXECUTED remains NO  
52. Propagation ≠ authority  
53. Durable bind ≠ tool authz  
54. Durable bind ≠ action authority  
55. No credential mutation  
56. No production tenant create  
57. No Control Center tenant-view implementation  
58. No firewall/network mutation  
59. No standing-authority / merge-policy mutation  
60. C1 remains only sealed constructor source  

### Surface-specific design (61–88)
61. Sessions durable bind requires TI-D  
62. Tasks durable bind requires TI-D  
63. Task_commands durable bind requires TI-D  
64. Audit durable bind requires TI-D  
65. Receipts durable bind requires TI-D  
66. Approval consumptions tenant key requires TI-D  
67. Worker store partition requires TI-D  
68. Worker `processedKeys` partition requires TI-D  
69. Worker events historical reads require TI-D  
70. AGO ledger tenant participation or deny  
71. Recovery history tenant scope requires TI-D  
72. Ask-queue stamp requires TI-D or leave unbound  
73. Execution store requires TI-D  
74. Software-factory store requires TI-D  
75. Scout ledgers require TI-D  
76. Orchestrator ledgers require TI-D  
77. C2B1 pre-TI-D feasibility = NO (mixed-trust)  
78. C2B2 pre-TI-D feasibility = NO  
79. C2B3 pre-TI-D feasibility = NO  
80. C2B4 pre-TI-D feasibility = NO  
81. Dependency graph cannot reach BOG mutation modules  
82. Dependency graph cannot reach standing-authority / merge-policy  
83. No C2B implementation this packet  
84. Stage 605 remains WAITING_HUMAN until separate APPROVE  
85. Silent all-of-C forbidden  
86. Silent all-of-C2 forbidden  
87. C2A PASS cannot auto-open C2B  
88. Human must name C2B (or sub-candidate) explicitly to authorize later work  

---

## Exact next action for Michael

1. **APPROVE** TI-C2B (or a named sub-candidate) for a later implementation, or  
2. **REVISE** this inventory / decision packet, or  
3. **DEFER** TI-C2B (recommended default given **no** `C2B_SAFE_WITHOUT_TI_D=YES` surfaces), and/or route durable work to **TI-D** decisioning  

Rick must **not** implement C2B until separate explicit APPROVE naming **C2B only** (or named sub-candidate). Silent all-of-C / all-of-C2 forbidden.
