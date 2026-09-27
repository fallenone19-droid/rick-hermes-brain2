# RICK HANDOFF — Chat Request Lifecycle (Roadmap Item #6)

```
STAGE_ID=control-center
RUN_ID=chat-request-lifecycle
TIMESTAMP=2026-09-27T14-30-00Z
RESULT=PASS
HUMAN_ATTENTION_REQUIRED=NO
ROADMAP_ITEM=6
BASE_COMMIT=c8fde8f861a977a296d541f7a8ea5d016c3d744e
BRANCH=cursor/chat-request-lifecycle-12f1
PR_NUMBER=367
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
MERGED=NO
```

## What shipped

Durable `chat_requests` (migration v8) + atomic clientRequestId claim + state machine + observation-only status API + UX poll on long RUNNING + bounded read-only retry only for proven LLM/Stage1 cancel. Stage 2A never blind-retried. Startup RUNNING→UNKNOWN.

## Walls

BOG=CLOSED · Decision D=NOT_AUTHORIZED · shell=NO · Item4/10/11=NO

```
HANDOFF FILE: rick/reviews/control-center/RICK_HANDOFF__control-center__chat-request-lifecycle__2026-09-27T14-30-00Z.md
HUMAN ATTENTION REQUIRED: NO
CURRENT STAGE: control-center / chat-request-lifecycle / awaiting OpenAI review
NEXT ACTION: OpenAI Supervisor review PR (DO NOT MERGE)
```
