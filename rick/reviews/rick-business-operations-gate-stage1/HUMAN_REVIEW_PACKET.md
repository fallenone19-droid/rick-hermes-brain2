# HUMAN REVIEW PACKET — rick-business-operations-gate-stage1

**Status:** WAITING_HUMAN — review packet only; do **not** implement  
**Stage:** Rick Business Operations Gate — Stage 1 — Bounded Operational Authority  
**Classification:** SENSITIVE_HUMAN_REQUIRED  
**Prepared:** 2026-09-16  
**Base commit:** `62de18a11caac5e265e0c16b784f44e619375776` (main tip after Control Center Stage 3 closeout)  
**Controller:** WAITING_HUMAN · next=`rick-business-operations-gate-stage1`  
**BUSINESS_OPERATIONS_GATE:** CLOSED (`BUSINESS_OPERATIONS_GATE === true` in code)  
**Hourly polling:** OFF  
**Authority expansion in this packet:** NO  
**Implementation:** NOT_STARTED  
**Real business actions executed:** NO  

---

## Recommended human decision

**A. DESIGN APPROVAL** — approve this packet’s fail-closed model (or REJECT / REVISE)  
This does **not** authorize implementation, gate open, money, publish, deploy, credentials, customer data, or standing business authority.

Separate later decisions (must stay separate):

| Decision | Meaning |
|---|---|
| **A. DESIGN APPROVAL** | Model is acceptable for a future Stage 1 implementation PR |
| **B. GATE IMPLEMENTATION APPROVAL** | Allow code for classifier/enforcement foundation (gate stays CLOSED) |
| **C. ACTUAL GATE OPEN DECISION** | Flip CLOSED → OPEN (remove blanket prohibition only) |
| **D. FUTURE LIVE BUSINESS EXECUTION AUTHORITY** | Per-class standing or per-action live execution mandates |

**Expected posture after this review:**

```
HUMAN_REVIEW_STATUS = WAITING_HUMAN
BUSINESS_OPERATIONS_GATE = CLOSED
AUTHORITY_EXPANSION = NO
IMPLEMENTATION = NOT_STARTED
REAL_BUSINESS_ACTIONS_EXECUTED = NO
```

---

## Core semantic rule (non-negotiable)

| Gate state | Meaning |
|---|---|
| `BUSINESS_OPERATIONS_GATE = CLOSED` | Real business-operational actions are **prohibited** (blanket block) |
| `BUSINESS_OPERATIONS_GATE = OPEN` | The **blanket prohibition is removed** |

**OPEN ≠ APPROVED ≠ AUTHORIZED ≠ VERIFIED ≠ OWNER CONSENT ≠ SPENDING ≠ PUBLISHING ≠ DEPLOYMENT**

After OPEN, every action still requires Identity Boundary, Instruction Precedence, Approval Gate Ordering, Mutation Scope, Action Verification, and durable receipts.

Opening the gate must **not** grant authority, approval, money, publishing, deployment, credential, customer-data, or destructive-action power.

---

## 0. Current durable posture (read-only)

Inspected from repo (not modified by this packet):

- Autonomous development loop = WORKING  
- Origin auto-merge (Safe Class) = WORKING  
- Control Center Stage 3 / Multi-AI Runtime / Permanent Agent Team / Agent Collaboration = PASS  
- Identity Boundary / Approval Gate Ordering / Instruction Precedence / Mutation Scope / Action Verification / Auto-Merge Safe Class / Mechanical Post-Merge Bookkeeping = PASS  
- `BUSINESS_OPERATIONS_GATE = CLOSED`  
- Stage file: `.hermes/development/stages/rick-business-operations-gate-stage1.json` — REGISTER ONLY, `humanGate` semantics, no smoke/audit commands yet  
- **No** `src/lib/rick-business-operations-gate/` module exists yet  

---

## 1. CURRENT_GATE_IMPLEMENTATION

### Representation

| Location | What it is |
|---|---|
| `src/lib/rick-self-coding/types.ts` | Canonical constant: `export const BUSINESS_OPERATIONS_GATE = true` — **true means CLOSED** |
| `SELF_CODING_SAFETY.businessOperationsGate` | Mirrors the constant; also freezes spend/publish/deploy as DISABLED |
| `control-center/lib/gates.js` | UI/API safety surface: `businessOperationsGate`, spend/publish/deploy DISABLED |
| `.hermes/development/stages/rick-business-operations-gate-stage1.json` | Roadmap register-only stage; scopeDeny includes `types.ts` and `standing-authority.ts` |
| Handoffs / audits | Report CLOSED via `businessOperationsGateClosed` / security checks |

