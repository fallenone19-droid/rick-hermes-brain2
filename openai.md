# OpenAI Supervisor Handoff — control_center_chat_request_lifecycle

**Task:** `control_center_chat_request_lifecycle` (Roadmap Item #6)  
**Result:** `PASS` (REQUEST_CHANGES repair)  
**Generated:** `2026-09-27T14:39:00Z`  
**Agent:** Cursor Cloud (Composer)  
**Authority:** CLOSED — no expansion  
**BASE_COMMIT:** `c8fde8f861a977a296d541f7a8ea5d016c3d744e`  
**PREVIOUS_REVIEWED_HEAD:** `5ca1c4133b2e6c1f91e6680fca898f163d069f1e`  
**PREVIOUS_REVIEWED_DIFF_HASH:** `997d679d84ebc6cdc8236fd5c3b8b1dc4d2f061088761efd14f47543bde061b1`  
**BRANCH:** `cursor/chat-request-lifecycle-12f1`  
**PR:** **367** (DO NOT MERGE)

This file is the complete Cursor → OpenAI Supervisor implementation packet. Do not rely on Cursor chat history.

---

## 1. Architecture (retained)

Durable **chat_requests** lifecycle wraps `sendRickChat`:

1. Modern `POST /api/chat` **requires** `clientRequestId` (validated).
2. Atomic `BEGIN IMMEDIATE` claim on unique `client_request_id` — exactly one executor.
3. Same ID + different bind (thread / tenant / message hash) → **`CHAT_REQUEST_BIND_CONFLICT`** (409), no execution.
4. Same ID observer returns current state / replay; **never re-executes**.
5. Route classified **before** retry policy (`classifyChatRouteIntent`).
6. Default retry = **NONE**. Only `LLM_PROVIDER_READ_ONLY` gets bounded retry after **proven** AbortSignal cancel. Stage 1 thrown exceptions are **not** auto-retried in this PR (no fake cancellation proof).
7. Stage 2A / task / approval / opportunity / multi-agent / other → **no auto-retry**.
8. `GET /api/chat/request/:id` is **observation-only** + **C5 tenant_bind_key exact match**.
9. UX keeps one `clientRequestId` per Send; ambiguous transport → status poll (same id); sessionStorage refresh recovery.
10. Startup: stale `RUNNING`/`QUEUED` → **`UNKNOWN`** (never fake FAILED/SUCCESS; never auto-resume Stage 2A).

### State machine

`QUEUED → RUNNING → COMPLETED | FAILED | TIMED_OUT | UNKNOWN`  
`UNKNOWN ≠ FAILED ≠ SUCCESS`; UNKNOWN does not retry.  
Stage 2A uncertain exception → **UNKNOWN** (not FAILED).

### Migration

`008_chat_requests` (schema v8) — table `chat_requests` + unique index on `client_request_id`.

---

## 2. Repair delta (this revision)

| Defect | Fix |
|---|---|
| Stage 2A catch → FAILED | → **UNKNOWN**; no auto-retry; observer-only same id |
| Stage 1 catch hard-coded `cancellationProven: true` | **Removed**; thrown Stage 1 exceptions not auto-retried |
| Only AbortError kept same id | All ambiguous transport (network/5xx/lost body) keep same id + poll |
| activeClientRequestId memory-only | **sessionStorage** `rick.cc.chatActiveRequest.v1`; refresh resumes observation; poll ceiling retains identity |
| Status GET unconstrained | **authorizeChatRequestObservation** exact `tenant_bind_key` |
| T1–T32 subset (11) | Full explicit T1–T32 matrix (incl. Stage2A fixture, one lact_*, CHAT_SEND audit) |

---

## 3. Changed files (repair)

- `control-center/lib/rick-chat.js` — Stage2A UNKNOWN; Stage1 no fake proof; test seams
- `control-center/lib/local-actions/chat.js` — `forceThrowAfterExecuteBegin` test hook
- `control-center/lib/chat-request-lifecycle.js` — `authorizeChatRequestObservation`
- `control-center/server.js` — tenant-bind on status GET
- `control-center/public/rick-chat-ux.js` — ambiguous transport + sessionStorage
- `control-center/test/chat-request-lifecycle.test.js` — T1–T32
- `openai.md` / Rick handoff (this repair)

---

## 4. Exact retry rules

| Route class | retry_class | Auto-retry? |
|---|---|---|
| LLM_PROVIDER_READ_ONLY | READ_ONLY_BOUNDED | Yes — 1 retry after proven AbortSignal timeout cancel |
| STAGE1_DIAGNOSTIC_READ_ONLY | READ_ONLY_BOUNDED | Policy allows proven only; **this PR does not auto-retry thrown Stage 1** (no typed proof path) |
| STAGE2A_LOCAL_ACTION | NONE | **Never** (uncertain → UNKNOWN) |
| TASK / APPROVAL / OTHER / … | NONE | Never |

Provider timeout with **uncertain** cancellation → no retry.  
Browser repost / poll / refresh → never execution.

---

## 5. Tests

```
FOCUSED (chat-request-lifecycle.test.js): 18/PASS
REGRESSION (lifecycle+ux+provider+history+session-open+provenance+stage2a+zero-verdict): 147/PASS
FULL CONTROL CENTER (test/*.test.js): 497/PASS
ZERO_TEST_RUNS=0
```

Commands:

```bash
cd control-center
node --test test/chat-request-lifecycle.test.js
node --test test/chat-request-lifecycle.test.js test/rick-chat-ux-lifecycle.test.js test/rick-chat-provider-timeout.test.js test/rick-chat-history-window.test.js test/chat-session-open-stage1-auto-probe.test.js test/rick-chat-diagnostic-provenance.test.js test/rick-chat-stage2a-local-action-provenance.test.js test/rick-chat-stage2a-exact-id-integration.test.js test/control-center-test-verdict.test.js
node --test --test-concurrency=1 test/*.test.js
```

---

## 6. Walls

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
STAGE2A_UNCERTAIN_OUTCOME_UNKNOWN=PASS
STAGE1_FAKE_CANCELLATION_PROOF=REMOVED
AMBIGUOUS_TRANSPORT_SAME_ID=PASS
REFRESH_SAME_ID_RECOVERY=PASS
STATUS_TENANT_BIND=PASS
DUPLICATE_STAGE2A_ONE_LACT=PASS
CHAT_SEND_EXACTLY_ONCE=PASS
STAGE2A_BLIND_RETRY=NO
UNKNOWN_AUTO_RETRY=NO
MERGED=NO
```

---

## 7. Machine-readable summary

```
TASK=control_center_chat_request_lifecycle
ROADMAP_ITEM=6
RESULT=PASS
REPAIR=REQUEST_CHANGES
BASE_COMMIT=c8fde8f861a977a296d541f7a8ea5d016c3d744e
PREVIOUS_REVIEWED_HEAD=5ca1c4133b2e6c1f91e6680fca898f163d069f1e
BRANCH=cursor/chat-request-lifecycle-12f1
PR_NUMBER=367
FOCUSED_TESTS=18/PASS
REGRESSION_TESTS=147/PASS
FULL_CONTROL_CENTER_TESTS=497/PASS
ZERO_TEST_RUNS=0
STAGE2A_UNCERTAIN_OUTCOME_UNKNOWN=PASS
STAGE1_FAKE_CANCELLATION_PROOF=REMOVED
AMBIGUOUS_TRANSPORT_SAME_ID=PASS
REFRESH_SAME_ID_RECOVERY=PASS
STATUS_TENANT_BIND=PASS
DUPLICATE_STAGE2A_ONE_LACT=PASS
CHAT_SEND_EXACTLY_ONCE=PASS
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
