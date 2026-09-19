# TI-C3 FINAL HUMAN DECISION PACKET — WORKER / TOOL TENANT AUTHORIZATION

**Status:** `PARKED_HUMAN` — awaiting named Michael decision  
**Stage:** `rick-tenant-isolation-verification-stage1` (sequence 605)  
**Classification:** `SENSITIVE_HUMAN_REQUIRED`  
**Packet class:** FINAL DECISION PACKET (authorization / review only)  
**Prepared:** 2026-09-19 (post TI-C2B PASS/DONE; against CURRENT MAIN)  
**CURRENT_MAIN (analysis base):** `4eb99865ebcd5b189716dc11bb4c460f6551d80f`  
**Prior C2B residual repair:** `#246` @ `bbc7e00` · fingerprint `fp-pr-244`  
**Canonical handoff for this analysis run:**  
`rick/reviews/rick-tenant-isolation-verification-stage1/RICK_HANDOFF__rick-ti-c3-final-decision-packet__postmerge__c3-packet-4eb99865__2026-09-19T18-33-17-000Z.md`

```
TI_C1_STATUS                       = PASS
TI_C2A_STATUS                      = PASS
TI_C2B_STATUS                      = PASS / DONE (fp-pr-244; repair #246)
TI_D6A_STATUS                      = PASS (fp-pr-155)
TI_D6B_STATUS                      = PASS (fp-pr-158)
TI_D6C_STATUS                      = PASS (fp-pr-233)
TI_D6D_STATUS                      = PASS (fp-pr-237)
TI_D6E_STATUS                      = PASS (fp-pr-240)

TI_C3_STATUS                       = NOT_AUTHORIZED
TI_C3_STARTED                      = NO
TI_C3_DECISION_REQUIRED            = YES
TI_C3_PRECONDITIONS                = PASS

TI_C4_STATUS                       = NOT_AUTHORIZED
TI_C4_STARTED                      = NO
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

TI-C3 is **worker / tool tenant authorization enforcement**.

TI-C2B already propagates durable tenant context for NEW writes. TI-C3 must ensure workers, tools, actions, and delegated execution **cannot cross tenant boundaries merely because tenant context exists**.

```
THIS PACKET = REVIEW / AUTHORIZATION ONLY
TI_C3_STATUS = NOT_AUTHORIZED
Packet preparation ≠ authorization
C2A/C2B PASS did NOT authorize C3
Completing this packet does NOT start TI-C3
Do **not** implement TI-C3 from this packet alone.
Named decision required: APPROVE_TI_C3_IMPLEMENTATION | DEFER_TI_C3 | REJECT_TI_C3 | REQUEST_CHANGES
```

### Prerequisite evidence (read-only)

| Artifact | Path |
|---|---|
| TI-C2B DONE | `rick/reviews/rick-tenant-isolation-verification-stage1/TI_C2B_DONE.md` |
| TI-C2B residual repair handoff | `…/RICK_HANDOFF__rick-ti-c2b-residual-repair__postmerge__c2b-residual-246-bbc7e00__2026-09-19T18-25-53-000Z.md` |
| Letter locks | `src/lib/rick-tenant-isolation-propagation/letter-lock.ts` |
| C2A walls | `C2A_AUTHORITY_WALL` / `workerHandoffPropagation` |
| C2B walls | `C2B_AUTHORITY_WALL` / `c2b-durable.ts` / `c2b-hermes-io.ts` |
| Fixture C3 model (not production) | `src/lib/rick-tenant-isolation-verification/authority-boundary.ts` |

---

## 1. TI-C3 purpose (exact)

```
C3_SCOPE =
  Worker/tool tenant authorization enforcement:
  - authorize workers/tools/actions for a specific tenant
  - fail closed on mismatch / forge / stale / missing / conflict
  - prevent authority expansion via spawn/delegation/retry/repair/reclaim/continuation
  - isolate worker memory / execution context by tenant
  - keep BOG / approval / mutation-scope gates; add TENANT AUTH as a hard step