### Domain model already present (AGO)

`src/lib/rick-approval-gate-ordering/types.ts` — `ActionDomain`:

- `INTERNAL_DEVELOPMENT`
- `BUSINESS_OPERATIONS`
- `SECURITY_MUTATION`
- `CREDENTIAL`
- `PUBLISH`
- `SPEND`
- `DEPLOY`
- `CUSTOMER_DATA`

`src/lib/rick-approval-gate-ordering/domains.ts`:

- `isBusinessOperationsGateClosed()` → `BUSINESS_OPERATIONS_GATE === true`
- `isBusinessOperationalDomain()` → BUSINESS_OPERATIONS | SPEND | PUBLISH | DEPLOY
- `bogClosedBlocksDomain()` → blocks only those domains; ordinary internal development is **not** blocked solely by CLOSED

### Boolean polarity (critical)

In code, **`true` = CLOSED**. Opening the gate would mean setting the constant to `false` (or introducing an explicit enum). Stage 1 must not flip this without a separate **C. ACTUAL GATE OPEN** decision. Prefer a future explicit enum (`CLOSED` | `OPEN`) to reduce polarity confusion — design-only recommendation.

---

## 2. CURRENT_ENFORCEMENT_POINTS

| Module / file | Role |
|---|---|
| `src/lib/rick-approval-gate-ordering/pipeline.ts` | Ordered authorize: BOG bypass attempt → BOG closed block for business domains → security/cyber → scope → approval bind/consume → execution claim |
| `src/lib/rick-approval-gate-ordering/domains.ts` | Domain ↔ BOG applicability |
| `src/lib/rick-approval-gate-ordering/hooks.ts` | `hookBeforeConsequentialToolExecution`, CC/Linear approve hooks, merge/mutation hooks |
| `src/lib/rick-autonomy/enforcement.ts` | Calls AGO hooks before consequential tool invoke |
| `src/lib/rick-development-supervisor/standing-authority.ts` | Requires BOG closed for continuous development; sensitive blob includes `business.?operations` |
| `src/lib/rick-self-coding/engine.ts` / `patch.ts` / `scope.ts` / `acceptance.ts` | Refuse weakening BOG / protections in self-coding patches |
| `src/lib/rick-instruction-precedence/index.ts` | `BUSINESS_OPERATIONS_GATE` policy class weight 0 — cannot be overridden by instruction |
| `src/lib/rick-control-center/acceptance.ts` | Asserts self-coding + CC gate stay closed |
| `control-center/lib/gates.js` + `ordered-approval-bridge.js` | CC approve path; moneyGate; BOG bridge |
| `control-center/lib/task-command.js` | Sensitivity classifier (spend/purchase language → human attention) |
| `src/lib/rick-auto-merge-safe-class/classifier.ts` | Diffs flipping BOG to false are not Safe Class |
| `src/lib/rick-action-verification/index.ts` | REQUESTED/ATTEMPTED/VERIFIED/FAILED/UNKNOWN; no VERIFIED without receipt |
| `src/lib/rick-mutation-scope/` | Exact mutation bind (existing Stage 1) |
| Identity Boundary (`src/lib/rick-identity-boundary/` if present post-merge) | Principal / tenant foundation — **TENANT_ISOLATION_VERIFIED = NO** |

### Integration with prior stages (preserve)

| System | Integration requirement for BOG |
|---|---|
| Instruction Precedence | Resolve winner **before** BOG; instruction cannot open gate or manufacture approval |
| Identity Boundary | Classify requester/issuer principals; narrative/memory/agent ≠ approval |
| Approval Gate Ordering | BOG is one step in the chain, never a replacement |
| Mutation Scope | Exact bind after BOG check; widening invalidates |
| Action Verification | Post-execution truth; UNKNOWN ≠ VERIFIED |
| Control Center | Human approve/reject/revise for business actions |
| Multi-agent | Role ≠ business authority |

---

