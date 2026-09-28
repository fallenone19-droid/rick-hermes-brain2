# RICK HANDOFF — Control Center Agent Wake Triggers — QUALITY GATE

```
STAGE_ID=control-center
RUN_ID=agent-wake-triggers-quality-gate
TIMESTAMP=2026-09-28T22-10-44Z
ROADMAP_ITEM=8
TASK=control_center_agent_wake_triggers_slice1_quality_gate
RESULT=PASS
HUMAN_ATTENTION_REQUIRED=YES
BASE_COMMIT=7ede494ab982e5db81634a04fa678faf67936c85
BRANCH=cursor/agent-wake-triggers-implementation-12f1
PR_NUMBER=370
FINAL_CONTENT_TIP=662cbe7ca6df0e47c609c0fc51f66a49e682a784
FINAL_CONTENT_DIFF_HASH=649126cf881d1a3d9d12897fe873714aefefd5bb5e46c286e607cf929805e070
FINAL_REMOTE_HEAD=dea4cdf0fcd1e555440a1ab06dfedb187c196d72
FINAL_DIFF_HASH=d6f25c17aef4fc0c9c0aa0d88a853cef682f8f9daf192e18d64ba18a1302bc6e
FINAL_DIFF_BYTES=114793
FINAL_DIFF_LINES=3265
FINAL_DIFF_HASH_CANONICALIZATION=sha256(git diff --binary --full-index 7ede494...FINAL_REMOTE_HEAD)
NOTE=FINAL_REMOTE_HEAD/FINAL_DIFF_HASH = COMPLETE tip including prior content-tip identity annotation. Authoritative outside-repo artifact must match COMPLETE tip. Do not use FINAL_CONTENT_* for OpenAI review identity.
PRODUCTION_CODE_CHANGES=YES
CLASS_LEVEL_REPAIRS_PERFORMED=2
CLASS_LEVEL_REPAIRS=orphan_reclaim_max_active_1;wake_consumer_ready_arming_gate
QUALITY_GATE_CATEGORIES=20
QUALITY_GATE_PASS=20/20
PACKET_IDENTITY_CONSISTENT=YES
MERGED=NO
```

Supersedes identity fields in
`RICK_HANDOFF__control-center__agent-wake-triggers__implementation__2026-09-28T21-54-44Z.md`
for OpenAI review of PR #370. That file remains historical Slice-1 implementation notes;
this handoff is the quality-gate authority.

---

## Class-level repairs

### 1. `orphan_reclaim_max_active_1`

Prior `orphanReclaimPriorInstanceClaims` reassigned **every** prior CLAIMED orphan to the
new owner as CLAIMED, violating MAX_ACTIVE=1 across startup recovery.

Fix: within one BEGIN IMMEDIATE transaction, count this owner's already-active
non-expired CLAIMED rows; reclaim at most `MAX_ACTIVE - activeSlotsUsed` orphans as
CLAIMED; release surplus eligible orphans to PENDING (attempt++); MAX_ATTEMPTS orphans
→ FAILED.

### 2. `wake_consumer_ready_arming_gate`

Prior path: `listen` → arm → fire-and-forget `runWakeStartupRecovery`. Drain/claim could
run before orphan reclaim finished (HTTP intake → project → requestWakeDrain during
recovery).

Fix: `wakeConsumerReady` remains false until after reconcile + orphan reclaim.
`claimNext` returns NOT_READY; `requestWakeDrain` returns DEFERRED_UNTIL_READY and
preserves `drainRequested`. `markWakeConsumerReady` / `runWakeStartupRecovery` flush
deferred drain after ready. Projection still allowed while armed-but-not-ready.

---

## Quality gate matrix (20/20)

