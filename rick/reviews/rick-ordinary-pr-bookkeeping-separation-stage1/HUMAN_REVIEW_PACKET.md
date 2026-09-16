# HUMAN REVIEW PACKET (REVISED) — rick-ordinary-pr-bookkeeping-separation-stage1

**Status:** WAITING_HUMAN — review only; do **not** implement  
**Stage:** Rick Ordinary PR / Bookkeeping Separation — Stage 1  
**Classification:** SENSITIVE_HUMAN_REQUIRED  
**Packet revision:** 2 (Michael REVISE — mechanical closeout must not require a second human merge)  
**Prepared:** 2026-09-16  
**Controller:** WAITING_HUMAN · next=`rick-ordinary-pr-bookkeeping-separation-stage1`  
**BUSINESS_OPERATIONS_GATE:** CLOSED  
**Hourly polling:** OFF  
**Authority expansion in this packet:** NO  
**Do not start:** `rick-agent-collaboration-stage1`

---

## Recommended human decision

**APPROVE revised packet** → allow a future implementation PR under this packet’s acceptance criteria  
**or REJECT / REVISE again** → request further changes before any workflow code lands  

This packet does **not** authorize implementation yet.  
This packet **does** define that a future approved implementation may introduce a tightly constrained **`MECHANICAL_POST_MERGE_BOOKKEEPING`** auto-land class (distinct from ordinary source auto-merge).

The sensitive implementation of *this* stage (when later authorized) must still:

- receive LIVE OpenAI review  
- exact hash verification  
- **STOP BEFORE MERGE**  
- require **Michael human merge** of *this* sensitive stage itself  

---

## Why revision 1 was rejected

Revision 1 correctly diagnosed PR #73 contamination, but still allowed ordinary stages to need a **second human merge** for post-merge bookkeeping. That fails the hands-off autonomous development requirement.

**Michael’s requirement (non-negotiable for this packet):**

```
Ordinary development must complete:
  implement → validate → LIVE OpenAI APPROVE → exact hash → Safe Class → AUTO-MERGE
  → post-merge verify → MECHANICAL CLOSEOUT → durable PASS → next ordinary stage
WITHOUT Michael merging a second bookkeeping PR.
```

---

## ROOT_CAUSE

| Cause | Detail |
|---|---|
| Bundled tip | Autonomous runs wrote durable closeout (controller/roadmap/audit/ACTIVE-PHASE) into the **same Git tip** as the next ordinary implementation |
| Safe Class fail-closed | Bookkeeping paths + content markers (`autoMergeEligible: true`, `humanGate: false`, etc.) → `semantic_sensitive_policy` → `SAFE_CLASS_UNKNOWN` / `POLICY_CANON_PATH` |
| Wrong remedy | Broad `.hermes` / roadmap / ACTIVE-PHASE whitelists — **forbidden** |
| Incomplete remedy (rev1) | “Closeout as separate human PR” — **rejected** because it reintroduces Michael as a merge bottleneck for ordinary work |