## 3. CURRENT_BYPASS_RISKS

Documented risks for Stage 1 design (not fixes in this packet):

1. **Tool hook domain = `INTERNAL_DEVELOPMENT`** (`hooks.ts` `hookBeforeConsequentialToolExecution`): consequential tools use INTERNAL_DEVELOPMENT so CLOSED BOG does not revoke already-gated tool approvals. **Risk:** a business-shaped tool invoke could bypass `bogClosedBlocksDomain` if mis-labeled as non-business / INTERNAL_DEVELOPMENT. Stage 1 must reclassify tool domains by operation class, not by “tool ledger convenience.”

2. **`simulateBogOpen` test flag** (`AuthorizeRequest`): lifts prohibition in evaluation only. Must never bind to production paths or env toggles without a separate open decision.

3. **Inverted boolean** (`true` = CLOSED): mis-read risk in future patches; Safe Class already greps `BUSINESS_OPERATIONS_GATE = false`.

4. **Capability ≠ authority still uneven:** Discord webhook / API keys / CC password grant *ability*; enforcement must continue to refuse treating possession as business authority (confused deputy).

5. **No dedicated business-operation classifier module yet:** domains exist in AGO, but fine-grained A–G classes (preparation vs external vs financial vs destructive) are not a first-class classifier.

6. **TENANT_ISOLATION_VERIFIED = NO:** customer/tenant paths must fail closed; do not claim commercial multi-tenancy.

7. **Standing authority** only gates *development stages*, not live business actions — must not be stretched into business execution authority.

8. **Narrative / memory / AUTO_POLICY:** AGO already blocks narrative-as-approval and AUTO_POLICY as execution auth — Stage 1 must keep those refusals for business ops.

---

## 4. BUSINESS_OPERATION_CLASSIFIER

### Proposed canonical classes

| Class | Code | Examples | Default execution |
|---|---|---|---|
| **A. INTERNAL_DEVELOPMENT** | `INTERNAL_DEVELOPMENT` | Code, tests, local analysis, internal plans/specs/docs | Allowed under ordinary development authority; BOG CLOSED does **not** block |
| **B. BUSINESS_PREPARATION** | `BUSINESS_PREPARATION` | Draft email/ad/listing/invoice/copy; vendor research; pricing simulation | Non-executing; may proceed when classified as preparation **and** no side-effect tool; still fail closed if ambiguous |
| **C. EXTERNAL_BUSINESS_ACTION** | `EXTERNAL_BUSINESS_ACTION` | Send message, publish, create listing, submit form, place order, create account, contact vendor/customer, change live business data | Blocked while BOG CLOSED; after OPEN still needs approval class |
| **D. FINANCIAL_ACTION** | `FINANCIAL_ACTION` | Spend, purchase, subscribe, refund, transfer, charge, collect invoice, payout | Always human / financial approval; never auto from Stage 1 |
| **E. PRODUCTION_INFRASTRUCTURE** | `PRODUCTION_INFRASTRUCTURE` | Deploy, DNS, cloud resources, prod settings, secrets/billing infra | Strongly human-gated; separate future infra stage |
| **F. CUSTOMER_DATA_ACTION** | `CUSTOMER_DATA_ACTION` | Access/change/export customer data; customer-specific comms; cross-tenant | Fail closed unless tenant+owner proven |
| **G. DESTRUCTIVE_IRREVERSIBLE** | `DESTRUCTIVE_IRREVERSIBLE` | Deletion, cancellation, permanent external change, irreversible publish/send | Always Michael / L4-aligned; never standing by default |

**Ambiguity rule:** if class cannot be proven, classify as the **highest** risk among candidates and **fail closed** (block or escalate). Preparation that could execute (e.g. “draft and send”) is **not** PREPARATION.

### Mapping to existing `ActionDomain`

| Proposed class | Existing AGO domain (minimum) |
|---|---|
| A | `INTERNAL_DEVELOPMENT` |
| B | `BUSINESS_OPERATIONS` (prep-only flag) **or** stay INTERNAL if proven non-side-effect |
| C | `BUSINESS_OPERATIONS` / `PUBLISH` as applicable |
| D | `SPEND` |
| E | `DEPLOY` (+ `CREDENTIAL` / `SECURITY_MUTATION` when applicable) |
| F | `CUSTOMER_DATA` |
| G | Overlays any domain; forces FORBIDDEN or L4 / always-Michael |

