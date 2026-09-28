# OpenAI Supervisor Handoff — control_center_opportunity_intake_queue (REQUEST_CHANGES repair 5)

**Task:** `control_center_opportunity_intake_queue` (Roadmap Item #7)  
**Result:** `PASS` (REQUEST_CHANGES repair 5)  
**Generated:** `2026-09-28T18-49-22Z`  
**Agent:** Cursor Cloud (Composer)  
**Authority:** CLOSED — no expansion  
**BASE_COMMIT:** `5c6e2fea901c26145e0b1dd1981d487b33c432d4`  
**PREVIOUS_REVIEWED_HEAD:** `f30d50da6170256bd4fc904585229fc86ab980ac`  
**PREVIOUS_REVIEWED_DIFF_HASH:** `5ba5473c83560445c4577fccc27659f9e0720f59ea963060b57ce6d809e79611`  
**BRANCH:** `cursor/opportunity-intake-12f1`  
**PR:** **368** (DO NOT MERGE)

Canonical handoff:

`rick/reviews/control-center/RICK_HANDOFF__control-center__opportunity-intake-queue__2026-09-27T22-15-00Z.md`

---

## RECOVERY_TOMB_PROTOCOL

Recovery lease directory: `<store>.lock.recovering/`

| Entry | Role |
|---|---|
| `owner.json` | live recovery lease payload |
| `owner.dead.<id>` | transitional **tomb** — NOT automatic garbage |

**R1–R9:** Every tomb is identity-classified before delete / restore / rmdir.

Classification (`TOMB_CLASS`):

| Class | Behavior |
|---|---|
| `LIVE_SAME_NAMESPACE_OWNER` | never delete; restore to `owner.json` when absent; duplicate of current live may drop; different live id → fail-closed preserve both |
| `DEAD_SAME_NAMESPACE_OWNER` | reclaimable under recovery rules |
| `FOREIGN_NAMESPACE_OWNER` | never PID-probe; never delete; fail-closed |
| `MALFORMED_RECENT` | fail-closed; keep |
| `MALFORMED_STALE` | reclaimable only after age threshold |

`cleanupRecoveryTombs` (blind `unlink` of all `owner.dead.*`) is **removed**. Replaced by `reconcileRecoveryTombs`.

## POST_REVALIDATION_RACE_PROOF

Hook: `afterSecondRevalidationBeforeRename` (distinct from pre-revalidation hook).

Race forced by `RECOVERY_LEASE_POST_REVALIDATION_REPLACEMENT_SAFE`:

1. A observes stale S; second revalidation confirms S stale; **pauses before rename**
2. B reclaims S, acquires live L
3. A resumes rename attempt

Assertions: A must not destroy L; L remains recoverable (owner.json or classified live tomb); B remains recognized owner; no second critical section.

## LIVE_TOMBED_OWNER_RELEASE_PROOF

`releaseOwnedRecoveryLease(id)` reconciles:

1. `owner.json == id` → unlink owner, remove only own duplicate tombs, `tryRmdirIfSafe`
2. `owner.json` absent → find own id in tomb → unlink that tomb only → `tryRmdirIfSafe`
3. `owner.json` other id → do not delete it; may remove only own tomb if present
4. no evidence of id → return false (fail-closed)

Proof: `RECOVERY_TOMBED_LIVE_HOLDER_RELEASE_SAFE` — B releases while tombed; directory cleans; later D acquires.

## TOMB_CLEANUP_CLASSIFICATION

`RECOVERY_TOMB_FOREIGN_ID_FAILS_CLOSED` — foreign tomb kept; no PID probe  
`RECOVERY_TOMB_LIVE_ID_RESTORED_OR_PRESERVED` — live restored to owner.json  
`RECOVERY_TOMB_DEAD_ID_RECOVERABLE` — dead tomb cleared; dir removed  
`RECOVERY_TOMB_MALFORMED_RECENT_NOT_DELETED` — recent malformed kept  
`RECOVERY_TOMB_MALFORMED_STALE_RECOVERABLE` — stale malformed reclaimable  
`RECOVERY_TOMB_LIVE_OWNER_NOT_DELETED` — C owner-missing path restores L; does not acquire

Filesystem state asserted (not label-only helpers).

## DIRECTORY_RMDIR_PRECONDITIONS

`tryRmdirIfSafe` / `reclaimEmptyOrTombOnlyDir` may `rmdir` only when:

- no `owner.json`
- identity-aware reconcile with `reclaimDead=true` did not restore a live owner
- no blocking tombs remain (FOREIGN / MALFORMED_RECENT / unreclaimed DEAD)
- directory is empty

## RECOVERY LEASE STATE MACHINE (Repair 5)

| State | FS | Who may mutate | Contender sees | Acquire? | Release | Crash recovery |
|---|---|---|---|---|---|---|
| ABSENT | nothing | any via mkdir | empty | yes | n/a | n/a |
| DIR_CREATED_NO_OWNER | dir only | creator writes owner.json | mkdir fails | no | n/a | empty stale dir reclaim |
| LIVE_OWNER(id) | dir+owner.json live | holder | live refuse | no | holder unlinks own | live not stolen |
| STALE_OWNER(id) | dir+owner.json dead same-ns | stale reclaimers | stale | reclaim path | n/a | reclaim |
| RECLAIM_VALIDATED(id) | same; 2nd validate done | about to rename | still owner.json | no | n/a | still stale |
| OWNER_TOMBED(id) | `owner.dead.<id>` only | reclaim of that id | tomb present | no mkdir | if id matches → release via tomb | classify |
| LIVE_REPLACEMENT_TOMBED(id) | live L in wrong tomb name | restore/release of L | live tomb | no | L holder release-while-tombed | restore L |
| OWNER_RESTORED(id) | owner.json back | holder | live | no | normal | live |
| OWNER_RELEASED | emptied / gone | next acquirer | ABSENT or settling | after clean | done | ABSENT |
| EMPTY_STALE_DIR | empty dir or dead-only tombs | reclaimEmpty | reclaimable | after rmdir | n/a | reclaim |
| RECOVERED_ABSENT | gone | next mkdir | ABSENT | yes | n/a | done |

## CRASH_MATRIX

| Point | Live stolen? | Permanent brick? | Later writer? | Two holders? |
|---|---|---|---|---|
| C1 mkdir before owner.json | no | no — empty dir reclaim | yes | no |
| C2 owner.json partial | no — malformed age path | no after stale | yes | no |
| C3 stale first observed | no | no | yes | no |
| C4 stale second validated | no | no | yes | no |
| C5 owner renamed to tomb | no — dir still present | no | reclaim/restore | no |
| C6 tomb identity read | no | no | yes | no |
| C7 live replacement in tomb | no — restore/preserve | no | after release | no |
| C8 live holder releases while tombed | no | no — release completes | yes (D) | no |
| C9 stale tomb removed | n/a | no | yes | no |
| C10 before rmdir | no | no — empty/tomb reclaim | yes | no |
| C11 after rmdir | n/a | no | yes | no |
| C12 normal live release | no | no | yes | no |

## THREE-/FOUR-CONTENDER

`RECOVERY_TOMB_MULTI_CONTENDER_SAFE`: A (post-reval pause) / B (live L) / C (cleanup) / D (later acquire). Max concurrent holders = 1. No live identity disappears. D acquires only after B finishes.

## CC_HERMES_PROTOCOL_PARITY

`control-center/lib/opportunity-json-lock.js` ↔ `src/lib/rick-opportunity/opportunity-json-lock.ts` share:

- directory lease + owner.json
- identity-aware tomb classify/reconcile
- release-while-tombed
- `afterSecondRevalidationBeforeRename` hook
- host+platform PID fail-closed
- `RECOVERY_LEASE_MAX_CONCURRENT_HOLDERS=1`

Item #7 product surface unchanged (intake form, canon store, walls, PARKED topIds, etc.).

---

## Tests

```
FOCUSED_TOMB_TESTS: 9/PASS
FOCUSED_LOCK_TESTS (tomb+lease+lock pattern): 21/PASS
FOCUSED_ITEM7_TESTS: 36/PASS
REGRESSION (intake+phase9+approvals+auth+batch): 80/PASS
FULL CONTROL CENTER: 536/PASS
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
RECOVERY_LEASE_POST_REVALIDATION_REPLACEMENT_SAFE=PASS
RECOVERY_TOMB_LIVE_OWNER_NOT_DELETED=PASS
RECOVERY_TOMBED_LIVE_HOLDER_RELEASE_SAFE=PASS
RECOVERY_TOMB_FOREIGN_ID_FAILS_CLOSED=PASS
RECOVERY_TOMB_LIVE_ID_RESTORED_OR_PRESERVED=PASS
RECOVERY_TOMB_DEAD_ID_RECOVERABLE=PASS
RECOVERY_TOMB_MALFORMED_RECENT_NOT_DELETED=PASS
RECOVERY_TOMB_MALFORMED_STALE_RECOVERABLE=PASS
RECOVERY_TOMB_MULTI_CONTENDER_SAFE=PASS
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
REPAIR=REQUEST_CHANGES_5
BASE_COMMIT=5c6e2fea901c26145e0b1dd1981d487b33c432d4
PREVIOUS_REVIEWED_HEAD=f30d50da6170256bd4fc904585229fc86ab980ac
PREVIOUS_REVIEWED_DIFF_HASH=5ba5473c83560445c4577fccc27659f9e0720f59ea963060b57ce6d809e79611
BRANCH=cursor/opportunity-intake-12f1
PR_NUMBER=368
FOCUSED_TOMB_TESTS=9/PASS
FOCUSED_LOCK_TESTS=21/PASS
FOCUSED_ITEM7_TESTS=36/PASS
REGRESSION_TESTS=80/PASS
FULL_CONTROL_CENTER_TESTS=536/PASS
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
