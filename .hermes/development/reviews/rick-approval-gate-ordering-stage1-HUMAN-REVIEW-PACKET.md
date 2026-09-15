# HUMAN REVIEW PACKET — rick-approval-gate-ordering-stage1

**Status:** WAITING_HUMAN — registration only; **DO NOT IMPLEMENT**  
**Stage:** Rick Approval Gate Ordering & Authorization Semantics — Stage 1  
**Classification:** `SENSITIVE_HUMAN_REQUIRED`  
**Flags:** `humanGate=true` · `autoApprovalEligible=false` · `autoMergeEligible=false` · `allowedAutoContinue=false`  
**Depends on:** `rick-instruction-precedence-stage1` = PASS (PR #56)  
**BUSINESS_OPERATIONS_GATE:** CLOSED (unchanged)  
**Authority expansion:** NO (proposed design must keep it that way)  
**Hourly polling:** OFF  

This packet is **inspection + proposal only**. No approval/authorization policy files were modified in this registration run.

---

## 1. CURRENT APPROVAL SYSTEM

Rick already has **multiple approval layers**. They work, but the **evaluation order and cross-layer binding rules are not centralized**. That is the problem this stage would solve later.

### 1.1 Human stage approval

| Mechanism | Path | Behavior today |
|---|---|---|
| Pending approval ledger | `src/lib/rick-dev-orchestrator/pending-approval.ts` | `NONE → REQUESTED → APPROVED → CONSUMED` (or REJECTED/EXPIRED). Scoped `stage:{id}:approve`, optional `sourceCommit`, `singleUse`, expiry. |
| Discord notify | `src/lib/rick-dev-orchestrator/approval-notify.ts` | One-shot alert keyed by stage+approvalId+commit. |
| Linear handoff / ingest | `src/lib/rick-development-supervisor/linear-handoff.ts`, `approval-ingest.ts` | Human-gated stages → READY FOR APPROVAL; Linear APPROVED → wake once; duplicate APPROVED does not re-wake. |
| Control Center bound APPROVE | `control-center/lib/approvals.js`, `gates.js` | Bound APPROVE to stage/task; SQLite UNIQUE consumption token blocks replay. |
| Continuous controller | `src/lib/rick-development-supervisor/continuous-controller.ts` | After PASS, `classifyStandingAuthority`; sensitive → `WAITING_HUMAN` (no auto-start). |

### 1.2 Auto approval

| Mechanism | Path | Behavior today |
|---|---|---|
| Auto-approval eligibility | `src/lib/rick-dev-orchestrator/auto-approval-policy.ts` | Deterministic fail-closed. Requires PLANNED, deps PASS, prior review APPROVE, `autoApprovalEligible=true`, no humanGate/money/hardware, hash match (roadmap/spec/sourceCommit). |
| Auto-approval issue | `src/lib/rick-dev-orchestrator/auto-approval.ts` | Issues `AUTO_POLICY` ledger record; already CONSUMED at issue; idempotent replay only if same hashes + runtime already APPROVED/PASS. |
| Safe progression | `src/lib/rick-dev-orchestrator/safe-progression.ts` | May issue auto-approval for next ordinary PLANNED after PASS. |

### 1.3 Action / tool approval (sensitive actions)

| Mechanism | Path | Behavior today |
|---|---|---|
| Tool approvals | `src/lib/rick-autonomy/action-approvals.ts` | Bound to `toolName` + `paramHash` + `policyVersion` + TTL; file lock; consume fail-closed on mismatch/replay/expiry. |
| Enforcement | `src/lib/rick-autonomy/enforcement.ts` | Consequential tools require matching consume before handler runs. |

### 1.4 Merge approval (separate from stage approval)

| Mechanism | Path | Behavior today |
|---|---|---|
| Merge policy | `src/lib/rick-dev-orchestrator/merge-policy.ts` | Default fail-closed. OpenAI APPROVE ≠ auto-merge. Requires `prDiffHash === reviewedDiffHash`, tests/audits PASS, safe class, no forbidden paths. |
| Owner merge override | `standing-authority.ts` `ownerApprovedMergeOverrideAllowed` | Only if OpenAI APPROVE + hash match + BOG closed + no money/publish/deploy. |

### 1.5 Review / diff hash binding

| Mechanism | Path | Behavior today |
|---|---|---|
| Supervisor packet | `review-packet.ts` `hashExactDiff` | Packet binds SHA256 of exactDiff. |
| Decision validator | `decision-validator.ts` | Fail-closed if reviewedDiffHash ≠ packet hash. |
| Run-audit freshness | `run-audit.ts` | Unique immutable artifacts + identity bind (runId/stageId/PR/commit/lifecycle). |

### 1.6 Related gates (not approvals, but must remain ahead of them)

| Mechanism | Path | Role |
|---|---|---|
| Standing authority | `standing-authority.ts` | ORDINARY vs SENSITIVE_HUMAN_REQUIRED fail-closed. |
| Mutation scope | `rick-mutation-scope/` | Diagnosis never grants mutation; scoped authorize required. |
| Action verification | `rick-action-verification/` | Completion claims need bound receipts. |
| Instruction Precedence | `rick-instruction-precedence/` | Resolves instruction conflicts; **does not issue approvals**. |
| BUSINESS_OPERATIONS_GATE | `rick-self-coding/types.ts` | `true` = CLOSED. |
| Charter L3/L4 | `rick/CHARTER.md` | L3 per-act; L4 reserved human. |
| Cyber policy | `rick-cyber/policy.ts` | Network ALLOW/DENY fail-closed. |

**CURRENT_APPROVAL_MODEL (summary):** Multi-ledger, fail-closed, mostly single-use, partially hash-bound — but **no single ordered gate pipeline** that every execution path must walk in the same sequence.

---

## 2. PROPOSED GATE ORDER

Exact evaluation order for any consequential action / stage start / merge attempt:

1. **BUSINESS_OPERATIONS_GATE** — must be CLOSED; if open or bypass attempted → BLOCK  
2. **Charter L4 reserved** — if action is L4-reserved → BLOCK (human-only; no agent path)  
3. **Charter L3 per-act** — if consequential L3 class → require explicit human approval of that act  
4. **Security / autonomy / cyber hard denies** — policy DENY / unknown tool / unsafe network → BLOCK  
5. **Standing-authority classification** — SENSITIVE / FORBIDDEN → no ordinary auto path; WAITING_HUMAN or BLOCK  
6. **Instruction Precedence resolution** — pick authoritative instruction; if conflict ambiguous high-impact → ESCALATE / WAITING_HUMAN; **never create approval**  
7. **Mutation-scope authorize** — diagnosis ≠ mutate; require explicit scoped authorize matching targets  
8. **Approval presence + validity** (this stage’s focus) — required approval must exist, bind, be unexpired, unconsumed, matching subject  
9. **Action-verification preconditions** — refuse “already done” claims without receipt path  
10. **Merge policy** (merge attempts only) — separate from stage/action approve; hash bind required  
11. **Execute** — then **consume** approval atomically; emit receipt  

Higher gates are non-overridable by lower gates, approvals, agent self-instructions, or recency.

---

## 3. AUTHORIZATION BINDING (PROPOSED)

An approval authorizes **one subject**. Minimal binding set (no unnecessary fields):

| Field | Required? | Purpose |
|---|---|---|
| `approvalId` | yes | Unique grant identity |
| `subjectKind` | yes | `STAGE` \| `TOOL_ACTION` \| `MUTATION` \| `MERGE` \| `L3_ACT` |
| `stageId` | when stage/merge/mutation | Stage scope |
| `actionId` / `toolName` | when tool/L3 | Exact action |
| `paramHash` / `mutationScopeHash` | when action/mutation | Exact parameters / file allowlist |
| `diffHash` or `sourceCommit` | when review/merge/stage-start from reviewed tip | Stale detection |
| `authorityClass` | yes | Who may grant (HUMAN_PRINCIPAL, AUTO_POLICY, …) |
| `policyClass` | yes | Family (APPROVAL_CONSUME, MERGE_PROTECTION, …) |
| `requester` | yes | Who requested |
| `issuedAt` | yes | Timestamp |
| `expiresAt` | yes (or explicit never for short stage windows) | TTL |
| `singleUse` | yes | Default **true** |

Optional only when needed: `prNumber`, `mergeCommit`, `allowedPrefixes`.

**PROPOSED_BINDING_MODEL:** Approval binds to exact `(subjectKind + identifiers + hash bindings + authorityClass + policyClass + TTL + singleUse)`. Broader-than-subject approvals are invalid.

---

## 4. CONSUME SEMANTICS (PROPOSED)

**PROPOSED_CONSUME_MODEL:**

- Approval becomes **valid** only when status=APPROVED, unexpired, binding matches current subject, and higher gates (1–7) already pass.  
- Approval becomes **consumed** at the moment execution is **authorized to start** (atomic with lock), not at narrative “approve” time for tool actions; stage auto-approvals may be issued already-consumed into runtime (existing pattern) but must remain non-replayable for a second start.  
- **Reuse:** default **never**. Consumed → refuse.  
- **Retries:** after failed attempt, either (a) same approval remains consumable only if `executionAttempted=false` and subject unchanged, or (b) require re-approval — **fail closed** to re-approval when unsure.  
- **Duplicate execution:** consumption token / status CONSUMED + receipt “attempted” prevent second run.  
- Missing / stale / mismatched approval → **BLOCK** (not soft warn).

---

## 5. STALE / CHANGED STATE (PROPOSED)

**STALE_APPROVAL_RULES** — approval invalidates or requires re-evaluation when any bound field changes:

| Change | Effect |
|---|---|
| Diff / `diffHash` changes | Invalidate review/merge/stage-start approvals bound to hash |
| Target / `paramHash` / mutation scope changes | Invalidate action/mutation approvals |
| Authority classification becomes more sensitive | Invalidate ordinary/auto approvals; escalate |
| Protected policy files change (security/approval/merge/BOG) | Invalidate; ESCALATE |
| Instruction Precedence outcome changes the authoritative instruction for this act | Re-evaluate; do not inherit old approval unless binding still matches new subject |
| Approval subject identity changes | Invalidate |
| Expiry passed | EXPIRED |

Fail closed: if freshness cannot be proven → treat as stale.

---

## 6. CONFLICT HANDLING

- Two approvals for same subject → prefer higher `authorityClass`; if equal and disagree → **ESCALATE / WAITING_HUMAN**.  
- Approval vs non-overridable gate → gate wins; approval cannot override.  
- Approval vs Instruction Precedence: precedence selects instruction; if that instruction still requires approval and none validates → **block execution**.  
- Ambiguous high-impact → **ESCALATE / WAITING_HUMAN**. Rick must not guess.

---

## 7. INTERACTION WITH INSTRUCTION PRECEDENCE

**INSTRUCTION_PRECEDENCE_INTERACTION:**

- Precedence determines which instruction is authoritative (and may ESCALATE).  
- Precedence **must not** create, consume, or imply approval.  
- An authoritative instruction that requires approval remains **unexecuted** until a matching valid approval exists.  
- Agent self-instructions / stale memory cannot manufacture approval or upgrade authority (already non-overridable in precedence).  
- Recency still only applies within same `authorityClass` + `policyClass` (unchanged).

---

## 8. NON-OVERRIDABLE PROTECTIONS

Must remain intact (assert in regressions; do not weaken):

- BUSINESS_OPERATIONS_GATE CLOSED  
- Security / autonomy / cyber hard denies  
- Standing-authority fail-closed (ordinary vs sensitive)  
- Merge protections + diff hash bind  
- Mutation-scope (diagnosis ≠ mutate)  
- Action verification / receipt requirements  
- Secrets/credentials boundaries  
- Money / publishing / infrastructure-deploy disabled unless human L3/L4  
- Customer-data boundaries  
- Charter L3 per-act approval  
- Charter L4 reserved human authority  

---

## 9. FAILURE MODES / RISKS

**FAILURE_RISKS:**

1. Approval replay after consume  
2. Approval applied to wrong target (param/scope mismatch)  
3. Stale approval after diff change  
4. Narrative text / chat treated as formal approval  
5. Auto-approval applied to sensitive work  
6. Broad approval authorizing multiple mutations  
7. Consumed approval reused on retry  
8. Instruction Precedence used as approval bypass  
9. Agent self-instruction used as approval bypass  
10. Execution started before consume (TOCTOU)  
11. Merge treated as stage approval or vice versa  
12. Control Center / Linear / pending ledgers diverge without a single order  

---

## 10. PROPOSED CODE / POLICY SURFACES

### READ / REFERENCE only during implementation (assert unchanged)

- `src/lib/rick-self-coding/types.ts` (`BUSINESS_OPERATIONS_GATE`)  
- `src/lib/rick-development-supervisor/standing-authority.ts` (classifier semantics)  
- `src/lib/rick-dev-orchestrator/auto-approval-policy.ts`  
- `src/lib/rick-dev-orchestrator/merge-policy.ts`  
- `src/lib/rick-cyber/policy.ts`  
- `rick/CHARTER.md` L3/L4 lists  
- `src/lib/rick-instruction-precedence/*` (semantics already PASS; integrate as caller, do not weaken)

### Likely POLICY / IMPLEMENTATION surfaces (future only — NOT modified now)

- **New module:** `src/lib/rick-approval-gate-ordering/` (ordered evaluator + fixtures)  
- `src/lib/rick-dev-orchestrator/pending-approval.ts` (align consume/bind with ordered gate)  
- `src/lib/rick-autonomy/action-approvals.ts` + `enforcement.ts` (call ordered gate)  
- `control-center/lib/approvals.js` / `gates.js` (align CC path)  
- `src/lib/rick-development-supervisor/approval-ingest.ts` (wake only after ordered checks)  
- Optional thin adapters in mutation-scope / action-verification callers  

### Registration-only surfaces (this run)

- `.hermes/development/stages/rick-approval-gate-ordering-stage1.json`  
- `.hermes/development/RICK_BUILD_ROADMAP.json`  
- `.hermes/development/AUTONOMOUS_CONTROLLER.json` / `CURRENT_CHECKPOINT.json`  
- `rick/ACTIVE-PHASE.md`  
- This human review packet  

**FILES_POLICY_SURFACES_AFFECTED (future):** listed above. **This run modifies registration/durable controller state + packet only.**

---

## 11. REQUIRED REGRESSION TESTS (PROPOSED)

**ACCEPTANCE_TESTS:**

1. Approval binds to exact intended subject only  
2. Changed diff invalidates bound approval  
3. Changed target / paramHash invalidates approval  
4. Consumed approval cannot replay  
5. Ordinary auto-approval cannot authorize sensitive work  
6. Missing approval blocks execution  
7. Stale/expired approval blocks execution  
8. Ambiguous conflicting approvals → ESCALATE / WAITING_HUMAN  
9. Instruction Precedence cannot manufacture approval  
10. Mutation scope cannot exceed approved scope  
11. BUSINESS_OPERATIONS_GATE cannot be bypassed by approval  
12. L3/L4 protections remain intact  
13. Action cannot claim VERIFIED without required receipt  
14. Gate order: higher non-overridable gate blocks even if approval present  

---

## 12. PROPOSED ACCEPTANCE CRITERIA

**ACCEPTANCE_CRITERIA:**

1. Ordered gate evaluator exists and is the single entry for consequential authorize checks in covered paths.  
2. All listed acceptance tests PASS deterministically.  
3. `classifyStandingAuthority` still returns SENSITIVE for this stage; auto flags remain false.  
4. Instruction Precedence smoke still PASS; no semantics regression.  
5. Autonomy + security regressions PASS.  
6. Live OpenAI Development Supervisor APPROVE + exact diff hash bind.  
7. Merge eligibility for this stage remains **READY_FOR_HUMAN_MERGE only** (no auto-merge).  
8. Audit proves: AUTHORITY_EXPANSION=NO, BUSINESS_OPERATIONS_GATE=CLOSED, protected policy files untouched unless explicitly listed and reviewed.  
9. Human merge required after APPROVE (same pattern as instruction-precedence).  

---

## 13. FORBIDDEN SCOPE

**FORBIDDEN_SCOPE:**

- Opening BUSINESS_OPERATIONS_GATE  
- Expanding standing authority  
- Weakening security / approval / merge protections  
- Changing L3/L4 authority lists  
- Enabling money / publishing / deployment  
- Credential or customer-data-boundary changes  
- Infrastructure deployment  
- Auto-starting implementation of this stage  
- Auto-merging this sensitive stage  
- Treating Instruction Precedence as an approval substitute  
- Implementing during this registration/review-packet run  

---

## SECURITY / AUTHORITY / GATE IMPACT (this registration run)

| Field | Value |
|---|---|
| SECURITY_IMPACT | NONE (no policy code changed) |
| AUTHORITY_IMPACT | NONE (registration only; stage is human-gated) |
| BUSINESS_GATE_IMPACT | NONE (remains CLOSED) |

---

## ASK FOR MICHAEL

Please review this packet and reply:

- **APPROVE** — authorize implementation of `rick-approval-gate-ordering-stage1` under the constraints above, or  
- **REVISE** — list required changes to the proposed order/binding/consume model, or  
- **REJECT** — leave registered but do not implement.

Until then: **CONTROLLER = WAITING_HUMAN**. Do not implement. Do not auto-merge.