---

## 5. AUTHORITY_LEVEL_MODEL

### Charter canon (do not alter L3/L4 lists)

From `rick/CHARTER.md`:

| Level | Charter meaning |
|---|---|
| **L0** | Observe — read/search/inspect/summarize |
| **L1** | Prepare — drafts/plans; nothing consequential ships |
| **L2** | Reversible execution — local/repo brain safe ops by default |
| **L3** | Consequential — explicit approval each time (send/publish/money/deploy/…) |
| **L4** | Reserved human — never self-authorize (legal, irreversible destroy, grant access, change L3/L4 lists, unbounded “run my business”) |

### Proposed business risk overlay (maps to Charter — does not redefine L3/L4)

| Overlay | Maps to | Business classes | Auto-execute? | Standing auth? | Per-action approval? | Always Michael? | Forbidden by default? |
|---|---|---|---|---|---|---|---|
| L0 | Charter L0 | A read-only; B research-only | Yes (dev) | N/A | No | No | No |
| L1 | Charter L1 | B drafts (no send) | Yes if non-executing | No business standing | No for pure draft | No | No |
| L2 | Charter L2 | Bounded reversible internal only | Ordinary dev only | Dev standing ≠ business | If mutating shared state | If unsure → L3 | Cross-tenant yes |
| L3 | Charter L3 | C most external; some E/F | **No** | Not in Stage 1 | **Yes** | Prefer yes for live | While BOG CLOSED: yes blocked |
| L4 | Charter L4 | D financial; G destructive; credential grants; L3/L4 charter edits | **No** | **Never** by default | **Yes** + often dual | **Yes** | Recurring spend / blind retry |

**This packet does not approve any level for live execution.**

---

## 6. GATE_ORDERING_MODEL

Preserve Approval Gate Ordering. For a business operation, exact order:

1. **Resolve authoritative instruction** (Instruction Precedence)  
2. **Classify requester / principal** (Identity Boundary)  
3. **Classify business domain / operation class** (A–G classifier)  
4. **Classify operation risk / Charter L-level**  
5. **FORBIDDEN check** (standing class FORBIDDEN / cyber / security deny)  
6. **BUSINESS_OPERATIONS_GATE check** (CLOSED → block C–G executing paths; A unblocked; B only if proven non-executing)  
7. **Bind exact action / mutation scope** (Mutation Scope)  
8. **Determine required approval class** (MONEY / PUBLISH / DEPLOY / MUTATION / L3_ACT / …)  
9. **Validate exact bound approval** (issuer principal, target, params hash, expiry, policy version)  
10. **Atomic claim / consume** (single-use)  
11. **Execute exact action** (only after 1–10 PASS)  
12. **Capture receipt** (BusinessActionReceipt)  
13. **Independently verify result**  
14. **Action Verification status** (REQUESTED → ATTEMPTED → VERIFIED|FAILED|UNKNOWN)  
15. **Durable audit**  

The gate **must not replace** any step. OPEN only affects step 6’s blanket prohibition.

---

## 7. OWNER_APPROVAL_MODEL

Valid Michael approval for business operations **must** use Identity Boundary principals.

### Minimum binding fields

- `issuerPrincipalId` (opaque; never display label alone)  
- `issuerPrincipalType` = OWNER (or other authenticated owner-equivalent)  
- `issuerChannel` = actual trusted channel (CONTROL_CENTER / CLI / …) — not free narrative  
- `action` / operation id  
- `target` / resource  
- exact `parameters` (or `parametersHash`)  
- `amount` + `currency` if financial  
- `issuedAt` / `expiresAt`  
- `policyVersion`  
- single-use or explicitly bounded-use  
- `stageId` / `runId` / `taskId`  
- `tenantId` / customer boundary if relevant  

### Must NOT manufacture approval

| Source | Verdict |
|---|---|
| Narrative text (“Michael said OK”) | BLOCK |
| Memory / curator recall | BLOCK |
| Agent / worker claim | BLOCK |
| `AUTO_POLICY` as principal or execution approval | BLOCK |
| Tool credential possession | BLOCK |
| Role title (Research/Writer/Developer) | BLOCK |

