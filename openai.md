# OpenAI Supervisor Handoff — control_center_batch_approvals_view

**Task:** `control_center_batch_approvals_view` (Roadmap Item #3) — REQUEST_CHANGES repair  
**Result:** `PASS`  
**Generated:** `2026-09-27T13:10:00Z`  
**Agent:** Cursor Cloud (Composer)  
**Authority:** CLOSED — no expansion  
**PR:** **366** (DO NOT MERGE)

This file is the complete Cursor → OpenAI Supervisor continuation packet. Do not rely on Cursor chat history.

---

## 1. Repair summary (OpenAI REQUEST_CHANGES)

### Authoritative decision-time recheck

`recheckBoundApprovalForDecision` is the **only** gate used by `POST /approvals/bound` immediately before `recordApprovalDecision`.

Exact normalized equality (empty string → null) for:

| Field | Rule |
|---|---|
| `expected_status` | Exact match to current status. PENDING ≠ VALID. |
| `expected_action_type` | Exact match |
| `expected_resource_target` | Exact match |
| `pr_head` | Exact match; **null↔value is STALE** |
| `diff_hash` | Exact match; **null↔value is STALE** |
| `review_id` | Exact match; **null↔value is STALE** |

Forbidden pattern removed: `expected != null && current != null && expected !== current`.

### Honest zero-pending

Default Pending view always shows **"No pending human approvals."** when `pendingApprovals.length === 0`, even if informational cards (e.g. PARKED_HUMAN) remain under **"Other human attention"**. PARKED_HUMAN is not counted as a pending approval.

### Audit bind identity

Success and failure `BOUND_APPROVAL_DECISION` audits include `actionType`, `resourceTarget`, `prHead`, `diffHash`, `reviewId` (no secrets).

---

## 2. Starting point

| Field | Value |
|---|---|
| BASE_COMMIT | `6d267b0704172d6b2c5e317fb58fda5fd52ca241` |
| BRANCH | `cursor/control-center-batch-approvals-view-12f1` |
| PREVIOUS_REVIEWED_HEAD (pre-repair REQUEST_CHANGES) | `7b9955155bcf6dcfce8168aafaef406c82699a34` |
| PREVIOUS_REPAIRED_HEAD (code review PASS tip before this metadata-only sync) | `e760bb4d75c7d68c1646c226de33f2577254aafb` |
| PREVIOUS_REPAIRED_DIFF_HASH | `175aa987772cc52bc36bb0a04e9f704284b00e666c746ab3af16d7f317c0df3a` |
| PR_NUMBER | **366** |

---

## 3. Discovery (unchanged architecture)

### DISCOVERED_APPROVAL_SOURCES

bound_approvals; PENDING_APPROVAL.json; Night Shift ORIGIN_TOKEN_SCOPE (info); controller attention (info); managed WAITING tasks (info)

### ACTIONABLE_APPROVAL_TYPES

Bound PENDING/VALID with complete bind (exact status rendered); file PENDING_APPROVAL.json (Approve only)

### NON_ACTIONABLE_TYPES

PARKED_HUMAN; controller/task review; STALE/EXPIRED/REAPPROVAL_REQUIRED/MALFORMED; APPROVED/DENIED/CONSUMED

### APPROVE_PATH / DENY_PATH

`POST /approvals/bound` → `recheckBoundApprovalForDecision` → `recordApprovalDecision`  
File Approve: `POST /approvals/approve` → `approveBound`

### STALE_STATE_PROTECTION

Authoritative recheck with exact presence semantics; STALE/CONFLICT flash; failure audit

### AUDIT_PATH

`writeAudit(BOUND_APPROVAL_DECISION)` with bind identity + previous/resulting state + success/failureReason

---

## 4. Stale bind test matrix

| Case | Behavior |
|---|---|
| S1 actionType changes | old APPROVE refused |
| S2 resourceTarget changes | old APPROVE refused |
| S3 prHead changes | old APPROVE refused |
| S4 prHead disappears | old APPROVE refused |
| S5 diffHash changes | old APPROVE refused |
| S6 diffHash disappears | old APPROVE refused |
| S7 reviewId changes | old APPROVE refused |
| S8 reviewId disappears | old APPROVE refused |
| S9 status PENDING→VALID after render | old APPROVE refused |
| S10 same exact binding | APPROVE succeeds |
| S11 target changes | old DENY refused |
| S12 same exact binding | DENY succeeds |

Plus existing explicitly-marked STALE regression (A8).

---

## 5. Changed files (implementation; metadata sync separate)

1. `control-center/lib/approvals-inbox.js` — exact recheck + pending/other split  
2. `control-center/lib/stage-a-pages.js` — honest empty + Other human attention  
3. `control-center/server.js` — authoritative recheck + audit bind identity  
4. `control-center/test/batch-approvals-view.test.js` — A1 repair + S1–S12  
5. `openai.md` (this file — identity sync only in metadata commits)  
6. Rick handoffs

---

## 6. Tests

| Suite | Count | Result |
|---|---|---|
| Focused (A1–A18 + S1–S12 + unit) | **32** | **PASS** |
| Approvals + Stage B–E regressions | **64** | **PASS** |
| Full Control Center `npm test` | **479** | **PASS** |

**ZERO_TEST_RUNS:** 0

---

## 7. Walls

```
GENERIC_SHELL_ADDED=NO
ARBITRARY_POWERSHELL_ADDED=NO
APPROVE_ALL_ADDED=NO
STANDING_AUTHORITY_ADDED=NO
AUTHORITY_EXPANSION=NO
ROADMAP_ITEM_4_STARTED=NO
BUSINESS_OPERATIONS_GATE=CLOSED
```

---

## 8. Machine-readable summary

```
TASK=control_center_batch_approvals_view
RESULT=PASS
BASE_COMMIT=6d267b0704172d6b2c5e317fb58fda5fd52ca241
BRANCH=cursor/control-center-batch-approvals-view-12f1
PREVIOUS_REVIEWED_HEAD=7b9955155bcf6dcfce8168aafaef406c82699a34
PREVIOUS_REPAIRED_HEAD=e760bb4d75c7d68c1646c226de33f2577254aafb
PREVIOUS_REPAIRED_DIFF_HASH=175aa987772cc52bc36bb0a04e9f704284b00e666c746ab3af16d7f317c0df3a
PR_NUMBER=366
FOCUSED_TESTS=32/PASS
REGRESSION_TESTS=64/PASS
FULL_CONTROL_CENTER_TESTS=479/PASS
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
FINAL_REMOTE_HEAD=42a28d6016189474631d903571001bdcb678ed6c
FINAL_DIFF_HASH=4ea6532a24f1b74ae8a9f616a9fa9dfb30fd73ee96d6764510656f5f902b34ce
```

---

## 9. Authoritative remote identity

`FINAL_REMOTE_HEAD` / `FINAL_DIFF_HASH` are the COMPLETE base→tip identity for metadata-only identity sync tip `42a28d6016189474631d903571001bdcb678ed6c`.

- PREVIOUS_REPAIRED_HEAD=`e760bb4d75c7d68c1646c226de33f2577254aafb` (runtime repair PASS tip; DIFF `175aa987…`)
- PREVIOUS_REVIEWED_HEAD=`7b9955155bcf6dcfce8168aafaef406c82699a34` (REQUEST_CHANGES tip)
- Do **not** treat `b5f4c40…` or any other pre-annotation content tip as FINAL
- This metadata-only sync: RUNTIME_CODE_CHANGED=NO · TEST_CODE_CHANGED=NO · MERGED=NO
