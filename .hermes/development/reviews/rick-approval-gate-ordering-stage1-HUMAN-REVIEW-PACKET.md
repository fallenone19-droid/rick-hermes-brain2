# HUMAN REVIEW PACKET (REVISED) — rick-approval-gate-ordering-stage1

**HUMAN_REVIEW_STATUS:** WAITING_HUMAN  
**Stage:** Rick Approval Gate Ordering & Authorization Semantics — Stage 1  
**Classification:** `SENSITIVE_HUMAN_REQUIRED`  
**Flags:** `humanGate=true` · `autoApprovalEligible=false` · `autoMergeEligible=false` · `allowedAutoContinue=false`  
**Depends on:** `rick-instruction-precedence-stage1` = PASS (PR #56)  
**Revision:** Corrects BUSINESS_OPERATIONS_GATE domain semantics, ordered authorization pipeline, approval≠authority, AUTO_POLICY naming, formal human approval, material invalidation, concurrency/replay.  

**This run:** inspection + packet revision only.  
**Not done:** implementation, policy mutation, gate open, standing-authority change, implementation PR.

---

## HUMAN_REVIEW_STATUS

`WAITING_HUMAN` — revised packet ready for Michael APPROVE / REVISE / REJECT.  
Do not implement until APPROVE.

---

## CURRENT_APPROVAL_MODEL

Rick today uses **multiple ledgers / paths**, fail-closed in pieces, but **without one domain-aware ordered pipeline**:

| Layer | Path | What it is today |
|---|---|---|
| Pending human stage approval | `src/lib/rick-dev-orchestrator/pending-approval.ts` | `NONE→REQUESTED→APPROVED→CONSUMED`; scope `stage:{id}:approve`; optional `sourceCommit`; single-use. |
| Discord / Linear / CC | `approval-notify.ts`, `linear-handoff.ts`, `approval-ingest.ts`, `control-center/lib/approvals.js` | Human notify; Linear APPROVED wakes once; CC bound APPROVE + UNIQUE consumption token. |
| AUTO_POLICY | `auto-approval-policy.ts` + `auto-approval.ts` | Deterministic eligibility for ordinary stages; issues ledger record and promotes `STAGE_RUNTIME` to APPROVED; record marked **CONSUMED at issue** (see AUTO_APPROVAL_SEMANTICS). |
| Tool / consequential action | `rick-autonomy/action-approvals.ts` + `enforcement.ts` | `toolName` + `paramHash` + `policyVersion` + TTL; file-lock consume; replay refused. |
| Merge | `merge-policy.ts` | Separate from stage approval; requires review APPROVE + `prDiffHash===reviewedDiffHash`; default fail-closed. |
| Standing authority | `standing-authority.ts` | ORDINARY vs SENSITIVE_HUMAN_REQUIRED vs blockers; BOG must stay closed for ordinary continuous class. |
| Instruction Precedence | `rick-instruction-precedence/` | Resolves which instruction wins; **does not issue approvals**. |
| Mutation scope / receipts | `rick-mutation-scope/`, `rick-action-verification/` | Diagnosis≠mutate; VERIFIED needs bound receipt. |
| BUSINESS_OPERATIONS_GATE | `rick-self-coding/types.ts` (`true` = CLOSED) | Currently treated as a global freeze for self-coding / ordinary continuous authority; **must not be mis-modeled as “blocks all development” in the permanent pipeline** (see semantics below). Gate value itself is **not changed** in this review. |

**Gap this stage would address later:** one ordered, domain-aware authorize path so every consequential execution answers the same questions in the same order — without expanding authority.

---

## BUSINESS_OPERATIONS_GATE_SEMANTICS

### Required meaning (design for this stage — gate code unchanged now)

| Gate state | Meaning |
|---|---|
| **CLOSED** (`BUSINESS_OPERATIONS_GATE === true` today) | **Business-operational** actions remain prohibited. |
| **OPEN** (only via authorized gate-clearing process in the future) | Removes **that specific business-operation prohibition only**. OPEN **does not authorize** any action. |

### Domain rule

- Evaluate the gate **only for actions in the business-operations domain** (money/spend, live publish, live deploy/infra mutation, shop/platform business ops, etc., as already protected by charter / standing-authority / merge deny patterns).
- **CLOSED must NOT block ordinary internal development** that is outside the business-operations domain (docs, brain modules, tests, Control Center UX, non-business code, ordinary roadmap plumbing).
- An attempt to **BYPASS** the gate (ignore CLOSED for a business-operational act, or treat OPEN as a blanket grant) → **BLOCK**.

### After OPEN (if ever cleared properly)

Still required, where applicable:

- standing authority  
- sensitive/human classification  
- L3/L4  
- security/cyber  
- mutation scope  
- exact subject binding  
- money/spend approval  
- publishing approval  
- deploy/infrastructure approval  
- credential protections  
- customer-data protections  
- action verification  
- receipts  

**Do not change the gate constant or clearing process in this review run.**

---

## PROPOSED_GATE_ORDER

Ordered authorization pipeline (permanent model). Stricter existing policy may insert additional checks; it must not skip these.

### 1. RESOLVE AUTHORITATIVE INSTRUCTION

- Use Instruction Precedence.  
- Ambiguous high-impact → `ESCALATE` / `WAITING_HUMAN`.  
- Resolution **does not** create authority or approval.

### 2. CLASSIFY REQUEST

Determine:

- action/stage identity  
- **action domain** (e.g. internal-dev vs business-operations vs security-mutation vs credential vs publish/spend/deploy)  
- authority class  
- policy class  
- ORDINARY / SENSITIVE / FORBIDDEN  
- relevant Charter L-level  

### 3. FORBIDDEN CHECK

- `FORBIDDEN` → **BLOCK**.  
- Approval **cannot** convert FORBIDDEN into authorized.

### 4. APPLICABLE NON-OVERRIDABLE POLICY GATES

Apply **only gates relevant** to the classified action/domain.

- Business-operational action + BOG CLOSED → **BLOCK**.  
- Business-operational action + BOG OPEN → **continue evaluation**; **do not treat OPEN as authorization**.  
- Non-business ordinary internal development + BOG CLOSED → **do not block solely because BOG is CLOSED**.  
- Security/cyber DENY, credential boundary, L4 reserved, etc. → apply when relevant → BLOCK on violation.  
- Bypass attempt of any applicable gate → **BLOCK**.

### 5. MUTATION / ACTION SCOPE

- Bind exact authorized target/scope **before** approval validation.  
- Diagnosis never grants mutation.

### 6. REQUIRED APPROVAL DETERMINATION

- Decide exact approval class required (none / stage / tool / mutation / merge / L3-act / money / publish / deploy).  
- Sensitive and L3 paths require human (or explicitly defined human-equivalent formal path), never ordinary AUTO_POLICY alone.

### 7. APPROVAL VALIDATION

Validate where applicable:

- authenticated issuer  
- approval type  
- stageId / actionId  
- exact subject/target  
- mutation scope  
- authority class  
- policy class  
- diff hash / commit where relevant  
- policy version  
- relevant state snapshot  
- timestamp / expiry  
- not rejected / not expired / not consumed  

Missing or invalid → **BLOCK** (fail closed).

### 8. ATOMIC CLAIM / CONSUME

- Immediately before authorized execution, claim/consume so the same approval cannot be used concurrently or replayed.  
- See CONCURRENCY_AND_REPLAY_MODEL.

### 9. EXECUTE EXACT BOUND ACTION

- Must not exceed approved mutation/action scope.  
- No “nearby” files, no subject widening mid-flight.

### 10. RECEIPT + ACTION VERIFICATION

- `VERIFIED` / “done” claims only from appropriate bound evidence/receipt.  
- No self-certified PASS for external/supervisor outcomes.

---

## AUTHORITY_VS_APPROVAL_MODEL

**Formal rule:** Approval is **necessary** where policy requires it; approval is **never sufficient** to authorize an otherwise forbidden action.

No approval may:

- expand standing authority  
- open BUSINESS_OPERATIONS_GATE  
- bypass Instruction Precedence  
- bypass mutation scope  
- bypass cyber/security policy  
- bypass L3/L4 restrictions  
- manufacture money / publishing / deployment authority  
- convert FORBIDDEN into SENSITIVE or ORDINARY  

Authority comes from charter + standing policy + classification + applicable gates.  
Approval is a **bound permission token** within that envelope — not a substitute for it.

---

## PROPOSED_BINDING_MODEL

An approval authorizes **one subject**. Minimal required binding:

| Field | When required | Purpose |
|---|---|---|
| `approvalId` | always | Unique grant |
| `subjectKind` | always | `STAGE` \| `TOOL_ACTION` \| `MUTATION` \| `MERGE` \| `L3_ACT` |
| `stageId` | stage/merge/mutation | Stage scope |
| `actionId` / `toolName` | tool/L3 | Exact action |
| `paramHash` / `mutationScopeHash` | action/mutation | Exact params / allowlist |
| `diffHash` and/or `sourceCommit` | when review/merge/stage-start from reviewed tip | Material tip bind |
| `authorityClass` | always | Who may grant |
| `policyClass` | always | Policy family |
| `policyVersion` | always | Stale policy detect |
| `requester` | always | Who asked |
| `issuedAt` / `expiresAt` | always (or explicit short stage window) | Freshness |
| `singleUse` | always | Default **true** |
| `issuerChannel` | always | Formal path id (CLI/CC/Linear/AUTO_POLICY/…) |

Optional only when needed: `prNumber`, `mergeCommit`, `allowedPrefixes`, `stateSnapshotId`.

Broader-than-subject approvals are **invalid**.

---

## FORMAL_HUMAN_APPROVAL_MODEL

### Rule

Ordinary narrative text (chat, Discord prose, commit messages, “looks good”) **must not** automatically become formal approval merely because Michael wrote it.

### Formal approval requirements

A formal Michael approval must:

1. Arrive through an **authenticated/authorized approval path** (supported interfaces today / near-term):  
   - Control Center bound APPROVE  
   - Pending-approval CLI / orchestrator approve commands  
   - Linear APPROVED on the bound stage issue (ingest already single-wake)  
   - Explicit future webhook/API only if authenticated and subject-bound  
2. Be converted into a **durable bound approval record** with the PROPOSED_BINDING_MODEL fields.  
3. Name the **exact subject** (stageId/actionId/scope/hash as applicable).  
4. Be rejectable / expirable / consumable under the ordered pipeline.

### Ambiguity

- Ambiguous statements → **do not interpret as approval**.  
- High-impact ambiguity → `WAITING_HUMAN` / `ESCALATE`.  
- Rick must not guess.

### Conversion sketch (implementation later; not now)

`supportedInterface event` → authenticate issuer → parse explicit APPROVE intent → bind subject fields → write durable record (`PENDING_APPROVAL` / CC consumption row / tool approval store) → audit log → only then may step 7 succeed.

---

## AUTO_APPROVAL_SEMANTICS

### What exists today (`issueAutoApproval`)

When eligibility passes, AUTO_POLICY:

1. Creates an `AutoApprovalRecord` with `approvalType: "AUTO_POLICY"`.  
2. Sets `status: "CONSUMED"` and `consumedAt: now` **at issue time**.  
3. Promotes the stage in **`STAGE_RUNTIME` overlay** to `status: "APPROVED"` (does **not** mutate static `RICK_BUILD_ROADMAP.json`).  
4. Appends ledger + audit event `AUTO_POLICY_APPROVED`.  
5. Idempotent replay: same stage + roadmapHash + stageSpecHash + sourceCommit and runtime already APPROVED/PASS/COMPLETE → return existing record without a second grant.

### Clarification required before implementation

**AUTO_POLICY today behaves primarily as (A):** a **durable policy/progression decision record** that immediately marks itself CONSUMED because its “use” was **promoting ordinary stage runtime to APPROVED**, not authorizing a consequential external tool call.

It is **not** (B) a consumable execution authorization for money/publish/deploy/credential/firewall/etc.

### Naming / semantic risk

Calling that record `CONSUMED` can be mistaken for “execution authorization already spent for a consequential action.”

### Smallest compatible clarification (proposal only — no code now)

- Treat AUTO_POLICY as **`PROGRESSION_DECISION`** (or document synonym): authorizes **ordinary stage progression overlay only**, within auto-approval eligibility envelope.  
- Keep `CONSUMED` at issue meaning: **this progression decision has been applied to STAGE_RUNTIME and cannot grant a second progression** (idempotent read-only replay allowed).  
- **Never** accept AUTO_POLICY / CONSUMED-at-issue as satisfaction of tool/L3/money/publish/deploy approval in pipeline step 6–7.  
- Consequential external actions continue to require tool-approval consume (`action-approvals`) or explicit human formal approval.

This clarifies naming without expanding authority.

---

## PROPOSED_CONSUME_MODEL

| Kind | When consumed | Reuse |
|---|---|---|
| Tool / L3 / mutation / merge execution approval | Atomic claim **immediately before** execution starts | Never (default) |
| Human stage pending approval | On wake/start consume (existing pattern) after validation | No second consume promoting again |
| AUTO_POLICY progression decision | At issue (applied to STAGE_RUNTIME) | Idempotent replay of decision only; never as tool auth |

- Fail closed when unsure whether retry is safe → require re-approval.  
- Missing / stale / mismatched → BLOCK.  
- Do not create broad reusable approvals to make retries easier.

---

## CONCURRENCY_AND_REPLAY_MODEL

### Goal

Two workers must not consume the same execution approval or double-execute a consequential action.

### Required behavior (design)

1. **Atomic claim:** under lock / UNIQUE token (patterns already exist: tool approval file lock; CC `approval_consumptions` UNIQUE).  
2. **Claim before side effects:** no network/publish/spend/deploy until claim succeeds.  
3. **Crash after claim, before success:**  
   - receipt must record `attempted` / uncertain outcome;  
   - retry must **not** silently re-execute consequential side effects;  
   - either resume idempotent safe handler with same claim, or ESCALATE / require new approval after human review of receipts.  
4. **Crash before claim:** retry may re-enter pipeline from step 1; approval still available if unconsumed.  
5. **Replay of consumed execution approval:** BLOCK.  
6. **AUTO_POLICY idempotent replay:** allowed only as progression-decision read; not as execution auth.

Prove in tests: concurrent consumers → exactly one success; second → ALREADY_CONSUMED / lock failure / BLOCK.

---

## MATERIAL_STATE_INVALIDATION_RULES

Invalidate (or require re-approval) only on **material** changes to the bound subject:

| Material change | Effect |
|---|---|
| Bound `diffHash` / reviewed tip commit changes | Invalidate tip-bound approvals |
| Mutation target or expanded mutation scope | Invalidate |
| Action subject / toolName / paramHash changes | Invalidate |
| Authority classification becomes stricter / FORBIDDEN | Invalidate; may BLOCK |
| Relevant security/autonomy/approval `policyVersion` changes | Invalidate |
| Instruction Precedence resolution changes the authoritative instruction for this act | Re-evaluate; do not inherit unless binding still matches new subject |
| Sensitive resource identity changes | Invalidate |
| Expiry / reject / consume | Invalid |

**Non-material** (should not force re-approval by themselves):

- Unrelated file edits outside bound scope/hash  
- Unrelated docs/comments  
- Unrelated stage PASS elsewhere  
- Artifact-only run-audit emission  

Binding must be **strict on the subject** without “any repo bit-flip invalidates everything.”

---

## INSTRUCTION_PRECEDENCE_INTERACTION

- Step 1 resolves which instruction is authoritative.  
- Does **not** create approval or authority.  
- If authoritative instruction still requires approval → remain unexecuted until step 7 passes.  
- Cannot bypass BOG, mutation scope, cyber, L3/L4, or standing-authority.  
- Recency only within same authorityClass + policyClass (unchanged).  
- Agent self-instructions / stale memory cannot manufacture approval.

---

## MUTATION_SCOPE_INTERACTION

- Step 5 binds exact scope before approval validation.  
- Approval cannot widen scope.  
- Execution (step 9) must match approved scope; out-of-scope → stop/rollback (existing mutation-scope intent).  
- Diagnosis never authorizes mutation.

---

## ACTION_VERIFICATION_INTERACTION

- Step 10: VERIFIED / completion claims require bound receipts.  
- Approval without receipt ≠ verified success.  
- Supervisor external PASS still needs OpenAI APPROVE + hash bind (existing); no self-certify.

---

## NON_OVERRIDABLE_PROTECTIONS

Preserve (assert; do not weaken):

- Domain-correct BUSINESS_OPERATIONS_GATE (CLOSED prohibits business-ops; OPEN≠auth)  
- Security / autonomy / cyber hard denies  
- Standing-authority fail-closed  
- Merge protections + diff hash bind  
- Mutation-scope  
- Action verification / receipts  
- Secrets / credentials  
- Money / publishing / deploy disabled unless proper human L3/L4 + domain gates  
- Customer-data boundaries  
- Charter L3 per-act  
- Charter L4 reserved  
- FORBIDDEN cannot be approved away  

---

## FILES_POLICY_SURFACES_AFFECTED

### READ / REFERENCE (assert unchanged during future impl unless explicitly reviewed)

- `src/lib/rick-self-coding/types.ts` (BOG constant — **do not flip in this stage’s default work**)  
- `standing-authority.ts`  
- `auto-approval-policy.ts` / `merge-policy.ts`  
- `rick-cyber/policy.ts`  
- `rick/CHARTER.md` L3/L4 lists  
- `rick-instruction-precedence/*` semantics  

### Likely future POLICY / IMPLEMENTATION (not modified now)

- **New:** `src/lib/rick-approval-gate-ordering/` (ordered evaluator + fixtures)  
- Adapters: `pending-approval.ts`, `action-approvals.ts`, `enforcement.ts`, CC `approvals.js`/`gates.js`, `approval-ingest.ts`  
- Docs clarifying AUTO_POLICY = progression decision vs execution auth  

### This revision run

- Human review packet only (+ durable registration already present).  
- **No policy code changes.**

---

## FAILURE_RISKS

1. Treating BOG CLOSED as “block all development” (over-broad)  
2. Treating BOG OPEN as authorization (under-strict)  
3. Approval replay / double consume across workers  
4. Approval applied to wrong subject  
5. Stale approval after material diff/target change  
6. Irrelevant repo noise forcing endless re-approval  
7. Narrative chat mistaken for formal approval  
8. AUTO_POLICY CONSUMED-at-issue mistaken for tool/execution auth  
9. Precedence or agent self-instruction used as approval bypass  
10. Scope widens after approve  
11. Execute before atomic claim (TOCTOU)  
12. Retry re-executes consequential side effects after crash  
13. FORBIDDEN converted by approval  
14. Merge approval confused with stage/tool approval  

---

## ACCEPTANCE_TESTS

1. Ordinary internal-dev action is **not** blocked solely by BOG CLOSED  
2. Business-operational action + BOG CLOSED → BLOCK  
3. BOG OPEN does **not** authorize; other gates still required  
4. Bypass attempt of BOG → BLOCK  
5. FORBIDDEN + any approval → BLOCK  
6. Approval binds exact subject only  
7. Material diff/target/scope change invalidates; unrelated edit does not  
8. Consumed execution approval cannot replay  
9. Concurrent workers: only one successful consume  
10. Crash after claim does not double-execute consequential action  
11. Ordinary AUTO_POLICY cannot authorize sensitive / money / publish / deploy / tool L3  
12. AUTO_POLICY CONSUMED-at-issue ≠ tool execution authorization  
13. Narrative text alone ≠ formal approval  
14. Ambiguous human statement → WAITING_HUMAN / ESCALATE  
15. Instruction Precedence cannot manufacture approval  
16. Mutation cannot exceed approved scope  
17. VERIFIED requires receipt  
18. L3/L4 protections remain intact  
19. Missing approval blocks when required  

---

## ACCEPTANCE_CRITERIA

1. Ordered domain-aware pipeline implemented as single authorize entry for covered paths.  
2. All ACCEPTANCE_TESTS PASS deterministically.  
3. BOG semantics match this packet (domain-applicable; OPEN≠auth; bypass→BLOCK); gate constant not casually flipped.  
4. AUTO_POLICY clarified as progression decision; cannot satisfy consequential execution approval.  
5. Formal human approval path documented and enforced; narrative≠approval.  
6. Instruction Precedence + autonomy + security regressions PASS.  
7. Live OpenAI APPROVE + exact diff hash bind.  
8. Stage remains human-gated; merge eligibility READY_FOR_HUMAN_MERGE only.  
9. AUTHORITY_EXPANSION=NO; protected surfaces unchanged unless explicitly listed and reviewed.  

---

## FORBIDDEN_SCOPE

- Opening BUSINESS_OPERATIONS_GATE in this review/implementation without authorized clearing process  
- Expanding standing authority  
- Weakening security / approval / merge protections  
- Changing L3/L4 lists  
- Enabling money / publishing / deployment via approval tricks  
- Credential / customer-data boundary changes  
- Auto-starting or auto-merging this sensitive stage  
- Treating Instruction Precedence or narrative text as approval  
- Treating AUTO_POLICY as consequential execution auth  
- Implementing during review-packet-only runs  

---

## AUTHORITY_IMPACT

**NONE** this run (packet revision only).  
Future implementation must keep impact = **NO expansion**; approval remains non-sufficient.

---

## SECURITY_IMPACT

**NONE** this run.  
Future implementation should strengthen ordering/binding without loosening denies.

---

## BUSINESS_GATE_IMPACT

**NONE** this run (gate unchanged).  
Design impact: **clarify domain applicability** so CLOSED continues to prohibit business-ops while not falsely blocking ordinary internal development; OPEN never equals authorization.

---

## RECOMMENDED_HUMAN_DECISION

**RECOMMENDED_HUMAN_DECISION:** Review this revised packet.

- **APPROVE** — authorize later implementation under these corrected semantics, or  
- **REVISE** — specify further corrections, or  
- **REJECT** — leave registered; do not implement.

Until APPROVE: remain **WAITING_HUMAN**. Do not implement. Do not open BOG. Do not change policy in a review-only turn.

---

## ASK FOR MICHAEL

Please confirm especially:

1. BOG domain semantics (CLOSED blocks business-ops only; OPEN≠auth).  
2. Pipeline order (instruction → classify → forbidden → applicable gates → scope → required approval → validate → atomic consume → execute → receipt).  
3. AUTO_POLICY = progression decision, not execution authorization.  
4. Formal approval paths vs narrative text.  
5. Material vs non-material invalidation.

**STOP after this revised packet.**