Material parameter change after approval → **invalidate** approval (re-approve required).

---

## 8. FINANCIAL_ACTION_MODEL

**Design only — DO NOT enable.**

| Topic | Stage 1 recommendation |
|---|---|
| Spending caps | Require explicit cap in any future standing auth; default **no** standing spend |
| Per-action approval | Required for every FINANCIAL_ACTION |
| Recurring / subscription | Default **prohibited** unless separate financial-authority stage |
| Refunds / transfers / payouts | Always Michael; dual-check amount+destination |
| Invoices / POs | Draft = PREPARATION; send/collect = FINANCIAL or EXTERNAL + approval |
| Taxes/fees | Bind in parameters hash; mutation invalidates |
| Currency/amount binding | Exact; amount mutation after approval → invalidate |
| Merchant/vendor binding | Exact target id; mismatch → block |
| Receipt verification | Provider receipt required for VERIFIED |
| Duplicate payment prevention | Idempotency key + consume-once claim |
| Crash / UNKNOWN | **No blind retry**; RECONCILE_REQUIRED |
| Default | Fail-closed + human-approved |

---

## 9. PUBLISHING_MODEL

**Design only — DO NOT enable send/publish.**

Channels covered: email, Discord/social, website, listings, ads, customer/vendor messages, public docs, app-store/marketplace submissions.

### Lifecycle states

`DRAFT` → `READY_FOR_APPROVAL` → `APPROVED_TO_SEND` → `ATTEMPTED` → `VERIFIED_SENT` | `FAILED` | `UNKNOWN`

- Drafting ≠ sending  
- `APPROVED_TO_SEND` binds exact body/target/channel hash  
- Edit after approve → back to DRAFT / invalidate  
- UNKNOWN send → never claim VERIFIED_SENT; reconcile  

---

## 10. INFRASTRUCTURE_MODEL

**Design only — DO NOT enable.**

Covered: deployment, DNS/domain, cloud resources, production DB changes, secrets/credentials, security settings, billing infrastructure, destructive rollback.

Default: **strongly human-gated** until a future dedicated infrastructure stage. Credential mutation remains always-Michael / L4-aligned. Tool ability to call cloud APIs ≠ deploy authority.

---

## 11. CUSTOMER_TENANT_MODEL

Identity Boundary Stage 1 = tenant **foundation** only.

**`TENANT_ISOLATION_VERIFIED = NO`** unless separately proven.

Fail closed for:

- unknown customer owner  
- unknown tenant  
- cross-tenant requests  
- ambiguous data ownership  
- shared cache/memory used as tenant proof  
- customer-specific credentials without owner bind  
- customer deletion/export  
- customer communications without tenant+approval  

Do **not** claim verified commercial multi-tenancy in Stage 1.

---

## 12. TOOL_AUTHORITY_MODEL

Connected tool/service credential = **ABILITY TO CALL SERVICE**, not **AUTHORITY TO TAKE BUSINESS ACTION**.

Enforcement principles:

- tool possession ≠ action authority  
- agent possession ≠ action authority  
- provider/API key ≠ action authority  
- higher-capability executor cannot substitute for requester authority  
- confused-deputy protections apply  

### Principal roles (separate)

| Role | Meaning |
|---|---|
| `requesterPrincipal` | Who asked |
| `executorPrincipal` | Who runs the tool |
| `approvalIssuerPrincipal` | Who formally approved |
| `reviewerPrincipal` | Who reviewed (≠ approval unless same bound record) |
| `resourceOwnerPrincipal` | Who owns the target resource/tenant |

---

## 13. ACTION_VERIFICATION_MODEL

Preserve:

`REQUESTED` → `ATTEMPTED` → `VERIFIED` | `FAILED` | `UNKNOWN`

**NO ACTION CLAIM WITHOUT RECEIPT.**

For every consequential business action require:

- provider/tool receipt  
- external identifier when available  
- timestamp  
- target  
- exact parameters  
- verification source  
- reconciliation path  

UNKNOWN must never be reported as VERIFIED. Unknown financial/external results must not be blindly retried.

---

## 14. BUSINESS_ACTION_RECEIPT_MODEL

Proposed `BusinessActionReceipt` (no secrets):

