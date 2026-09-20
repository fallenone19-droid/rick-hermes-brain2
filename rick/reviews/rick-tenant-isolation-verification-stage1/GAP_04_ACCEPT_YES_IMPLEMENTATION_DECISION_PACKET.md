# GAP-04 ACCEPT→YES IMPLEMENTATION — DECISION PACKET ONLY

**Status:** `PARKED_HUMAN` — implementation decision packet ONLY (not implemented)  
**Stage:** `rick-tenant-isolation-verification-stage1` (sequence 605)  
**Classification:** `SENSITIVE_HUMAN_REQUIRED`  
**Prepared:** 2026-09-20T13:20:00Z  
**CANONICAL_REPO:** `michael-hall/rick-hermes-brain2`  
**CURRENT_MAIN:** `7113727cccad8d70e0e6b1a1c1896ff980c53099`  
**THIS_PACKET:** `GAP_04_ACCEPT_YES_IMPLEMENTATION_DECISION_ONLY`

```
GAP_04_IMPLEMENTATION_STARTED      = NO
ACCEPT_TENANT_ISOLATION_VERIFIED   = NOT_AUTHORIZED
TENANT_ISOLATION_VERIFIED          = NO
BUSINESS_OPERATIONS_GATE           = CLOSED
LIVE_AUTHORITY_DECISION_D          = NOT_AUTHORIZED
MULTI_AGENT_SYSTEM_COMPLETION_STARTED = NO
FINAL_ACCEPTANCE_READY             = NO
```

---

## Part A — PR #276 postmerge verify (PASS)

| Check | Result |
|---|---|
| Canonical repo | `michael-hall/rick-hermes-brain2` |
| CURRENT_MAIN | `7113727cccad8d70e0e6b1a1c1896ff980c53099` |
| PR #276 merged | **YES** (merge commit; parents `af3e3b9` + `c35c1ed`) |
| Merged reviewed tip | **YES** — `c35c1ed88dacc3b87ca666ab546d601f09480d22` is 2nd parent + ancestor |
| Reviewed content vs tip | **IDENTICAL** for durable ACCEPT files / gap03-residuals / GAP-03 scripts |
| OPENAI_REVIEW_ID | `sup_901af078c37c6a3c` **APPROVE** |
| REVIEWED_DIFF_HASH | `97f289ef44c9358cad0446215364e21c799a707f0a0d9a613b36e3dfa2e46d31` |
| Recomputed `af3e3b9...c35c1ed` hash | **MATCH PASS** |
| OPENAI_REVIEW_BINDING_VERIFIED | **YES** |

### Durable GAP-03 on main

| Id | Status |
|---|---|
| `hermes_host_runtime` | **ACCEPTED** |
| `hermes_flat_historical_residue` | **ACCEPTED** |
| `audit_logs` | **ACCEPTED** |
| `tool_registries` | **ACCEPTED** |
| `transport_metadata` | **ACCEPTED** |
| `monitoring_history` | **DEFERRED_NOT_CONFIGURED** |
| `recovery_artifacts` | **DEFERRED_NOT_CONFIGURED** |
| `hermes_tree` | **PENDING** / `SHARED_BUT_SCOPED` / live blocker **NO** |

```
GAP_03_DURABLE_STATE_ON_MAIN       = YES
COMPOSITE_RESULT                   = PASS
LIVE_COMPOSITE_EVIDENCE            = PASS
LIVE_SHARED_UNSCOPED_BLOCKERS      = NONE
tenantIsolationVerified            = false
FINAL_SECURITY_REGRESSION_STATUS   = PASS
GAP_03_TEST_STATUS                 = PASS
```

Part A **PASS** → GAP-04 implementation packet authorized to be issued (still **not** implemented).

---

## Part B — Why GAP-04 implementation is required

Today, even with GAP-03 composite PASS on main, Michael issuing `ACCEPT_TENANT_ISOLATION_VERIFIED` **cannot** flip certification because walls are hardcoded:

