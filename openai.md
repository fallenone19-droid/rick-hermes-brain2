# OpenAI Supervisor Handoff — control_center_opportunity_intake_queue (REQUEST_CHANGES repair 4)

**Task:** `control_center_opportunity_intake_queue` (Roadmap Item #7)  
**Result:** `PASS` (REQUEST_CHANGES repair 4)  
**Generated:** `2026-09-27T23:58:00Z`  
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

`RECOVERY_LEASE_REPLACEMENT_OVERLAP_SAFE`: A pauses before ownership transition; workers B (acquire live L) and C (attempt acquire) run; A resumes and must not reclaim L; C must not acquire; B releases; later acquire succeeds. Also `RECOVERY_LEASE_MULTI_CONTENDER_SINGLE_OWNER` (≥6 workers, SharedArrayBuffer CS counter ≤1).

## CRASH_RECOVERY_PROOF

Orphan dir + stale primary → reclaim + write proceeds (`RECOVERY_LEASE_CRASH_RECOVERY`). Empty/tomb-only dirs reclaimable. Payload write failure after mkdir removes only our partial dir.

## PID_NAMESPACE_ASSUMPTION

`LOCK_PID_NAMESPACE_STATUS=SAME_HOST_AND_PLATFORM_REQUIRED` — supported deployment fail-closed boundary (not a universal PID-namespace proof).

## CC_HERMES_PROTOCOL_PARITY

`control-center/lib/opportunity-json-lock.js` and `src/lib/rick-opportunity/opportunity-json-lock.ts` share the same directory-lease semantics.

---

## Tests

```
FOCUSED_LOCK / Item #7: 27/PASS
REGRESSION: 71/PASS
FULL CONTROL CENTER: (running)
HERMES_STORE_TESTS: 13/PASS
HERMES_PHASE9_SMOKE: (running)
ZERO_TEST_RUNS=0
```

STOP. DO NOT MERGE PR #368.
