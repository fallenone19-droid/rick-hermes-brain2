# RICK HANDOFF — Batch Approvals View repair (PR #366)

```
STAGE_ID=control-center
RUN_ID=batch-approvals-view-stale-bind-repair
TIMESTAMP=2026-09-27T12-50-00Z
RESULT=PASS
HUMAN_ATTENTION_REQUIRED=NO
PR_NUMBER=366
MERGED=NO
PREVIOUS_REVIEWED_HEAD=7b9955155bcf6dcfce8168aafaef406c82699a34
```

## Repair

1. **Authoritative** `recheckBoundApprovalForDecision` on `POST /approvals/bound` with exact null/value bind equality (status, actionType, resourceTarget, prHead, diffHash, reviewId). PENDING ≠ VALID.
2. Honest zero-pending: always show "No pending human approvals." on Pending view when no actionable approvals; informational cards under "Other human attention".
3. Audit includes bind identity on success and STALE/CONFLICT failure.
4. HTTP stale matrix S1–S12 while row stays decision-eligible.

## Tests

FOCUSED=32/PASS · REGRESSION=64/PASS · FULL=479/PASS · ZERO_TEST_RUNS=0

## Walls

APPROVE_ALL=NO · STANDING=NO · SHELL=NO · ITEM_4=NO · AUTHORITY_EXPANSION=NO

```
HANDOFF FILE: rick/reviews/control-center/RICK_HANDOFF__control-center__batch-approvals-view-stale-bind-repair__2026-09-27T12-50-00Z.md
HUMAN ATTENTION REQUIRED: NO
CURRENT STAGE: control-center / batch-approvals-view repair / awaiting OpenAI re-review
NEXT ACTION: OpenAI Supervisor re-review PR #366 (DO NOT MERGE)
```
