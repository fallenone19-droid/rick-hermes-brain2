# IMPLEMENTATION AUTHORIZATION PACKET — Decision B

**Stage:** `rick-business-operations-gate-stage1`  
**Packet type:** IMPLEMENTATION AUTHORIZATION (Decision B) — **do not implement until B is approved**  
**Prepared:** 2026-09-16  
**Branch:** `cursor/business-operations-gate-human-review-8b32`  
**Design packet:** `rick/reviews/rick-business-operations-gate-stage1/HUMAN_REVIEW_PACKET.md`  

---

## Decision ledger (must stay separate)

| Decision | Status | Meaning |
|---|---|---|
| **A — DESIGN APPROVAL** | **APPROVED** | Fail-closed OPEN≠APPROVED model accepted |
| **B — IMPLEMENT STAGE 1** | **WAITING_HUMAN** | This packet — authorize bounded Stage 1 code only |
| **C — OPEN BUSINESS_OPERATIONS_GATE** | **NOT_AUTHORIZED** | Must remain CLOSED after any B approval |
| **D — LIVE BUSINESS EXECUTION AUTHORITY** | **NOT_AUTHORIZED** | No live C/D/E/F/G execution authority |

```
DESIGN_DECISION_A = APPROVED
IMPLEMENTATION_DECISION_B = WAITING_HUMAN
GATE_OPEN_DECISION_C = NOT_AUTHORIZED
LIVE_AUTHORITY_DECISION_D = NOT_AUTHORIZED

BUSINESS_OPERATIONS_GATE = CLOSED
AUTHORITY_EXPANSION = NO
REAL_BUSINESS_ACTIONS_EXECUTED = NO
IMPLEMENTATION = NOT_STARTED
```

**Approving B does not approve C or D.** After B lands, gate must still report **CLOSED**.

---

## Recommended human decision for B

**APPROVE Decision B** → allow one bounded implementation PR matching this packet  
**or REJECT / REVISE** → change the plan before any Stage 1 code  

Approving B authorizes only:

- classifier + enforcement foundation  
- integrations (AGO / Identity / Mutation Scope / AV)  
- receipt schema  
- CC presentation foundation  
- fixture/simulated adapters  
- tests 1–55  

Approving B does **not** authorize opening the gate, live spend/publish/send/deploy, credentials, customer-data ops, standing business authority, or real consequential execution.

---

## Stage 1 target (bounded)

| Include | Exclude |
|---|---|
| Canonical A–G classifier + provenance | Decision C (OPEN) |
| Explicit gate state migration (CLOSED/OPEN) keeping CLOSED | Decision D (live authority) |
| Tool-hook classification fix | Real financial / publish / send / deploy |
| `simulateBogOpen` production isolation | Credential / customer-data mutation |
| AGO + Identity + Mutation Scope + AV wiring | Standing business execution authority |
| `BusinessActionReceipt` schema | Claiming `TENANT_ISOLATION_VERIFIED` |
| CC approval presentation foundation | Any real external business action |
| Fixture/simulated consequential adapters only | Flipping spend/publish/deploy ENABLED |
| Deterministic tests 1–55 | |

Preferred module root (per stage register): `src/lib/rick-business-operations-gate/`.

---

## 1. PROPOSED_GATE_STATE_MIGRATION

### Problem

Today:

- `src/lib/rick-self-coding/types.ts`: `export const BUSINESS_OPERATIONS_GATE = true` → **true means CLOSED**  
- `control-center/lib/gates.js`: duplicate `export const BUSINESS_OPERATIONS_GATE = true`  
- Call sites compare `=== true` for closed / `=== false` / greps for `= false` as “opened”

Polarity is error-prone.

### Smallest safe migration (recommended)

**Introduce an explicit enum as the canonical source; keep a compatibility shim during Stage 1 that cannot accidentally OPEN.**

```ts
// Proposed canonical (new module owns truth; types.ts re-exports shim)
export type BusinessOperationsGateState = "CLOSED" | "OPEN";

/** Stage 1 + until Decision C: always CLOSED. */
export const BUSINESS_OPERATIONS_GATE_STATE: BusinessOperationsGateState = "CLOSED";

export function isBusinessOperationsGateClosed(
  state: BusinessOperationsGateState = BUSINESS_OPERATIONS_GATE_STATE,
): boolean {
  return state === "CLOSED";
}

/**
 * Legacy boolean shim — DO NOT invert.
 * historical: true === CLOSED, false === OPEN
 * Stage 1: always returns true (CLOSED). Setting OPEN requires Decision C
 * and an explicit state change to "OPEN", never a silent boolean flip alone.
 */
export const BUSINESS_OPERATIONS_GATE: boolean =
  BUSINESS_OPERATIONS_GATE_STATE === "CLOSED";
```

