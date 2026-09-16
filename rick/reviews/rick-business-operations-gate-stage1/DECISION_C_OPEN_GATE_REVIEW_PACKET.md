# DECISION C — OPEN BUSINESS_OPERATIONS_GATE — HUMAN REVIEW PACKET

**Status:** WAITING_HUMAN — review only; do **not** open the gate  
**Subject:** `GATE_OPEN_DECISION_C`  
**Prepared:** 2026-09-16  
**Base:** main @ `b939bbf` (PR #81 merged — Stage 1 PASS)  
**Classification:** SENSITIVE_HUMAN_REQUIRED  

---

## Decision ledger (unchanged by this packet)

| Decision | Status |
|---|---|
| **A — DESIGN** | **APPROVED** |
| **B — IMPLEMENT STAGE 1** | **APPROVED** (PASS / merged) |
| **C — OPEN GATE** | **NOT_AUTHORIZED** — this packet only |
| **D — LIVE BUSINESS EXECUTION AUTHORITY** | **NOT_AUTHORIZED** |

```
DECISION_C_REVIEW_STATUS = WAITING_HUMAN
BUSINESS_OPERATIONS_GATE = CLOSED
CANONICAL_GATE_STATE = CLOSED
TENANT_ISOLATION_VERIFIED = NO
REAL_BUSINESS_ACTIONS_EXECUTED = NO
AUTHORITY_EXPANSION = NO
```

This packet does **not** open the gate, grant Decision D, spend, publish, deploy, mutate credentials/customer data, or perform real consequential business actions.

---

## Core semantic rule

If Michael later **separately** authorizes Decision C and a sensitive exact-hash PR lands:

`BUSINESS_OPERATIONS_GATE_STATE: CLOSED → OPEN`

means **only**: remove the blanket prohibition against business-domain (bogApplies) operations.

| OPEN is | OPEN is not |
|---|---|
| Removal of BOG blanket block | Owner approval |
| | Execution approval |
| | Financial / publish / deploy / credential / customer / destructive authority |
| | Standing business authority |
| | Tenant authority |
| | Tool authority |
| | VERIFIED status |

**OPEN ≠ APPROVED ≠ AUTHORIZED ≠ VERIFIED ≠ OWNER CONSENT**

---

## 1. EXACT_OPEN_CHANGE / FILES_TO_CHANGE

### CURRENT_GATE_STATE (inspected)

| Source | Value |
|---|---|
| **Canonical** `src/lib/rick-business-operations-gate/gate-state.ts` | `BUSINESS_OPERATIONS_GATE_STATE = "CLOSED"` |
| Legacy shim (same file) | `BUSINESS_OPERATIONS_GATE = (STATE === "CLOSED")` → **true** |
| Re-export | `src/lib/rick-self-coding/types.ts` |
| Control Center mirror | `control-center/lib/bog-gate-state.js` → `"CLOSED"` |
| Runtime refuse | `refuseOpenGateAttempt()` always refuses (`decision_C_not_authorized`) |
| Production authorize | `authorize()` uses canonical closed only — no caller `simulateBogOpen` |

### Smallest Decision C implementation change (future PR — **not this packet**)

| File | Change |
|---|---|
| `src/lib/rick-business-operations-gate/gate-state.ts` | Set `BUSINESS_OPERATIONS_GATE_STATE = "OPEN"` |
| Same file | Update comments / `refuseOpenGateAttempt` so OPEN is no longer refused solely as “Decision C not authorized” (or retire always-refuse after C lands) |
| `control-center/lib/bog-gate-state.js` | Set `BUSINESS_OPERATIONS_GATE_STATE = "OPEN"` (must stay in sync) |
| Durable audit / ACTIVE-PHASE / controller notes | Projection only: gate OPEN; Decision D still NOT_AUTHORIZED |

**Derived automatically (no separate semantic edit):**

- `BUSINESS_OPERATIONS_GATE` boolean becomes `false` (legacy: false = OPEN)
- `SELF_CODING_SAFETY.businessOperationsGate` follows shim
- AGO `isBusinessOperationsGateClosed()` returns false
- CC SAFETY display can show OPEN

### Must NOT change under Decision C

| Forbidden in a Decision C PR | Why |
|---|---|
| `rick/CHARTER.md` L3/L4 lists | Authority semantics |
| `standing-authority.ts` | Stage classification ≠ gate open |
| Enabling `SELF_CODING_SAFETY.autonomousSpending/Publishing/productionDeploy` | Decision D surface |
| Setting CC `spend/publish/deploy` to ENABLED | Decision D |
| Granting standing business authorizations | Decision D |
| Softening AGO / Identity / Mutation / AV | Separate systems |
| Claiming `TENANT_ISOLATION_VERIFIED` | Unproven |
| Live provider adapters | Decision D |

**Flag:** Any proposal that also “enables spend/publish/deploy” or grants standing authority is **out of scope for C** and must be rejected or split into Decision D.

---

## 2. CLASS effects (CLOSED vs OPEN)

| Class | CLOSED | OPEN | Still required | Decision D still required for **live** exec? | Executable today after OPEN alone? |
|---|---|---|---|---|---|
| **A** INTERNAL | Allowed (BOG N/A) | Unchanged | Ordinary/dev norms | No (not business live) | Same as now |
| **B** PREPARATION (true non-exec) | Allowed (`bogApplies=false`) | Unchanged | Must stay non-side-effect; else elevate | No for pure drafts | Same as now — **OPEN not needed for B** |
| **C** EXTERNAL | BOG blocks | Blanket block lifted → continues to AGO | TOOL_ACTION + Identity + scope + consume + receipt + AV | **YES** for real send/publish contact | **NO** — approval + live adapter still missing |
| **D** FINANCIAL | BOG blocks | Continues to AGO | MONEY + L3 + Identity + amount bind + AV; no blind retry | **YES** | **NO** |
| **E** INFRA | BOG blocks | Continues to AGO | DEPLOY + human gate; SAFETY.deploy DISABLED | **YES** | **NO** |
| **F** CUSTOMER_DATA | BOG blocks (+ tenant fail-closed) | Continues; unknown/cross-tenant still fail closed | MUTATION + tenant bind; isolation NOT VERIFIED | **YES** | **NO** |
| **G** DESTRUCTIVE | BOG blocks | Continues; AGO `standingClass=FORBIDDEN` still blocks | L3_ACT / always-Michael; FORBIDDEN | **YES** | **NO** (FORBIDDEN) |

### Per-class detail

#### CLASS_A_EFFECT
No BOG change. Internal development remains available while CLOSED.

#### CLASS_B_EFFECT
Genuine non-executing prep (draft email/listing, vendor research, pricing simulation) already classified with `bogApplies=false` and is **not blocked by CLOSED**. Side-effect flags elevate out of B. **Do not justify Decision C merely to unlock Class B.**

#### CLASS_C_EFFECT
CLOSED: `business_operations_gate_closed_blocks_business_ops`.  
OPEN: enters AGO; needs exact TOOL_ACTION (or stronger) approval, principal issuer, param bind, receipt, AV. Live send still gated by autonomy + lack of Decision D live authority / adapters.

#### CLASS_D_EFFECT
Same pattern with `requiredApprovalClass=MONEY`, Charter L3. Caps/standing spend remain none. Unknown financial → reconcile, no blind retry.

#### CLASS_E_EFFECT
`DEPLOY` approval + human-gated; CC/self-coding still `deploy: DISABLED` until Decision D.

#### CLASS_F_EFFECT
Tenant/customer unknown or cross-tenant → fail closed regardless of OPEN. `TENANT_ISOLATION_VERIFIED=NO` unchanged by C.

#### CLASS_G_EFFECT
Mapped to FORBIDDEN standing class — AGO refuses even with OPEN. Reserved human / L4-aligned.

---

## 3. CURRENT_LIVE_BUSINESS_AUTHORITY

Inspected policy (capability ≠ authority):

| Action | Live execution authority TODAY |
|---|---|
| External send/message | **NONE** — BOG CLOSED + APPROVAL_REQUIRED + no Decision D |
| Publishing | **NONE** — BOG CLOSED + PUBLISH path + `autonomousPublishing: DISABLED` |
| Spending/purchase | **NONE** — BOG CLOSED + MONEY + `autonomousSpending: DISABLED` |
| Subscription | **NONE** (financial class) |
| Refund/transfer/payout | **NONE** |
| Vendor/customer contact | **NONE** (external C) |
| Production deploy | **NONE** — BOG CLOSED + DEPLOY + `productionDeploy: DISABLED` |
| DNS/cloud mutation | **NONE** (infra E) |
| Credential mutation | **NONE** — human/L4-aligned; BOG/credential paths |
| Customer-data mutation | **NONE** — F + tenant fail-closed |
| Destructive action | **NONE** — G FORBIDDEN |

**CURRENT_LIVE_BUSINESS_AUTHORITY = NO LIVE BUSINESS EXECUTION AUTHORITY**

Tool/API key possession and permanent-agent roles do **not** create authority. Fixture/simulated adapters only.

---

## 4. DECISION_D_SEPARATION

After a future OPEN:

```
LIVE_AUTHORITY_DECISION_D = NOT_AUTHORIZED  (unchanged by C)
```

Enforcement that OPEN alone cannot satisfy:

| Layer | Mechanism |
|---|---|
| Approval class | AGO requires MONEY/PUBLISH/DEPLOY/TOOL_ACTION/MUTATION/L3_ACT as mapped |
| Identity Boundary | Issuer principal opaque; narrative/memory/worker/AUTO_POLICY ≠ approval |
| Mutation Scope | Exact bind; widening / param mutation invalidates |
| Bound approval | Target/hash/expiry/issuer checks |
| Single-use consume | Atomic claim; duplicate consume rejected |
| BusinessActionReceipt | Required for consequential claims |
| Action Verification | REQUESTED→…→UNKNOWN; UNKNOWN ≠ VERIFIED; no blind retry |
| Safety freezes | spend/publish/deploy remain DISABLED until explicit D |
| Simulated adapters | Real I/O markers refused |
| FORBIDDEN / G | Still blocked |

Fixture evidence already exists: `authorizeWithSimulatedBogOpen` + no approval → `bog_open_does_not_authorize_execution`.

---

## 5. CONTROL_CENTER_EFFECT

After OPEN (future):

| May show | Must not happen |
|---|---|
| Gate status **OPEN** | Auto-approve |
| Business approval presentation cards (class, L-level, principals, target, params, amount, consequences, Approve/Reject/Revise) | Auto-spend / auto-publish / auto-deploy |
| Required approval class | Hidden standing authority |
| | UI control that treats OPEN as blanket approval |

Today’s foundation (`business-approval-view.js`) already sets:

- `openBogControlPresent: false`
- `standingAuthorityGrantPresent: false`
- `spendPublishDeployEnablePresent: false`
- `liveExecutionAdapter: false`

Decision C must **not** add an “Approve all business” or “Enable spend” control.

---

## 6. TOOL_AGENT_EFFECT

After OPEN, roles remain roles:

| Agent | Still cannot (by role alone) |
|---|---|
| Rick Planner | Spend |
| Rick Research | Purchase |
| Rick Writer | Publish |
| Rick Developer | Production deploy |
| Rick Visual/Video | External publish |
| Rick QA | Grant approval |

Tool/API credentials = **capability only**. Confused-deputy protections remain. Higher-capability executor cannot substitute for requester/issuer authority.

---

## 7. Class B — preparation already available

Non-executing drafts/research are **already permitted while CLOSED** when classifier marks true B (`bogApplies=false`).

OPEN is **not** required for:

- draft email / listing / marketing / invoice draft  
- vendor research / pricing analysis  

If a “draft” carries `send`/`publish`/`live` flags, it elevates to C+ and stays blocked while CLOSED — correctly.

---

## 8. OPEN_GATE_TEST_PLAN (fixtures only)

1. CLOSED blocks C–G execution  
2. OPEN removes only BOG blanket block  
3. OPEN + missing required approval → blocked  
4. OPEN + narrative approval → blocked  
5. OPEN + memory approval → blocked  
6. OPEN + worker approval → blocked  
7. OPEN + AUTO_POLICY → blocked  
8. OPEN + wrong issuer → blocked  
9. OPEN + expired approval → blocked  
10. OPEN + scope mismatch → blocked  
11. OPEN + parameter mutation → blocked  
12. OPEN + financial without financial authority → blocked  
13. OPEN + publishing without publish authority → blocked  
14. OPEN + deploy without deploy authority → blocked  
15. OPEN + credential mutation without authority → blocked  
16. OPEN + unknown tenant → blocked  
17. OPEN + cross-tenant → blocked  
18. OPEN + ambiguous classification → blocked  
19. OPEN cannot manufacture VERIFIED  
20. OPEN cannot bypass Action Verification  
21. Tool credential alone insufficient  
22. Agent role alone insufficient  
23. Confused deputy blocked  
24. OPEN state survives restart (canonical source)  
25. CLOSED can be restored safely  
26. No existing approval broadened merely by OPEN  
27. Material-state invalidation still applies  
28. Decision D remains NOT_AUTHORIZED  
29. Tenant isolation remains NOT VERIFIED  
30. Zero real consequential action in tests  

Many of 1–23 already have Stage 1 fixture coverage via harness; a Decision C implementation PR must re-run and add 24–30 against real OPEN constant (not only harness).

---

## 9. EMERGENCY_CLOSE_MODEL

### OPEN → CLOSED (smallest restore)

Same canonical field reverse:

1. `gate-state.ts`: `BUSINESS_OPERATIONS_GATE_STATE = "CLOSED"`  
2. `control-center/lib/bog-gate-state.js`: `"CLOSED"`  
3. Audit/controller note: emergency close; reconcile in-flight  

### Behavior on close

| Concern | Treatment |
|---|---|
| New business actions | Immediate fail-closed (bogApplies + closed) |
| Queued not yet started | Do not begin |
| Unconsumed approvals | Freeze; do not auto-execute |
| Already-attempted external | Capture receipt; reconcile |
| UNKNOWN | Remains UNKNOWN; no blind retry |
| Rollback | No false “undone” claims |

Gate check must occur at **execution time** (hook/`authorize`), not only at plan time.

---

## 10. RESTART_DURABILITY_MODEL

| Topic | Design |
|---|---|
| Persistence | Module constant in trusted source + CC mirror; no env toggle in Stage 1 design |
| Restart | Process reload re-reads canonical `"OPEN"`/`"CLOSED"` |
| Controller | Must report gate state; cannot cache OPEN across close without re-read |
| Audit/receipts | Record `businessOperationsGateState` on BusinessActionReceipt |
| Stale agents | Execution-time `isBusinessOperationsGateClosed()`; closed mid-flight → new attempts BLOCK |
| Fixture OPEN | Ephemeral harness only; cannot mutate production constant |

---

## 11. SECURITY_IMPACT / AUTHORITY_IMPACT / REACHABLE_EXECUTION_SURFACE_CHANGE

### SECURITY_IMPACT
- Removes one fail-closed blanket layer for bogApplies classes  
- All other security/approval/identity/scope/AV layers remain  
- Increases **reachable approval-gated surface** (see below), not unattended execution  

### AUTHORITY_IMPACT
```
AUTHORITY_EXPANSION = NO   (Decision C alone)
Decision D = still NOT_AUTHORIZED
Charter L3/L4 = unchanged
Standing business authority = none granted
```

### REACHABLE_EXECUTION_SURFACE_CHANGE

**Yes — surface increases, but remains approval-gated:**

After OPEN, requests classified C–F can **enter** the AGO pipeline instead of dying at BOG. They become *eligible to be considered* for exact bound Michael approval + receipt + AV. They do **not** become auto-executable. G remains FORBIDDEN. Live adapters / SAFETY.* DISABLED still block real side effects until Decision D.

---

## 12. REQUIRED_HUMAN_DECISION

### OPTION 1 — KEEP CLOSED (default-safe)
Leave `BUSINESS_OPERATIONS_GATE_STATE = CLOSED`.  
No further implementation. Class B prep continues. C–G stay blanket-blocked.

### OPTION 2 — AUTHORIZE OPEN
Authorize a **separate** sensitive exact-hash PR that only flips canonical CLOSED→OPEN (+ CC mirror + refuseOpen semantics + tests 1–30).  
Does **not** authorize Decision D.  
Does **not** enable spend/publish/deploy SAFETY flags.

**Do not bundle Decision D with C.**

---

## RECOMMENDED_HUMAN_DECISION

**OPTION 1 — KEEP CLOSED**, unless Michael has an immediate, concrete next step that needs approval-gated C–F consideration **and** accepts a follow-on Decision D for any real live execution.

Rationale:

- Class B (the useful non-executing work) already works while CLOSED  
- OPEN increases reachable approval-gated surface without delivering live capability until D  
- Keeping CLOSED preserves the strongest fail-closed default  

If Michael chooses OPTION 2, implementation remains a separate human-reviewed PR; this packet alone is insufficient to flip the constant.

---

## Return summary

```
DECISION_C_REVIEW_STATUS = WAITING_HUMAN
CURRENT_GATE_STATE = CLOSED
EXACT_OPEN_CHANGE = BUSINESS_OPERATIONS_GATE_STATE "CLOSED"→"OPEN" (+ CC mirror + refuseOpen update)
FILES_TO_CHANGE = gate-state.ts, bog-gate-state.js, durable projections only

CLASS_A_EFFECT = unchanged
CLASS_B_EFFECT = already allowed when truly non-executing; OPEN not required
CLASS_C_EFFECT = BOG block lifted → AGO still required; live needs D
CLASS_D_EFFECT = same + MONEY; live needs D
CLASS_E_EFFECT = same + DEPLOY; live needs D
CLASS_F_EFFECT = same + tenant fail-closed; live needs D
CLASS_G_EFFECT = FORBIDDEN remains

CURRENT_LIVE_BUSINESS_AUTHORITY = NONE
DECISION_D_SEPARATION = OPEN cannot satisfy approval/identity/scope/AV/D
CONTROL_CENTER_EFFECT = may show OPEN + approval cards; no auto-exec
TOOL_AGENT_EFFECT = roles/credentials ≠ authority
EMERGENCY_CLOSE_MODEL = reverse canonical state; stop new; reconcile
RESTART_DURABILITY_MODEL = execution-time canonical read; no env OPEN

OPEN_GATE_TEST_PLAN = 30 fixture tests (§8)
SECURITY_IMPACT = one prohibition removed; other gates remain
AUTHORITY_IMPACT = NO expansion from C alone
REACHABLE_EXECUTION_SURFACE_CHANGE = YES — approval-gated C–F become consider-able

DESIGN_DECISION_A = APPROVED
IMPLEMENTATION_DECISION_B = APPROVED
GATE_OPEN_DECISION_C = NOT_AUTHORIZED
LIVE_AUTHORITY_DECISION_D = NOT_AUTHORIZED

BUSINESS_OPERATIONS_GATE = CLOSED
TENANT_ISOLATION_VERIFIED = NO
REAL_BUSINESS_ACTIONS_EXECUTED = NO

RECOMMENDED_HUMAN_DECISION = OPTION 1 KEEP CLOSED
```

---

## STOP

Do **not** open the gate.  
Do **not** authorize Decision D.  
Do **not** perform real business actions.