| # | Category | Result | Evidence |
|---|---|---|---|
| 1 | NORMAL_PATH | PASS | intake→marker→project→drain→claim→eval→fenced receipt→COMPLETED |
| 2 | DURABILITY_BOUNDARIES | PASS | same-mutation wakeEvent; crash windows A–D documented; reconcile recovers |
| 3 | TENANT_ISOLATION | PASS | C5 bind→marker→intent→receipt; form cannot choose bind; MULTI fail-closed |
| 4 | DRAIN_CONCURRENCY | PASS | drainRunning/Requested/Scheduled; no overlap; deferred until ready |
| 5 | RECONCILE_CONCURRENCY | PASS | reconcileRunning/Requested/Scheduled; MAX_RECONCILE_PER_PASS=50 |
| 6 | MAX_ACTIVE_GLOBAL | PASS | claim + orphan reclaim both enforce ≤1 CLAIMED |
| 7 | LISTEN_OWNERSHIP | PASS | arm after listen; ready after orphan; drain deferred until ready |
| 8 | QUICK_RESTART | PASS | orphan reclaim before lease expiry; new token/owner; stale rejected |
| 9 | STALE_WORKER_FENCING | PASS | claim_token+owner+tenant+target in one TX; UNIQUE not sole fence |
| 10 | IDEMPOTENCY | PASS | coalesce; receipt short-circuit; duplicate drain single-flight |
| 11 | POISON_RETRY | PASS | touched-set; soft fail; MAX_ATTEMPTS→FAILED; no 6th claim |
| 12 | SATURATION_LIVENESS | PASS | capacity=PENDING+CLAIMED; claim does not free capacity |
| 13 | LOST_WAKE_RECOVERY | PASS | reconcile restores exact eventId/tenant/target; unmarked ignored |
| 14 | MALFORMED_DATA | PASS | marker rejects; tenant mismatch; coalesce preserves first event_id |
| 15 | MIGRATION_SAFETY | PASS | 009 from schema v8; idempotent; tables/indexes/PK |
| 16 | EVALUATOR_AUTHORITY | PASS | only getOpportunityDetail; NETWORK=NO MODEL=NO |
| 17 | AUTHORITY_WALLS | PASS | BOG CLOSED; Decision D NOT_AUTHORIZED; HOURLY OFF; items 4/9/10/11 NO |
| 18 | RESOURCE_BOUNDS | PASS | all MAX_* constants; setImmediate only; no setInterval/cron |
| 19 | RUNTIME_COMPATIBILITY | PASS | shared Node/SQLite; no OS-only wake assumptions |
| 20 | TEST_SUFFICIENCY | PASS | 28 focused incl. class tests; full CC 544 PASS |

---

## Invariant → test matrix (focused suite)

| Invariant | Exact test name(s) |
|---|---|
| Marker immutable + eventId | `1-4 valid Item8 intake writes immutable marker...` |
| Form cannot choose target/tenant | `5-6 form text cannot choose targetKey or tenantBindKey` |
| Duplicate intake no second event | `7 duplicate intake does not mint second marker/event` |
| Pre-Item8 never wakes | `8 pre-Item8 opportunity without marker never projects wake` |
| Project + coalesce | `9-10 valid marker projects exactly one PENDING...` |
| Malformed marker reject | `11-13 reject malformed event type...`; `QG malformed durable...` |
| MULTI bind fail-closed | `14-15 MULTI missing bind fails closed...` |
| Lost-wake reconcile | `16-19 JSON marker without SQLite; reconcile restores exact tenant...` |
| Drain A/B/C | `20-24 A/B/C PENDING drain progresses all...` |
| Drain single-flight | `25-31 drain single-flight...` |
| MAX_ACTIVE claim | `32-34 MAX_ACTIVE claim-level refuses second active claim` |
| Claim fence | `35-40 claim token+owner; stale token/owner cannot complete...` |
| Evaluator authority | `41-50 evaluator deterministic...`; `76-87 wake authority NONE...` |
| Stale worker | `48 stale Worker A cannot INSERT receipt after B reclaim` |
| Poison + ceiling | `51-55 poison...`; `54 attempt ceiling → FAILED terminal` |
| Quick restart | `56-63 quick restart orphan-reclaims...` |
| ATTACH/not armed | `64-67 orphan reclaim refused when not armed...` |
| Saturation marker retained | `68-75 saturation keeps opportunity+marker...` |
| Multi-row orphan MAX_ACTIVE | `QG multi-row orphan reclaim leaves at most one CLAIMED...` |
| Startup request race | `QG startup race: drain/claim deferred until ready...` |
| Ready after orphan | `QG runWakeStartupRecovery arms ready only after orphan reclaim` |
| Capacity PENDING+CLAIMED | `QG saturation capacity counts CLAIMED; claim does not free capacity` |
| Migration 009 | `QG migration 009_wake_intents upgrades pre-Item8 DB...` |
| tests≠0 | `tests=0 cannot report PASS`; `88-90 focused suite count > 0` |

