# OpenAI Supervisor Handoff — control_center_chat_request_lifecycle

**Task:** `control_center_chat_request_lifecycle` (Roadmap Item #6)  
**Result:** `PASS` (second REQUEST_CHANGES repair)  
**Generated:** `2026-09-27T14:55:00Z`  
**Agent:** Cursor Cloud (Composer)  
**Authority:** CLOSED — no expansion  
**BASE_COMMIT:** `c8fde8f861a977a296d541f7a8ea5d016c3d744e`  
**PREVIOUS_REVIEWED_HEAD:** `271aea1bbc7a1cc934014aca50e3bfeeab706642`  
**PREVIOUS_REVIEWED_DIFF_HASH:** `0c1f732c359a1ea2923b2f691bec0a3dafd7f69dbca695ac216d8a9803d0af8c`  
**BRANCH:** `cursor/chat-request-lifecycle-12f1`  
**PR:** **367** (DO NOT MERGE)

This file is the complete Cursor → OpenAI Supervisor implementation packet. Do not rely on Cursor chat history.

---

## 1. Architecture (retained + this repair)

Durable **chat_requests** lifecycle wraps `sendRickChat`:

1. Modern `POST /api/chat` **requires** `clientRequestId` (validated).
2. Atomic `BEGIN IMMEDIATE` claim on unique `client_request_id` — exactly one executor.
3. Same ID + different bind → **`CHAT_REQUEST_BIND_CONFLICT`** (409).
4. Same ID observer returns current state / replay; **never re-executes**.
5. Route classified **before** retry policy.
6. Stage 2A structured outcomes via `tryLocalActionChatOutcome` / `classifyStage2aChatLifecycle`:
   - proven complete / proven pre-execution block → **COMPLETED**
   - structured **TIMEOUT** (outer race; handler may still finish) → **UNKNOWN**
   - structured uncertain / thrown post-exec → **UNKNOWN**
7. Stage 2A / task / approval / … → **no auto-retry**. Stage 1 thrown exceptions not auto-retried.
8. `GET /api/chat/request/:id` observation-only + C5 tenant bind; **foreign ≡ not-found** public body.
9. UX: ambiguous transport → same-id GET poll; sessionStorage refresh; behavioral lifecycle helpers.
10. Startup RUNNING/QUEUED → UNKNOWN.
11. **CHAT_SEND** only for proven COMPLETED/FAILED/TIMED_OUT — never UNKNOWN.

### Migration

`008_chat_requests` (schema v8).

---

## 2. Second repair delta

| Defect | Fix |
|---|---|
| Structured Stage 2A TIMEOUT → COMPLETED | → **UNKNOWN** via structured outcome (not reply-text parse) |
| Foreign status 404 leaked `errorCode=CHAT_REQUEST_TENANT_MISMATCH` | Public body identical to not-found; internal audit only |
| UNKNOWN received CHAT_SEND (`!inProgress`) | `mayWriteChatSendCompletionAudit` gates CHAT_SEND |
| T25–T28 regex-only | Behavioral tests on `rick-chat-ux-lifecycle` helpers |

---

## 3. Tests

```
FOCUSED (chat-request-lifecycle.test.js): 20/PASS
REGRESSION (lifecycle+ux+provider+history+session-open+provenance+stage2a+zero-verdict): 149/PASS
FULL CONTROL CENTER (test/*.test.js): 499/PASS
ZERO_TEST_RUNS=0
```

---

## 4. Walls

```
BUSINESS_OPERATIONS_GATE=CLOSED
LIVE_AUTHORITY_DECISION_D=NOT_AUTHORIZED
AUTHORITY_EXPANSION=NO
STAGE2A_STRUCTURED_TIMEOUT_UNKNOWN=PASS
STAGE2A_STRUCTURED_TIMEOUT_ONE_LACT=PASS
STAGE2A_BLIND_RETRY=NO
UNKNOWN_CHAT_SEND_COMPLETION=NO
CHAT_SEND_EXACTLY_ONCE=PASS
TENANT_STATUS_EXISTENCE_ORACLE=NO
STATUS_TENANT_BIND=PASS
AMBIGUOUS_TRANSPORT_SAME_ID=PASS
REFRESH_SAME_ID_RECOVERY=PASS
UX_RECOVERY_BEHAVIOR_TESTS=PASS
UNKNOWN_AUTO_RETRY=NO
ROADMAP_ITEM_4_STARTED=NO
ROADMAP_ITEM_10_STARTED=NO
ROADMAP_ITEM_11_STARTED=NO
MERGED=NO
```

---

## 5. Machine-readable summary

```
TASK=control_center_chat_request_lifecycle
ROADMAP_ITEM=6
RESULT=PASS
REPAIR=REQUEST_CHANGES_2
BASE_COMMIT=c8fde8f861a977a296d541f7a8ea5d016c3d744e
PREVIOUS_REVIEWED_HEAD=271aea1bbc7a1cc934014aca50e3bfeeab706642
BRANCH=cursor/chat-request-lifecycle-12f1
PR_NUMBER=367
FOCUSED_TESTS=20/PASS
REGRESSION_TESTS=149/PASS
FULL_CONTROL_CENTER_TESTS=499/PASS
ZERO_TEST_RUNS=0
STAGE2A_STRUCTURED_TIMEOUT_UNKNOWN=PASS
STAGE2A_STRUCTURED_TIMEOUT_ONE_LACT=PASS
STAGE2A_BLIND_RETRY=NO
UNKNOWN_CHAT_SEND_COMPLETION=NO
CHAT_SEND_EXACTLY_ONCE=PASS
TENANT_STATUS_EXISTENCE_ORACLE=NO
STATUS_TENANT_BIND=PASS
AMBIGUOUS_TRANSPORT_SAME_ID=PASS
REFRESH_SAME_ID_RECOVERY=PASS
UX_RECOVERY_BEHAVIOR_TESTS=PASS
UNKNOWN_AUTO_RETRY=NO
AUTHORITY_EXPANSION=NO
ROADMAP_ITEM_4_STARTED=NO
ROADMAP_ITEM_10_STARTED=NO
ROADMAP_ITEM_11_STARTED=NO
OPENAI_MD_COMPLETE=YES
READY_FOR_OPENAI_SUPERVISOR=YES
MERGED=NO
```

COMPLETE `FINAL_REMOTE_HEAD` / `FINAL_DIFF_HASH` are reported in the agent STOP packet only (no self-referential hash-fill loop in-repo).
