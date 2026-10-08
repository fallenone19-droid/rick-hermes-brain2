# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
ONE_CANONICAL_MARKDOWN_HANDOFF_FILE=YES
ARTIFACT_COPY_IS_CANONICAL=NO
ONE_CANONICAL_SOURCE_OF_TRUTH=YES
BUILD_MODE=FAC_WAKE_ENV_CONTRACT_PRODUCT_REPAIR
STAGE_ID=full-autonomous-command-center-rick
RUN_ID=fac-wake-env-contract-repair
UPDATED_AT=2026-10-07T23:55:00Z
CURRENT_STAGE=WAITING_SUPERVISOR
SCOPE_LABEL=FAC_WAKE_ENV_CONTRACT_PRODUCT_REPAIR
LIVE_A_G_RUN_AUTHORIZED=NO
CONTINUOUS_AUTONOMY_CLAIMED=NO
```

# Exact bind (single block — filled at freeze into MACHINE_RECEIPT; tip not mutated post-Supervisor)

```
PR=PENDING_PR_CREATE
BRANCH=cursor/fac-wake-env-contract-repair-4b54
BASE=6c0d0a2599e7a34c2012f2df5e10e521064abf27
HEAD=PENDING_FREEZE
COMPLETE=PENDING_FREEZE
CANONICAL_COMPLETE_ALGORITHM_VERSION=GIT_DIFF_BINARY_FULL_INDEX_SHA256_V1
SUPERVISOR_REVIEW_ID=PENDING_FREEZE
SUPERVISOR_DECISION=PENDING_FREEZE
GATE_ID=PENDING_FREEZE
GATE_SHA256=PENDING_FREEZE
POST_SUPERVISOR_TIP_MUTATION=NO
MACHINE_RECEIPT=PENDING_AT_FREEZE
OWNER_BOOTSTRAP_REQUIRED=YES
EXISTING_PRE_FAC_EXECUTION_PATH_PROVEN_VALID=NO
```

# Current status

```
PRODUCT_REPAIR=CODE_COMPLETE_AWAITING_FREEZE_SUPERVISOR_GATE
HARNESS_ACC_001_020=ACKNOWLEDGED_RESOLVED_NOT_RUN_LIVE
LIVE_A_G_RUN_AUTHORIZED=NO
CONTINUOUS_AUTONOMY_CLAIMED=NO
HOURLY_UNATTENDED_POLLING=OFF
SECURITY_WALLS=PASS
FAC_RELEVANT_TESTS=PASS (wake-env 16 + park-continue 16 + event-wake 21 + fac-smoke 13)
```

# Superseded / REUSE_FORBIDDEN

```
STALE_PR424_GATE=dhg_f5720687cfcf0290 REUSE_FORBIDDEN
STALE_PR424_SUPERVISOR=sup_d5ae5ed07e1476f7 REUSE_FORBIDDEN
STALE_PR424_AUTHORITY=REUSE_FORBIDDEN
STALE_PR423_AUTHORITY=REUSE_FORBIDDEN
STALE_EXPECTED_COMMIT_HARDCODE=6c0d0a2599e7a34c2012f2df5e10e521064abf27 SUPERSEDED_AFTER_THIS_REPAIR_LANDS
DO_NOT_RUN_FAC_A_G_UNTIL_THIS_REPAIR_LANDS=YES
```

# Architecture walls

```
RICK_COMMAND_CENTER_IS_RICK=YES
CURSOR_IS_REPLACEABLE_WORKER=YES
REMOVING_CURSOR_MUST_NOT_REMOVE_RICK_BRAIN=YES
ORCHESTRATOR_AI_IS_NOT_THE_DURABLE_SCHEDULER=YES
LIVENESS_INVARIANT_ENFORCED=YES
HOURLY_UNATTENDED_POLLING=OFF
BUSINESS_OPERATIONS_GATE=CLOSED
LIVE_AUTHORITY_DECISION_D=NOT_AUTHORIZED
NO_SPEND=YES
CONTINUOUS_AUTONOMY_CLAIMED=NO
AUTHORITY_EXPANSION=NO
MERGE_AUTHORIZED=NO
```

# Whole-system FAC wake path gap matrix

Inspected: Windows Discord handler → controller wake launch receipt → rick-controller-wake-once.ps1 → WSL → controller-event-wake-consumer CLI → startup reconcile / deadline / human-approval / worker-finished / restart → roadmap task store → scheduler liveness → READY discovery → PARKED_AWAITING_HUMAN continue → APPROVED_PENDING_RESUME priority resume.

| VARIABLE_OR_INPUT | REQUIRED_BY | SOURCE | STARTUP_RECONCILE | DISCORD_APPROVAL_WAKE | DEADLINE_WAKE | WORKER_FINISHED_WAKE | RESTART_WAKE | CURRENT_STATUS | FIX_REQUIRED |
|---|---|---|---|---|---|---|---|---|---|
| RICK_ROADMAP_TASKS_PATH | READY discovery, deps, scheduler, park-continue union | wake-once → WSL export → hermes-fac-paths | YES | YES | YES | YES | YES | WAS_MISSING_ON_WAKE_ONCE → PINNED | RESOLVED |
| RICK_WORKER_JOBS_DIR | worker launch / job store identity | wake-once → WSL export | YES | YES | YES | YES | YES | WAS_MISSING → PINNED | RESOLVED |
| RICK_SCHEDULER_EVENTS_DIR | scheduler event ledger | wake-once → WSL export | YES | YES | YES | YES | YES | WAS_MISSING → PINNED | RESOLVED |
| RICK_MERGE_RECEIPT_DIR | authorized merge receipts | wake-once → WSL export | YES | YES | YES | n/a | YES | WAS_MISSING → PINNED | RESOLVED |
| RICK_WAITING_TASKS_PATH | park-continue waiting ledger | wake-once (pre-existing) | YES | YES | YES | YES | YES | OK | NO |
| RICK_CONTROLLER_WAKE_INBOX | event inbox | wake-once (pre-existing) | YES | YES | YES | YES | YES | OK | NO |
| RICK_CONTROLLER_WAKE_PROCESSED | wake ack store | wake-once (pre-existing) | YES | YES | YES | YES | YES | OK | NO |
| RICK_CONTROLLER_DEADLINE_ARMS | durable 10m deadline arms | wake-once (pre-existing) | YES | YES | YES | n/a | YES | OK | NO |
| RICK_DISCORD_HUMAN_GATE_DIR | gate store | wake-once (pre-existing) | YES | YES | YES | n/a | YES | OK | NO |
| RICK_AUTONOMOUS_CONTROLLER_PATH | controller phase file | wake-once (pre-existing) | YES | YES | YES | YES | YES | OK | NO |
| HERMES_HOME / LOCALAPPDATA | canonical runtime root | wake-once (pre-existing) | YES | YES | YES | YES | YES | OK | NO |
| RICK_CONTROLLER_USE_HERMES_STATE=1 | arm Hermes durable resolvers | wake-once (pre-existing) | YES | YES | YES | YES | YES | OK | NO |
| RICK_CANONICAL_COMMIT | origin/main pin | wake-once runner (pre-existing) | YES | YES | YES | YES | YES | OK | NO |
| RICK_EXECUTE_APPROVED_MERGES | approved resume merge path | wake-once (pre-existing) | YES | YES | n/a | n/a | YES | OK | NO |
| HOURLY_UNATTENDED_POLLING=OFF | anti-polling wall | wake-once export + walls | YES | YES | YES | YES | YES | OK | NO |
| park-continue candidates = waiting ∪ ROADMAP READY | Phase G independent READY | park-continue-candidates.ts | YES | YES | YES | YES | YES | WAS_WAITING_ONLY → UNION | RESOLVED |
| MISSING_ROADMAP_CONFIG fail-closed (exit 4) | prevent false ROADMAP_EXHAUSTED | wake-once + CLI assert | YES | YES | YES | YES | YES | WAS_SILENT_EMPTY → FAIL_CLOSED | RESOLVED |
| WORKER_FINISHED wake reason | worker-finished → scheduler | wake-inbox + result-ingest | n/a | n/a | n/a | YES | n/a | WAS_MISSING_REASON → ADDED | RESOLVED |
| FAC_A_G ExpectedCommit hardcode | post-land harness bind | FAC_A_G_LIVE_ACCEPTANCE.ps1 | n/a | n/a | n/a | n/a | n/a | WAS_6c0d0a25 → DYNAMIC | RESOLVED |
| provider / Cursor launch spend inputs | worker launch | env (unchanged) | n/a | n/a | n/a | n/a | n/a | NO_SPEND / NOT_EXPANDED | NO |
| wake launch store paths | Discord handler receipts | hermes rick-controller-wake-launches | n/a | YES | n/a | n/a | n/a | PRE_EXISTING_OK | NO |

```
PRODUCT_GAPS_FOUND=5
PRODUCT_GAPS_RESOLVED=5
UNRESOLVED_PRODUCT_CODE_FIXABLE=0
RICK_ROADMAP_TASKS_PATH_CONTRACT=PASS
ALL_WAKE_PATHS_CONFIG_CONTRACT=PASS
MISSING_ROADMAP_CONFIG_CANNOT_FALSE_PASS=PASS
```

# Product gaps found (complete set)

1. **wake-once missing FAC store exports** — `RICK_ROADMAP_TASKS_PATH`, `RICK_WORKER_JOBS_DIR`, `RICK_SCHEDULER_EVENTS_DIR`, `RICK_MERGE_RECEIPT_DIR` not crossed into WSL runner → empty/default roadmap → false ROADMAP_EXHAUSTED / exit 0.
2. **park-continue candidates waiting-ledger-only** — independent ROADMAP READY tasks invisible → Phase G autonomy false-negative.
3. **Hermes-armed wake missing roadmap pin not fail-closed** — silent empty store acted like exhausted.
4. **WORKER_FINISHED wake reason absent** — worker completion could not durably notify scheduler wake path.
5. **A–G harness ExpectedCommit hardcoded to PR424 merge SHA** — would false-fail / mis-bind after this repair lands.

# Repairs made

- `scripts/rick-controller-wake-once.ps1` + twin `control-center/lib/rick-controller-wake-once.ps1`: create Hermes `rick-roadmap-tasks` / `rick-worker-jobs` / `rick-scheduler-events` / `rick-merge-receipts`; export into WSL; fail-closed exit 4 on missing roadmap pin.
- `src/lib/rick-worker-orchestrator/hermes-fac-paths.ts`: canonical path contract + `assertWakeRoadmapConfigOrThrow`.
- `src/lib/rick-discord-human-gate/park-continue-candidates.ts`: waiting ∪ READY union for scheduler selection.
- `scripts/rick-autonomous-controller-cli.ts`: assert roadmap config; use park-continue candidates.
- task-state / worker-job-store / events / authorized-merge: Hermes resolvers.
- wake-inbox + result-ingest: `WORKER_FINISHED` reason + enqueue.
- `scripts/rick-fac-wake-env-contract-smoke.ts`: tests A–L + false-success prevention.
- `scripts/FAC_A_G_LIVE_ACCEPTANCE.ps1`: dynamic ExpectedCommit (env / stamps / WSL origin/main) — **still DO NOT RUN live**.

# Broad test results

Artifact: `/opt/cursor/artifacts/FAC_WAKE_ENV_CONTRACT_REPAIR/broad-fac-suite-rerun.log`

```
rick-fac-wake-env-contract-smoke: PASS count=16 (A–L + false-success)
rick-human-gate-park-continue-smoke: ALL_PASS count=16
rick-controller-event-wake-consumer-smoke: ALL_PASS count=21
rick-worker-orchestrator-fac-smoke: FAC_SMOKE_PASSED=13
FAC_RELEVANT_TESTS=PASS
SECURITY_WALLS=PASS
HOURLY_UNATTENDED_POLLING=OFF
MISSING_ROADMAP_CONFIG_CANNOT_FALSE_PASS=PASS
```

# Post-land A–G harness status

```
HARNESS_PATH=scripts/FAC_A_G_LIVE_ACCEPTANCE.ps1
LIVE_A_G_RUN_AUTHORIZED=NO
HARNESS_EXPECTED_COMMIT=DYNAMIC (FAC_ACC_EXPECTED_COMMIT / sync stamps / WSL origin/main)
STALE_HARDCODE_6c0d0a25=REMOVED
AFTER_THIS_REPAIR_LANDS=rebase/revalidate harness against NEW origin/main merge commit before any live run
DO_NOT_ASK_MICHAEL_TO_RUN_LIVE_HARNESS_YET=YES
```

# Bootstrap

```
OWNER_BOOTSTRAP_REQUIRED=YES
LAND_PATH=OWNER_BOOTSTRAP_CLOUD_EXECUTE_AUTHORIZED_MERGE (same class as PR423/PR424)
WINDOWS_WAKE_LAND_NOT_AUTHORITATIVE_UNTIL_MAIN_HAS_THIS_REPAIR=YES
DISCORD_DISPATCH=NOT_UNTIL_BIND_CONSISTENT_AND_OWNER_ACCEPTS
```

# Next exact action

Freeze HEAD/COMPLETE → OpenAI Supervisor on exact bind → if APPROVE mint ONE fresh human gate (do not reuse dhg_f5720687cfcf0290 / sup_d5ae5ed07e1476f7) → STOP for Michael protected land. Do **not** run live A–G. Do **not** claim continuous autonomy.

# Commands Michael Must Run

```
NONE_YET — wait for Supervisor APPROVE + fresh gate + owner land authorization.
LIVE_A_G_FORBIDDEN_UNTIL_REPAIR_ON_ORIGIN_MAIN=YES
```

# Final closeout

```
LIVE_A_G_RUN_AUTHORIZED=NO
CONTINUOUS_AUTONOMY_CLAIMED=NO
STOP_FOR_PROTECTED_LAND_WORKFLOW=PENDING_SUPERVISOR_AND_GATE
```
