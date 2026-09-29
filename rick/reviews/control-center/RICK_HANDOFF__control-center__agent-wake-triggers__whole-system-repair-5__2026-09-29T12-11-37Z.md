# RICK HANDOFF — Control Center Agent Wake Triggers — WHOLE-SYSTEM REPAIR 5

```
STAGE_ID=control-center
RUN_ID=agent-wake-triggers-whole-system-repair-5
TIMESTAMP=2026-09-29T12-11-37Z
ROADMAP_ITEM=8
TASK=control_center_agent_wake_triggers_slice1_whole_system_repair_5
RESULT=PASS
HUMAN_ATTENTION_REQUIRED=YES
BASE_COMMIT=7ede494ab982e5db81634a04fa678faf67936c85
BRANCH=cursor/agent-wake-triggers-implementation-12f1
PR_NUMBER=370
PREVIOUS_REVIEWED_HEAD=ba22157fc9084fc5902befb23eb0c02b5863212d
PREVIOUS_REVIEWED_DIFF_SHA256=50d14127e44edd5898004a12d1f2f66bb5bd98740e471e8a8a904c06bc7fcb21
OPENAI_REVIEW=REQUEST_CHANGES_WHOLE_SYSTEM_5_ADDRESSED
FAILURE_CLASS=LEASE_AUTHORIZATION_LOCK_ACQUISITION_TIME_RACE
FINAL_REMOTE_HEAD=SEE_STOP_PACKET
FINAL_DIFF_HASH=SEE_STOP_PACKET
PRODUCTION_CODE_CHANGES=YES
MERGED=NO
```

---

## Failure class

**LEASE_AUTHORIZATION_LOCK_ACQUISITION_TIME_RACE**

Lease authorization time was captured before `BEGIN IMMEDIATE`. Under
write-lock contention the worker could wait past lease expiry, then authorize
using the stale pre-lock snapshot.

## Process miss / correction

```
PROCESS_MISS_ROOT_CAUSE=
Repair 4 centralized LIVE_CLAIM_OWNERSHIP but tests only used leases already
expired before the operation entered — not lock-wait interleaving that expires
the lease while BEGIN IMMEDIATE is blocked.

PROCESS_CORRECTION=
For leased durable state machines, LEASE AUTHORIZATION TIME MUST BE CAPTURED
ONLY AFTER THE MUTATING TRANSACTION HAS ACQUIRED ITS WRITE LOCK.
Any lease decision inside a write transaction must use WRITE_LOCK_ACQUIRED_AT
(authorizationNow) captured after BEGIN IMMEDIATE successfully returns.
New leases mint from authorizationNow + LEASE_DURATION_MS.
```

## Frozen authority semantics

```
BEGIN IMMEDIATE  →  succeeds
authorizationNow = Date.now()   // WRITE_LOCK_ACQUIRED_AT
claim_expires_at <= authorizationNow  → EXPIRED
claim_expires_at >  authorizationNow  → LIVE
new claimExpiresAt = authorizationNow + LEASE_DURATION_MS
```

Helper: `beginImmediateForLeaseAuth(db)` (sets bounded `busy_timeout`, then BEGIN, then captures time).

## Lease-sensitive path matrix

| FUNCTION | TRANSACTION? | LOCK_BEFORE_TIME? | USES_LEASE_TIME? | MUTATES_WAKE_ROW? | CORRECTED? |
|---|---|---|---|---|---|
| `claimNextWakeIntent` | YES | YES (post-lock) | YES (active/mint/ceiling) | YES | YES |
| `publishWakeResultAndComplete` | YES | YES | YES (live ownership) | YES | YES |
| `failWakeClaim` | YES | YES | YES (live ownership) | YES | YES |
| `processClaimedWake` | via publish/fail | via publish/fail | via publish/fail | via publish/fail | YES |
| `terminalizeExpiredAttemptCeilingRows` | inside claimNext | uses claimNext authNow | YES | YES | YES |
| `isActiveWakeSlotHeld` | NO (read diagnostic) | n/a | observational | NO | N/A (non-mutating) |
| `countEligibleWakeWork` | NO (read diagnostic) | n/a | observational | NO | N/A |
| `projectWakeIntentFromMarker` | YES | created_at only | NO lease auth | YES | N/A (not lease-auth) |
| `orphanReclaimPriorInstanceClaims` | YES | machine timestamps | NO live-claim auth | YES | N/A (exclusive listen boundary) |
| `sanitizeCorruptDurableWakesOnce` | YES | machine timestamps | malformed meta only | YES | N/A (startup sanitize) |

## Tests

Real SQLite lock contention via worker-thread second connection holding
`BEGIN IMMEDIATE` while the tested call blocks (not merely pre-expired leases).

| Suite | Count | Result |
|---|---|---|
| Focused Item #8 | 74 | PASS |
| Opportunity | 16 | PASS |
| Chat lifecycle | 21 | PASS |
| Approvals+batch | 34 | PASS |
| Stage1+Stage2A | 249 | PASS |
| Full CC | 590 | PASS |
| Hermes | 2 | PASS |
| Phase9 | 7 | PASS |

```
LOCK_ACQUISITION_TIME_GATE=PASS
LEASE_OWNERSHIP_GATE=PASS
DURABLE_ROW_GATE=PASS
REAL_SQLITE_LOCK_CONTENTION_TEST=PASS
QUALITY_GATE_PASS=20/20
ZERO_TEST_FALSE_PASS=NO
```

## NEXT

```
NEXT_ACTION=OpenAI Supervisor exact whole-system re-review of PR #370
MERGED=NO
DO_NOT_DEPLOY=YES
```
