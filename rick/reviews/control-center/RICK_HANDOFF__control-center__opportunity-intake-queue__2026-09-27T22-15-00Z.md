# RICK HANDOFF — Control Center Opportunity Intake Queue + Form (Roadmap Item #7) — REQUEST_CHANGES repair 2

```
STAGE_ID=control-center
RUN_ID=opportunity-intake-queue
TIMESTAMP=2026-09-27T23-17-00Z
RESULT=PASS
HUMAN_ATTENTION_REQUIRED=NO
ROADMAP_ITEM=7
BASE_COMMIT=5c6e2fea901c26145e0b1dd1981d487b33c432d4
PREVIOUS_REVIEWED_HEAD=84916e0711bbffc87611b754309d7c813fe73bb9
PREVIOUS_REVIEWED_DIFF_HASH=e1bc5deeb27dd909e03fc1c94d05f27fe398c362b7270d526090c08709218361
BRANCH=cursor/opportunity-intake-12f1
PR_NUMBER=368
FOCUSED_TESTS=19/PASS
REGRESSION_TESTS=63/PASS
FULL_CONTROL_CENTER_TESTS=519/PASS
HERMES_STORE_TESTS=8/PASS
HERMES_PHASE9_SMOKE=PASS
ZERO_TEST_RUNS=0
HERMES_SAME_PROCESS_CONCURRENCY=PASS
CONCURRENT_DUPLICATE_SAFE=PASS
INTAKE_METADATA_ROUNDTRIP=PASS
DISPOSITION_PERSISTS_IF_ACTIVITY_FAILS=PASS
CANONICAL_PARKED_CLASSIFICATION=PASS
PARKED_TOP_IDS_PRESERVED=PASS
STALE_LOCK_RECOVERY=PASS
LIVE_LOCK_STOLEN=NO
LOCK_STALE_RECOVERY_REPLACEMENT_SAFE=PASS
LOCK_RELEASE_OWNERSHIP_SAFE=PASS
LOCK_SINGLE_WRITER_INVARIANT=PASS
LOCK_PAYLOAD_WRITE_FAILURE_CLEANUP=PASS
LOCK_PID_NAMESPACE_STATUS=SAME_HOST_REQUIRED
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

## Repair 2 summary

1. **Ownership-safe lock (CC + Hermes identical)** — payload `{lockId,pid,hostId,platform,acquiredAt,owner}`; release only if pathname still holds that `lockId`; stale recovery serializes via `.lock.recovering` and re-validates primary lock before unlink (never deletes a live replacement).
2. **PARKED topIds preserved** — `setOpportunityDisposition(..., PARKED)` keeps `dashboard.topIds`; `disposition()` classifies PARKED when `killedIds.includes(projectId)`.
3. **Payload-write failure cleanup** — on init failure after `wx` create: close fd, remove only this acquisition's partial lock, rethrow; never remove another holder's lock.
4. **PID namespace** — foreign `hostId` fail-closed; `LOCK_PID_NAMESPACE_STATUS=SAME_HOST_REQUIRED`.
5. **Prior repair 1 retained** — async Hermes yield, disposition-before-activity, concurrent duplicate safety, walls CLOSED.

Hermes store smoke: `npx tsx scripts/rick-opportunity-store-lock-smoke.ts`

```
HANDOFF FILE: rick/reviews/control-center/RICK_HANDOFF__control-center__opportunity-intake-queue__2026-09-27T22-15-00Z.md
HUMAN ATTENTION REQUIRED: NO
CURRENT STAGE: control-center / opportunity-intake-queue / awaiting OpenAI re-review
NEXT ACTION: OpenAI Supervisor re-review PR #368 (DO NOT MERGE)
```
