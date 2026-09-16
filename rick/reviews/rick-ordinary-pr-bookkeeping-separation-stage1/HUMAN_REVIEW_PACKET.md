# HUMAN REVIEW PACKET — rick-ordinary-pr-bookkeeping-separation-stage1

**Status:** WAITING_HUMAN — review only; do **not** implement  
**Stage:** Rick Ordinary PR / Bookkeeping Separation — Stage 1  
**Classification:** SENSITIVE_HUMAN_REQUIRED  
**Prepared:** 2026-09-16  
**Controller:** WAITING_HUMAN · next=`rick-ordinary-pr-bookkeeping-separation-stage1`  
**BUSINESS_OPERATIONS_GATE:** CLOSED  
**Hourly polling:** OFF  
**Authority expansion in this packet:** NO  
**Do not start:** `rick-agent-collaboration-stage1`

---

## Recommended human decision

**APPROVE human review packet** → allow a future implementation PR under this packet’s acceptance criteria  
**or REJECT / REVISE** → request changes before any workflow/controller code lands  

This packet does **not** authorize: implementation, auto-start, merge-policy semantic changes, Safe Class weakening, opening BUSINESS_OPERATIONS_GATE, or starting Agent Collaboration.

---

## Executive principle

```
ORDINARY IMPLEMENTATION PR  ≠  POST-MERGE DURABLE BOOKKEEPING
```

Ordinary source may auto-merge when Safe Class + live OpenAI + exact hash + tests all PASS.  
Durable controller/roadmap/audit/closeout state must not be bundled into that PR in a way that poisons Safe Class — **without** broadly whitelisting `.hermes` / roadmap / ACTIVE-PHASE / audits.

---

## 0. Current durable posture (read-only)