| File | Current wall |
|---|---|
| `src/lib/rick-tenant-isolation-production/letter-lock.ts` | `ACCEPT_TENANT_ISOLATION_VERIFIED = "NOT_AUTHORIZED" as const`; letter stamps `TENANT_ISOLATION_VERIFIED: "NO"`, `FINAL_TENANT_ISOLATION_ACCEPTANCE: "NOT_ISSUED"` |
| `src/lib/rick-tenant-isolation-verification/status.ts` | `tenantIsolationVerifiedAlwaysNo(): false` always |
| `src/lib/rick-tenant-isolation-verification/composite.ts` | `setTenantIsolationVerifiedYes(_): false` always; evaluator uses AlwaysNo |
| `src/lib/rick-business-operations-gate/types.ts` | `TENANT_ISOLATION_VERIFIED = false as const` |
| `src/lib/rick-tenant-isolation-production/production.ts` | `attemptSetTenantIsolationVerifiedYes` requires ACCEPT=`APPROVED` then still hits AlwaysNo refuse; `acceptTenantIsolationVerifiedIssued()` always `false` |
| `HUMAN_REVIEW_STATUS.json` | stamps remain NO / NOT_AUTHORIZED / GAP_04_STARTED=NO |

```
GAP_04_IMPLEMENTATION_REQUIRED = YES
```

Invariant to preserve:

```
GAP-03 COMPOSITE PASS
  + explicit named Michael ACCEPT_TENANT_ISOLATION_VERIFIED
  = TENANT_ISOLATION_VERIFIED YES
  AND no other authority expansion
```

---

## Required code / stamp changes (future implementation only)

### Design (safest fail-closed)

Add a dedicated GAP-04 acceptance module (recommended path under production / verification):

1. **Durable acceptance state** (mirror GAP-03 residual pattern):
   - `rick/reviews/rick-tenant-isolation-verification-stage1/GAP_04_TENANT_ISOLATION_ACCEPTANCE_STATE.json`
   - Fields: `schemaVersion`, `issuedAt`, `authorization` (must be exact `ACCEPT_TENANT_ISOLATION_VERIFIED`), `preconditions`, `receiptId`, walls snapshot
   - No create-on-read; hydrate only when present

2. **Single executor** (idempotent):
   - `executeAcceptTenantIsolationVerified(token: "ACCEPT_TENANT_ISOLATION_VERIFIED")`
   - Fail-closed unless **all** preconditions (§ Fail-closed preconditions) true
   - Wrong/absent token → refuse
   - On success: persist durable state; flip certification getters; write receipt; update HRS
   - Repeat call with same token → idempotent PASS (no double-issue side effects)

3. **Replace hard consts with acceptance-aware accessors** (default remains NO until durable ACCEPT):

| File | Change |
|---|---|
| `letter-lock.ts` | `ACCEPT_TENANT_ISOLATION_VERIFIED` / letter stamps read durable acceptance; default NOT_AUTHORIZED / NO / NOT_ISSUED. After ACCEPT: APPROVED/ISSUED + TENANT_ISOLATION_VERIFIED=YES. Keep BOG CLOSED, Decision D NOT_AUTHORIZED, Multi-Agent NO, AUTHORITY_EXPANSION NO forever in this path. |
| `status.ts` | `tenantIsolationVerifiedAlwaysNo()` → `tenantIsolationVerifiedStatus(): boolean` returning `true` **only** after durable ACCEPT (rename carefully; keep fail-closed default `false`) |
| `composite.ts` | `setTenantIsolationVerifiedYes(true)` succeeds **only** when durable ACCEPT already issued (or only via executor). Evaluator reports `tenantIsolationVerified` from acceptance status — composite PASS alone still does **not** set YES. |
| `bog/types.ts` | Replace `false as const` with getter backed by same durable acceptance (default false). **Do not** open BOG. |
| `production.ts` | Wire `attemptSetTenantIsolationVerifiedYes` / `acceptTenantIsolationVerifiedIssued` through executor; refuse under F alone |
| `HUMAN_REVIEW_STATUS.json` | On ACCEPT execution: set ACCEPT=APPROVED/ISSUED, FINAL_ACCEPTANCE=ISSUED, TENANT_ISOLATION_VERIFIED=YES, GAP_04 closeout fields; leave BOG/D/Multi-Agent unchanged |

4. **Receipt / audit**:
   - `GAP_04_TENANT_ISOLATION_ACCEPTANCE_RECEIPT.md`
   - Immutable handoff on ACCEPT execution run (separate future run)