Proven isolation fact (PR #73 file analysis):  
`src/lib/rick-permanent-agent-team/**` + stage smoke/audit alone → Safe Class **PASS**.  
Adding controller/roadmap/audit/ACTIVE-PHASE → **DENY**.

---

## ORDINARY_IMPLEMENTATION_MODEL

### A. Ordinary implementation PR (source tip only)

**Allowed in tip:**

- stage implementation under scoped `src/lib/...`
- stage smoke/audit scripts
- `package.json` script-entry additions when required (existing script-only rules)

**Forbidden in tip:**

- `AUTONOMOUS_CONTROLLER.json`
- `CURRENT_CHECKPOINT.json`
- `RICK_BUILD_ROADMAP.json` mutations
- `.hermes/development/audits/**`
- supervisor review receipt copies (except if separately justified — prefer post-merge)
- `ACTIVE-PHASE.md` mutations
- stage-specific post-merge closeout scripts that mutate durable state in the same tip
- any standing-authority / merge-policy / AGO / IP / identity / cyber / Charter / BOG change

### B. Flow

```
ORDINARY IMPLEMENTATION
→ deterministic validation
→ LIVE_INDEPENDENT_OPENAI_REVIEW
→ APPROVE
→ exact reviewedDiffHash == finalDiffHash (implementation tip)
→ Safe Class (ordinary-bounded-development)
→ AUTO-MERGE implementation
→ post-merge verification
→ MECHANICAL_POST_MERGE_BOOKKEEPING closeout (auto-land when schema-exact)
→ durable PASS
→ next already-registered ordinary stage
```

No human merge merely to write mechanically derived audit/controller/PASS/next-pointer state.

---

## MECHANICAL_CLOSEOUT_CLASS

Introduce a **distinct** auto-land class (name):

### `MECHANICAL_POST_MERGE_BOOKKEEPING`

| Property | Rule |
|---|---|
| Authority | **Not** ordinary development authority; **not** stage authority grant |
| Relation to Safe Class | **Separate** class from `ordinary-bounded-development` |
| Trigger | Only after verified implementation merge + post-merge tests PASS |
| Fail-closed | ANY unexpected path, field, semantic delta, or evidence mismatch → **no auto-land** → BLOCK/ESCALATE or HUMAN_REQUIRED |
| Whitelists | **No** directory whitelist of `.hermes`, roadmap, controller, ACTIVE-PHASE, audits |

### Preconditions (ALL required)

1. Implementation PR actually merged on `main`  
2. Merge commit verified (parents/tree)  
3. Merged tree corresponds to reviewed implementation tip  
4. LIVE OpenAI review = **APPROVE**  
5. Exact reviewed/final **implementation** hash match  
6. Post-merge tests PASS  
7. Stage already registered  
8. Stage classification already established (not changed by closeout)  
9. Successor already registered  
10. Dependency relationship already existed and is satisfied  
11. `BUSINESS_OPERATIONS_GATE` unchanged  
12. No authority/security semantic delta in the closeout patch  

---

## FIELD_LEVEL_ALLOWED_MUTATIONS

Exact allowed operations (illustrative schema — implementation must encode as a versioned validator):

### `AUTONOMOUS_CONTROLLER.json`

Allowed field updates only:

- `phase` → verified lifecycle values culminating in advance after PASS  
- `activeStageId` / `activeRunId` / `activeBranch` / `activePr` (clear or set per verified state)  
- `lastPassStageId` → just-completed stageId  
- `nextStageId` → **already-registered** successor only  
- `lastReviewId` / `lastReviewedDiffHash` / `lastDecision` → from trusted live review receipt  
- `knownLimitations` / `interruption` → only deterministic clears/sets consistent with verified PASS and next ordinary/sensitive gate  
- `usage` counters that are additive accounting only  

### `CURRENT_CHECKPOINT.json`

Allowed:

- `lastStage` / `lastStatus` (`PASS`)  
- `nextPlannedStage` / `nextApprovedStage` for already-registered successor  
- `lastCompletedEvidence` object fields derived from verified receipts: `stageId`, `status`, `mergedPr`, `mergeCommit`, `openAIReviewId`, `finalDiffHash`, `postMergeVerification`  
- `reviewRequired` consistent with next stage classification  
- `updatedAt`  
- `knownBlockers` only as deterministic filter/replace of completed-stage blockers (no free-form policy inserts)

### `RICK_BUILD_ROADMAP.json`

Allowed **only** on an **existing** stage object:

- `status` → `PASS` (from a prior non-PASS execution status)  
- `completedAt`  
- `reviewApproved` → `true` when OpenAI APPROVE proven  
- `notes` → append/replace with **templated** verified completion metadata (PR, merge, reviewId, hash) — must not alter policy meaning  

Allowed successor activation:

- set roadmap `currentStageId` / controller next pointer to an **already registered** successor whose `dependsOn` already included the completed stage and is satisfied  

### Audit (`.hermes/development/audits/<currentStageId>/`)

Allowed:

- create/update **only** `AUDIT.json` / `AUDIT.md` for the **current** completed stageId  
- values must derive from verified merge/review/test evidence  
- fields must match stage/PR/merge/review/hash/tests  

### OpenAI review copy (`.hermes/development/supervisor/reviews/<reviewId>.json`)

Allowed:

- exact durable copy of a trusted live review already produced  
- **no** edited or fabricated review content  
- content hash must match the trusted source receipt  

### `rick/ACTIVE-PHASE.md`

Allowed **only** if retained:

- deterministic **status projection** line(s) generated from verified state (Current/Updated)  
- **no** policy text mutation  
- **no** authority text mutation  
- validator rejects unexpected section/content drift  

---

## FIELD_LEVEL_FORBIDDEN_MUTATIONS

Mechanical closeout **MUST reject** (fail closed) if the patch attempts to:

| Forbidden | Examples |
|---|---|
| Register a new stage | insert new roadmap stage / new stage spec |
| Delete a stage | remove roadmap entry |
| Reorder roadmap | sequence reshuffles beyond documented no-ops |
| Change classification | ordinary ↔ sensitive |
| Change `humanGate` | true/false flip |
| Change `autoMergeEligible` / `autoApprovalEligible` / `allowedAutoContinue` | any flip |
| Change dependencies | `dependsOn` add/remove/reorder |
| Change standing authority | any touch of standing-authority policy |
| Change BOG | `BUSINESS_OPERATIONS_GATE` or gate stage semantics |
| Change policy meaning | merge-policy, auto-approval, AGO, IP, identity, cyber, Charter L3/L4 |
| Security/auth policy mutation | cyber/policy, auth semantics |
| Unexpected `.hermes` field/path | any path/field not in the exact allow-schema |
| Unexpected ACTIVE-PHASE content | non-projection edits |
| Fabricated OpenAI receipt | edited decision/hash/provider/model |
| Wrong bindings | wrong stage/PR/merge/hash |
| Broad folder allow | treating `.hermes/**` as safe |

If any forbidden delta appears → **not mechanical** → **HUMAN_REQUIRED** or BLOCK/ESCALATE (never auto-land as mechanical).

---

## GENERIC_CLOSEOUT_ENGINE

Prefer **one reusable engine** (not per-stage closeout scripts):

**Inputs**

- verified merge receipt (PR, merge commit, parents/tree)  
- trusted LIVE OpenAI review receipt  
- post-merge test evidence  
- current durable state snapshot  
- already-registered successor selection  

**Algorithm**

1. Validate preconditions (merge/hash/review/tests/stage registration/deps/BOG)  
2. Acquire single-winner closeout claim/lease  
3. Compute exact allowed bookkeeping patch from receipts + current state  
4. Diff-validate patch against field-level allow-schema (validator versioned)  
5. Reject on any unexpected path/field/semantic delta  
6. Write atomically  
7. Verify durable write  
8. Emit durable closeout receipt  
9. Mark stage PASS; arm next already-registered ordinary stage (or WAITING_HUMAN if next is sensitive)  

**Future ordinary impl PRs must not ship stage-specific post-merge closeout scripts merely to progress the controller.**

---

## CLOSEOUT_TRANSPORT_MODEL

Safest preferred transport:

```
After impl auto-merge + post-merge verify PASS:
  produce MECHANICAL_POST_MERGE_BOOKKEEPING patch
  → closeout validator proves schema-exact
  → auto-land (distinct class) as a deterministic closeout commit/PR
```

| Rule | Meaning |
|---|---|
| Distinct class | `MECHANICAL_POST_MERGE_BOOKKEEPING` ≠ `ordinary-bounded-development` |
| Auto-land only when | entire patch is exactly within mechanical schema + evidence binds |
| Fail closed | unexpected path/field/semantic/evidence → **do not auto-land** |
| Policy/authority/roadmap-semantic change | **HUMAN_REQUIRED** — do not call it mechanical |
| Sensitive stage implementing this engine | still human-merged (this packet’s stage) |

---

## HASH_BINDING_MODEL

| Item | Binding |
|---|---|
| OpenAI review | **Implementation tip only** |
| Auto-merge of source | `reviewedDiffHash` == implementation final tip hash |
| Mechanical closeout tip | **Must not claim** to be the reviewed implementation tip |

Closeout receipt must explicitly bind:

- `implementationReviewedDiffHash`  
- `implementationFinalDiffHash`  
- `openAiReviewId`  
- `implementationPr`  
- `implementationMergeCommit`  
- `postMergeVerificationEvidence`  
- `mechanicalCloseoutPatchHash`  
- `mechanicalCloseoutValidatorVersion`  

Closeout relies on **deterministic validation** of its patch — it does **not** pretend it was part of the source review.

If closeout contains anything outside the exact mechanical schema → **do not auto-land**.

---

## ATOMICITY_MODEL

Durable closeout states (minimum):

```
POST_MERGE_VERIFY
→ CLOSEOUT_PENDING
→ CLOSEOUT_CLAIMED
→ CLOSEOUT_WRITING
→ CLOSEOUT_VERIFIED
→ PASS
```

Requirements:

- single closeout claimant (lease)  
- idempotent replay  
- atomic write + verify before PASS  
- no PASS until `CLOSEOUT_VERIFIED`  
- no successor start until PASS  

---

## RESTART_RECOVERY_MODEL

| Crash point | Resume behavior |
|---|---|
| After impl merge, before closeout | Resume **closeout only** (POST_MERGE_VERIFY → …) |
| After closeout commit | Reconcile from `main` + receipts; no duplicate PASS/next |
| Never | reimplement stage |
| Never | recreate implementation PR |
| Never | start successor twice |
| Always | resume-before-spawn |
| Always | hourly polling **OFF** |

Source of truth for “impl done”: forge merge on `main` + trusted review receipt + (missing/incomplete audit ⇒ closeout pending).

---

## DUPLICATE_PREVENTION_MODEL

| Risk | Control |
|---|---|
| Two closeout claimers | durable single-winner lease → exactly one winner |
| Duplicate closeout | audit exists with matching `mergeCommit`+`pr`+hash → idempotent no-op |
| Duplicate next-stage start | `lastPassStageId` / `activeStageId` / stage `PASS` gates |
| Duplicate OpenAI review for same impl tip | existing same-hash short-circuit |
| Duplicate merge of impl | existing merge-claim / forge idempotency |

---

## FAILURE_MODEL

If implementation merged but any of:

- post-merge tests fail  
- closeout evidence mismatches  
- closeout patch contains unexpected fields  
- semantic classifier detects policy change  
- durable write cannot be verified  

Then:

- stage **NOT** PASS  
- successor **NOT** started  
- controller → **BLOCK / ESCALATE**  
- Michael notified  
- receipts preserved  
- **no** destructive rollback  
- **no** silent retry of uncertain external effects  

---

## ACCEPTANCE_TESTS (minimum — for future implementation)

1. Ordinary implementation-only PR qualifies for Safe Auto-Merge  
2. Implementation PR containing controller/roadmap closeout still fails closed  
3. Verified implementation auto-merges  
4. Post-merge verification PASS enables mechanical closeout  
5. Mechanical closeout changes only allowed fields  
6. Roadmap PASS transition for existing stage allowed  
7. Already-registered successor activation allowed  
8. New stage registration rejected  
9. Roadmap reorder rejected  
10. Classification change rejected  
11. `humanGate` change rejected  
12. `autoMergeEligible` change rejected  
13. Dependency mutation rejected  
14. BOG mutation rejected  
15. Standing-authority mutation rejected  
16. Security/auth policy mutation rejected  
17. Unexpected `.hermes` field rejected  
18. Unexpected ACTIVE-PHASE content rejected  
19. Fabricated OpenAI receipt rejected  
20. Hash mismatch rejected  
21. Wrong merge commit rejected  
22. Wrong stage/PR binding rejected  
23. Duplicate closeout is idempotent  
24. Two closeout claimers → exactly one winner  
25. Restart after impl merge resumes closeout only  
26. Restart after closeout commit reconciles without duplicate  
27. Post-merge test failure → BLOCK/ESCALATE  
28. Closeout validation failure → BLOCK/ESCALATE  
29. Successful closeout → durable PASS  
30. Successful closeout → next ordinary stage begins automatically  
31. No broad `.hermes` whitelist exists  
32. Sensitive semantic change remains HUMAN_REQUIRED  
33. `BUSINESS_OPERATIONS_GATE` remains CLOSED  
34. `AUTHORITY_EXPANSION` remains NO  

---

## SECURITY_IMPACT

| Item | Impact |
|---|---|
| BUSINESS_OPERATIONS_GATE | CLOSED (unchanged) |
| Safe Class ordinary path | unchanged fail-closed; no broad allowlists |
| New mechanical class | tightly schema-bound; fail-closed |
| Live OpenAI + exact hash (impl) | preserved |
| Identity / AGO / IP / Mutation / AV | unchanged |
| Credentials / money / publish / deploy | unchanged |

## AUTHORITY_IMPACT

| Item | Impact |
|---|---|
| AUTHORITY_EXPANSION | **NO** |
| Standing authority | unchanged by packet; future impl may add mechanical class only under this packet |
| Merge-policy semantics | may later be extended **only** to add `MECHANICAL_POST_MERGE_BOOKKEEPING` after Michael APPROVES this revised packet — not in this registration |
| Auto-merge | remains transport only; mechanical closeout does not grant stage authority |
| This sensitive stage’s own impl | still human-merge only |

---

## RECOMMENDED_HUMAN_DECISION

**APPROVE_REVISED_PACKET_OR_REQUEST_REVISIONS**

If APPROVE: authorize a later implementation of:

- ordinary-impl tip purity enforcement  
- generic mechanical closeout engine  
- `MECHANICAL_POST_MERGE_BOOKKEEPING` auto-land class (field-level schema; fail-closed)  

If REVISE: specify which of transport / schema / atomicity / hash binding must change.

**STOP.** Do not implement in this turn. Do not start Agent Collaboration. Do not open BUSINESS_OPERATIONS_GATE.
