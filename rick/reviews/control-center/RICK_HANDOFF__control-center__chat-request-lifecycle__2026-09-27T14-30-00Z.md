# RICK HANDOFF — Chat Request Lifecycle (Roadmap Item #6) — REQUEST_CHANGES repair

```
STAGE_ID=control-center
RUN_ID=chat-request-lifecycle
TIMESTAMP=2026-09-27T14-39-00Z
RESULT=PASS
HUMAN_ATTENTION_REQUIRED=NO
ROADMAP_ITEM=6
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
MERGED=NO
```

## Repair summary

- Stage 2A uncertain exception → UNKNOWN (not FAILED); no auto-retry; same-id observer
- Stage 1 fake `cancellationProven` removed; thrown Stage 1 not auto-retried
- Ambiguous transport (Abort/network/5xx/lost body) keeps same clientRequestId + status poll
- sessionStorage active-request recovery on refresh; poll ceiling retains identity
- GET status enforces C5 tenant_bind_key exact match (no content leak on mismatch)
- T1–T32 focused matrix complete (Stage2A fixture, one lact_*, CHAT_SEND audit once)

## Walls

BOG=CLOSED · Decision D=NOT_AUTHORIZED · shell=NO · Item4/10/11=NO

```
HANDOFF FILE: rick/reviews/control-center/RICK_HANDOFF__control-center__chat-request-lifecycle__2026-09-27T14-30-00Z.md
HUMAN ATTENTION REQUIRED: NO
CURRENT STAGE: control-center / chat-request-lifecycle / awaiting OpenAI re-review
NEXT ACTION: OpenAI Supervisor re-review PR #367 (DO NOT MERGE)
```