```
GAP_04_REQUIRED_CODE_CHANGES =
  new GAP-04 acceptance module + durable state/receipt
  letter-lock.ts (ACCEPT/FINAL/YES stamps via durable accept)
  status.ts (AlwaysNo → accept-aware)
  composite.ts (setYes / evaluator tenantIsolationVerified)
  bog/types.ts (TENANT_ISOLATION_VERIFIED getter; BOG stays CLOSED)
  production.ts (attemptSetYes / issued() wiring)
  HUMAN_REVIEW_STATUS.json (stamps on accept execution)
  smokes for accept fail-closed + success + walls
```

---

## Fail-closed preconditions (all required)

```
GAP_04_FAIL_CLOSED_PRECONDITIONS =
  C1 PASS
  C2A PASS
  C2B PASS
  C3 PASS
  C4 PASS
  C5 PASS/DONE (fp-pr-256)
  D6A-E PASS/CLOSED
  E PASS/DONE (fp-pr-261)
  F PASS/DONE (fp-pr-263)
  GAP-01 CLOSED
  GAP-02 CLOSED
  GAP-03 COMPOSITE PASS
  LIVE_COMPOSITE_EVIDENCE PASS
  LIVE_SHARED_UNSCOPED_BLOCKERS NONE
  final security regressions PASS
  exact Michael token: ACCEPT_TENANT_ISOLATION_VERIFIED
```

Notes:
- Pending `hermes_tree` bookkeeping / deferred NOT_CONFIGURED do **not** block (not live SHARED_UNSCOPED), consistent with post-#276 composite PASS.
- Token string must be exact; no aliases; no APPROVE_TI_F; no residual ACCEPT tokens.

---

## Forbidden side effects (hard)

```
GAP_04_FORBIDDEN_SIDE_EFFECTS =
  BUSINESS_OPERATIONS_GATE open
  LIVE_AUTHORITY_DECISION_D authorize
  Multi-Agent start
  live secret rotation
  customer onboarding
  spend / publish / deploy
  external customer actions
  unrelated standing-authority expansion
  rewriting D6 history
  auto-merge of ACCEPT
```

`F_AUTHORITY_WALL` already encodes these; GAP-04 executor must re-assert them after YES.

---

## Required tests

```
GAP_04_REQUIRED_TESTS =
  T01 ACCEPT token absent → YES refused
  T02 wrong token → YES refused
  T03 APPROVE_TI_F alone → YES refused
  T04 composite blocked → YES refused
  T05 live SHARED_UNSCOPED blockers present → YES refused
  T06 any Stage 605 prerequisite failure → YES refused
  T07 correct token + all preconditions → certification YES
  T08 after YES: BOG remains CLOSED
  T09 after YES: Decision D remains NOT_AUTHORIZED
  T10 after YES: Multi-Agent remains NO
  T11 after YES: no live secret rotation
  T12 after YES: no spend/publish/deploy implication
  T13 AUTHORITY_EXPANSION remains NO
  T14 repeated ACCEPT idempotent
  T15 receipt + HRS + letter-lock stamps match
  T16 durable state hydrate → YES remains true without re-token
  T17 composite PASS alone (no ACCEPT) → YES still false
  T18 GAP_04_STARTED / implementation walls documented
```

---

## Post-implementation review flow (after APPROVE)

```
1. Implement under APPROVE_GAP_04_ACCEPT_YES_IMPLEMENTATION only
2. Run GAP_04_REQUIRED_TESTS + security:regression + GAP-03 composite still PASS
3. Fresh OpenAI exact-tip review
4. Exact diff-hash MATCH
5. Human merge if required
6. Postmerge verification (YES still NO until Michael ACCEPT)
7. ONLY THEN Michael may issue ACCEPT_TENANT_ISOLATION_VERIFIED
8. ACCEPT execution run writes durable state + receipt + handoff
```

Critical: **Implementation merge must leave YES=NO.** Implementation wires the path; Michael’s later ACCEPT executes the flip.

---

## Authorization required (this packet)

```
IMPLEMENTATION_AUTHORIZATION_REQUIRED =
  APPROVE_GAP_04_ACCEPT_YES_IMPLEMENTATION

ALTERNATES =
  DEFER_GAP_04_ACCEPT_YES_IMPLEMENTATION
  REJECT_GAP_04_ACCEPT_YES_IMPLEMENTATION
  REQUEST_CHANGES_GAP_04_ACCEPT_YES_IMPLEMENTATION
```