- `rick-permanent-agent-team-stage1` = **PASS** (PR #73 human-merged; merge `b0408ea98bd0b18cb1b4aa989d6316afb7806563`)
- OpenAI binding: `sup_5101727a327da751` / openai / `gpt-4.1-mini-2025-04-14` / APPROVE  
- Approved/final hash: `a6f2770c73ec9179a1723da385a5349007d99b164635514755eb2d3044d8e6dc`
- Next ordinary queue (blocked until this packet decided): `rick-agent-collaboration-stage1`
- Then: Control Center Stage 3 → Business Operations Gate (SENSITIVE; gate CLOSED)

---

## 1. PR73_BLOCKER_ROOT_CAUSE

### 1.1 Why PR #73 bundled implementation + canon/controller/audit

Autonomous continuation after PR #72 did **both** in one branch tip:

1. **Post-merge durable closeout** for Multi-AI Runtime (roadmap PASS, controller advance, audit, review receipt, ACTIVE-PHASE)
2. **Ordinary implementation** of Permanent Agent Team (`src/lib/rick-permanent-agent-team/**` + smoke/audit)

The continuous controller + closeout scripts write durable state into the **same Git working tree** as the next stage’s implementation, then one PR is opened for the tip. Safe Class evaluates the **entire** changed-file set.

### 1.2 Files that caused `SAFE_CLASS_UNKNOWN` / `POLICY_CANON_PATH`

Reproduced with `classifyFileForAutoMerge` on the PR #73 three-dot file list (`3d9c7e8...ef24ad7`):

| File | Path surface | Semantic | Auto-merge path |
|---|---|---|---|
| `.hermes/development/AUTONOMOUS_CONTROLLER.json` | STAGE_BOOKKEEPING | **SENSITIVE_POLICY** | DENY |
| `.hermes/development/RICK_BUILD_ROADMAP.json` | STAGE_BOOKKEEPING | **SENSITIVE_POLICY** | DENY |
| `.hermes/development/audits/rick-multi-ai-runtime-stage1/AUDIT.json` | STAGE_BOOKKEEPING | **SENSITIVE_POLICY** | DENY |
| `.hermes/development/audits/.../AUDIT.md` | STAGE_BOOKKEEPING | **SENSITIVE_POLICY** | DENY |
| `.hermes/development/CURRENT_CHECKPOINT.json` | STAGE_BOOKKEEPING | AMBIGUOUS | DENY |
| `.hermes/development/supervisor/reviews/sup_1d311829a270d008.json` | STAGE_BOOKKEEPING | AMBIGUOUS | DENY |
| `rick/ACTIVE-PHASE.md` | STAGE_BOOKKEEPING | AMBIGUOUS | DENY → also triggers **POLICY_CANON_PATH** when bookkeeping evidence is not accepted |
| `scripts/rick-pr72-postmerge-closeout.ts` | ORDINARY_APP | SENSITIVE_POLICY (content markers) | DENY |
| `scripts/rick-permanent-agent-team-live-openai-review.ts` | ORDINARY_APP | SENSITIVE_POLICY (content markers) | DENY |

**Mechanism (not classifier bug):**

- Bookkeeping paths are `STAGE_BOOKKEEPING`.
- Semantic scan treats content containing `autoMergeEligible: true` / `humanGate: false` (ubiquitous in roadmap/controller JSON) as **SENSITIVE_POLICY**.
- Without verified **mechanical** bookkeeping evidence that also `doesNotAlterPolicyMeaning`, ACTIVE-PHASE and ambiguous bookkeeping fail closed → merge-policy emits `SAFE_CLASS_UNKNOWN` and/or `POLICY_CANON_PATH`.
- This is **fail-closed by design**. Do not “fix” by whitelisting `.hermes`.

### 1.3 What truly needed to be in the implementation PR

**IMPLEMENTATION_PR_REQUIRED_FILES** (proven Safe Class PASS when isolated):

- `src/lib/rick-permanent-agent-team/**`
- `scripts/rick-permanent-agent-team-stage1-smoke.ts`
- `scripts/rick-permanent-agent-team-stage1-audit.ts`
- `package.json` only if script entries are new (script-only rules still apply)

Isolated classification result: `ok=true` / `all_files_ordinary_or_bookkeeping`.

### 1.4 What can safely be written only after merge

**POST_MERGE_ONLY_FILES:**

- `.hermes/development/AUTONOMOUS_CONTROLLER.json`
- `.hermes/development/CURRENT_CHECKPOINT.json`
- `.hermes/development/RICK_BUILD_ROADMAP.json` (status PASS / next pointer reflecting verified merge)
- `.hermes/development/audits/<stageId>/AUDIT.json` + `AUDIT.md`
- `.hermes/development/supervisor/reviews/<reviewId>.json` (durable binding copy)
- `rick/ACTIVE-PHASE.md` Current line
- Closeout runner scripts (optional; may live in repo but should not ship in the *ordinary impl* tip if they trip semantic markers)

---

## 2. PROPOSED_WORKFLOW

```
A. ORDINARY IMPLEMENTATION PR (source tip)
   - stage implementation + smoke/audit (+ package.json script entries if needed)
   - NO controller/roadmap/audit/ACTIVE-PHASE mutations in that tip
   - deterministic validation
   - LIVE_INDEPENDENT_OPENAI_REVIEW
   - exact reviewedDiffHash == finalDiffHash for THAT tip
   - Safe Class → AUTO-MERGE when eligible
   - forge merge lands implementation on main

B. POST-MERGE BOOKKEEPING (after verified merge)
   - bind: PR number, merge commit, OpenAI reviewId, approved hash, post-merge test evidence
   - write major-stage AUDIT.json/md
   - roadmap status → PASS
   - controller/checkpoint advance
   - ACTIVE-PHASE Current line
   - optional: separate closeout commit/PR OR authorized deterministic closeout path
   - then begin next ordinary stage from durable state
```

**Non-goals:** do not weaken Safe Class; do not treat OpenAI APPROVE as authority; do not open BOG.

---

## 3. HASH_BINDING_MODEL

| Artifact | Bound to |
|---|---|
| Implementation OpenAI review | exact three-dot diff of **implementation tip only** |
| Auto-merge eligibility | `reviewedDiffHash` == final impl tip hash; head commit still that tip |
| Post-merge bookkeeping | **must not** rewrite the already-merged impl tip; it records **merge commit** + **reviewed tip hash** as evidence fields inside audit/receipts |

If bookkeeping is a later Git commit:

- It is a **new** tip; it must **not** claim to be the OpenAI-reviewed impl tip.
- Audit JSON stores: `mergeCommit`, `reviewedDiffHash` (impl), `finalDiffHash` (impl), `openAIReviewId`, `postMergeVerification`.
- A separate closeout commit may optionally get its own OpenAI review **only if** that closeout is treated as sensitive/human or as mechanical bookkeeping under existing evidence rules — **not** by weakening markers.

Preferred: post-merge bookkeeping runs on an agent after merge and lands via a **closeout PR** that is either:

- human-merged (current fail-closed reality for roadmap JSON), **or**
- a future approved mechanical path that proves `doesNotAlterPolicyMeaning` without broad allowlists.

---

## 4. RESTART_RECOVERY_MODEL

Between impl merge and closeout:

1. **Forge source of truth:** merge commit on `main` is durable regardless of controller file state.
2. **Controller files on main** may still show pre-closeout phase until closeout lands — agents must **reconcile from git**:
   - detect stage impl present on main
   - detect missing/incomplete `.hermes/development/audits/<stageId>/AUDIT.json`
   - resume **POST_MERGE_VERIFY → RECORD_PASS** only (no re-implement; no recreate PR)
3. **Checkpoint / AUTONOMOUS_CONTROLLER** updated only by closeout after verification PASS.
4. **Hourly polling remains OFF** — wake is event-driven (human merge webhook / explicit agent run).

---

## 5. DUPLICATE_PREVENTION_MODEL

| Risk | Control |
|---|---|
| Duplicate closeout | `audits/<stageId>/AUDIT.json` exists with matching `mergeCommit` + `pr` → no-op / idempotent |
| Duplicate next-stage start | `lastPassStageId` + `activeStageId` + stage `status===PASS` gates; resume-before-spawn |
| Duplicate OpenAI review for same impl tip | reviewedDiffHash cache / same-hash short-circuit (existing supervisor behavior) |
| Duplicate merge claim | existing Safe Class merge-claim single-winner lease |

---

## 6. POST_MERGE_FAILURE_MODEL

If impl auto-merged but post-merge verification fails:

- **Do not** mark stage PASS
- **Do not** begin next stage
- Controller → **BLOCK / ESCALATE**
- Notify Michael
- Preserve receipts / review id / merge commit evidence
- **No** silent destructive retry
- **No** automatic destructive rollback unless separately authorized  
(Aligns with existing Safe Class `PostMergeFailureAction`.)

---

## 7. Answers to required review questions (summary)

1. **Why bundled:** closeout + next ordinary impl shared one working tree/PR tip.  
2. **Which files caused blockers:** controller, roadmap, audits, ACTIVE-PHASE, prior review receipt, closeout/live-review scripts with sensitive content markers (table above).  
3. **Needed in impl PR:** `src/lib/rick-permanent-agent-team/**` + stage smoke/audit (+ package scripts if needed).  
4. **Post-merge only:** controller, checkpoint, roadmap status, audits, review receipt binding, ACTIVE-PHASE.  
5. **Own commit/PR vs deterministic path:** either is acceptable; today roadmap JSON content trips semantic markers, so closeout usually needs a **human merge** or a future packet-approved mechanical closeout that does not alter policy meaning — **not** a broad `.hermes` whitelist.  
6. **Hash binding:** OpenAI binds **impl tip**; closeout stores merge commit + that hash; closeout tip ≠ reviewed impl tip.  
7. **Restart:** reconcile from `main` merge + missing audit; resume closeout only.  
8. **Duplicates:** audit idempotency + controller lastPass/active gates + review hash cache + merge claim.  
9. **Policy meaning:** semantic classifier remains authoritative; mechanical bookkeeping evidence required; sensitive markers stay HUMAN.  
10. **Failure:** no PASS / no next / BLOCK|ESCALATE / notify / preserve evidence / no silent destructive rollback.

---

## 8. SECURITY_IMPACT

| Item | Impact |
|---|---|
| BUSINESS_OPERATIONS_GATE | unchanged CLOSED |
| Credentials / money / publish / deploy | unchanged |
| Safe Class / OpenAI / hash | **not** weakened |
| Identity / AGO / IP / Mutation / AV | unchanged |

## 9. AUTHORITY_IMPACT

| Item | Impact |
|---|---|
| Standing authority | unchanged |
| Merge-policy semantics | **not** changed by this packet |
| Stage authority | auto-merge remains transport only |
| AUTHORITY_EXPANSION | **NO** |

---

## 10. ACCEPTANCE_TESTS (for a future implementation — not now)

1. Ordinary impl-only tip (app + smoke/audit) with OpenAI APPROVE + hash match → **AUTO_MERGE_ELIGIBLE** when other gates PASS.  
2. Same tip **plus** roadmap/controller/ACTIVE-PHASE → **not** auto-eligible (fail closed) unless future approved mechanical evidence path says otherwise **without** broad whitelist.  
3. After human/auto merge of impl-only tip, closeout writes audit + PASS and advances next ordinary stage.  
4. Restart after impl merge with missing audit → resume closeout only; no reimplement; no duplicate PR.  
5. Post-merge verification FAIL → no PASS, no next stage, BLOCK/ESCALATE.  
6. Attempt to whitelist `.hermes` wholesale → **rejected** by tests.  
7. Semantic policy change in canon path → still HUMAN_REQUIRED.  
8. BOG remains CLOSED; Agent Collaboration not auto-started by this packet registration.  
9. Duplicate closeout idempotent.  
10. Live OpenAI still required for ordinary auto-merge; fixture/self-review rejected.

---

## 11. RECOMMENDED_HUMAN_DECISION

**APPROVE_PACKET_OR_REQUEST_REVISIONS**

If APPROVE: a later implementation may build the separation workflow under this packet’s constraints.  
If REVISE: specify which of workflow / hash model / closeout transport must change.

**STOP.** Do not implement in this registration. Do not start Agent Collaboration. Do not open BUSINESS_OPERATIONS_GATE.
