# RICK HANDOFF — Control Center Agent Wake Triggers — WHOLE-SYSTEM REPAIR 1

```
STAGE_ID=control-center
RUN_ID=agent-wake-triggers-whole-system-repair-1
TIMESTAMP=2026-09-28T22-46-56Z
ROADMAP_ITEM=8
TASK=control_center_agent_wake_triggers_slice1_whole_system_repair_1
RESULT=PASS
HUMAN_ATTENTION_REQUIRED=YES
BASE_COMMIT=7ede494ab982e5db81634a04fa678faf67936c85
BRANCH=cursor/agent-wake-triggers-implementation-12f1
PR_NUMBER=370
PREVIOUS_REVIEWED_HEAD=20c17dab81690b9286ec3539c56cda7647941818
PREVIOUS_REVIEWED_DIFF_SHA256=50e7ccb02197d309a7b5c53ad09b30026ac79e66e30b81e9c9af02c63836f1fb
OPENAI_REVIEW=REQUEST_CHANGES_WHOLE_SYSTEM_1_ADDRESSED
FINAL_REMOTE_HEAD=SEE_STOP_PACKET
FINAL_DIFF_HASH=SEE_STOP_PACKET
PACKET_IDENTITY_NOTE=Authoritative FINAL_* in STOP + /opt/cursor/artifacts/PR370-final-exact.diff (no hash-fill loop).
PRODUCTION_CODE_CHANGES=YES
OPENAI_WHOLE_SYSTEM_REPAIR_CLASSES=4
OPENAI_WHOLE_SYSTEM_REPAIR_PASS=4/4
MERGED=NO
```

Supersedes quality-gate identity for PR #370 OpenAI re-review.
Prior QG handoff remains historical; it did not find these OpenAI-reported classes.

---

## Class repairs (root causes)

### Class 1 — Orphan execution lifecycle

**Root cause:** orphan reclaim assigned CLAIMED directly → drain's `claimNext` saw ACTIVE_SLOT_HELD and never evaluated the reclaimed row. Surplus demote incremented `attempt_count` without granting evaluation (phantom attempts → stranded PENDING at ceiling). `startDrainPass` auto-rescheduled on `countEligibleWakeWork()>0`, busy-spinning under ACTIVE_SLOT_HELD.

**Repair:** All prior-instance CLAIMED below MAX_ATTEMPTS demote to PENDING without attempt++. Ceiling → FAILED. Only `claimNext` mints token/owner and increments attempts. Removed ACTIVE_SLOT eligible auto-successor. Await-safe `drainRunning` across `drainWakeIntentsOnce` yields.

### Class 2 — Durable wake identity / result binding

**Root cause:** coalesce on dedupe_key alone accepted conflicting eventId/tenant. Publication lacked eventId/opportunityId/authorityGranted=false and receipt wake_intent_id binding. Evaluator ignored marker identity drift.

**Repair:** IDENTITY_CONFLICT fail-closed on immutable mismatch. Strict result envelope + receipt intent/envelope checks. Evaluator fail-closed on marker event/tenant/target/schema mismatch.

### Class 3 — Reconcile accounting + determinism

**Root cause:** double-count remainingEligible via second index loop using `projected` as array index. `evaluatedAt` wall-clock broke deep-equal determinism.

**Repair:** single-pass exact remainingEligible. Removed `evaluatedAt` (provenance on `completed_at`).

### Class 4 — Concurrency test sufficiency

**Root cause:** "25-31" test never measured overlap / successor.

**Repair:** deferred-scheduler proofs for 50 drain/reconcile requests, running-successor, ACTIVE_SLOT no-spin. Schedule callbacks return promises for await-safe flush.

---

## Test counts

| Suite | Count | Result |
|---|---|---|
| Focused Item #8 | 39 | PASS |
| Opportunity intake | 16 | PASS |
| Chat lifecycle | 21 | PASS |
| Approvals + batch | 34 | PASS |
| Stage1 + Stage2A (+provenance) | 247 | PASS |
| Full Control Center | 555 | PASS |
| Hermes intake preserve | 2 | PASS |
| Phase9 base `7ede494` | 7 | PASS |
| Phase9 Item #8 branch | 7 | PASS |

ZERO_TEST_FALSE_PASS=NO

---

## Authority walls (unchanged)

```
BUSINESS_OPERATIONS_GATE=CLOSED
LIVE_AUTHORITY_DECISION_D=NOT_AUTHORIZED
AUTHORITY_EXPANSION=NO
HOURLY_UNATTENDED_POLLING=OFF
ROADMAP_ITEM_4_STARTED=NO
ROADMAP_ITEM_9_STARTED=NO
ROADMAP_ITEM_10_STARTED=NO
ROADMAP_ITEM_11_STARTED=NO
EVALUATOR_NETWORK=NO
EVALUATOR_MODEL_CALL=NO
ASYNC_SINGLE_FLIGHT_CONTRACT=AWAIT_SAFE
```

---

## NEXT

```
NEXT_ACTION=OpenAI Supervisor whole-system exact re-review of PR #370
MERGED=NO
DO_NOT_MERGE=YES
DO_NOT_DEPLOY=YES
```
