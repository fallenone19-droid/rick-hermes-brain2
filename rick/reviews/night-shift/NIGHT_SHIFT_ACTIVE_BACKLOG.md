# Night Shift Active Backlog (reconciled after PR #158 TI-D6B)

**Updated:** `2026-09-18T21:40:00Z`  
**Main HEAD (merge of #158):** `dcecfa78922c20b49d7cae2d49aa8eb229e48879`  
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
| #158 | `dcecfa78922c` | `fp-pr-158` | Stage 605 TI-D6B CC schema migration ONLY |

Discovery → `ALREADY_COMPLETED` unless `REAL_REGRESSION` with fresh evidence.

## TI-D6B

| Field | Value |
|-------|-------|
| TI_D6B_STATUS | PASS (live execution) |
| TI_D6B_CLOSEOUT_STATUS | PENDING_REPAIR_RECONCILIATION |
| TI_D6B_AUTHORIZATION | APPROVED_SCHEMA_MIGRATION_ONLY |
| PR158_STATE | MERGED_COMPLETED |
| PR158_COMPLETION_FINGERPRINT | fp-pr-158 |
| PR158_REVIEWED_HEAD | 249d9269ad8066a258e71376bed5a40d4c6b7c70 |
| PR158_OPENAI_REVIEW_ID | sup_50292945fdb39080 |
| PR158_REVIEWED_DIFF_HASH | bb0bb427bb6d4a8c7c1db867651bcdd09d9add00643da11aed4fb344809299b5 |
| LIVE_APP_DB_SCHEMA_MUTATION | YES (v2→v3) |

## Canonical PARKED_HUMAN

TI-D6C · TI-C2B · PR #65 · NS-P2-004 · NS-P9-002 · NS-P9-004 · NS-P17-003 · NS-P18-002

**Not parked:** PR-114 · NS-P9-003 · NS-P13-001 · TI-D3 · TI-D4 · TI-D5 · TI-D6A · TI-D6B (completed)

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
TI_D6B_STATUS = PASS (live)
TI_D6B_CLOSEOUT_STATUS = PENDING_REPAIR_RECONCILIATION
TI_D6C_STATUS = NOT_AUTHORIZED
TI_D6D_STATUS = NOT_AUTHORIZED
TI_D6E_STATUS = NOT_AUTHORIZED
TI_C2B_STATUS = DEFERRED_BLOCKED_BY_TI_D
```

Durable registry: `src/lib/rick-night-shift/completed-fingerprints.ts`  
Guard: `matchDiscoveryAgainstCompleted()`