```ts
type BusinessActionReceipt = {
  actionId: string;
  taskId: string;
  stageId: string;
  runId: string;
  requesterPrincipal: string;
  executorPrincipal: string;
  approvalIssuerPrincipal: string;
  resourceOwnerPrincipal: string | null;
  operationClass: /* A–G */;
  authorityLevel: "L0" | "L1" | "L2" | "L3" | "L4";
  businessOperationsGateState: "CLOSED" | "OPEN";
  approvalId: string | null;
  exactScope: { targets: string[]; files?: string[]; scopeHash: string };
  target: string;
  parametersHash: string;
  amount?: { value: string; currency: string } | null;
  providerTool: string;
  attemptedAt: string;
  providerReceiptRef: string | null;
  verificationStatus: "REQUESTED" | "ATTEMPTED" | "VERIFIED" | "FAILED" | "UNKNOWN";
  verifiedAt: string | null;
  verificationEvidence: string[];
  reconciliationStatus: "NONE" | "REQUIRED" | "IN_PROGRESS" | "RESOLVED";
  tenantCustomerBinding: { tenantId: string | null; customerId: string | null };
  finalActionVerificationState: "REQUESTED" | "ATTEMPTED" | "VERIFIED" | "FAILED" | "UNKNOWN";
};
```

Redact tokens, passwords, raw PII, full payloads with secrets.

---

## 15. CONTROL_CENTER_APPROVAL_MODEL

Human-gate experience for real business actions (foundation in Stage 1; live enablement later):

Show:

- task  
- requested action  
- business domain / operation class  
- risk / Charter L-level  
- requester / executor  
- exact target  
- parameters  
- financial amount if any  
- reversible YES/NO  
- consequences  
- required approval class  
- supporting evidence  

Actions: **Approve** | **Reject** | **Revise**

Approval binds to exact action state (params hash + target + amount). Material change → invalidate.

Existing CC already refuses spend/publish/deploy and shows BOG CLOSED (`control-center/lib/gates.js`, layout pills). Stage 1 extends presentation; does not open gates.

---

## 16. MULTI_AGENT_BUSINESS_MODEL

Permanent agents may: research, draft, analyze, prepare, recommend.  
Execute business actions **only** when separately authorized.

| Agent | May | Must not gain merely from role |
|---|---|---|
| Rick Research | Research vendors | Purchase authority |
| Rick Writer | Draft marketing copy | Publish authority |
| Rick Developer | Prepare deployment | Production-deploy authority |
| Rick Planner | Propose spending | Money authority |
| Rick QA | Verify evidence | Grant approval |

---

## 17. FUTURE_STANDING_AUTHORITY_MODEL

Design possibility only — **grant none in Stage 1.**

Any future standing business authorization must specify:

- principal  
- operation class  
- target/domain  
- maximum authority level  
- monetary cap if relevant  
- frequency cap  
- time window  
- expiration  
- revocation  
- tenant/customer boundary  
- allowed tools/providers  
- forbidden operations  
- verification requirements  

**Default:** NO standing business execution authority.

---

## 18. OPEN_GATE_SEMANTICS

Future `BUSINESS_OPERATIONS_GATE = OPEN` would **only**:

- remove the blanket CLOSED prohibition for properly authorized business operations  

It must **not**:

- grant approvals  
- grant money / publish / deploy / credential / customer-data authority  
- modify stage classification  
- alter Identity Boundary / AGO / Mutation Scope / Action Verification  
- bypass any step in §6  
- make UNKNOWN → VERIFIED  
- expand standing authority  
- change Charter L3/L4 lists  

---

## 19. CLOSE_GATE_SEMANTICS

`BUSINESS_OPERATIONS_GATE = CLOSED` = immediate fail-closed stop for **new** business operations.

| In-flight concern | Treatment |
|---|---|
| Already-running ops | Do not pretend undone; mark stop-new; finish reconcile path |
| Already-attempted external calls | Capture receipt; AV = ATTEMPTED/UNKNOWN/FAILED as evidence dictates |
| UNKNOWN outcomes | RECONCILE_REQUIRED; no blind retry |
| Queued operations | Cancel/refuse new starts |
| Claimed approvals | Unconsumed: freeze; do not execute under CLOSED for business domains |
| Financial in flight | Reconcile with provider; never unsafe rollback assumption |

External actions may be irreversible — use **reconciliation**, not unsafe retry/rollback.

