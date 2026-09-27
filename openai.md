# OpenAI Supervisor Handoff — control_center_opportunity_intake_queue (REQUEST_CHANGES repair)

**Task:** `control_center_opportunity_intake_queue` (Roadmap Item #7)  
**Result:** `PASS` (REQUEST_CHANGES repair)  
**Generated:** `2026-09-27T22:50:00Z`  
**Agent:** Cursor Cloud (Composer)  
**Authority:** CLOSED — no expansion  
**BASE_COMMIT:** `5c6e2fea901c26145e0b1dd1981d487b33c432d4`  
**PREVIOUS_REVIEWED_HEAD:** `f75691b29a91d03d30d8d2bef9355693f984269b`  
**PREVIOUS_REVIEWED_DIFF_HASH:** `5e1cf57ad0207df933dba92b882a25446d3050cb015be41cb833d23ed551d92e`  
**BRANCH:** `cursor/opportunity-intake-12f1`  
**PR:** **368** (DO NOT MERGE)

Canonical handoff:

`rick/reviews/control-center/RICK_HANDOFF__control-center__opportunity-intake-queue__2026-09-27T22-15-00Z.md`

---

## Repair delta

| Blocker | Fix |
|---|---|
| Hermes `withStoreLock` used `Atomics.wait` while awaiting FS → event-loop deadlock | Async lock yields via `await setTimeout`; shared `opportunity-json-lock.ts` |
| `setOpportunityDisposition` recorded activity inside mutate (before save) | Save under lock first; `recordActivity` afterward (best-effort) |
| PARKED duplicate used second helper `isParkedProject` | Use canonical `disposition(existing)`; park clears `topIds` so disposition=PARKED |
| Empty `.lock` crash orphan bricked writers | Conservative stale recovery (dead PID or empty/malformed + stale mtime); never steal live PID |
| Global `PRAGMA busy_timeout=5000` | **Removed** — only needed for worker activity-DB contention; intake already soft-fails activity |

Committed Hermes regressions: `scripts/rick-opportunity-store-lock-smoke.ts` (5 cases).

---

## Tests

```
FOCUSED (opportunity-intake.test.js): 15/PASS
REGRESSION (intake+phase9+approvals+auth+verdict): 53/PASS
FULL CONTROL CENTER: 515/PASS
HERMES_STORE_TESTS (rick-opportunity-store-lock-smoke.ts): 5/PASS
HERMES_PHASE9_SMOKE: PASS (after installing missing node_modules in this VM)
ZERO_TEST_RUNS=0
```

---

## Walls / repair proofs

```
CANONICAL_STORE_COUNT=1
SECOND_STORE_ADDED=NO
INTAKE_PERSISTS=PASS
INTAKE_STATE_NEW=PASS
INTAKE_AUTO_RESEARCH=NO
CONCURRENT_DUPLICATE_SAFE=PASS
HERMES_SAME_PROCESS_CONCURRENCY=PASS
INTAKE_METADATA_ROUNDTRIP=PASS
DISPOSITION_PERSISTS_IF_ACTIVITY_FAILS=PASS
CANONICAL_PARKED_CLASSIFICATION=PASS
STALE_LOCK_RECOVERY=PASS
LIVE_LOCK_STOLEN=NO
DB_BUSY_TIMEOUT_STATUS=REMOVED
TASK_CREATED_ON_INTAKE=NO
AGENT_WAKE_ON_INTAKE=NO
EXTERNAL_ACTION_ON_INTAKE=NO
OPPORTUNITY_INTAKE_AUTHORITY=NONE
BOG=CLOSED
DECISION_D=NOT_AUTHORIZED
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
REPAIR=REQUEST_CHANGES_1
BASE_COMMIT=5c6e2fea901c26145e0b1dd1981d487b33c432d4
PREVIOUS_REVIEWED_HEAD=f75691b29a91d03d30d8d2bef9355693f984269b
BRANCH=cursor/opportunity-intake-12f1
PR_NUMBER=368
FOCUSED_TESTS=15/PASS
REGRESSION_TESTS=53/PASS
FULL_CONTROL_CENTER_TESTS=515/PASS
HERMES_STORE_TESTS=5/PASS
HERMES_PHASE9_SMOKE=PASS
ZERO_TEST_RUNS=0
HERMES_SAME_PROCESS_CONCURRENCY=PASS
CONCURRENT_DUPLICATE_SAFE=PASS
INTAKE_METADATA_ROUNDTRIP=PASS
DISPOSITION_PERSISTS_IF_ACTIVITY_FAILS=PASS
CANONICAL_PARKED_CLASSIFICATION=PASS
STALE_LOCK_RECOVERY=PASS
LIVE_LOCK_STOLEN=NO
DB_BUSY_TIMEOUT_STATUS=REMOVED
AUTHORITY_EXPANSION=NO
ROADMAP_ITEM_4_STARTED=NO
ROADMAP_ITEM_10_STARTED=NO
ROADMAP_ITEM_11_STARTED=NO
OPENAI_MD_COMPLETE=YES
READY_FOR_OPENAI_SUPERVISOR=YES
MERGED=NO
```

COMPLETE `FINAL_REMOTE_HEAD` / `FINAL_DIFF_HASH` are reported in the agent STOP packet only (no self-referential hash-fill loop in-repo).

STOP. DO NOT MERGE PR #368.
