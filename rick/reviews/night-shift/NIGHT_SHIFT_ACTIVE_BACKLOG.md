# Night Shift Active Backlog (reconciled after PR #155 TI-D6A)

**Updated:** `2026-09-18T16:05:00Z`  
**Main HEAD (merge of #155):** `acca61fe91d074c72b3ac8e3cb895f9389f01f60`  
**State:** SESSION_COMPLETE · HOURLY_POLLING OFF · BOG CLOSED · RICK_MODE NORMAL_DEVELOPMENT  
**Class:** BOOKKEEPING_ONLY closeout (do not fingerprint this closeout PR)

## Active ordinary queue

**Count: 0**

## Completed fingerprints (historical)

| PR | Merge | Fingerprint | Purpose |
|----|-------|-------------|---------|
| #129–#138, #140, #141 | (see registry) | `fp-pr-*` | prior Night Shift ordinary |
| #143 | `9c6fd4197dfc` | `fp-pr-143` | Phase12–15 skip-to-phase STRAY assert align |
| #146 | `626c0ab741aa` | `fp-pr-146` | Control Deck first-run STARTUP_ORDER_ONLY |
| #149 | `293cb9918ca3` | `fp-pr-149` | Stage 605 TI-D3 Hermes partition DESIGN-ONLY |
| #151 | `172af89f8a74` | `fp-pr-151` | Stage 605 TI-D4 ledger/idempotency DESIGN-ONLY |
| #153 | `0d9762e33c1f` | `fp-pr-153` | Stage 605 TI-D5 historical reconciliation DESIGN-ONLY |
| #155 | `acca61fe91d0` | `fp-pr-155` | Stage 605 TI-D6A backup/markers ONLY |

Discovery → `ALREADY_COMPLETED` unless `REAL_REGRESSION` with fresh evidence.

## TI-D6A

| Field | Value |
|-------|-------|
| TI_D6A_STATUS | PASS |
| TI_D6A_CLOSEOUT_STATUS | PASS |
| TI_D6A_AUTHORIZATION | APPROVED_BACKUP_MARKERS_ONLY |
| PR155_STATE | MERGED_COMPLETED |
| PR155_COMPLETION_FINGERPRINT | fp-pr-155 |
| PR155_REVIEWED_HEAD | 81ba88e024b23290da52d995ad3c5c3bba9d6e6d |
| PR155_OPENAI_REVIEW_ID | sup_4c8e069150ea0ddb |
| PR155_REVIEWED_DIFF_HASH | 60599dc043b05e0baec6e171c5c9472a2eb0a2d88adf13ebfe0cdbbd30fd226c |

## Canonical PARKED_HUMAN

TI-D6B · TI-C2B · PR #65 · NS-P2-004 · NS-P9-002 · NS-P9-004 · NS-P17-003 · NS-P18-002

**Not parked:** PR-114 · NS-P9-003 · NS-P13-001 · TI-D3 · TI-D4 · TI-D5 · TI-D6A (completed)

## Walls

```
NIGHT_SHIFT_STATE = SESSION_COMPLETE
CONTINUE_ORDINARY_NIGHT_SHIFT = NO
NIGHT_SHIFT_TIMER_ARMED = NO
HOURLY_POLLING = OFF
AUTONOMOUS_NIGHT_SHIFT_DISCOVERY = OFF
BOOKKEEPING_ONLY_RULE = ACTIVE
RICK_MODE = NORMAL_DEVELOPMENT
BUSINESS_OPERATIONS_GATE = CLOSED
LIVE_AUTHORITY_DECISION_D = NOT_AUTHORIZED
TENANT_ISOLATION_VERIFIED = NO
TI_D1–D5_STATUS = PASS
TI_D6A_STATUS = PASS
TI_D6B_STATUS = NOT_AUTHORIZED
TI_D6C_STATUS = NOT_AUTHORIZED
TI_D6D_STATUS = NOT_AUTHORIZED
TI_D6E_STATUS = NOT_AUTHORIZED
TI_C2B_STATUS = DEFERRED_BLOCKED_BY_TI_D
```

Durable registry: `src/lib/rick-night-shift/completed-fingerprints.ts`  
Guard: `matchDiscoveryAgainstCompleted()`
