# OpenAI Supervisor Packet — Roadmap Item #8 Agent Wake Triggers Slice-1 IMPLEMENTATION

**Task:** `control_center_agent_wake_triggers_slice1`  
**Roadmap item:** `8`  
**Mode:** IMPLEMENTATION Slice-1  
**Result:** `PASS`  
**BASE_COMMIT:** `7ede494ab982e5db81634a04fa678faf67936c85`  
**APPROVED_DISCOVERY_HEAD:** `b71ff0120eb7517b19c98ce4149a1bd28176022b`  
**BRANCH:** `cursor/agent-wake-triggers-implementation-12f1`  
**PR_NUMBER:** (see STOP)  
**MERGED:** `NO`  
**DO_NOT_MERGE:** `YES`  
**AWAITING_OPENAI_REVIEW:** `YES`

Canonical handoff:

`rick/reviews/control-center/RICK_HANDOFF__control-center__agent-wake-triggers__implementation__2026-09-28T21-54-44Z.md`

---

## Status walls

```
PRODUCTION_CODE_CHANGES=YES
BUSINESS_OPERATIONS_GATE=CLOSED
LIVE_AUTHORITY_DECISION_D=NOT_AUTHORIZED
AUTHORITY_EXPANSION=NO
HOURLY_UNATTENDED_POLLING=OFF
ROADMAP_ITEM_4_STARTED=NO
ROADMAP_ITEM_9_STARTED=NO
ROADMAP_ITEM_10_STARTED=NO
ROADMAP_ITEM_11_STARTED=NO
ARBITRARY_SHELL_ADDED=NO
ARBITRARY_POWERSHELL_ADDED=NO
AUTO_MERGE_ADDED=NO
STATIC_SETINTERVAL_ADDED=NO
STATIC_RECURRING_TIMER_ADDED=NO
CROSS_PROCESS_OPPORTUNITY_STORE_LOCKING=PRE_EXISTING_ARCHITECTURE_NOT_EXPANDED_BY_ITEM7
MERGED=NO
```

---

## What was implemented

```
EVENT_NAME=OPPORTUNITY_INTAKE_CREATED
WAKE_TARGET=cc.wake.opportunity_intake_evaluator.v1
WAKE_TARGET_AUTHORITY=NONE
CONSUMER_PROCESS_OWNER=Control Center Node process
```

### Marker (Part A)

`createOpportunityIntake({ ..., wakeContext: { tenantBindKey } })` writes immutable `intake.wakeEvent` in the **same** `mutateOpportunityStore` mutation:

- schemaVersion=1, item8WakeEnabled=true
- eventId server-minted
- eventType/targetKey code constants
- tenantBindKey trusted opaque only
- duplicates do not mint a second event
- pre-Item8 unmarked intakes never wake

### Schema (Part B)

Migration `009_wake_intents`:

- `wake_intents` (dedupe UNIQUE, event_id UNIQUE, claim_token, claim_owner_instance_id, …)
- `wake_evaluation_results` (event_id PK)

### wake-intents.js (Parts C–I, L–M)

Constants: MAX_PENDING=100, MAX_ACTIVE=1, MAX_ATTEMPTS=5, LEASE_DURATION_MS=120000, MAX_PAYLOAD_BYTES=8192, MAX_RECONCILE_PER_PASS=50, MAX_DRAIN_PER_PASS=100.

- project / coalesce / QUEUE_SATURATED
- claim BEGIN IMMEDIATE + MAX_ACTIVE count + order created_at ASC,id ASC
- claim-fenced receipt+COMPLETE one TX
- soft fail → PENDING; ceiling → FAILED
- drainRunning/drainRequested/drainScheduled single-flight
- reconcileRunning/reconcileRequested/reconcileScheduled single-flight
- orphan reclaim after exclusive listen arm only
- terminal → requestWakeReconcile + requestWakeDrain

### Evaluator (Part J)

`evaluateOpportunityIntakeWake` — local deterministic; NETWORK=NO; MODEL=NO; no scan/task/stage/spend/publish/shell.

### server.js wiring

- Intake: `tenantBindKeyFromOpts(c5Opts(req))` → wakeContext; MULTI fail-closed; project+drain
- Boot: `listen` success → `armWakeConsumerAfterExclusiveListen` → `runWakeStartupRecovery` (reconcile→orphan→drain)

---

## Tenant data flow

```
requireAuth → bindCcRequestTenant → c5Opts(req)
  → tenantBindKeyFromOpts → wakeContext.tenantBindKey
  → marker.tenantBindKey (durable JSON)
  → wake_intents.tenant_bind_key (exact copy)
  → claim / result / receipt fence
```

No req/session in opportunity-engine. Form text cannot select bind/target.

---

## Tests / counts

| Suite | Count | Result |
|---|---|---|
| Focused Item #8 | 22 | PASS |
| Opportunity intake Item #7 | 16 | PASS |
| Chat lifecycle | 21 | PASS |
| Approvals + batch | 34 | PASS |
| Stage1 diagnostics + Stage2A actions | 53 | PASS |
| Full Control Center | 538 | PASS |
| Hermes intake preserve | 2 | PASS |
| Phase9 opportunity smoke | N/A | Pre-existing fail on clean `7ede494` (`starts in scan`) |

ZERO_TEST_FALSE_PASS=NO

---

## Static search hits explained

| Hit | Explanation |
|---|---|
| `db.exec(BEGIN/COMMIT/ROLLBACK)` | SQLite API — not shell |
| `runOpportunityScan` / `createTaskFromOpportunity` in server.js | Pre-existing HTTP routes; wake path does not call them |
| `setImmediate` | Approved one-shot schedule (not setInterval/cron) |

No setInterval(, child_process, powershell, pwsh added.

---

## Unrelated defects not fixed

- Phase9 opportunity smoke fails on clean main (`oppStart` stage assert) — pre-existing.
- Cross-process opportunity JSON dual-writer locking — not absorbed.

---

## Machine-readable

```
TASK=control_center_agent_wake_triggers_slice1
ROADMAP_ITEM=8
RESULT=PASS
BASE_COMMIT=7ede494ab982e5db81634a04fa678faf67936c85
BRANCH=cursor/agent-wake-triggers-implementation-12f1
PRODUCTION_CODE_CHANGES=YES
ITEM8_MARKER_IMPLEMENTED=YES
TENANT_BIND_DURABLE=YES
WAKE_INTENTS_SCHEMA=YES
WAKE_RESULT_SCHEMA=YES
EVALUATOR_NETWORK=NO
EVALUATOR_MODEL_CALL=NO
AUTO_RESEARCH=NO
AUTO_TASK_CREATE=NO
AUTO_STAGE_ADVANCE=NO
FOCUSED_TESTS=22/PASS
FULL_CONTROL_CENTER_TESTS=538/PASS
OPENAI_MD_COMPLETE=YES
MERGED=NO
READY_FOR_OPENAI_SUPERVISOR=YES
```

```
FINAL_REMOTE_HEAD=503dda3904a50db3c92fad640bbfb32dbf873cbb
FINAL_DIFF_HASH=b5c13405572e207d87a50645ea30675774c5cfb09a942dda1316c89c5827b839
FINAL_DIFF_HASH_CANONICALIZATION=sha256(git diff --binary --full-index 7ede494...CONTENT_TIP)
```

Content tip above. COMPLETE tip + COMPLETE hash + PR number in STOP packet after hash-fill.

**STOP. DO NOT MERGE. DO NOT DEPLOY.**