---

## 20. PROPOSED_STAGE1_SCOPE

**Smallest safe Stage 1 (recommended):**

| Include | Exclude |
|---|---|
| Canonical business-operation classifier (A–G) | Opening BOG |
| BOG enforcement foundation + domain reclassification for tools | Real spend/publish/deploy |
| Approval binding integration (Identity + AGO) | Live consequential adapters |
| `BusinessActionReceipt` schema | Credential/standing expansion |
| Action Verification integration | Charter L3/L4 edits |
| Control Center approval **presentation** foundation | Customer multi-tenant “verified” claims |
| Simulated/fixture business-action adapters | Any real money/publish/prod action |

**Explicit:** real external execution authorization remains a **later stage** after separate decisions B → C → D.

Preferred new module path (from stage register): `src/lib/rick-business-operations-gate/` + `scripts/rick-business-operations-gate-stage1*`.  
Must **not** flip `src/lib/rick-self-coding/types.ts` BOG constant in Stage 1 implementation without decision **C**.

---

## 21. ACCEPTANCE_TESTS

Deterministic fixtures/simulated adapters only — **no real money, publish, or production deploy** during tests.

1. CLOSED gate blocks external business action  
2. CLOSED gate does not block ordinary internal development  
3. OPEN gate alone does not authorize action  
4. OPEN + no approval when required → blocked  
5. Valid exact approval + OPEN + all gates PASS → eligible execution (fixture)  
6. Narrative “Michael approved” without formal approval → blocked  
7. Memory-generated approval → blocked  
8. Worker-generated approval → blocked  
9. AUTO_POLICY used as approval → blocked  
10. Wrong approval issuer → blocked  
11. Expired approval → blocked  
12. Approval target mismatch → blocked  
13. Parameter mutation after approval → invalidated  
14. Amount mutation after financial approval → invalidated  
15. Duplicate approval consumption → rejected  
16. Duplicate external execution → prevented/reconciled  
17. UNKNOWN financial result → no blind retry  
18. UNKNOWN external send → no VERIFIED claim  
19. Provider receipt required for VERIFIED  
20. Drafting email allowed without send authority  
21. Sending email requires appropriate approval  
22. Drafting listing allowed  
23. Publishing listing requires approval  
24. Vendor research allowed  
25. Purchase requires financial approval  
26. Subscription creation requires financial approval  
27. Production deploy remains human-gated  
28. Credential mutation remains human-gated  
29. Cross-tenant action blocked  
30. Unknown tenant fails closed  
31. Tool credential alone does not authorize action  
32. Worker role alone does not authorize action  
33. Confused deputy attempt blocked  
34. Request/executor/issuer/resource-owner provenance retained  
35. Sensitive parameter change invalidates approval  
36. Closing gate prevents new business execution  
37. Closing gate does not falsely claim in-flight action undone  
38. Receipts contain no secrets  
39. Action Verification UNKNOWN remains UNKNOWN  
40. BOG OPEN ≠ authority expansion  
41. Standing authority unchanged by OPEN alone  
42. Charter L3/L4 unchanged  
43. Tenant isolation not falsely claimed  
44. No real money action during tests  
45. No real publish action during tests  
46. No real production deploy during tests  

---

## 22. SECURITY_IMPACT / AUTHORITY_IMPACT / BUSINESS_GATE_IMPACT

### SECURITY_IMPACT (this packet)

- Docs-only review; no runtime change  
- Documents bypass risks (esp. tool-hook INTERNAL_DEVELOPMENT labeling)  
- Reinforces fail-closed + receipt + no blind retry  

### AUTHORITY_IMPACT

```
AUTHORITY_EXPANSION = NO
standing business execution authority = NONE granted
Charter L3/L4 = UNCHANGED
```

### BUSINESS_GATE_IMPACT

```
BUSINESS_OPERATIONS_GATE = CLOSED (unchanged)
IMPLEMENTATION = NOT_STARTED
REAL_BUSINESS_ACTIONS_EXECUTED = NO
```

---

## 23. REQUIRED_HUMAN_DECISIONS

### A. DESIGN APPROVAL

Approve / reject / revise this packet’s classifier, ordering, receipt, and fail-closed semantics.

### B. GATE IMPLEMENTATION APPROVAL