NOT_C3 =
  Durable write propagation (C2B — already DONE)
  Tenant-aware data-access wrappers / resource reads (C4)
  Control Center tenant views (C5)
  Credential changes (E) / production tenant use (F)
```

Hard invariant:

```
A worker/tool may act on tenant-sensitive state ONLY when:
  1. trusted tenant context exists
  2. the worker/tool is authorized for that tenant
  3. requested action is within its role/scope
  4. authority gates permit the action
  5. BOG / approval / mutation-scope gates still pass where applicable

TENANT_CONTEXT_IS_NOT_AUTHORITY = YES
ROLE_IS_NOT_AUTHORITY           = YES
PROVIDER_ACCESS_IS_NOT_AUTHORITY = YES
```

Already encoded walls (must remain true under any future APPROVE):

```
tenantContextEqualsActionAuthority = false
workerHandoffGrantsToolAuthority   = false
durableTenantPersistenceGrantsToolAuthority = false
durablePropagationAuthorizesC3     = false
```

---

## 2. Inventory — worker / tool execution paths (CURRENT MAIN)

Read-only audit of significant surfaces. Counts:

```
WORKER_TOOL_PATHS_FOUND            = 20
FULLY_ENFORCED                     = 0   (tenant-authz for worker/tool)
PARTIALLY_ENFORCED                 = 12  (context/propagation/C2B/walls only)
UNENFORCED                         = 8
HIGH_RISK_GAPS                     = 6
CROSS_TENANT_RISK_FOUND            = YES
```

### Path table

| PATH_ID | COMPONENT | WORKER_OR_TOOL | TENANT_CONTEXT_PRESENT | TENANT_AUTHORIZATION_ENFORCED | AUTHORITY_SOURCE | CAN_CROSS_TENANT | FAIL_CLOSED | IMPLEMENTATION_GAP | RISK_LEVEL |
|---|---|---|---|---|---|---|---|---|---|
| P01 | `rick-workers` createAndAssign | permanent worker assign | PARTIAL (optional) | NO | handoff `grantsToolAuthority:false` | UNKNOWN | PARTIAL | No worker↔tenant authz; context optional | HIGH |
| P02 | `rick-workers` runWorkerTask + handlers | in-process handlers → executeLocal | NO | NO | allowlist at create only | YES | NO | `workerMayInvokeTool` unused on run path | HIGH |
| P03 | `rick-workers` tool-scope | workerMayInvokeTool | NO | NO | allowedTools + autonomy | YES | PARTIAL | Scope ≠ tenant authorization | HIGH |
| P04 | workers store/events (C2B) | durable Hermes | PARTIAL | NO | C2B binding | PARTIAL | PARTIAL | Bind ≠ authz | MED |
| P05 | `rick-execution` runner | runSafeCommand / executeLocal | NO | NO | cmd classifier + roots | YES | PARTIAL | No tenant on spawn cwd/env | HIGH |
| P06 | `rick-core` executeRickTool | full tool registry | NO | NO | autonomy consequence | YES | PARTIAL | Zero tenant on tool path | HIGH |
| P07 | `rick-autonomy` executeToolWithPolicy | all gated tools | NO | NO | consequence + level + AGO | YES | YES* | *fail-closed for policy, not tenant | HIGH |
| P08 | AGO authorizeCore | ordered authorize | NO | NO | approval + BOG + mutation | UNKNOWN | YES* | No TENANT AUTH step | MED |
| P09 | AGO durable ledger (C2B) | claim keys | PARTIAL | NO | namespaced keys | NO if BOUND | PARTIAL | Key namespace ≠ authz | MED |
| P10 | CC task-command + collaboration spawn | planner/dev/qa children | PARTIAL | NO | spawnChildContext | NO if lineage enforced | PARTIAL | Same-tenant only; no authority narrowing | HIGH |
| P11 | CC tasks/approvals JS | UI create / consume | PARTIAL | NO | C2B binding | YES if unbound | PARTIAL | Write bind only | MED |
| P12 | CC auth.js | session / OWNER | NO | NO | password + owner principal | YES | YES for forge | Auth ≠ tenant authz | MED |
| P13 | permanent-agent-team / multi-ai | enqueue / route | PARTIAL | NO | correlation `grantsAuthority:false` | YES if omitted | PARTIAL | Correlation ≠ authz | MED |
| P14 | night-shift spawn/reclaim/resume | NS workers / leases | NO | NO | lease/spawn-gate | YES | NO | Zero tenant on reclaim/resume | HIGH |
| P15 | software-factory store/events | factory | PARTIAL | NO | C2B Hermes IO | PARTIAL | PARTIAL | Partition only | MED |
| P16 | rick-core memory | remember/recall | NO | NO | none | YES | NO | Flat shared `rick-core.json` | HIGH |
| P17 | worker-sandbox-isolation | inspect facade | NO | NO | inspection only | UNKNOWN | N/A | Explicitly ≠ tenant isolation | MED |
| P18 | TI fixtures authority-boundary | fixture authorizeTenantAction | YES | PARTIAL (fixture) | principal.tenantId match | NO in fixture | YES | Not wired to production | LOW |
| P19 | C1 assertAuthorityTenant | framework guard | YES when called | PARTIAL | boundTenantId match | NO when invoked | YES | Smoke/fixture callers only | MED |
| P20 | CC ordered-approval-bridge + BOG | approve hook | NO | NO | AGO + CLOSED BOG | N/A | YES | Correctly locked; not C3 | LOW |

\*Fail-closed for existing non-tenant gates only.

### High-risk gaps (must address under any future APPROVE_TI_C3)

| GAP_ID | SURFACE | GAP |
|---|---|---|
| HRG-C3-01 | Tool invoke (`executeRickTool` → autonomy) | No TENANT AUTH step |
| HRG-C3-02 | Worker run/handlers | No tenant; `workerMayInvokeTool` not on production run path |
| HRG-C3-03 | Shared core memory | Cross-tenant bleed possible |
| HRG-C3-04 | Night-shift spawn/reclaim/resume | Zero tenant binding |
| HRG-C3-05 | Optional context on worker/CC create | Omit ⇒ unbound / no check |
| HRG-C3-06 | Child delegation | Same-tenant lineage only; no tool/role/mutation/BOG narrowing |

Forbidden production module (correctly absent under lock):  
`src/lib/rick-tenant-isolation-worker-authz` (C2A denylist).

---

## 3. Authorization invariant (design)

```
TENANT_CONTEXT_IS_NOT_AUTHORITY  = YES  (encoded; must remain)
ROLE_IS_NOT_AUTHORITY            = YES
PROVIDER_ACCESS_IS_NOT_AUTHORITY = YES

