# Night Shift Active Backlog (post #129–#138 cleanup)

**Updated:** `2026-09-18T11:57:58Z`  
**Main HEAD:** `e9ca21f882264982bfebefc178294ef7dd0bc556`  
**State:** ORDINARY_IDLE_WAITING_EVENT · HOURLY_POLLING OFF · BOG CLOSED

## Active ordinary queue

**Count: 0**

_No unfinished ordinary auto-mergeable tasks in the active plan._

Completed PRs **#129–#138** are retired from PLANNED / READY / CLAIMABLE / ORDINARY_QUEUE / DISCOVERY_CANDIDATES.

Durable fingerprints: `src/lib/rick-night-shift/completed-fingerprints.ts`  
Discovery guard: `matchDiscoveryAgainstCompleted()` → ALREADY_COMPLETED | PARKED_HUMAN | REAL_REGRESSION | NEW_ORDINARY_CANDIDATE

## Phase12 special case

| Field | Value |
|-------|-------|
| PHASE12_INVESTIGATION | COMPLETED (`fp-phase12-investigation`) |
| PHASE12_FIX | WAITING_HUMAN_PR_114 |
| Do not rediscover | same skip-to-phase STRAY root cause |

## Parked human (unchanged)

| ID | Note |
|----|------|
| PR #114 / NS-P9-003 | Phase12/15 fix waiting human |
| NS-P9-002 | stage2-2 ORDINARY_TIP_IMPURE |
| NS-P9-004 | tenant migration/propagation (TI wall) |
| NS-P13-001 | Control Deck first-run OAuth-before-migrate |
| NS-P17-003 | approval-gate-ordering-integration |
| NS-P18-002 | closeout prefer-const (content markers) |
| TI-D3 / TI-C2B / PR #65 / NS-P2-004 | walls |

## Completed (historical — not active)

| PR | Merge | Fingerprint |
|----|-------|-------------|
| #129 | `18e5601f5657` | `fp-pr-129` |
| #130 | `59b80826abba` | `fp-pr-130` |
| #131 | `fffda5c59938` | `fp-pr-131` |
| #132 | `7a8f1df1e806` | `fp-pr-132` |
| #133 | `7d9fffb10b86` | `fp-pr-133` |
| #134 | `ff83e02e1033` | `fp-pr-134` |
| #135 | `dc295f18ebc3` | `fp-pr-135` |
| #136 | `4a4f88e43d64` | `fp-pr-136` |
| #137 | `345c9791cef2` | `fp-pr-137` |
| #138 | `a8a260bab66b` | `fp-pr-138` |

Do not recreate equivalent tasks under new IDs.
