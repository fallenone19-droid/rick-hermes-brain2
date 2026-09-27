# RICK HANDOFF — Control Center Opportunity Intake Queue + Form (Roadmap Item #7) — REQUEST_CHANGES repair

```
STAGE_ID=control-center
RUN_ID=opportunity-intake-queue
TIMESTAMP=2026-09-27T22-50-00Z
RESULT=PASS
HUMAN_ATTENTION_REQUIRED=NO
ROADMAP_ITEM=7
BASE_COMMIT=5c6e2fea901c26145e0b1dd1981d487b33c432d4
PREVIOUS_REVIEWED_HEAD=f75691b29a91d03d30d8d2bef9355693f984269b
PREVIOUS_REVIEWED_DIFF_HASH=5e1cf57ad0207df933dba92b882a25446d3050cb015be41cb833d23ed551d92e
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
CANONICAL_STORE_COUNT=1
SECOND_STORE_ADDED=NO
INTAKE_PERSISTS=PASS
INTAKE_STATE_NEW=PASS
INTAKE_AUTO_RESEARCH=NO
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

## Repair summary

1. **Hermes async lock** — `opportunity-json-lock.ts` awaits timer on contention (no `Atomics.wait`); concurrent `Promise.all` saves proven.
2. **Disposition durability** — mutate+save under lock; `recordActivity` after; activity failure cannot undo PARKED/REJECTED.
3. **Canonical PARKED** — duplicate flags from `disposition(existing)`; park clears `topIds`.
4. **Stale lock recovery** — reclaim dead-PID or empty/malformed+stale; never steal live PID.
5. **DB busy_timeout** — removed (test scaffolding only; activity soft-fail retained).

Hermes store smoke: `npx tsx scripts/rick-opportunity-store-lock-smoke.ts`

```
HANDOFF FILE: rick/reviews/control-center/RICK_HANDOFF__control-center__opportunity-intake-queue__2026-09-27T22-15-00Z.md
HUMAN ATTENTION REQUIRED: NO
CURRENT STAGE: control-center / opportunity-intake-queue / awaiting OpenAI re-review
NEXT ACTION: OpenAI Supervisor re-review PR #368 (DO NOT MERGE)
```
