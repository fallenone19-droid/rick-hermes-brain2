# OpenAI Supervisor Handoff — control_center_opportunity_intake_queue (REQUEST_CHANGES repair 4)

**Task:** `control_center_opportunity_intake_queue` (Roadmap Item #7)  
**Result:** `PASS` (REQUEST_CHANGES repair 4)  
**Generated:** `2026-09-28T00:00:00Z`  
**Agent:** Cursor Cloud (Composer)  
**Authority:** CLOSED — no expansion  
**BASE_COMMIT:** `5c6e2fea901c26145e0b1dd1981d487b33c432d4`  
**PREVIOUS_REVIEWED_HEAD:** `ed034adcfcadd105be4285254a2e6db752af043e`  
**PREVIOUS_REVIEWED_DIFF_HASH:** `484457276fa0a80e74798bef934c17839cc9cd22d93e3e08598a783ba09643e7`  
**BRANCH:** `cursor/opportunity-intake-12f1`  
**PR:** **368** (DO NOT MERGE)

Canonical handoff:

`rick/reviews/control-center/RICK_HANDOFF__control-center__opportunity-intake-queue__2026-09-27T22-15-00Z.md`

---

## RECOVERY_LEASE_PROTOCOL

Recovery coordination uses a **directory** lease at `<store>.lock.recovering/`:

| State | Meaning |
|---|---|
| ABSENT | no directory |
| LIVE_OWNED(id) | dir + `owner.json` with live same-namespace pid |
| STALE_OWNED(id) | dir + `owner.json` with dead same-namespace pid |
| RECOVERY_IN_PROGRESS(stale-id) | `owner.json` renamed to `owner.dead.<id>` inside dir; **dir still exists** |
| REPLACED_BY_LIVE(id) | reclaim aborted; `owner.json` restored |
| RECOVERED | empty `rmdir` succeeded → ABSENT |

## ATOMIC_OWNERSHIP_BOUNDARY

1. **`mkdir(leaseDir)`** — exclusive acquire (ABSENT → LIVE_OWNED).  
2. **`rename(owner.json → owner.dead.<observed-id>)`** — content claim; directory remains so others cannot `mkdir`.  
3. Tomb identity verify; on mismatch → **restore `owner.json`, no `rmdir`**.  
4. **`rmdir`** only when empty after successful claim of the observed stale id.

## WHY_TWO_LIVE_RECOVERY_HOLDERS_ARE_IMPOSSIBLE

Rename-aside of the **entire** `.lock.recovering` file vacated the canonical path (Repair 3 bug). Directory lease never vacates while a live `owner.json` might only be temporarily moved aside: a third contender’s `mkdir` fails while the directory exists; mismatch restore puts the live owner back.

## THREE_CONTENDER_RACE_PROOF

`RECOVERY_LEASE_REPLACEMENT_OVERLAP_SAFE`: A (main) pauses before ownership transition; workers B (acquire live L) and C (attempt acquire) run; A resumes and must not reclaim L; C must not acquire; B releases; later acquire succeeds. Also `RECOVERY_LEASE_MULTI_CONTENDER_SINGLE_OWNER` (8 workers, SharedArrayBuffer CS counter ≤1).

## CRASH_RECOVERY_PROOF

Orphan dir + stale primary → reclaim + write proceeds (`RECOVERY_LEASE_CRASH_RECOVERY`). Empty/tomb-only dirs reclaimable. Payload write failure after mkdir removes only our partial dir. Legacy file-shaped orphans still reclaimable (migration only).

## PID_NAMESPACE_ASSUMPTION

`LOCK_PID_NAMESPACE_STATUS=SAME_HOST_AND_PLATFORM_REQUIRED` — supported deployment fail-closed boundary (not a universal PID-namespace proof).

## CC_HERMES_PROTOCOL_PARITY

`control-center/lib/opportunity-json-lock.js` and `src/lib/rick-opportunity/opportunity-json-lock.ts` share the same directory-lease semantics.

Item #7 product surface unchanged (intake form, canon store, walls, PARKED topIds, etc.).

---

## Tests

```
FOCUSED_LOCK / Item #7: 27/PASS
REGRESSION (intake+phase9+approvals+auth+batch): 71/PASS
FULL CONTROL CENTER: 527/PASS
HERMES_STORE_TESTS: 13/PASS
HERMES_PHASE9_SMOKE: PASS
ZERO_TEST_RUNS=0
```

---

## Walls / proofs

```
HERMES_SAME_PROCESS_CONCURRENCY=PASS
CONCURRENT_DUPLICATE_SAFE=PASS
INTAKE_METADATA_ROUNDTRIP=PASS
DISPOSITION_PERSISTS_IF_ACTIVITY_FAILS=PASS
CANONICAL_PARKED_CLASSIFICATION=PASS
PARKED_TOP_IDS_PRESERVED=PASS
STALE_LOCK_RECOVERY=PASS
LIVE_LOCK_STOLEN=NO
LOCK_STALE_RECOVERY_REPLACEMENT_SAFE=PASS
LOCK_STALE_RECOVERY_OVERLAP_SAFE=PASS
LOCK_RELEASE_OWNERSHIP_SAFE=PASS
LOCK_SINGLE_WRITER_INVARIANT=PASS
LOCK_PAYLOAD_WRITE_FAILURE_CLEANUP=PASS
RECOVERY_LEASE_CRASH_RECOVERY=PASS
RECOVERY_LEASE_LIVE_NOT_STOLEN=PASS
RECOVERY_LEASE_RELEASE_OWNERSHIP_SAFE=PASS
RECOVERY_LEASE_DOES_NOT_PERMANENTLY_BRICK_WRITES=PASS
RECOVERY_LEASE_REPLACEMENT_OVERLAP_SAFE=PASS
RECOVERY_LEASE_MULTI_CONTENDER_SINGLE_OWNER=PASS
RECOVERY_LEASE_MAX_CONCURRENT_HOLDERS=1
FOREIGN_PLATFORM_PID_NOT_PROBED=PASS
FOREIGN_PLATFORM_LOCK_NOT_RECLAIMED=PASS
SAME_NAMESPACE_DEAD_PID_RECOVERED=PASS
SAME_NAMESPACE_LIVE_PID_NOT_STOLEN=PASS
LOCK_PID_NAMESPACE_STATUS=SAME_HOST_AND_PLATFORM_REQUIRED
CANONICAL_STORE_COUNT=1
SECOND_STORE_ADDED=NO
INTAKE_AUTO_RESEARCH=NO
TASK_CREATED_ON_INTAKE=NO
AGENT_WAKE_ON_INTAKE=NO
EXTERNAL_ACTION_ON_INTAKE=NO
OPPORTUNITY_INTAKE_AUTHORITY=NONE
BOG=CLOSED
DECISION_D=NOT_AUTHORIZED
DB_BUSY_TIMEOUT_STATUS=REMOVED
ROADMAP_ITEM_4_STARTED=NO
ROADMAP_ITEM_10_STARTED=NO
ROADMAP_ITEM_11_STARTED=NO
ARBITRARY_SHELL_ADDED=NO
ARBITRARY_POWERSHELL_ADDED=NO
AUTHORITY_EXPANSION=NO
MERGED=NO
```

---

## Machine-readable summary

```
TASK=control_center_opportunity_intake_queue
ROADMAP_ITEM=7
RESULT=PASS
REPAIR=REQUEST_CHANGES_4
BASE_COMMIT=5c6e2fea901c26145e0b1dd1981d487b33c432d4
PREVIOUS_REVIEWED_HEAD=ed034adcfcadd105be4285254a2e6db752af043e
PREVIOUS_REVIEWED_DIFF_HASH=484457276fa0a80e74798bef934c17839cc9cd22d93e3e08598a783ba09643e7
BRANCH=cursor/opportunity-intake-12f1
PR_NUMBER=368
FOCUSED_LOCK_TESTS=27/PASS
FOCUSED_ITEM7_TESTS=27/PASS
REGRESSION_TESTS=71/PASS
FULL_CONTROL_CENTER_TESTS=527/PASS
HERMES_STORE_TESTS=13/PASS
HERMES_PHASE9_SMOKE=PASS
ZERO_TEST_RUNS=0
RECOVERY_LEASE_MAX_CONCURRENT_HOLDERS=1
LOCK_PID_NAMESPACE_STATUS=SAME_HOST_AND_PLATFORM_REQUIRED
AUTHORITY_EXPANSION=NO
MERGED=NO
OPENAI_MD_COMPLETE=YES
READY_FOR_OPENAI_SUPERVISOR=YES
```

COMPLETE `FINAL_REMOTE_HEAD` / `FINAL_DIFF_HASH` are reported in the agent STOP packet only.

STOP. DO NOT MERGE PR #368.