REQUIRED_C3_CHECK =
  trustedContext.ok
  AND workerOrToolAuthorizedFor(tenantId)
  AND actionWithinRoleScope
  AND authorityGates.pass
  AND bog/approval/mutationScope.pass (where applicable)
```

---

## 4. Delegation / spawn safety

| Edge | Current behavior | C3 requirement |
|---|---|---|
| manager → specialist | `spawnChildContext` copies parent tenant; `AUTHENTICATED_IDENTITY` layer | Child must not gain broader tenant/tools/mutation/BOG |
| specialist → temp worker | collaboration rejects cross-tenant child | Same + authority narrowing |
| worker → tool | allowlist/autonomy; no tenant | TENANT AUTH before execute |
| worker → retry/repair/continuation | C2B preserves durable bind when present | Preserve tenant **and** authz grant |
| night-shift reclaim/resume | no tenant | Fail closed or explicit unbound policy |

```
DELEGATION_CAN_INCREASE_AUTHORITY = YES (today — by omission / full process allowlist)
SPAWN_INHERITANCE_MODEL           = C2A same-tenant copy when context present; else none
TENANT_SCOPE_INHERITANCE          = parent tenantId only (when present); no expansion intended; expansion via omit
AUTHORITY_SCOPE_INHERITANCE       = NONE enforced (child can use full available tools)
FAILURE_BEHAVIOR                  = PARTIAL (lineage mismatch rejects; missing context often allows)
```

Required after C3 APPROVE:

```
DELEGATION_CAN_INCREASE_AUTHORITY = NO
child.tenant ⊆ parent.tenant
child.tools  ⊆ parent.tools ∩ workerAllowlist ∩ tenantGrant
child.mutation ⊆ parent.mutation
child.bogAuthority = NEVER
```

---

## 5. Cross-tenant attack / failure cases (design)

| Case | Required default |
|---|---|
| worker A → tenant B | DENY |
| forged tenant id | DENY |
| stale context | DENY |
| missing context | DENY or EXPLICIT_SAFE_UNBOUND path (never silent shared) |
| conflicting context | DENY |
| tool call mismatched tenant | DENY |
| receipt replay under different tenant | DENY |
| retry/repair/continuation/reclaim wrong tenant | DENY |
| shared raw id across tenants | isolated via C2B keys; C3 must not collapse |
| worker memory A used for B | DENY / isolated stores |
| provider response wrong tenant | DENY / drop |

```
CROSS_TENANT_DENIAL_POLICY = FAIL_CLOSED
TENANT_MISMATCH_BEHAVIOR   = DENY + audit
STALE_CONTEXT_BEHAVIOR     = DENY (reuse C1 rejectStaleContext)
MISSING_CONTEXT_BEHAVIOR   = DENY or EXPLICIT_LEGACY_UNBOUND (policy surface); never silent flat shared
FORGED_CONTEXT_BEHAVIOR    = DENY (reuse C1 forge rejection)
```

---

## 6. Tool authorization model

Required pipeline:

```
TOOL EXISTS
→ TOOL SUITABLE
→ TENANT AUTHORIZATION     ← MISSING (C3)
→ AUTHORITY CHECK          ← PARTIAL (AGO/autonomy; not tenant-bound)
→ BOG CHECK                ← PRESENT (CLOSED)
→ APPROVAL CHECK           ← PRESENT
→ MUTATION SCOPE           ← PRESENT (not tenant-bound)
→ EXECUTE
→ VERIFY
→ RECEIPT                  ← PARTIAL
```

```
TOOL_AUTH_PIPELINE_STATUS  = PARTIAL — missing TENANT AUTHORIZATION; authority not tenant-bound
MISSING_ENFORCEMENT_STEPS  = TENANT_AUTHORIZATION; TENANT_BOUND_AUTHORITY; TENANT_BOUND_RECEIPT (full)
```

Current autonomy flow (no tenant):  
`proposal → classify → policy → approval → execute → verify → record`  
(`src/lib/rick-autonomy/enforcement.ts`).

---

## 7. Worker memory / context isolation

| Store | Isolated today? |
|---|---|
| `.hermes/memory/rick-core.json` | NO (flat shared) |
| workers/execution/factory NEW writes | PARTIAL (C2B tenants/ or legacy-unbound/) |
| Worker task in-memory fields | NO tenant authz; optional handoff contextId only |
| Night-shift leases / session | NO tenant |
| Fixture memory | YES (model only) |

```
WORKER_MEMORY_TENANT_ISOLATED = NO
CONTEXT_TENANT_ISOLATED       = PARTIAL (C2A/C2B when context present; many paths omit)
CROSS_TENANT_MEMORY_RISK      = HIGH
IMPLEMENTATION_GAPS           = core memory; NS state; worker run context; tool args without tenant bind
```

---

## 8. C2B compatibility (must preserve)

```
C2B_DURABLE_PROPAGATION_PRESERVED = YES (required; C3 must consume C2B context, not replace)
NO_DEFAULT_TO_RICK                = YES
LEGACY_UNBOUND_NOT_PROMOTED       = YES
D6_HISTORY_UNTOUCHED              = YES
```

C3 must **not**:
- rewrite D6C/D6D/D6E history
- promote LEGACY_UNBOUND → BOUND by guessing
- treat durable bind as tool/action authority
- open BOG or set TENANT_ISOLATION_VERIFIED=YES

---

## 9. C3 / C4 boundary

```
C3_SCOPE =
  Worker/tool tenant authorization enforcement
  (who may act for which tenant; spawn/delegation/tool gates)