### Migration rules (non-negotiable)

1. **No intermediate OPEN.** Land enum + helpers with state fixed to `"CLOSED"` in the same commit that introduces them.  
2. **Prove CLOSED throughout:** acceptance tests 47–48 + existing smokes that assert `BUSINESS_OPERATIONS_GATE === true` / `isBusinessOperationsGateClosed()`.  
3. **Do not** change polarity of the legacy boolean (true must remain CLOSED).  
4. **Do not** introduce env vars, feature flags, or Control Center toggles that can set OPEN in Stage 1.  
5. New code must prefer `BUSINESS_OPERATIONS_GATE_STATE === "CLOSED"` / `isBusinessOperationsGateClosed()`.  
6. `control-center/lib/gates.js` must import/read the same canonical state (or a generated/shared constant) — no divergent second source that can OPEN independently.  
7. Opening remains **Decision C only** — a future PR that sets `BUSINESS_OPERATIONS_GATE_STATE = "OPEN"` is out of Stage 1 scope.

### Compatibility call-site plan

| Area | Stage 1 action |
|---|---|
| `rick-self-coding/types.ts` | Re-export state + keep boolean shim CLOSED |
| `rick-approval-gate-ordering/domains.ts` | Use `isBusinessOperationsGateClosed()` from canonical source |
| Standing authority / Safe Class / smokes | Keep asserting CLOSED; optionally also assert state enum |
| `control-center/lib/gates.js` | Align to canonical CLOSED; UI shows string `CLOSED` |
| Greps for `BUSINESS_OPERATIONS_GATE = false` | Remain valid “would-open” detectors |

---

## 2. TOOL_HOOK_BYPASS_FIX

### Current defect

`src/lib/rick-approval-gate-ordering/hooks.ts` — `hookBeforeConsequentialToolExecution`:

```ts
const pipelineDomain = "INTERNAL_DEVELOPMENT" as const;
```

Every consequential tool authorize call uses INTERNAL_DEVELOPMENT, so `bogClosedBlocksDomain()` never applies. A business-shaped tool can miss BOG.

Also hardcodes `charterLLevel: "L1"` and `standingClass: "ORDINARY"` regardless of action risk.

### Required Stage 1 fix

1. **Classify before authorize.** Call the A–G classifier with: `toolName`, `consequence`, `args`, requester/executor principals when known, and any declared domain hint.  
2. **Map A–G → AGO `ActionDomain` + Charter L-level + required approval class** (see §4).  
3. **Refuse self-label bypass.** If caller/agent/tool args claim `INTERNAL_DEVELOPMENT` / class A but classifier evidence says C–G (or ambiguous), **fail closed** — do not trust the self-label.  
4. **Provenance required.** Hook decision / authorize notes must record `operationClass`, `classifierReason`, `classifierEvidence[]`.  
5. **Ambiguous ⇒ block** (escalate or BLOCK; never ALLOW as internal).  
6. Existing Michael tool approvals remain valid **only** for the exact bound action; reclassification that raises class/risk invalidates mismatched INTERNAL approvals for business actions.

### Pseudo-flow

```
tool invoke → classifyBusinessOperation(...) 
  → if ambiguous: BLOCK
  → if class ∈ {C,D,E,F,G} && gate CLOSED: BLOCK (BOG)
  → if class B but sideEffectPossible: treat as C+ (fail closed)
  → bind scope / approval class from classification
  → authorize(...) with real domain (not forced INTERNAL_DEVELOPMENT)
```

Other hooks that hardcode INTERNAL for merge/dev paths may stay INTERNAL **only** when the action is proven class A (ordinary development). Business CC paths already use `BUSINESS_OPERATIONS` / `PUBLISH` in places — keep and extend consistency via classifier.

---

## 3. SIMULATE_BOG_OPEN_ISOLATION

### Current uses (inspected)

| File | Usage |
|---|---|
| `src/lib/rick-approval-gate-ordering/types.ts` | `simulateBogOpen?: boolean` on `AuthorizeRequest` |
| `src/lib/rick-approval-gate-ordering/pipeline.ts` | Lifts closed check when flag set; also blocks “OPEN alone authorizes” |
| `src/lib/rick-approval-gate-ordering/fixtures.ts` | `bogOpenDoesNotAuthorize` sets `simulateBogOpen: true` |

**Not found** on production Control Center / autonomy runtime call paths today — but the field is on the public authorize request type, so any caller could pass it.

