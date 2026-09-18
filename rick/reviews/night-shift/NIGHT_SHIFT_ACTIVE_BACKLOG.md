# Night Shift Active Backlog (reconciled after PR #143 + PR #146)

**Updated:** `2026-09-18T13:00:00Z`  
**Main HEAD (pre-this-bookkeeping):** `626c0ab741aae0fe2175176639fa323c93904c02`  
**State:** SESSION_COMPLETE · HOURLY_POLLING OFF · BOG CLOSED · RICK_MODE NORMAL_DEVELOPMENT  
**Class:** BOOKKEEPING_ONLY reconciliation (do not fingerprint this PR)

## Active ordinary queue

**Count: 0**

## Completed fingerprints (historical)

| PR | Merge | Fingerprint | Purpose |
|----|-------|-------------|---------|
| #129–#138, #140, #141 | (see registry) | `fp-pr-*` | prior Night Shift ordinary |
| #143 | `9c6fd4197dfc` | `fp-pr-143` | Phase12–15 skip-to-phase STRAY assert align |
| #146 | `626c0ab741aa` | `fp-pr-146` | Control Deck first-run STARTUP_ORDER_ONLY |

Discovery → `ALREADY_COMPLETED` unless `REAL_REGRESSION` with fresh evidence.

## Phase12 / Phase15

| Field | Value |
|-------|-------|
| PHASE12_INVESTIGATION | COMPLETED |
| PHASE12_FIX | COMPLETED |
| PHASE15_ASSERTION_FIX | COMPLETED |
| PR114_STATE | CLOSED_SUPERSEDED_BY_143 |
| PR143_STATE | MERGED_COMPLETED |

## NS-P13-001

| Field | Value |
|-------|-------|
| NS_P13_001_STATUS | COMPLETED |
| NS_P13_001_FIX | COMPLETED |
| PR146_STATE | MERGED_COMPLETED |

## Canonical PARKED_HUMAN

TI-D3 · TI-C2B · PR #65 · NS-P2-004 · NS-P9-002 · NS-P9-004 · NS-P17-003 · NS-P18-002

**Not parked:** PR-114 · NS-P9-003 · NS-P13-001

## Walls

```
NIGHT_SHIFT_STATE = SESSION_COMPLETE
CONTINUE_ORDINARY_NIGHT_SHIFT = NO
NIGHT_SHIFT_TIMER_ARMED = NO
HOURLY_POLLING = OFF
BOOKKEEPING_ONLY_RULE = ACTIVE
RICK_MODE = NORMAL_DEVELOPMENT
BUSINESS_OPERATIONS_GATE = CLOSED
LIVE_AUTHORITY_DECISION_D = NOT_AUTHORIZED
```

Durable registry: `src/lib/rick-night-shift/completed-fingerprints.ts`  
Guard: `matchDiscoveryAgainstCompleted()`