C4_SCOPE =
  Tenant-aware access wrappers / data-access enforcement
  (how reads/writes of tenant resources are wrapped)

BOUNDARY_CLEAR = YES
```

Do **not** implement C4 inside C3. Do **not** start C5/E/F.

---

## 10. Read-only CURRENT MAIN audit summary

```
CURRENT_MAIN                       = 4eb99865ebcd5b189716dc11bb4c460f6551d80f
WORKER_TOOL_PATHS_FOUND            = 20
FULLY_ENFORCED                     = 0
PARTIALLY_ENFORCED                 = 12
UNENFORCED                         = 8
HIGH_RISK_GAPS                     = 6
CROSS_TENANT_RISK_FOUND            = YES

C3_MODULE_DIR_PRESENT              = NO (correct under lock)
LETTER_LOCK_C3                     = NOT_AUTHORIZED
IMPLEMENTATION_AUTHORIZED_SCOPE    = C2A_AND_C2B
DRY_RUN_MUTATION                   = NO
```

---

## 11. Deterministic test plan (design only — not implemented)

```
C3_TEST_PLAN_STATUS                = DESIGNED_NOT_IMPLEMENTED
CURRENT_TEST_COVERAGE              = fixture/smoke walls only (C2A/C2B); no production C3 suite
MISSING_TESTS                      = 25
```

Required tests under any future APPROVE:

1. tenant A worker allowed tenant A  
2. tenant A worker denied tenant B  
3. forged tenant id denied  
4. stale context denied  
5. missing context denied or explicit safe-unbound path  
6. conflicting context denied  
7. tool mismatch denied  
8. child worker cannot gain tenant scope  
9. child worker cannot gain authority  
10. retry preserves tenant  
11. repair preserves tenant  
12. continuation preserves tenant  
13. worker reclaim preserves tenant  
14. same raw id isolated across tenants  
15. receipt replay across tenants denied  
16. worker memory isolation  
17. tool receipt tenant binding  
18. BOG still enforced  
19. approval still enforced  
20. mutation scope still enforced  
21. provider access does not imply authority  
22. legacy-unbound not promoted  
23. C2B propagation preserved  
24. D6 history untouched  
25. no authority expansion  

---

## 12. Authority walls (confirmed)

```
TI_C4_STARTED                      = NO
TI_C5_STARTED                      = NO
TI_E_STARTED                       = NO
TI_F_STARTED                       = NO
BOG_CHANGE                         = NO
AUTHORITY_EXPANSION                = NO
CREDENTIAL_CHANGE                  = NO
TENANT_ISOLATION_VERIFIED_SET_YES  = NO
MULTI_AGENT_SYSTEM_COMPLETION_START = NO
```

---

## 13. Human decision

```
TI_C3_DECISION_REQUIRED = YES

OPTIONS:
  APPROVE_TI_C3_IMPLEMENTATION
  DEFER_TI_C3
  REJECT_TI_C3
  REQUEST_CHANGES
```

**Recommendation (non-binding):** Preconditions PASS (C2A/C2B/D6A–E). Cross-tenant worker/tool risk is real and HIGH on several production paths. Prefer `APPROVE_TI_C3_IMPLEMENTATION` only with:
- fail-closed TENANT AUTH on tool + worker run paths
- no authority expansion via spawn
- C2B walls preserved
- C4 not started
- 25-test harness PASS before merge

Packet preparation is **NOT** implementation authorization.

---

## 14. STOP

```
DO NOT IMPLEMENT TI-C3 FROM THIS PACKET
DO NOT START TI-C4 / TI-C5 / TI-E / TI-F
DO NOT OPEN BUSINESS_OPERATIONS_GATE
DO NOT SET TENANT_ISOLATION_VERIFIED = YES
DO NOT START MULTI_AGENT_SYSTEM_COMPLETION
DO NOT MUTATE D6 HISTORY
```

Await named Michael decision string before any C3 source change.