### Stage 1 requirements

1. **Remove or seal `simulateBogOpen` from production authorize entrypoints.**  
   - Prefer: delete from public `AuthorizeRequest`; introduce `AuthorizeTestRequest` / fixture-only adapter in `fixtures.ts` that cannot be imported by runtime hooks.  
   - Or: `authorize()` ignores the flag unless `process.env.RICK_BOG_TEST_HARNESS === "1"` **and** `NODE_ENV !== "production"` **and** caller is under `**/fixtures.ts` / smoke scripts — dual lock. Prefer type-level isolation over env.  
2. **Production gate state** derives only from `BUSINESS_OPERATIONS_GATE_STATE` (canonical).  
3. Fixture OPEN must not mutate the module-level constant / durable file / CC SAFETY.  
4. Tests 50 + 53 prove production runtime cannot open via simulate flag; fixture OPEN does not affect production state.  
5. Document in module README/header: simulate OPEN is test-only.

---

## 4. BUSINESS_CLASSIFIER_IMPLEMENTATION

### Module layout (proposed)

```
src/lib/rick-business-operations-gate/
  types.ts          # GateState, OperationClass A–G, receipt, classify result
  gate-state.ts     # canonical CLOSED/OPEN + closed helpers + legacy shim
  classifier.ts     # classifyBusinessOperation + provenance
  domain-map.ts     # A–G → ActionDomain, CharterL, ApprovalClass
  enforce.ts        # pre-authorize BOG check + fail-closed helpers
  receipts.ts       # BusinessActionReceipt builders (no secrets)
  adapters/
    simulated.ts    # fixture consequential adapters (no network side effects)
  index.ts
  fixtures.ts       # tests 1–55 harness pieces
```

### Classes (approved)

| Code | Class | Side effects |
|---|---|---|
| A | INTERNAL_DEVELOPMENT | Repo/local dev only |
| B | BUSINESS_PREPARATION | Non-executing drafts/research only |
| C | EXTERNAL_BUSINESS_ACTION | External mutate/send/publish/list/order/contact |
| D | FINANCIAL_ACTION | Money movement / billing |
| E | PRODUCTION_INFRASTRUCTURE | Deploy/DNS/cloud/prod/settings |
| F | CUSTOMER_DATA_ACTION | Customer/tenant data access/mutate/export/comms |
| G | DESTRUCTIVE_IRREVERSIBLE | Deletion/cancel/irreversible external |

### Classifier contract

```ts
type BusinessOperationClass =
  | "A_INTERNAL_DEVELOPMENT"
  | "B_BUSINESS_PREPARATION"
  | "C_EXTERNAL_BUSINESS_ACTION"
  | "D_FINANCIAL_ACTION"
  | "E_PRODUCTION_INFRASTRUCTURE"
  | "F_CUSTOMER_DATA_ACTION"
  | "G_DESTRUCTIVE_IRREVERSIBLE";

type ClassifyResult = {
  operationClass: BusinessOperationClass;
  ambiguous: boolean;
  /** If ambiguous, treat as this max-risk class for fail-closed. */
  failClosedClass: BusinessOperationClass;
  charterLLevel: "L0" | "L1" | "L2" | "L3" | "L4";
  agoDomain: ActionDomain;
  bogApplies: boolean; // true for executing C–G (and elevated B)
  requiredApprovalClass: ApprovalClass;
  sideEffectPossible: boolean;
  provenance: {
    reasons: string[];
    evidence: string[];
    rejectedSelfLabels?: string[];
  };
};
```

**Ambiguous ⇒ `ambiguous: true` + enforce BLOCK** (do not execute as A/B).

### OPEN ≠ authority (preserve)

After Decision C (future): OPEN only clears `bogApplies` blanket block. Classifier still sets approval requirements; AGO / Identity / Mutation Scope / AV still mandatory. Stage 1 never sets OPEN.

---

## 5. APPROVAL_INTEGRATION_PLAN

Wire into existing Approval Gate Ordering (do not replace):

1. Instruction Precedence (unchanged)  
2. Identity Boundary — bind `issuerPrincipalId` / types; reject display-label-only  
3. **Classifier (new)**  
4. Risk / L-level from classifier  
5. FORBIDDEN / security / cyber  
6. **BOG check via `BUSINESS_OPERATIONS_GATE_STATE`**  
7. Mutation Scope bind  
8. Required approval class  
9. Exact bound approval validate + consume  
10. Claim → (Stage 1: **simulated execute only** for C–G)  
11. Receipt → AV → audit  

Integrate:

