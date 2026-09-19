# TI-C2B FINAL HUMAN DECISION PACKET — DURABLE TENANT-CONTEXT PROPAGATION

**Status:** `PARKED_HUMAN` — awaiting named Michael decision  
**Stage:** `rick-tenant-isolation-verification-stage1` (sequence 605)  
**Classification:** `SENSITIVE_HUMAN_REQUIRED`  
**Packet class:** FINAL DECISION PACKET (authorization / review only)  
**Prepared:** 2026-09-19 (post TI-D6A–E PASS; against CURRENT MAIN)  
**CURRENT_MAIN (analysis base):** `a5381e54953823161675f527315d9753844e893f` (#242 tip)  
**Dry-run artifact:** `/opt/cursor/artifacts/ti_c2b_final_decision_dry_run.json`  
**Dry-run script:** `scripts/rick-ti-c2b-final-decision-readonly-dry-run.ts`  
**Historical input (superseded inventory):** `TI_C2B_HUMAN_DECISION_PACKET.md` (2026-09-17, pre-TI-D) · `TI_C2B_DEFERRED.md`

```
TI_D6_STATUS                       = PASS
TI_D6A_STATUS                      = PASS (fp-pr-155)
TI_D6B_STATUS                      = PASS (fp-pr-158)
TI_D6C_STATUS                      = PASS (fp-pr-233)
TI_D6D_STATUS                      = PASS (fp-pr-237)
TI_D6E_STATUS                      = PASS (fp-pr-240)
TI_C1_STATUS                       = PASS
TI_C2A_STATUS                      = PASS
TI_C2B_STATUS                      = DEFERRED_BLOCKED_BY_TI_D
TI_C2B_BLOCKER_RESOLVED            = YES
TI_C2B_DECISION_REQUIRED           = YES
TI_C3_STARTED                      = NO
TI_C4_STARTED                      = NO
TI_C5_STARTED                      = NO
TI_E_STARTED                       = NO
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

TI-C2B is **durable tenant-context propagation** — adapters that ensure NEW tenant-sensitive durable writes are either explicitly tenant-bound (via sealed trusted context from TI-C1/C2A) or explicitly `LEGACY_UNBOUND` under allowed compatibility rules.

```
THIS PACKET = REVIEW / AUTHORIZATION ONLY
TI_C2B_STATUS = DEFERRED_BLOCKED_BY_TI_D (until named APPROVE_TI_C2B_IMPLEMENTATION)
TI_C2B_BLOCKER_RESOLVED = YES  ← TI-D (D6A–E) is PASS; prior deferral reason cleared
Packet preparation ≠ authorization
Completing TI-D did NOT authorize C2B
C2A PASS did NOT authorize C2B
Dry-run / read-only analysis does NOT authorize C2B
Do **not** implement or execute TI-C2B from this packet alone.
```

### Prerequisite evidence (read-only links)

| Artifact | Path |
|---|---|
| TI-C1 APPROVED | `rick/reviews/rick-tenant-isolation-verification-stage1/TI_C1_APPROVED.md` |
| TI-C2A CLOSEOUT | `rick/reviews/rick-tenant-isolation-verification-stage1/TI_C2A_CLOSEOUT.md` |
| Prior C2B deferral | `rick/reviews/rick-tenant-isolation-verification-stage1/TI_C2B_DEFERRED.md` |
| TI-D6E PASS handoff | `rick/reviews/rick-tenant-isolation-verification-stage1/RICK_HANDOFF__rick-ti-d6e-live-execution__postmerge__d6e-live-66a72112__2026-09-19T17-29-13-994Z.md` |
| Trusted constructors | `src/lib/rick-tenant-isolation-enforcement/trusted-context.ts` |
| C2A durable wall | `src/lib/rick-tenant-isolation-propagation/durable-wall.ts` |
| Read-only dry-run | `scripts/rick-ti-c2b-final-decision-readonly-dry-run.ts` |

---

## 1. Revalidation against CURRENT MAIN (post-D6)

| Fact | Value |
|---|---|
| CURRENT_MAIN | `a5381e54953823161675f527315d9753844e893f` |
| TI_D6A–E | ALL PASS |
| `.hermes/memory/tenants/` | **ABSENT** |
| `.hermes/memory/legacy-unbound/` | **PRESENT** (D6C/D6D outputs) |
| `app.db` schema v3 `tenant_id` columns | **PRESENT** on tasks/sessions/task_commands/audit_events/receipts/approval_consumptions |
| Live writers populate `tenant_id` | **NO** (still NULL + LEGACY_UNBOUND assert) |
| Live Hermes writers | Still **flat shared** paths (not redirected to partitions) |
| Live AGO keys | Still **raw unscoped** (D6D namespaced copy is snapshot only) |
| D6E | `TENANT_BIND_MUTATIONS=0`; 800 LEGACY_UNBOUND; 51 UNKNOWN_EFFECT |

**Conclusion:** TI-D laid schema + partitions + ledger namespace design + ownership classification. **C2B is now the missing adapter layer for NEW durable writes.** Historical data must remain untouched.

`TI_C2B_PRECONDITIONS = PASS`  
`TI_C2B_BLOCKER_RESOLVED = YES`

---

## 2. Exact propagation contract (per surface)

Dry-run enumerated **22** durable write paths. Summary counts:

```
DURABLE_WRITE_PATHS_FOUND          = 22
TENANT_AWARE_PATHS                 = 0
UNTENANTED_PATHS                   = 12
LEGACY_UNBOUND_PATHS               = 5
AMBIGUOUS_PATHS                    = 5
HIGH_RISK_GAPS                     = 10
```

### 2.1 High-risk gaps (must address under any future C2B APPROVE)

| COMPONENT | WRITE_PATH | CURRENT_TENANT_SOURCE | EXPECTED_DURABLE_FIELD | IMPLEMENTATION_GAP |
|---|---|---|---|---|
| cc_sessions | `app.db::sessions` | NONE | sealed context OR LEGACY_UNBOUND | Populate on NEW rows only |
| cc_tasks | `app.db::tasks` | NONE | sealed context OR LEGACY_UNBOUND | Wire createTask; no default-to-rick |
| cc_task_commands | `app.db::task_commands` | NONE | preserve on repair/resume | Propagate + fail closed on conflict |
| cc_approval_consumptions | `app.db::approval_consumptions` | NONE | tenant-prefixed key | Namespace NEW consumptions |
| hermes_workers_store | `.hermes/memory/workers/store.json` | NONE | tenants/{id}/ or legacy-unbound/ | Redirect off flat |
| hermes_workers_events | `…/workers/events.jsonl` | NONE | partitioned JSONL | Redirect emitWorkerEvent |
| hermes_execution_store | `…/execution/store.json` | NONE | partitioned | Stop dual-truth flat writes |
| hermes_execution_events | `…/execution/events.jsonl` | NONE | partitioned | Redirect emitExecutionEvent |
| hermes_software_factory_store | `…/software-factory/store.json` | NONE | partitioned | Redirect factory persistence |
| ago_durable_ledger_live | `rick-ordered-execution-claims.json` | raw key | `tenant/{id}::` or `legacy-unbound::` | Live writer still flat |

Full per-surface rows (COMPONENT / WRITE_PATH / CURRENT_TENANT_SOURCE / CURRENT_DURABLE_FIELD / EXPECTED_DURABLE_FIELD / TENANT_REQUIRED / LEGACY_UNBOUND_ALLOWED / MISSING_TENANT_BEHAVIOR / CROSS_TENANT_RISK / IMPLEMENTATION_GAP) are in the dry-run JSON `surfaces[]`.

---

## 3. Trusted source of tenant id

| SOURCE | TRUST_LEVEL | EPHEMERAL_OR_DURABLE | CAN_AUTHORITATIVELY_BIND_TENANT | REQUIRES_VALIDATION | FAILURE_BEHAVIOR |
|---|---|---|---|---|---|
| `createSingleOperatorContext` (sealed) | TRUSTED_INTERNAL_SINGLE_OPERATOR | EPHEMERAL_UNTIL_C2B_PERSIST | YES_FOR_NEW_WRITES_ONLY | YES | DENY |
| `createTenantContext` (sealed) | TRUSTED_INTERNAL_TENANT | EPHEMERAL_UNTIL_C2B_PERSIST | YES_FOR_NEW_WRITES_ONLY | YES | DENY |
| `bindAuthenticatedIngress` → sealed | TRUSTED_AFTER_AUTH | EPHEMERAL | YES_FOR_NEW_WRITES_ONLY | YES | REJECT forge keys |
| operator identity / process env / ALS | UNTRUSTED_FOR_DURABLE | N/A | NO | N/A | FORBIDDEN |
| filename / path alone | INSUFFICIENT (TI-D5) | N/A | NO | N/A | remain LEGACY_UNBOUND |
| `DEFAULT_TENANT_NAMESPACE="rick"` without constructor | FORBIDDEN_AS_DURABLE_DEFAULT | N/A | NO | N/A | no default-to-rick |
| user-controlled JSON `tenant_id` | UNTRUSTED | N/A | NO | MUST re-enter constructor | DESERIALIZED_UNTRUSTED / DENY |

### Hard rules (locked)

```
do not infer tenant from operator identity
do not default missing tenant to "rick"
do not use process-global tenant as durable proof
do not use filename/path as ownership proof
do not silently promote legacy-unbound data
do not accept tenant id from untrusted user-controlled fields without validation
```

---

## 4. Durable propagation invariant

```
DURABLE_PROPAGATION_INVARIANT =
  Any NEW tenant-sensitive durable write after TI-C2B must be either:
  (A) explicitly tenant-bound using sealed TrustedTenantSecurityContext
  OR
  (B) explicitly LEGACY_UNBOUND / unbound under allowed compatibility rules
  It must NEVER silently become shared/unscoped.

DEFAULT_MISSING_TENANT_BEHAVIOR =
  FAIL_CLOSED for high-risk (AGO claims, approval consumptions, cross-tenant resume);
  else explicit LEGACY_UNBOUND label — never default-to-rick.

LEGACY_COMPATIBILITY_POLICY =
  Historical D6C/D6D/D6E artifacts remain LEGACY_UNBOUND / UNKNOWN_EFFECT;
  C2B must not silently promote or rebind.

CROSS_TENANT_FAIL_CLOSED_POLICY =
  Conflicting/stale tenant on retry/repair/resume → reject;
  RECONCILE_REQUIRED; no blind retry.
```

---

## 5. CURRENT MAIN audit (read-only)

```
DURABLE_WRITE_PATHS_FOUND          = 22
TENANT_AWARE_PATHS                 = 0
UNTENANTED_PATHS                   = 12
LEGACY_UNBOUND_PATHS               = 5
AMBIGUOUS_PATHS                    = 5
HIGH_RISK_GAPS                     = 10
DRY_RUN_MUTATION                   = NO
```

**Implementation gaps (summary):** live writers ignore post-D6 partitions; `app.db` columns unused; live AGO un-namespaced; C2A `refuseDurableTenantPersist` still blocks honest binds while stores stay globally shared; large out-of-D6C flat Hermes cluster remains unscoped.

---

## 6. D6C / D6D / D6E compatibility

```
D6C_PARTITION_COMPATIBLE           = YES
D6D_LEDGER_NAMESPACE_COMPATIBLE    = YES
D6E_RECONCILIATION_COMPATIBLE      = YES
```

### Explicit proofs (C2B must preserve)

| Requirement | Proof / rule |
|---|---|
| New writes do not reintroduce shared flat Hermes as sole sink | C2B redirects NEW writes to `tenants/{id}/` or `legacy-unbound/` |
| New ledger keys do not lose tenant prefixing | NEW AGO keys use `tenant/{id}::` or `legacy-unbound::` |
| Legacy-unbound historical data not silently rebound | C2B forbids D6E-style ownership guessing; history immutable |
| 51 UNKNOWN_EFFECT AGO records remain historical and untouched | Read-only preserve D6D output; no replay / COMPLETE inference |
| No historical migration replay | C2B ≠ D6C/D6D/D6E re-run; markers remain complete |

D6E inventory still holds on CURRENT MAIN: `TOTAL=851`, `PROVEN=0`, `LEGACY_UNBOUND=800`, `UNKNOWN_EFFECT=51`, `AUTO_BINDABLE=0`.

---

## 7. Retry / repair / crash paths

For every path below, post-C2B requirement:

| PATH | TENANT_CONTEXT_PRESERVED | DURABLE_BINDING_PRESERVED | CROSS_TENANT_SWITCH_POSSIBLE | FAIL_CLOSED |
|---|---|---|---|---|
| normal write | REQUIRED_AFTER_C2B | REQUIRED_AFTER_C2B | MUST_BE_NO | YES |
| retry | REQUIRED_AFTER_C2B | REQUIRED_AFTER_C2B | MUST_BE_NO | YES |
| repair | REQUIRED_AFTER_C2B | REQUIRED_AFTER_C2B | MUST_BE_NO | YES |
| resume | REQUIRED_AFTER_C2B | REQUIRED_AFTER_C2B | MUST_BE_NO | YES |
| worker reclaim | REQUIRED_AFTER_C2B | REQUIRED_AFTER_C2B | MUST_BE_NO | YES |
| process restart | REQUIRED_AFTER_C2B | REQUIRED_AFTER_C2B | MUST_BE_NO | YES |
| continuation event | REQUIRED_AFTER_C2B | REQUIRED_AFTER_C2B | MUST_BE_NO | YES |
| duplicate request | REQUIRED_AFTER_C2B | REQUIRED_AFTER_C2B | MUST_BE_NO | YES |
| idempotent replay | REQUIRED_AFTER_C2B | REQUIRED_AFTER_C2B | MUST_BE_NO | YES |
| crash-after-claim | REQUIRED_AFTER_C2B | REQUIRED_AFTER_C2B | MUST_BE_NO | YES |
| crash-after-write | REQUIRED_AFTER_C2B | REQUIRED_AFTER_C2B | MUST_BE_NO | YES |
| RECONCILE_REQUIRED | REQUIRED_AFTER_C2B | REQUIRED_AFTER_C2B | MUST_BE_NO | YES |

**Current gap:** most paths have no durable tenant to preserve — C2B must add binding and preserve it.

---

## 8. Worker / tool boundary (C2B vs C3)

```
C2B_SCOPE =
  Durable tenant-context propagation adapters for NEW writes;
  preserve historical unbound; no tool/worker authorization enforcement.

C3_SCOPE =
  Worker/tool authorization enforcement (AGO consume, tool gates, worker policy).

BOUNDARY_CLEAR = YES
```

Do **not** implement TI-C3 in C2B.

---

## 9. Deterministic test plan (design only — not implemented)

```
C2B_TEST_PLAN_STATUS               = DESIGNED_NOT_IMPLEMENTED
CURRENT_COVERAGE                   = 0
MISSING_TESTS                      = 23
```

Required tests:

1. trusted tenant durable write  
2. missing tenant fails closed or LEGACY_UNBOUND per policy  
3. no default-to-rick  
4. two tenants produce isolated durable records  
5. same raw key under two tenants does not collide  
6. task/session durable propagation  
7. worker durable propagation  
8. Hermes write propagation  
9. ledger propagation  
10. receipt propagation  
11. audit-event propagation  
12. retry preserves tenant  
13. repair preserves tenant  
14. process restart preserves tenant  
15. continuation preserves tenant  
16. duplicate request remains same tenant  
17. stale tenant context rejected  
18. conflicting tenant context rejected  
19. legacy-unbound remains unbound  
20. D6C/D6D/D6E historical data untouched  
21. UNKNOWN AGO records untouched  
22. no cross-tenant leakage  
23. no authority expansion  

---

## 10. Authority walls

```
TI_C3_STARTED                      = NO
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

## 11. Human decision

```
TI_C2B_DECISION_REQUIRED           = YES
```

### OPTIONS

| Option | Meaning |
|---|---|
| **APPROVE_TI_C2B_IMPLEMENTATION** | Authorize durable propagation adapters per this packet (NEW writes only; history untouched; walls intact) |
| **DEFER_TI_C2B** | Keep deferred; no implementation |
| **REJECT_TI_C2B** | Reject this design; require revision |
| **REQUEST_CHANGES** | Packet incomplete / incorrect — revise before decide |

```
Packet preparation is NOT implementation authorization.
Approving does NOT open BOG, set TENANT_ISOLATION_VERIFIED=YES,
start C3–C5, TI-E/F, or Multi-Agent System Completion.
```

---

## 12. Explicitly NOT authorized

```
NO TI-C2B implementation from this packet alone
NO TI-C3 / C4 / C5
NO TI-E / TI-F
NO BOG open / Decision D
NO TENANT_ISOLATION_VERIFIED=YES
NO Multi-Agent System Completion
NO historical D6C/D6D/D6E re-run
NO UNKNOWN AGO replay
NO silent rick binding / ownership guessing
NO authority expansion / credential changes
```

---

## RETURN (packet stamp)

```
CURRENT_MAIN                       = a5381e54953823161675f527315d9753844e893f

TI_D6_STATUS                       = PASS
TI_C2A_STATUS                      = PASS

TI_C2B_PRECONDITIONS               = PASS
TI_C2B_BLOCKER_RESOLVED            = YES

DURABLE_WRITE_PATHS_FOUND          = 22
TENANT_AWARE_PATHS                 = 0
UNTENANTED_PATHS                   = 12
LEGACY_UNBOUND_PATHS               = 5
AMBIGUOUS_PATHS                    = 5
HIGH_RISK_GAPS                     = 10

D6C_PARTITION_COMPATIBLE           = YES
D6D_LEDGER_NAMESPACE_COMPATIBLE    = YES
D6E_RECONCILIATION_COMPATIBLE      = YES

C2B_TEST_PLAN_STATUS               = DESIGNED_NOT_IMPLEMENTED
MISSING_TESTS                      = 23

TI_C2B_STATUS                      = DEFERRED_BLOCKED_BY_TI_D
TI_C2B_DECISION_REQUIRED           = YES

STAGE_605_STATUS                   = PARKED_HUMAN
TENANT_ISOLATION_VERIFIED          = NO

STOP.
DO NOT IMPLEMENT TI-C2B.
```
