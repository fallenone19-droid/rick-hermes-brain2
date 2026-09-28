# OpenAI Supervisor Handoff — control_center_opportunity_intake_queue (Item #7 architecture reset)

**Task:** `control_center_opportunity_intake_queue` (Roadmap Item #7)  
**Result:** `PASS` (architecture reset / scope reduction — NOT repair 7)  
**Generated:** `2026-09-28T19-50-00Z`  
**Agent:** Cursor Cloud (Composer)  
**Authority:** CLOSED — no expansion  
**BASE_COMMIT:** `5c6e2fea901c26145e0b1dd1981d487b33c432d4`  
**PREVIOUS_REVIEWED_HEAD:** `0b4bc0224a2b4ee91b637d0e05571bb093c42a82`  
**PREVIOUS_REVIEWED_DIFF_HASH:** `a135fcee488c9d668bbbeed0a6a95abeb60d499669d82cca74e95f21b3e45835`  
**BRANCH:** `cursor/opportunity-intake-12f1`  
**PR:** **368** (DO NOT MERGE)

Canonical handoff:

`rick/reviews/control-center/RICK_HANDOFF__control-center__opportunity-intake-queue__2026-09-27T22-15-00Z.md`

---

## WHY RESET

The custom cross-process opportunity JSON lock required six repair rounds. OpenAI reproduced a remaining failure in recovery-lease directory initialization (mkdir without owner.json → ownerless reclaim removes live contender's dir). Item #7 **stops** solving that infrastructure class.

## REMOVED

- `control-center/lib/opportunity-json-lock.js`
- `src/lib/rick-opportunity/opportunity-json-lock.ts`
- `scripts/rick-opportunity-store-lock-smoke.ts`
- All lock/recovery/tomb/PID-namespace tests and helpers

`CUSTOM_LOCK_SUBSYSTEM_PRESENT=NO`

## RESTORED WRITE ARCHITECTURE

Control Center: synchronous `loadStore → mutator → saveStore` (same-process critical section; does not await mid-mutation).

Hermes `store.ts`: no lock wrapper; **keeps** intake metadata preservation when rewriter omits `intake`.

## HONEST DUPLICATE SAFETY

```
BROWSER_DOUBLE_SUBMIT_SAFE=PASS
SAME_CONTROL_CENTER_PROCESS_DUPLICATE_SAFE=PASS
CROSS_PROCESS_OPPORTUNITY_STORE_LOCKING=PRE_EXISTING_ARCHITECTURE_NOT_EXPANDED_BY_ITEM7
```

## TECHNICAL-DEBT RECORD

```
CROSS_PROCESS_OPPORTUNITY_STORE_LOCKING:
PRE_EXISTING_DUAL_WRITER_ARCHITECTURE — NOT SOLVED BY ITEM #7
```

Control Center and Hermes historically share the canonical JSON opportunity store. Item #7 does not redesign global cross-process mutation serialization. The failed custom lock experiment was removed before merge. Re-evaluate during final Rick end-to-end audit or a dedicated infrastructure-hardening design — not hidden inside an intake feature PR. This is **not** described as a newly-created defect.

## KEPT PRODUCT SURFACE

Add Opportunity form, POST `/opportunities/intake`, validation, raw text + render escape, NEW/IDEA_ONLY, exact duplicate suppression, PARKED/REJECTED non-reopen, PARKED topIds via killedIds, disposition-before-activity durability, Hermes intake preserve, authority walls.

---

## Tests

```
FOCUSED_ITEM7: 16/PASS
HTTP_DUPLICATE: PASS (A12 concurrent form POSTs)
REGRESSION (intake+phase9+approvals+auth+batch): 60/PASS
FULL CONTROL CENTER: 516/PASS
HERMES_PRESERVATION: 2/PASS
HERMES_PHASE9_SMOKE: PASS
ZERO_TEST_RUNS=0
```

Lock-related labels (STALE_LOCK_*, RECOVERY_*, TOMB_*, FOREIGN_PLATFORM_*, etc.) are **N/A** — implementation removed; not reported PASS.

---

## Machine-readable summary

```
TASK=control_center_opportunity_intake_queue
ROADMAP_ITEM=7
RESULT=PASS
REPAIR=ARCHITECTURE_RESET_SCOPE_REDUCTION
BASE_COMMIT=5c6e2fea901c26145e0b1dd1981d487b33c432d4
PREVIOUS_REVIEWED_HEAD=0b4bc0224a2b4ee91b637d0e05571bb093c42a82
PREVIOUS_REVIEWED_DIFF_HASH=a135fcee488c9d668bbbeed0a6a95abeb60d499669d82cca74e95f21b3e45835
BRANCH=cursor/opportunity-intake-12f1
PR_NUMBER=368
CUSTOM_LOCK_SUBSYSTEM_PRESENT=NO
CONTROL_CENTER_LOCK_FILE_PRESENT=NO
HERMES_LOCK_FILE_PRESENT=NO
LOCK_SMOKE_SCRIPT_PRESENT=NO
BROWSER_DOUBLE_SUBMIT_SAFE=PASS
SAME_CONTROL_CENTER_PROCESS_DUPLICATE_SAFE=PASS
CROSS_PROCESS_OPPORTUNITY_STORE_LOCKING=PRE_EXISTING_ARCHITECTURE_NOT_EXPANDED_BY_ITEM7
HERMES_INTAKE_METADATA_PRESERVE=PASS
CANONICAL_STORE_COUNT=1
SECOND_STORE_ADDED=NO
OPPORTUNITY_INTAKE_AUTHORITY=NONE
BOG=CLOSED
DECISION_D=NOT_AUTHORIZED
AUTHORITY_EXPANSION=NO
MERGED=NO
OPENAI_MD_COMPLETE=YES
READY_FOR_OPENAI_SUPERVISOR=YES
```

STOP. DO NOT MERGE PR #368.