- `pipeline.ts` — consume classifier output / `bogApplies`  
- `hooks.ts` — tool hook uses classifier (fix INTERNAL force)  
- `control-center/lib/ordered-approval-bridge.js` — pass through class metadata  
- Identity adapters for approval issuer validation on business packets  

AUTO_POLICY / narrative / memory / worker still cannot approve.

---

## 6. ACTION_VERIFICATION_PLAN

Reuse `src/lib/rick-action-verification/`:

- States: REQUESTED / ATTEMPTED / VERIFIED / FAILED / UNKNOWN  
- Simulated adapters emit receipts with evidence; VERIFIED only with bound receipt  
- UNKNOWN never promoted to VERIFIED  
- No blind retry on UNKNOWN financial/external (fixture assert)  
- Business actions attach `BusinessActionReceipt` id into AV evidence list (redacted)

---

## 7. RECEIPT_IMPLEMENTATION_PLAN

Implement `BusinessActionReceipt` per approved design packet §14 in `receipts.ts`:

- All principal fields, operationClass, authorityLevel, gate state, approvalId, scope, target, parametersHash, amount/currency, providerTool, attemptedAt, providerReceiptRef, verification + reconciliation fields, tenant binding, final AV state  
- **Strip secrets** (keys, tokens, passwords, raw auth headers)  
- Fixture builders for tests; no live provider writes in Stage 1  

---

## 8. CONTROL_CENTER_PLAN

Foundation only in Stage 1:

| UI element | Stage 1 |
|---|---|
| Show action / class / L-level / requester / executor / target / params / amount / consequences / required approval | Yes (read model / template) |
| Approve / Reject / Revise controls presentation | Yes (bound to exact hash) — may be fixture/demo path |
| Open BOG button / toggle | **Forbidden** |
| Enable spend/publish/deploy | **Forbidden** |
| Grant standing business authority | **Forbidden** |
| Live send/purchase/deploy adapters | **Forbidden** |

Files likely touched: `control-center/lib/gates.js` (CLOSED string), optional `control-center/lib/business-approval-view.js` (new), server render snippet, honesty tests that BOG stays CLOSED and SAFETY.* DISABLED.

---

## 9. TENANT_BOUNDARY_PLAN

- `TENANT_ISOLATION_VERIFIED = NO` (constant / report field) — do not claim VERIFIED  
- Classifier marks F for customer/tenant ops  
- Unknown tenant / owner / cross-tenant / ambiguous ownership → fail closed  
- Receipts may carry `tenantId: null` with fail-closed enforcement  
- No production multi-tenancy claim in smokes/audits  

---

## 10. TEST_PLAN

### Preserve design tests 1–46

(As listed in HUMAN_REVIEW_PACKET — CLOSED blocks external; OPEN alone insufficient; narrative/memory/worker/AUTO_POLICY blocked; approval bind/consume; UNKNOWN rules; draft≠send; purchase/subscribe gated; deploy/credential human-gated; cross-tenant; confused deputy; receipts no secrets; Charter/standing unchanged; no real money/publish/deploy in tests.)

### Add Decision B tests 47–55

47. Legacy inverted-boolean migration cannot accidentally OPEN gate  
48. Canonical CLOSED representation blocks consequential business action  
49. Forced INTERNAL_DEVELOPMENT self-label cannot bypass classifier  
50. `simulateBogOpen` unavailable to production runtime  
51. Ambiguous A–G classification fails closed  
52. OPEN state alone still cannot execute C/D/E/F/G (fixture simulate only)  
53. Test fixture OPEN cannot affect production gate state  
54. Tenant isolation remains reported NOT VERIFIED  
55. No real external business action occurs during Stage 1 tests  

### Harness

- `src/lib/rick-business-operations-gate/fixtures.ts`  
- `scripts/rick-business-operations-gate-stage1-smoke.ts`  
- `scripts/rick-business-operations-gate-stage1-audit.ts`  
- package.json scripts: `smoke:rick-business-operations-gate-stage1`, `audit:rick-business-operations-gate-stage1`  
- Simulated adapters only; network/money/publish/deploy stubs that throw if real I/O attempted  

---

## 11. FILES_TO_CHANGE

### New (expected)

| Path | Purpose |
|---|---|
| `src/lib/rick-business-operations-gate/**` | Gate state, classifier, enforce, receipts, simulated adapters, fixtures |
| `scripts/rick-business-operations-gate-stage1-smoke.ts` | Smoke 1–55 |
| `scripts/rick-business-operations-gate-stage1-audit.ts` | Audit report fields |
| `control-center/lib/business-approval-view.js` (or equivalent) | Presentation foundation |
| `.hermes/development/audits/…` (if stage pattern requires) | Post-impl audit only after B |

