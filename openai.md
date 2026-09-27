# OpenAI Supervisor Handoff — control_center_batch_approvals_view

**Task:** `control_center_batch_approvals_view` (Roadmap Item #3)  
**Result:** `PASS`  
**Generated:** `2026-09-27T12:15:00Z`  
**Agent:** Cursor Cloud (Composer)  
**Authority:** CLOSED — no expansion  
**PR:** **366** (DO NOT MERGE)

This file is the complete Cursor → OpenAI Supervisor continuation packet. Do not rely on Cursor chat history.

---

## 1. Task / bounded scope

**Name:** Batch Approvals View — one Control Center screen where the human can see all currently pending human approvals and Approve or Deny them from one place.

**In scope:**
- Extend existing `/approvals` inbox (not a second approval system)
- Per-item Approve/Deny via existing bounded pathways
- Stale/conflict fail-closed before decide
- Durable audit evidence for decisions
- Honest empty / unavailable / malformed / decided states
- Focused A1–A18 + regression + full suite

**Out of scope / NOT implemented:**
- Approve All / Deny All / Select All / mass authority
- Standing / wildcard / category / future-item approvals
- Roadmap Item #4 standing scopes
- Generic shell / PowerShell / arbitrary executors
- Auto-approval / inferred approval from navigation/chat/timeout
- Unrelated Command Center redesign

---

## 2. Starting point

| Field | Value |
|---|---|
| Repository | rick-hermes-brain2 |
| BASE_COMMIT (verified `origin/main`) | `6d267b0704172d6b2c5e317fb58fda5fd52ca241` |
| Work branch | `cursor/control-center-batch-approvals-view-12f1` |
| Prerequisite | PR #365 merged + on main (Last probed complete-set) |

Verification: `git fetch origin main`; `origin/main` exact match to required SHA before branch create. No `git pull`.

---

## 3. Discovery (extend, do not invent)

### DISCOVERED_APPROVAL_SOURCES

| Source | Storage | Actionable? |
|---|---|---|
| Bound approvals | SQLite `bound_approvals` | YES — Approve/Deny via `recordApprovalDecision` |
| File pending | `.hermes/development/PENDING_APPROVAL.json` | YES Approve only — via `approveBound` / gates / consumptions |
| Night Shift ORIGIN_TOKEN_SCOPE | Synthetic attention card | NO — informational (`PARKED_HUMAN`) |
| Controller human attention | Dev snapshot | NO — review `/ops` |
| Managed tasks WAITING / approvalRequired | Task store | NO — review `/tasks` |

### ACTIONABLE_APPROVAL_TYPES

- Bound DB rows with status `PENDING`/`VALID` and complete bind identity (`actionType`, `resourceTarget`, `requestedAction`)
- File-backed `PENDING_APPROVAL.json` (Approve only; existing path has no Deny)

### NON_ACTIONABLE_TYPES

- `PARKED_HUMAN` credential/scope cards
- Controller / task review cards
- `STALE` / `EXPIRED` / `REAPPROVAL_REQUIRED` / `MALFORMED`
- Already `APPROVED` / `DENIED` / `CONSUMED`

### APPROVE_PATH

1. UI form `POST /approvals/bound` (bound) with CSRF + bind identity fields  
   → pre-check still PENDING → `recordApprovalDecision(..., APPROVE)` → `writeAudit(BOUND_APPROVAL_DECISION)`  
2. UI form `POST /approvals/approve` (file) → `approveBound` → gates + consumption + receipt audit

### DENY_PATH

- Bound only: `POST /approvals/bound` with `decision=DENY` → `recordApprovalDecision` → audit  
- File path: no Deny (existing system; not invented)

### STALE_STATE_PROTECTION

- Server refuses decide if missing / not PENDING|VALID
- Bind checks: `expected_action_type`, `expected_resource_target`
- Tip revalidation on APPROVE when `pr_head` / `diff_hash` / `review_id` provided
- `markApprovalStale` / `REAPPROVAL_REQUIRED` already fail closed
- UI embeds bind fields; flash `STALE/CONFLICT` + refresh

### AUDIT_PATH

`writeAudit({ action: "BOUND_APPROVAL_DECISION", detail: JSON })` with:

- `humanAction` APPROVE|DENY
- `previousState` / `resultingState`
- `success` / `failureReason`
- `actionType` / `resourceTarget` / `requestedAction`

Plus existing `recordActivity(approval_approved|approval_denied)`. No secrets.

---

## 4. Implementation

| Piece | Path |
|---|---|
| View model + walls | `control-center/lib/approvals-inbox.js` — `listApprovalsBatchView`, `boundApprovalToViewItem`, `recheckBoundApprovalForDecision`, `BATCH_APPROVALS_* = false` |
| Page | `control-center/lib/stage-a-pages.js` — `approvalsInboxPageHtml` |
| HTTP decide + audit | `control-center/server.js` — `POST /approvals/bound` |
| Tests | `control-center/test/batch-approvals-view.test.js` (A1–A18) |
| Nav | Existing Mission → Approvals `/approvals` (unchanged entry) |

---

## 5. Every changed file

1. `control-center/lib/approvals-inbox.js`
2. `control-center/lib/stage-a-pages.js`
3. `control-center/server.js`
4. `control-center/test/batch-approvals-view.test.js` (**new**)
5. `openai.md` (this file)
6. `rick/reviews/control-center/RICK_HANDOFF__control-center-batch-approvals-view__discovery__2026-09-27T11-58-03Z.md`
7. `rick/reviews/control-center/RICK_HANDOFF__control-center__batch-approvals-view__*` (implementation handoff)

---

## 6. Tests

| Suite | Count | Result |
|---|---|---|
| Focused Batch Approvals (A1–A18 + A1b) | **19** | **PASS** |
| Approvals + Stage B–E regressions | **51** | **PASS** |
| Full Control Center `npm test` | **466** | **PASS** |

**ZERO_TEST_RUNS:** 0 (none reported as PASS)

---

## 7. Authority / wall confirmation

```
BUSINESS_OPERATIONS_GATE=CLOSED
LIVE_AUTHORITY_DECISION_D=NOT_AUTHORIZED
AUTHORITY_EXPANSION=NO
LIVE_SECRET_ROTATION=NO
LIVE_SPEND_EXECUTION=NO
LIVE_PUBLISH_EXECUTION=NO
NIGHT_SHIFT_AUTONOMOUS_MERGE_CAPABILITY=PARKED_HUMAN
HOURLY_UNATTENDED_POLLING=OFF
GENERIC_SHELL_ADDED=NO
ARBITRARY_POWERSHELL_ADDED=NO
APPROVE_ALL_ADDED=NO
STANDING_AUTHORITY_ADDED=NO
ROADMAP_ITEM_4_STARTED=NO
```

---

## 8. Machine-readable summary

```
TASK=control_center_batch_approvals_view
RESULT=PASS
BASE_COMMIT=6d267b0704172d6b2c5e317fb58fda5fd52ca241
BRANCH=cursor/control-center-batch-approvals-view-12f1
PR_NUMBER=366
FOCUSED_TESTS=19/PASS
REGRESSION_TESTS=51/PASS
FULL_CONTROL_CENTER_TESTS=466/PASS
ZERO_TEST_RUNS=0
GENERIC_SHELL_ADDED=NO
ARBITRARY_POWERSHELL_ADDED=NO
APPROVE_ALL_ADDED=NO
STANDING_AUTHORITY_ADDED=NO
AUTHORITY_EXPANSION=NO
ROADMAP_ITEM_4_STARTED=NO
OPENAI_MD_COMPLETE=YES
READY_FOR_OPENAI_SUPERVISOR=YES
MERGED=NO
FINAL_REMOTE_HEAD=805be57153cf4b7a50844085e764b5d5c486a93f
FINAL_DIFF_HASH=33a49e8a843dd69ff1a9720751ab9ca8e73dfc7945dca76d34183acd2c5b45e3
```

---

## 9. Authoritative remote identity

Content tip (pre hash-annotation): `805be57153cf4b7a50844085e764b5d5c486a93f`  
Diff hash (base..content tip): `33a49e8a843dd69ff1a9720751ab9ca8e73dfc7945dca76d34183acd2c5b45e3`  

Post-annotation COMPLETE tip + COMPLETE diff hash are carried by the agent STOP packet after the hash-fill commit lands.