```
GAP_04_IMPLEMENTATION_STARTED = NO
```

Do **not** implement under this packet alone.

---

## Walls after Part A (unchanged)

```
TENANT_ISOLATION_VERIFIED                = NO
ACCEPT_TENANT_ISOLATION_VERIFIED         = NOT_AUTHORIZED
BUSINESS_OPERATIONS_GATE                 = CLOSED
LIVE_AUTHORITY_DECISION_D                = NOT_AUTHORIZED
MULTI_AGENT_SYSTEM_COMPLETION_STARTED    = NO
```

---

## Readiness

```
FINAL_ACCEPTANCE_READY = NO
```

Reason: GAP-04 ACCEPT→YES path is **not wired**. Composite PASS on main clears the prior #276 blocker, but Michael ACCEPT cannot flip YES until implementation is approved, merged, and then separately executed.

```
DECISION_PACKET_STATUS = ISSUED_WAITING_HUMAN
NEXT_ACTION = STOP. Await APPROVE_GAP_04_ACCEPT_YES_IMPLEMENTATION (or DEFER/REJECT). Do NOT implement. Do NOT issue ACCEPT_TENANT_ISOLATION_VERIFIED. Do NOT set YES. Do NOT open BOG / Decision D / Multi-Agent.
```

---

## Required field dump

```
CURRENT_MAIN = 7113727cccad8d70e0e6b1a1c1896ff980c53099
PR_276_MERGED = YES
MERGED_REVIEWED_TIP_VERIFIED = YES
OPENAI_REVIEW_BINDING_VERIFIED = YES

GAP_03_DURABLE_STATE_ON_MAIN = YES
COMPOSITE_RESULT = PASS
LIVE_COMPOSITE_EVIDENCE = PASS
LIVE_SHARED_UNSCOPED_BLOCKERS = NONE
FINAL_SECURITY_REGRESSION_STATUS = PASS

TENANT_ISOLATION_VERIFIED = NO
ACCEPT_TENANT_ISOLATION_VERIFIED = NOT_AUTHORIZED
BUSINESS_OPERATIONS_GATE = CLOSED
LIVE_AUTHORITY_DECISION_D = NOT_AUTHORIZED
MULTI_AGENT_SYSTEM_COMPLETION_STARTED = NO

GAP_04_IMPLEMENTATION_REQUIRED = YES
GAP_04_REQUIRED_CODE_CHANGES = gap04 acceptance module+durable state; letter-lock; status; composite; bog/types; production; HRS; smokes
GAP_04_REQUIRED_TESTS = T01-T18 fail-closed + success + walls + idempotency + stamp match
GAP_04_FAIL_CLOSED_PRECONDITIONS = C1-C5/D6/E/F + GAP-01/02 + GAP-03 composite PASS + no SHARED_UNSCOPED + security PASS + exact ACCEPT token
GAP_04_FORBIDDEN_SIDE_EFFECTS = BOG open; Decision D; Multi-Agent; secrets; onboarding; spend/publish/deploy; authority expansion

IMPLEMENTATION_AUTHORIZATION_REQUIRED = APPROVE_GAP_04_ACCEPT_YES_IMPLEMENTATION
GAP_04_IMPLEMENTATION_STARTED = NO

FINAL_ACCEPTANCE_READY = NO
DECISION_PACKET_STATUS = ISSUED_WAITING_HUMAN
CANONICAL_HANDOFF_FILE = rick/reviews/rick-tenant-isolation-verification-stage1/RICK_HANDOFF__rick-tenant-isolation-verification-stage1__gap04-impl-decision-packet-post-276__2026-09-20T13-20-00-000Z.md
HANDOFF_COUNT_FOR_CURRENT_RUN = 1
NEXT_ACTION = STOP. Await APPROVE_GAP_04_ACCEPT_YES_IMPLEMENTATION (or DEFER/REJECT). Do NOT implement. Do NOT issue ACCEPT_TENANT_ISOLATION_VERIFIED. Do NOT set YES. Do NOT open BOG / Decision D / Multi-Agent.
```

STOP.