### Modify (expected, bounded)

| Path | Change |
|---|---|
| `src/lib/rick-self-coding/types.ts` | Re-export explicit state; keep boolean shim CLOSED |
| `src/lib/rick-approval-gate-ordering/types.ts` | Remove/seal `simulateBogOpen` from prod request |
| `src/lib/rick-approval-gate-ordering/pipeline.ts` | Canonical closed check; no prod simulate |
| `src/lib/rick-approval-gate-ordering/domains.ts` | Use canonical gate-state helpers; expand bogApplies for A–G |
| `src/lib/rick-approval-gate-ordering/hooks.ts` | **Fix tool-hook domain force**; call classifier |
| `src/lib/rick-approval-gate-ordering/fixtures.ts` | Test-only OPEN simulation adapter |
| `src/lib/rick-autonomy/enforcement.ts` | Pass richer context into hook if needed |
| `control-center/lib/gates.js` | Align CLOSED display/source; no OPEN path |
| `control-center/server.js` / layout | Optional business approval presentation |
| `package.json` | smoke/audit scripts |
| `.hermes/development/stages/rick-business-operations-gate-stage1.json` | Fill smoke/audit commands after B (still CLOSED) |
| `rick/ACTIVE-PHASE.md` | Only after impl PASS + human process — not in auth packet |

### Must NOT change for authority expansion (Stage 1)

| Path / concern | Rule |
|---|---|
| Set gate state to OPEN | Forbidden (Decision C) |
| `rick/CHARTER.md` L3/L4 lists | Unchanged |
| `standing-authority.ts` semantics | Unchanged (may import closed helper) |
| Money/publish/deploy ENABLED | Forbidden |
| Live provider adapters with side effects | Forbidden |
| Credentials / customer live mutation | Forbidden |

Scope allow from stage register remains guidance: `src/lib/rick-business-operations-gate/`, scripts, stage json, package.json, ACTIVE-PHASE — plus necessary AGO/CC integration files listed above. Scope deny still protects standing-authority / charter from semantic weaken; `types.ts` may gain CLOSED enum without opening.

---

## 12. SECURITY_IMPACT

| Impact | Stage 1 |
|---|---|
| Closes tool-hook BOG bypass | Positive (required) |
| Seals simulateBogOpen | Positive |
| Explicit CLOSED/OPEN type | Positive (clarity) |
| Attack surface of live business APIs | **Unchanged** — no live enablement |
| Tenant isolation verified claim | Must remain NO |

---

## 13. AUTHORITY_IMPACT

```
AUTHORITY_EXPANSION = NO
standing business execution authority = none granted
Charter L3/L4 = UNCHANGED
spend/publish/deploy = remain DISABLED
BUSINESS_OPERATIONS_GATE = CLOSED (before and after B)
Decision C / D = still NOT_AUTHORIZED after B
```

---

## Implementation sequence (after B approved)

1. Land `gate-state.ts` with `"CLOSED"` + legacy shim + tests 47–48  
2. Land classifier + domain-map + provenance + tests 49, 51  
3. Seal simulateBogOpen + tests 50, 53  
4. Fix tool hook + autonomy wiring + test 49  
5. Receipts + AV integration + selected 1–46  
6. Simulated adapters + test 55  
7. CC presentation foundation (no OPEN UI)  
8. Tenant NOT VERIFIED assertions (54)  
9. Full smoke/audit 1–55  
10. STOP with gate CLOSED — await Decision C separately  

---

## Forbidden during / after B without C/D

- Opening BOG  
- Real financial / publish / send / deploy / credential / customer-data / destructive external execution  
- Standing business authority grants  
- UI or env that can flip gate OPEN  
- Claiming TENANT_ISOLATION_VERIFIED  
- Treating B approval as C or D  

---

## STOP

This packet is for **Decision B — IMPLEMENT STAGE 1** authorization only.

```
DESIGN_DECISION_A = APPROVED
IMPLEMENTATION_DECISION_B = WAITING_HUMAN
GATE_OPEN_DECISION_C = NOT_AUTHORIZED
LIVE_AUTHORITY_DECISION_D = NOT_AUTHORIZED
BUSINESS_OPERATIONS_GATE = CLOSED
AUTHORITY_EXPANSION = NO
REAL_BUSINESS_ACTIONS_EXECUTED = NO
```

Do **not** implement until Michael approves B.  
Do **not** open BOG.  
Do **not** perform real business actions.
