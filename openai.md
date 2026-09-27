# OpenAI Supervisor Handoff — control_center_chat_request_lifecycle

**Task:** `control_center_chat_request_lifecycle` (Roadmap Item #6)  
**Result:** `PASS`  
**Generated:** `2026-09-27T14:30:00Z`  
**Agent:** Cursor Cloud (Composer)  
**Authority:** CLOSED — no expansion  
**BASE_COMMIT:** `c8fde8f861a977a296d541f7a8ea5d016c3d744e`  
**BRANCH:** `cursor/chat-request-lifecycle-12f1`  
**PR:** see STOP packet / forge (do not merge)

This file is the complete Cursor → OpenAI Supervisor implementation packet. Do not rely on Cursor chat history.

---

## 1. Architecture

Durable **chat_requests** lifecycle wraps `sendRickChat`:

1. Modern `POST /api/chat` **requires** `clientRequestId` (validated).
2. Atomic `BEGIN IMMEDIATE` claim on unique `client_request_id` — exactly one executor.
3. Same ID + different bind (thread / tenant / message hash) → **`CHAT_REQUEST_BIND_CONFLICT`** (409), no execution.
4. Same ID observer returns current state / replay; **never re-executes**.
5. Route classified **before** retry policy (`classifyChatRouteIntent`).
6. Default retry = **NONE**. Only `LLM_PROVIDER_READ_ONLY` and `STAGE1_DIAGNOSTIC_READ_ONLY` get `READ_ONLY_BOUNDED` (max one auto-retry after proven cancel).
7. Stage 2A / task / approval / opportunity / multi-agent / other → **no auto-retry**.
8. `GET /api/chat/request/:id` is **observation-only** (no execution).
9. UX keeps one `clientRequestId` per Send; on HTTP wait loss switches to status poll (same id).
10. Startup: stale `RUNNING`/`QUEUED` → **`UNKNOWN`** (never fake FAILED/SUCCESS; never auto-resume Stage 2A).

### State machine

`QUEUED → RUNNING → COMPLETED | FAILED | TIMED_OUT | UNKNOWN`  
`RUNNING → TIMED_OUT` only when provider cancel proven.  
`UNKNOWN ≠ FAILED ≠ SUCCESS`; UNKNOWN does not retry.

### Migration

`008_chat_requests` (schema v8) — table `chat_requests` + unique index on `client_request_id`.

---

## 2. Changed files

- `control-center/migrations/index.js` — v8 chat_requests
- `control-center/lib/chat-request-lifecycle.js` — **new** claim/state/retry helpers
- `control-center/lib/rick-chat.js` — lifecycle-aware `sendRickChat` / classify / LLM bounded retry
- `control-center/server.js` — require clientRequestId; status GET; reconcile on boot; CHAT_SEND on terminal only
- `control-center/public/rick-chat-ux.js` — clientRequestId + poll
- `control-center/lib/local-actions/{index,chat,audit}.js` — chatRequestId correlate → lact_*
- `control-center/lib/local-diagnostics/{index,chat,audit-log}.js` — chatRequestId in audits
- `control-center/test/chat-request-lifecycle.test.js` — **new** focused suite
- `control-center/test/rick-chat-ux-lifecycle.test.js` — clientRequestId
- `control-center/test/chat-session-open-stage1-auto-probe.test.js` — clientRequestId on ordinary sends
- `control-center/test/rick-chat-history-window.test.js` — same-request timeout retry semantics
- `openai.md` / Rick handoff

---

## 3. Exact retry rules

| Route class | retry_class | Auto-retry? |
|---|---|---|
| LLM_PROVIDER_READ_ONLY | READ_ONLY_BOUNDED | Yes — 1 retry after proven AbortSignal timeout cancel |
| STAGE1_DIAGNOSTIC_READ_ONLY | READ_ONLY_BOUNDED | Yes — only if route **throws** after proven termination; completed TIMEOUT replies are terminal |
| STAGE2A_LOCAL_ACTION | NONE | **Never** |
| TASK_CREATION_OR_MUTATION | NONE | Never |
| APPROVAL_OR_SENSITIVE_PATH | NONE | Never |
| OPPORTUNITY / MULTI_AGENT / LOCAL_REPORT / OTHER | NONE | Never |

Provider timeout with **uncertain** cancellation → no retry.  
Browser repost / poll → never execution.

---

## 4. Tests

```
FOCUSED (chat-request-lifecycle.test.js): 11/PASS
CHAT REGRESSION (lifecycle+ux+provider+history+session-open): 59/PASS
FULL CONTROL CENTER (test/*.test.js): 490/PASS
ZERO_TEST_RUNS=0
```

Commands:

```bash
cd control-center
node --test test/chat-request-lifecycle.test.js
node --test test/chat-request-lifecycle.test.js test/rick-chat-ux-lifecycle.test.js test/rick-chat-provider-timeout.test.js test/rick-chat-history-window.test.js test/chat-session-open-stage1-auto-probe.test.js
node --test test/*.test.js
```

---

## 5. Walls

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
ROADMAP_ITEM_4_STARTED=NO
ROADMAP_ITEM_10_STARTED=NO
ROADMAP_ITEM_11_STARTED=NO
DUPLICATE_EXECUTION_GUARD=PASS
STAGE2A_BLIND_RETRY=NO
UNKNOWN_AUTO_RETRY=NO
MERGED=NO
```

---

## 6. Remaining risks

- Client poll max 15 minutes; longer Stage 2A BUILD (600s) is covered, but extreme hangs surface UNKNOWN after poll max — by design, no auto-retry.
- Intermediate LLM timeout no longer leaves a durable TIMEOUT bubble when retry succeeds (intentional exact-once assistant message).
- Legacy `POST /chat` mints server-side clientRequestId (still lifecycle-bound).

---

## 7. Machine-readable summary

```
TASK=control_center_chat_request_lifecycle
ROADMAP_ITEM=6
RESULT=PASS
BASE_COMMIT=c8fde8f861a977a296d541f7a8ea5d016c3d744e
BRANCH=cursor/chat-request-lifecycle-12f1
FOCUSED_TESTS=11/PASS
REGRESSION_TESTS=59/PASS
FULL_CONTROL_CENTER_TESTS=490/PASS
ZERO_TEST_RUNS=0
DUPLICATE_EXECUTION_GUARD=PASS
STAGE2A_BLIND_RETRY=NO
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
