# OpenAI Supervisor Handoff — control_center_chat_request_lifecycle

**Task:** `control_center_chat_request_lifecycle` (Roadmap Item #6)  
**Result:** `PASS` (third REQUEST_CHANGES repair — fail-closed retry + unrecognized status)  
**Generated:** `2026-09-27T15:30:00Z`  
**Agent:** Cursor Cloud (Composer)  
**Authority:** CLOSED — no expansion  
**BASE_COMMIT:** `c8fde8f861a977a296d541f7a8ea5d016c3d744e`  
**PREVIOUS_REVIEWED_HEAD:** `44b1e551eb8056ddcd440c8b4de456d8a6f22c3d`  
**PREVIOUS_REVIEWED_DIFF_HASH:** `9c11a0951355ddedb2a918fbfe4541e4f8a88a0c7af01f62cc87ad0509f5bc7c`  
**BRANCH:** `cursor/chat-request-lifecycle-12f1`  
**PR:** **367** (DO NOT MERGE)

This file is the complete Cursor → OpenAI Supervisor implementation packet. Do not rely on Cursor chat history.

---

## 1. Architecture (retained)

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

## 2. Third repair delta (this tip)

| Defect | Fix |
|---|---|
| `mayAutoRetryChatRequest` ignored `row.state` | Require `state === "RUNNING"`; else false |
| `RETRY_CLASS_READ_ONLY_BOUNDED` alone allowed retry | Also require explicit `route_class` ∈ `{LLM_PROVIDER_READ_ONLY, STAGE1_DIAGNOSTIC_READ_ONLY}` matching evidence kind exactly |
| Cross-route evidence accepted | LLM accepts only `provider_timeout`; Stage1 only `stage1_timeout` |
| `decideAfterStatusPayload` fallback cleared identity | Only COMPLETED/FAILED/TIMED_OUT clear; unrecognized/null/empty/future → `render_unrecognized_retain`, retain identity, no retry/replacement |
| ESM vs browser IIFE drift risk | Same fail-closed semantics in both helpers |

Vacuous `row.retry_class === RETRY_CLASS_NONE \|\| true` assertion removed. T20 proves UNKNOWN + READ_ONLY_BOUNDED + proven cancel ⇒ false.

---

## 3. Tests

```
FOCUSED (chat-request-lifecycle.test.js): 21/PASS
REGRESSION (lifecycle+ux+provider+history+session-open+provenance+stage2a+zero-verdict): 150/PASS
EXPANDED (above + Stage1 diagnostics + approvals/auth/batch-view): 242/PASS
FULL CONTROL CENTER (test/*.test.js): 500/PASS
ZERO_TEST_RUNS=0
```

(+1 vs prior 20/149/499 from required T9b/T20 fail-closed cases — not padding.)

---

## 4. Walls

```
BUSINESS_OPERATIONS_GATE=CLOSED
LIVE_AUTHORITY_DECISION_D=NOT_AUTHORIZED
AUTHORITY_EXPANSION=NO
RETRY_REQUIRES_RUNNING=PASS
RETRY_ROUTE_EVIDENCE_BINDING=PASS
UNKNOWN_AUTO_RETRY=NO
TERMINAL_AUTO_RETRY=NO
UNRECOGNIZED_STATUS_FAIL_CLOSED=PASS
UNRECOGNIZED_STATUS_RETAINS_IDENTITY=PASS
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
REPAIR=REQUEST_CHANGES_3
BASE_COMMIT=c8fde8f861a977a296d541f7a8ea5d016c3d744e
PREVIOUS_REVIEWED_HEAD=44b1e551eb8056ddcd440c8b4de456d8a6f22c3d
BRANCH=cursor/chat-request-lifecycle-12f1
PR_NUMBER=367
FOCUSED_TESTS=21/PASS
REGRESSION_TESTS=150/PASS
FULL_CONTROL_CENTER_TESTS=500/PASS
ZERO_TEST_RUNS=0
RETRY_REQUIRES_RUNNING=PASS
RETRY_ROUTE_EVIDENCE_BINDING=PASS
UNKNOWN_AUTO_RETRY=NO
TERMINAL_AUTO_RETRY=NO
UNRECOGNIZED_STATUS_FAIL_CLOSED=PASS
UNRECOGNIZED_STATUS_RETAINS_IDENTITY=PASS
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
AUTHORITY_EXPANSION=NO
ROADMAP_ITEM_4_STARTED=NO
ROADMAP_ITEM_10_STARTED=NO
ROADMAP_ITEM_11_STARTED=NO
OPENAI_MD_COMPLETE=YES
READY_FOR_OPENAI_SUPERVISOR=YES
MERGED=NO
```

COMPLETE `FINAL_REMOTE_HEAD` / `FINAL_DIFF_HASH` are reported in the agent STOP packet only (no self-referential hash-fill loop in-repo).