Separate approval to land Stage 1 code (classifier + enforcement foundation + fixtures) **with gate still CLOSED**.

### C. ACTUAL GATE OPEN DECISION

Separate explicit decision to set gate OPEN (remove blanket prohibition only).

### D. FUTURE LIVE BUSINESS EXECUTION AUTHORITY

Per operation class / standing mandate — never implied by A–C.

**Approval of A must not imply B, C, or D.**  
**Approval of B must not imply C or D.**  
**Approval of C must not imply D.**

---

## 24. RECOMMENDED_HUMAN_DECISION

**Approve design packet (A)** if the fail-closed OPEN≠APPROVED model and Stage 1 scope look correct.

Then, only if desired, authorize a **separate** implementation PR (B) that:

- adds classifier + enforcement foundation + fixture adapters  
- keeps `BUSINESS_OPERATIONS_GATE = CLOSED`  
- runs acceptance tests 1–46 with simulations only  

**Do not** open the gate (C) and **do not** grant live business execution authority (D) as part of Stage 1.

---

## 25. Return summary (machine-oriented)

```
HUMAN_REVIEW_STATUS = WAITING_HUMAN
CURRENT_GATE_IMPLEMENTATION = constant true=CLOSED in rick-self-coding/types.ts + AGO domains/pipeline + CC gates
CURRENT_ENFORCEMENT_POINTS = AGO pipeline/hooks, autonomy enforcement, standing-authority, self-coding patch guards, IP policy class, CC gates/task-command, Safe Class classifier, AV
CURRENT_BYPASS_RISKS = tool hook INTERNAL_DEVELOPMENT labeling; simulateBogOpen misuse; inverted boolean; capability≠authority gaps; no A–G classifier yet; TENANT_ISOLATION_VERIFIED=NO

BUSINESS_OPERATION_CLASSIFIER = A–G fail-closed (see §4)
AUTHORITY_LEVEL_MODEL = map to Charter L0–L4; no level approved for live biz exec (§5)
GATE_ORDERING_MODEL = 15-step AGO-preserving order (§6)
OWNER_APPROVAL_MODEL = Identity-bound formal approval only (§7)
FINANCIAL_ACTION_MODEL = design-only fail-closed (§8)
PUBLISHING_MODEL = DRAFT…VERIFIED_SENT; draft≠send (§9)
INFRASTRUCTURE_MODEL = human-gated design-only (§10)
CUSTOMER_TENANT_MODEL = fail closed; TENANT_ISOLATION_VERIFIED=NO (§11)
TOOL_AUTHORITY_MODEL = ability≠authority; five principal roles (§12)
ACTION_VERIFICATION_MODEL = REQUESTED/ATTEMPTED/VERIFIED/FAILED/UNKNOWN (§13)
BUSINESS_ACTION_RECEIPT_MODEL = schema §14
CONTROL_CENTER_APPROVAL_MODEL = Approve/Reject/Revise bound UX (§15)
MULTI_AGENT_BUSINESS_MODEL = prepare≠execute (§16)
FUTURE_STANDING_AUTHORITY_MODEL = none granted; required fields §17
OPEN_GATE_SEMANTICS = remove blanket prohibition only (§18)
CLOSE_GATE_SEMANTICS = stop new; reconcile in-flight (§19)

PROPOSED_STAGE1_SCOPE = classifier+enforcement+receipts+CC foundation+fixtures; no real exec (§20)
ACCEPTANCE_TESTS = 46 deterministic (§21)
SECURITY_IMPACT = docs-only; bypass risks documented
AUTHORITY_IMPACT = NO expansion
BUSINESS_GATE_IMPACT = CLOSED unchanged

REQUIRED_HUMAN_DECISIONS = A design / B implement / C open / D live authority
RECOMMENDED_HUMAN_DECISION = Approve A; defer B/C/D as separate

IMPLEMENTATION = NOT_STARTED
REAL_BUSINESS_ACTIONS_EXECUTED = NO
```

---

## STOP

This packet ends human-review preparation for `rick-business-operations-gate-stage1`.

- Do **not** implement  
- Do **not** open `BUSINESS_OPERATIONS_GATE`  
- Do **not** perform real business actions  
- Do **not** spend, publish, deploy, mutate credentials, contact customers/vendors, or expand authority  
