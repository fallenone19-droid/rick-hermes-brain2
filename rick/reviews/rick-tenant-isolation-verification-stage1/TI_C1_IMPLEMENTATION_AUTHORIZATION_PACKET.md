# TI-C1 IMPLEMENTATION AUTHORIZATION PACKET

**Status:** WAITING_HUMAN — authorization packet only; **do not implement**  
**Stage:** `rick-tenant-isolation-verification-stage1` (sequence 605)  
**Subject:** TI-C1 — Tenant Context Enforcement Framework  
**Classification:** SENSITIVE_HUMAN_REQUIRED  
**Prepared:** 2026-09-17  
**Prerequisite:** TI-A APPROVED · TI-B PASS (PR #99) · PR #100 closeout · PR #101 TI-C C1–C5 packet MERGED on main  

```
TI_A_DESIGN                         = APPROVED
TI_B_VERIFICATION_TOOLING           = APPROVED
TI_B_IMPLEMENTATION_RESULT          = PASS
TI_C_LIVE_ENFORCEMENT               = WAITING_HUMAN
TI_C1_CONTEXT_FRAMEWORK             = WAITING_HUMAN
TI_C2_PROPAGATION                   = NOT_AUTHORIZED
TI_C3_WORKER_TOOL_AUTHORIZATION     = NOT_AUTHORIZED
TI_C4_RESOURCE_ACCESS_WRAPPERS      = NOT_AUTHORIZED
TI_C5_CONTROL_CENTER_TENANT_VIEWS   = NOT_AUTHORIZED
TI_D_DATA_MIGRATION                 = NOT_AUTHORIZED
TI_E_CREDENTIAL_CHANGES             = NOT_AUTHORIZED
TI_F_PRODUCTION_TENANT_USE          = NOT_AUTHORIZED
TENANT_ISOLATION_VERIFIED           = NO
IMPLEMENTATION_STARTED              = NO
REAL_TENANT_MUTATIONS_EXECUTED      = NO
BUSINESS_OPERATIONS_GATE            = CLOSED
GATE_OPEN_DECISION_C                = KEEP_CLOSED
LIVE_AUTHORITY_DECISION_D           = NOT_AUTHORIZED
AUTHORITY_EXPANSION                 = NO
```

This packet does **not** authorize C1 implementation.  
Approving this packet later authorizes **C1 only** — not C2–C5, not TI-D/E/F, not BOG, not Decision D.

---

## 0. Why this packet exists

PR #101 landed the revised TI-C C1–C5 authorization framework. Michael must next decide whether to authorize **TI-C1 alone**: the canonical tenant security-context framework and validation primitives.

C1 is the foundation. C2–C5 wire it into live paths. Silent all-of-C remains forbidden.

---

## 1. C1 purpose

C1 may establish:

- tenancy mode model
- canonical immutable tenant security context
- trusted context construction
- fail-closed validation
- context mismatch detection
- authority-context binding (as a field / provenance — not business action authority)
- legacy `SINGLE_OPERATOR` compatibility
- denial / error model
- evidence / receipt model
- read-only verification hooks
- reusable guards (defined, not broadly wired)

C1 is **not** broad tenant enforcement across workers, queues, tools, data CRUD, or Control Center views.

---

## 2. C1 allowed scope

If later APPROVED, C1 may:

1. Add a **new bounded module** under `src/lib/rick-tenant-isolation-enforcement/` (see §15).
2. Define types, mode resolution, trusted constructors, validation, mismatch codes, provenance, guards, receipts, read-only facade, dependency-graph tests.
3. Add deterministic unit/smoke tests for the module itself.
4. Add **minimal** self-proof integration only where required to prove C1 works **without** changing broad runtime behavior (e.g., test-only harness or read-only facade consumed by existing TI-B status surfaces — no live task/worker/tool wiring).
5. Reuse TI-B verification lib **read-only** (labels, fixtures, composite truth). Must not turn TI-B into a YES-certifier.
6. Document denial codes and receipt shapes.

---

## 3. C1 forbidden scope

C1 must **not**:

| Forbidden | Belongs to |
|---|---|
| Wire context into task queues / job propagation | C2 |
| Bind at CC ingress for all requests / sessions | C2 |
| Enforce on worker spawn / child workers / resume | C2/C3 |
| Enforce on all tool calls / AGO / mutation-scope / action-verification | C3 |
| Wrap all data CRUD / FS / memory / audit accessors | C4 |
| Add Control Center tenant-scoped views / filters | C5 |
| Alter production schemas / migrate rows / repartition `.hermes` | TI-D |
| Create/rotate credentials / vaults / inspect secrets | TI-E |
| Create production tenants / onboarding / customer use | TI-F |
| Open BOG / authorize Decision D / change standing authority / merge policy | Authority hard wall |
| Set `TENANT_ISOLATION_VERIFIED=YES` | Separate human acceptance |
| Enable `MULTI_TENANT_ENFORCEMENT` in production by default | Mode model |

Any requirement that needs those → leave **NOT_AUTHORIZED** / `BLOCKED_BY_TI_D` / `BLOCKED_BY_TI_E` / next letter — do not smuggle.

---

## 4. Tenancy mode model

Canonical modes:

```
SINGLE_OPERATOR
MULTI_TENANT_ENFORCEMENT
```

Rules:

1. Current Rick remains **`SINGLE_OPERATOR` by default**.
2. Multi-tenant mode must **never self-enable**.
3. Caller-controlled input cannot enable mode (HTTP body, query, headers, worker self-select, tool args).
4. An arbitrary config string alone cannot grant multi-tenant authority.
5. No public / user-facing casual toggle in Control Center under C1.
6. Mode must come from a **trusted internal authority boundary** (internal config + durable human authorization recorded separately — design only in C1; production flip remains gated).
7. Unknown mode → **fail closed** (`TENANCY_MODE_INVALID`).
8. Do **not** change current production / customer behavior under C1. Default path stays single-operator compatible.

---

## 5. Legacy `"rick"` namespace

Current: `DEFAULT_TENANT_NAMESPACE = "rick"` (TI-B / identity labeling).

Lock:

- Legacy **`SINGLE_OPERATOR` context only**.
- Never a fallback multi-tenant authorization.
- Missing tenant in `MULTI_TENANT_ENFORCEMENT` → fail closed.
- Unknown tenant → fail closed.
- Ambiguous tenant → fail closed.
- Caller supplying `"rick"` must **not** gain multi-tenant authority.
- If `SINGLE_OPERATOR` uses an internal legacy context, it is constructed **only** by trusted internal code (`createSingleOperatorContext` or equivalent) — not from request body / query / worker self-select.

---

## 6. Canonical tenant security context

One immutable structure containing at least:

```
tenancyMode
tenantId
principalId
userId
organizationId?     # optional
sessionId?          # optional
taskId?             # optional
runId?              # optional
workerId?           # optional
resourceId?         # optional
authorityContext    # provenance / decision source bind — NOT free-form caller override
issuedAt
provenance
contextId
```

Optional if useful and bounded:

```
parentContextId?
requestId?
correlationId?
```

### Distinct layers (not interchangeable)

| Layer | Meaning |
|---|---|
| `AUTHENTICATED_IDENTITY` | Who authenticated (user/session/principal identity facts) |
| `TENANT_AUTHORIZATION` | Which tenant the principal is authorized to act within |
| `ACTION_AUTHORITY` | Whether a specific business/security action is allowed (BOG, Decision D, AGO, etc.) |

Rules:

- Authentication ≠ tenant authorization.
- Tenant authorization ≠ action authority.
- Role ≠ authority.
- Context creation ≠ granting action authority.
- Context creation does **not** open BOG.
- Context creation does **not** authorize Decision D.

---

## 7. Trusted context construction

Exact trusted constructors (names illustrative; implement to match):

```
createSingleOperatorContext(...)
createTenantContext(...)
```

Requirements:

1. No arbitrary object casting into trusted context.
2. Runtime validation on all construction paths.
3. Provenance recorded (who/what constructed; source boundary).
4. Caller data does **not** become trusted automatically.
5. Context creation does **not** grant action authority.
6. Context creation does **not** open BOG.
7. Context creation does **not** authorize Decision D.
8. External / untrusted paths cannot forge legacy `SINGLE_OPERATOR` context.
9. Prefer branded / opaque types or sealed objects so plain POJOs fail validation.

---

## 8. Context immutability

Once constructed, tenant security context must not be mutable.

Protect at minimum:

- `tenantId`
- `tenancyMode`
- `principalId`
- `authorityContext`
- resource binding (`resourceId` and related binds)
- `provenance`

Forbidden patterns:

- `currentTenant` process global
- mutable singleton tenant
- ambient process-global tenant context
- in-place tenant switching
- mid-request mutation of protected fields

Context changes require a **NEW** validated context with explicit relationship to the prior context (`parentContextId` / provenance chain if supported). No in-place switch.

---

## 9. Context mismatch / denial model

Explicit failures (fail closed; never fall back to shared access):

```
TENANT_CONTEXT_MISSING
TENANT_CONTEXT_UNKNOWN
TENANT_CONTEXT_AMBIGUOUS
TENANT_CONTEXT_MISMATCH
TENANCY_MODE_INVALID
PRINCIPAL_TENANT_MISMATCH
AUTHORITY_TENANT_MISMATCH
RESOURCE_TENANT_MISMATCH
CONTEXT_PROVENANCE_INVALID
CONTEXT_STALE
RECONCILE_REQUIRED
```

Additional validation denials as needed (malformed IDs, cast failures) must map to fail-closed codes — never silent coerce.

Never:

- fall back to shared access
- fall back to `"rick"` in `MULTI_TENANT_ENFORCEMENT`
- invent a tenant when missing

---

## 10. C1 vs C2–C5 hard wall

C1 **may define** reusable guards such as:

```
requireTenantContext(...)
assertTenantMatch(...)
assertResourceTenant(...)
assertAuthorityTenant(...)
validateTenantContext(...)
```

C1 **must not** broadly wire them into:

- task queues
- job propagation
- worker spawn
- child workers
- all tool calls
- all data CRUD
- filesystem access
- memory retrieval
- Control Center tenant views

Those are future C2–C5.

**Minimal integration only** where necessary to prove C1 itself works without changing broad runtime behavior.

---

## 11. TI-D hard wall

C1 must not:

- alter production schemas
- add/migrate tenant columns
- rewrite historical records
- repartition `.hermes`
- migrate memory / logs / recovery artifacts
- touch customer data

Any such requirement → **`BLOCKED_BY_TI_D`**.

---

## 12. TI-E hard wall

C1 must not:

- create tenant credentials
- rotate credentials
- change secret storage
- create per-tenant vaults
- inspect secret values
- change provider scopes

Any such requirement → **`BLOCKED_BY_TI_E`**.

---

## 13. Authority hard wall

C1 must not modify:

- `BUSINESS_OPERATIONS_GATE`
- `GATE_OPEN_DECISION_C`
- `LIVE_AUTHORITY_DECISION_D`
- standing authority
- auto-approval policy
- merge policy
- security authority semantics

```
Context ≠ authority
Tenant authorization ≠ business action authority
Role ≠ authority
Authentication ≠ tenant authorization
```

---

## 14. Dependency graph boundary

Proposed C1 module must **not** depend on:

- DB migration writers
- tenant provisioning
- credential mutation
- firewall / network mutation
- BOG mutation
- Decision D mutation
- standing authority
- customer onboarding
- money / spend
- publishing
- destructive recovery

Require **dependency / import graph tests** (same pattern as TI-B `dependency-graph.ts` + denylist).

Forbidden reachability examples (relative paths):

```
src/lib/rick-business-operations-gate/gate-state.ts
src/lib/rick-development-supervisor/standing-authority.ts
src/lib/rick-dev-orchestrator/auto-approval-policy.ts
src/lib/rick-dev-orchestrator/merge-policy.ts
src/lib/rick-cyber/firewall-manager.ts
src/lib/rick-cyber/firewall-enforce.ts
```

TI-B verification lib may be imported read-only for fixtures/labels — not for mutation or YES-certification.

---

## 15. Proposed files (future — do not create this run)

Repo convention: `src/lib/rick-<domain>/` with `types.ts`, focused modules, `index.ts`, optional `read-only-facade.ts` / `dependency-graph.ts`, plus `scripts/rick-*-smoke.ts` and colocated tests under `src/lib/...` or repo test layout.

Proposed **new** bounded module (illustrative; exact names may tighten at implement time):

```
src/lib/rick-tenant-isolation-enforcement/
  types.ts
  tenancy-mode.ts
  tenant-context.ts
  trusted-context.ts
  validation.ts
  mismatch.ts
  provenance.ts
  guards.ts
  receipts.ts
  read-only-facade.ts
  dependency-graph.ts
  index.ts
```

Likely accompanying (still C1-only):

```
scripts/rick-tenant-isolation-enforcement-c1-smoke.ts
# + deterministic unit tests colocated / under existing test runner conventions
```

### Explicitly out of C1 file scope

```
control-center/lib/tasks.js              # C2/C4
control-center/lib/task-command.js       # C2/C3
control-center/server.js                 # C2/C5 binders
src/lib/rick-workers/*                   # C2/C3
src/lib/rick-agent-collaboration/*       # C2/C3
src/lib/rick-autonomy/enforcement.ts     # C3
src/lib/rick-approval-gate-ordering/*    # C3
src/lib/rick-mutation-scope/*            # C3
src/lib/rick-action-verification/*       # C3
src/lib/rick-memory-curator/*            # C4
# production migration / credential vault writers
```

**This run creates none of these implementation files.**

---

## 16. C1 acceptance test plan (≥70 deterministic tests)

Design list for a future C1 implementation PR. Count = **75**.

### Tenancy mode (1–5)

1. `SINGLE_OPERATOR` is default  
2. `MULTI_TENANT_ENFORCEMENT` cannot self-enable  
3. Caller cannot enable MT mode  
4. Unknown tenancy mode fails closed  
5. Config string alone does not grant MT authority  

### Trusted construction & provenance (6–14)

6. Trusted internal constructor required  
7. Tenant context requires valid provenance  
8. Arbitrary cast/object cannot become trusted context  
9. Missing tenant fails in MT mode  
10. Unknown tenant fails  
11. Ambiguous tenant fails  
12. `"rick"` does not authorize missing MT tenant  
13. Trusted `SINGLE_OPERATOR` legacy context allowed  
14. External caller cannot forge legacy context  

### Immutability (15–24)

15. `tenantId` immutable  
16. `tenancyMode` immutable  
17. `principalId` immutable  
18. `authorityContext` immutable  
19. Provenance immutable  
20. Resource binding immutable  
21. No `currentTenant` global  
22. No mutable tenant singleton  
23. Context replacement requires new context  
24. Replacement records parent/provenance if supported  

### Authority layering (25–30)

25. Context creation does not grant action authority  
26. Context creation does not open BOG  
27. Context creation does not authorize Decision D  
28. Authentication ≠ tenant authorization  
29. Tenant authorization ≠ action authority  
30. Role ≠ authority  

### Mismatch / deny (31–37)

31. Principal/tenant mismatch denied  
32. Authority/tenant mismatch denied  
33. Resource/tenant mismatch denied  
34. Context provenance invalid denied  
35. Stale context denied  
36. Context mismatch never falls back shared  
37. Missing context never falls back `"rick"` in MT mode  

### Guards (38–41)

38. Guard accepts correct tenant  
39. Guard rejects sibling tenant  
40. Resource guard rejects sibling resource  
41. Authority guard rejects sibling authority  

### Identity / receipts (42–49)

42. Context ID deterministic/unique as designed  
43. Provenance retained in receipt  
44. Denial receipt contains safe reason  
45. Denial receipt contains tenant provenance  
46. Denial receipt leaks no secrets  
47. Malformed tenant ID rejected  
48. Malformed principal rejected  
49. Malformed authority context rejected  

### Fixtures & non-production (50–52)

50. Fixture tenant works in tests  
51. Fixture tenant cannot become production tenant  
52. C1 makes no production tenant  

### Hard walls / side effects (53–61)

53. C1 performs no DB migration  
54. C1 modifies no customer data  
55. C1 creates no credential  
56. C1 rotates no credential  
57. C1 reads no secret value  
58. C1 changes no network/security infra  
59. C1 changes no BOG state  
60. C1 changes no Decision D  
61. C1 changes no standing authority  

### Letter / status locks (62–70)

62. C1 does not authorize C2  
63. C1 does not authorize C3  
64. C1 does not authorize C4  
65. C1 does not authorize C5  
66. C1 does not authorize TI-D  
67. C1 does not authorize TI-E  
68. C1 does not authorize TI-F  
69. `TENANT_ISOLATION_VERIFIED` remains `NO`  
70. `REAL_TENANT_MUTATIONS_EXECUTED` remains `NO`  

### Architecture-specific additions (71–75)

71. Dependency graph cannot reach BOG mutation modules  
72. Dependency graph cannot reach standing-authority / merge-policy / auto-approval-policy  
73. Dependency graph cannot reach firewall-manager / firewall-enforce  
74. Public C1 API exports no process-global setter for tenant  
75. Mode resolver rejects empty / whitespace / unknown tokens fail-closed  

**TI_C1_TEST_COUNT = 75** (design list).

---

## 17. Future C1 implementation review (if later authorized)

- One canonical C1 implementation PR  
- Deterministic tests (≥75 as listed; may grow)  
- Security regressions  
- LIVE OpenAI Development Supervisor review  
- Exact diff-hash binding (`REVIEWED_DIFF_HASH == FINAL_DIFF_HASH == CURRENT_PR_DIFF_HASH`)  
- No source changes after APPROVE  
- `SENSITIVE_HUMAN_REQUIRED`  
- `AUTO_MERGE = false`  
- **HUMAN MERGE only**

---

## 18. Merge policy

```
CLASSIFICATION = SENSITIVE_HUMAN_REQUIRED
AUTO_MERGE = false
```

Require: deterministic tests · security regressions · LIVE OpenAI APPROVE · exact hash bind · **HUMAN MERGE**.

---

## 19. Relationship to TI-C packet (PR #101)

- `TI_C_IMPLEMENTATION_AUTHORIZATION_PACKET.md` remains the parent C1–C5 framework.  
- This file is the **C1-only** implementation authorization packet Michael reviews next.  
- Approving C1 does **not** approve C2–C5.  
- `TI_C_LIVE_ENFORCEMENT` stays `WAITING_HUMAN` until human names further letters; C1 approval alone advances `TI_C1_CONTEXT_FRAMEWORK` only.

---

## Exact next action for Michael

**Michael reviews TI-C1 implementation authorization packet and decides APPROVE / REVISE / DEFER.**

Rick must **not** implement C1 (or C2–C5 / TI-D/E/F) until explicit APPROVE for C1.