Tenant / C5 also covered by chat lifecycle bind equality tests (suite
`chat-request-lifecycle.test.js`).

---

## Test commands / counts

```
FOCUSED: node --test --test-concurrency=1 test/agent-wake-triggers.test.js
  → 28/PASS

OPPORTUNITY: node --test --test-concurrency=1 test/opportunity-intake.test.js
  → 16/PASS

CHAT: node --test --test-concurrency=1 test/chat-request-lifecycle.test.js
  → 21/PASS

AUTHORITY: node --test --test-concurrency=1 test/approvals.test.js test/batch-approvals-view.test.js
  → 34/PASS

STAGE1_STAGE2A: node --test --test-concurrency=1 \
  test/local-diagnostics-stage1*.test.js \
  test/local-actions-stage2a*.test.js \
  test/rick-chat-stage2a*.test.js \
  test/rick-chat-diagnostic-provenance.test.js
  → 226/PASS

FULL_CC: npm test
  → 544/PASS

HERMES: npx tsx scripts/rick-opportunity-intake-preserve-smoke.ts
  → 2/PASS

PHASE9 base (7ede494 archive): 7/PASS
PHASE9 item8 branch: 7/PASS
PHASE9 origin/main (=7ede494): 7/PASS
PREEXISTING_PHASE9_FAILURE=NO (prior handoff claim not reproducible; signatures match PASS)
```

ZERO_TEST_FALSE_PASS=NO

---

## Static search (base→tip production .js)

| Hit | Explanation |
|---|---|
| `db.exec(BEGIN/COMMIT/ROLLBACK)` | SQLite transactions — not shell |
| `runOpportunityScan` / `createTaskFromOpportunity` near opportunity-engine | Pre-existing APIs; wake evaluator does not call them |
| `createTaskFromOpportunity` / `setOpportunityDisposition` in server.js import | Pre-existing HTTP routes; wake path uses projectIntakeWakeAndRequestDrain only |
| `raw.exec` in migration test | Test harness only |
| Assert strings forbidding runOpportunityScan/child_process | Tests |
| `setImmediate` | Approved one-shot drain/reconcile schedule |

No `setInterval(`, `child_process`, `powershell`, `pwsh`, `axios`, wake-path `fetch(` added.

---

## Authority walls (unchanged)

```
BUSINESS_OPERATIONS_GATE=CLOSED
LIVE_AUTHORITY_DECISION_D=NOT_AUTHORIZED
AUTHORITY_EXPANSION=NO
HOURLY_UNATTENDED_POLLING=OFF
NIGHT_SHIFT_AUTONOMOUS_MERGE_CAPABILITY=PARKED_HUMAN
ROADMAP_ITEM_4_STARTED=NO
ROADMAP_ITEM_9_STARTED=NO
ROADMAP_ITEM_10_STARTED=NO
ROADMAP_ITEM_11_STARTED=NO
EVALUATOR_NETWORK=NO
EVALUATOR_MODEL_CALL=NO
AUTO_RESEARCH=NO
AUTO_TASK_CREATE=NO
AUTO_STAGE_ADVANCE=NO
ARBITRARY_SHELL_ADDED=NO
ARBITRARY_POWERSHELL_ADDED=NO
AUTO_MERGE_ADDED=NO
```

---

## NEXT

```
NEXT_ACTION=OpenAI Supervisor whole-system exact review
MERGED=NO
DO_NOT_MERGE=YES
DO_NOT_DEPLOY=YES
```
