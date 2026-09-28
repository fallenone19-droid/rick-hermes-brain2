# RICK HANDOFF — Control Center Agent Wake Triggers — DISCOVERY ONLY (Roadmap Item #8)

```
STAGE_ID=control-center
RUN_ID=agent-wake-triggers-discovery
TIMESTAMP=2026-09-28T20-45-36Z
ROADMAP_ITEM=8
RESULT=PASS
OPENAI_REVIEW=REQUEST_CHANGES_3_ADDRESSED
HUMAN_ATTENTION_REQUIRED=YES
BASE_COMMIT=af46aa966bc3a826fe08e5a8fc896b1154fe1234
BRANCH=cursor/agent-wake-triggers-discovery-12f1
PR_NUMBER=369
FINAL_REMOTE_HEAD=97e3f109d6a1dbd02ad68b013492cf6517c508ec
FINAL_DIFF_HASH=2cd301b8193028fd123336733f516f49a8fbf9d1784b1d06111592f7927cd9cf
NOTE=FINAL_* above = pre-annotation content tip (REQUEST_CHANGES_3). Post-annotation COMPLETE tip + COMPLETE diff hash are in the agent STOP packet.
PRODUCTION_CODE_CHANGES=0
AUTHORITY_EXPANSION=NO
HOURLY_UNATTENDED_POLLING=OFF
BUSINESS_OPERATIONS_GATE=CLOSED
LIVE_AUTHORITY_DECISION_D=NOT_AUTHORIZED
ROADMAP_ITEM_4_STARTED=NO
ROADMAP_ITEM_9_STARTED=NO
ROADMAP_ITEM_10_STARTED=NO
ROADMAP_ITEM_11_STARTED=NO
ARBITRARY_SHELL_ADDED=NO
ARBITRARY_POWERSHELL_ADDED=NO
AUTO_MERGE_ADDED=NO
MERGED=NO
PRE_ITEM8_INTAKE_WAKES=NO
NO_POLLING_ADDED=YES
TENANT_BIND_IN_DURABLE_MARKER=YES
CLAIM_FENCED_RESULT_PUBLICATION=YES
SATURATION_RECOVERY_TRIGGER_DEFINED=YES
LOST_WAKE_CRASH_WINDOW_CLOSED=YES
PENDING_DRAIN_LIVENESS_DEFINED=YES
EXISTING_PENDING_DOES_NOT_REQUIRE_NEW_PROJECTION=YES
DRAIN_AND_RECONCILE_RESPONSIBILITIES_SEPARATED=YES
DRAIN_BOUNDED=YES
NO_PENDING_STRANDED_BY_COALESCING=YES
CLAIM_LEASE_RECOVERY_SEMANTICS_DEFINED=YES
POISON_WORK_DOES_NOT_BLOCK_QUEUE=YES
CLAIM_ORDER_DEFINED=YES
CROSS_PROCESS_OPPORTUNITY_STORE_LOCKING=PRE_EXISTING_ARCHITECTURE_NOT_EXPANDED_BY_ITEM7
```

**Mode:** MAXIMUM-DETAIL / FIRST-PASS-COMPLETE ENGINEERING DISCOVERY  
**Scope:** Discovery docs only. No production JS/TS/PowerShell/schema/config.  
**Repairs:** RC1 + RC2 + **RC3 drain-liveness**. Prior tips are not approvals.

---

## A–B. EXISTING WAKE PATHS + Slice-1 OWNER

No Item #8 module at `af46aa9`. Live wakes today: orchestrator `recordWake`/`runAutomationLoop` (not Slice-1 owner); Night Shift DISARMED; CC HTTP request/response; boot = migrations + `reconcileStaleRunningChatRequests` only.

**Slice-1 owner:** Control Center Node (`server.js` via Electron `startBackend` / `start-control-center.ps1`). `CURSOR_CLOUD_REQUIRED=NO`.

```
produce marker (tenantBindKey) → project wake_intents → requestWakeDrain
  → drainWakeIntentsOnce → claim → in-memory eval → claim-fenced receipt+COMPLETE
terminal → requestWakeReconcile + requestWakeDrain
startup → reconcileOnce + drainOnce
```

---

## C–G. MECHANISMS / WAKE MEANING / TRUST / MIN TRIGGER

Reuse `chat_requests` BEGIN IMMEDIATE culture. Marker in JSON; SQLite delivery; claim-fenced receipts.

Wake = notify registered evaluator; authority NONE. Slice-1: `OPPORTUNITY_INTAKE_CREATED` → `cc.wake.opportunity_intake_evaluator.v1`. `EXISTING_SAFE_OPPORTUNITY_EVALUATOR=NO`. PRE_ITEM8 never wakes.

---

## H. DELIVERY SEMANTICS (RC3)

```
DELIVERY_SEMANTICS=
DURABILITY: Item8 marker (incl. tenantBindKey) + wake_intents + claim-fenced receipts.
DELIVERY ATTEMPTS: at-least-once wake intent; effectively-once result publication
  via dedupe + claim_token + claim-fenced result+COMPLETE TX.
IN_SESSION_PROGRESS: healthy CC Node + durable PENDING ⇒ bounded event-driven
  OPTION_A drain (coalesced requestWakeDrain → drainWakeIntentsOnce ≤ MAX_DRAIN_PER_PASS
  serial lifecycles; terminal always requests drain; successor if pass saturated).
  Existing PENDING does not require new marker projection.
PROCESS-CRASH RECOVERY: next CC startup reconcileOnce + drainOnce.
LEASE-EXPIRY RECOVERY: reclaimable on next drain eligibility check or startup;
  no timer; dormant if no drain event while process healthy.
SATURATION: durable eventual via capacity-freed reconcile + drain; not immediate
  guaranteed delivery; not exactly-once transport; no polling/cron/hourly.
```

---

## Constants

```
MAX_PENDING=100
MAX_ACTIVE=1
MAX_ATTEMPTS=5
LEASE_DURATION_MS=120000
MAX_PAYLOAD_BYTES=8192
MAX_RECONCILE_PER_PASS=50
MAX_DRAIN_PER_PASS=100
```

`MAX_DRAIN_PER_PASS=MAX_PENDING` so one healthy drain can clear the capacity-bound queue; one successor covers mid-pass arrivals.

---

## N–R / T–Y. AUTHORITY / FILES / SCHEMA / DEBT

WAKE=NONE. Walls CLOSED/OFF. Future: `wake-intents.js`, `wake-opportunity-evaluator.js`, marker in `createOpportunityIntake(wakeContext)`, route projection, migrations. Dual-writer lock debt unchanged / not solved here.

---

# RC1 RETAINED

CC Node drain owner; Item8 immutable marker; claim_token fencing; no safe evaluator exists; PRE_ITEM8 no wake; no polling/daemon/Cursor Cloud.

---

# RC2 RETAINED

1. **Tenant in marker:** `wakeContext.tenantBindKey` from C5 only; same JSON mutation; reconciler copies exact bind.  
2. **Claim-fenced result:** in-memory eval; one TX verify claim → INSERT receipt → COMPLETE; stale cannot publish.  
3. **Saturation:** terminal → `requestWakeReconcile` (markers); capacity-freed event-driven; coalesced; bounded.

---

# REQUEST_CHANGES_3 — DRAIN LIVENESS

## Gap

RC2: terminal → reconcile → drain **only if new rows projected**. With A,B,C already PENDING and coalesced single drain that only implicitly “did something for A”, B/C could wait for unrelated future events. Drain vs reconcile responsibilities were underspecified; `drainWakeIntentsOnce` work-per-invocation undefined.

## Chosen contract: OPTION A — BOUNDED DRAIN PASS (+ terminal successor drain)

```
DRAIN_CONTRACT=
OPTION_A: one drainWakeIntentsOnce processes ≤ MAX_DRAIN_PER_PASS eligible
intents serially (MAX_ACTIVE=1); hard stops; if eligible remain → one coalesced
successor requestWakeDrain; every wake terminal ALSO requestWakeDrain so
existing PENDING never depends on reconcile projecting a new row
```

### Invariant

```
RECONCILE_DISCOVERS_MISSING_INTENTS
DRAIN_CONSUMES_EXISTING_INTENTS
```

### Exact A,B,C coalesce case

```
T0 A,B,C PENDING in wake_intents
T1 3× requestWakeDrain → one scheduled drainWakeIntentsOnce
T2–T4 same pass: A then B then C (serial claim/eval/fenced complete)
T5 no eligible → STOP
```

**What starts B?** The same `drainWakeIntentsOnce` after A’s lifecycle completes inside the bounded pass — **not** reconcile.

### Terminal scheduling (RC2 revised)

```
COMPLETED | FAILED | STALE
  → requestWakeReconcile()  // markers
  → requestWakeDrain()      // ALWAYS — existing PENDING progress (RC3)
```

Reconcile projects zero + PENDING remain ⇒ drain still consumes them.

---

## Scheduler matrix

| Symbol | PROCESS_OWNER | INPUT | MAX_WORK | COALESCE | DURABLE | STOP | SCHEDULED BY | MAY SCHEDULE AFTER |
|---|---|---|---|---|---|---|---|---|
| `requestWakeDrain` | CC Node | — | ≤1 microtask | `drainScheduled` | no | already set | project OK; **terminal**; drain successor; reconcile if projected>0; startup | `drainWakeIntentsOnce` |
| `drainWakeIntentsOnce` | CC Node | app.db | ≤`MAX_DRAIN_PER_PASS` lifecycles | clear flag at start | wake_intents/receipts | empty; max; shutdown; breaker | via requestWakeDrain | if eligible remain → one `requestWakeDrain`; default **not** reconcile |
| `requestWakeReconcile` | CC Node | — | ≤1 microtask | `reconcileScheduled` | no | already set | terminal; projection fail; startup | `reconcileItem8WakeMarkersOnce` |
| `reconcileItem8WakeMarkersOnce` | CC Node | markers | ≤`MAX_RECONCILE_PER_PASS` INSERT OR IGNORE | clear flag | markers+intents | max/none | via requestWakeReconcile | if projected>0 → `requestWakeDrain`; backlog audit; no forever self-loop |

No unlimited cyclic scheduler. Async one-shot only. No same-stack recursion. Finite queue ⇒ finite work.

```
DRAIN_BOUNDED=YES
DRAIN_AND_RECONCILE_RESPONSIBILITIES_SEPARATED=YES
NO_PENDING_STRANDED_BY_COALESCING=YES
PENDING_DRAIN_LIVENESS_DEFINED=YES
EXISTING_PENDING_DOES_NOT_REQUIRE_NEW_PROJECTION=YES
```

---

## drainWakeIntentsOnce algorithm

```
drainScheduled=false
touched=∅
for i in 1..MAX_DRAIN_PER_PASS:
  BEGIN IMMEDIATE
    claim next eligible id ∉ touched
      WHERE (PENDING OR (CLAIMED AND claim_expires_at < now))
        AND attempt_count < MAX_ATTEMPTS
      ORDER BY created_at ASC, id ASC
      MAX_ACTIVE=1
  if none: STOP_EMPTY
  touched.add(id); COMMIT claim
  evaluate IN MEMORY (bounded eval timeout → soft fail; no SQLite held across eval)
  BEGIN IMMEDIATE: claim-fenced receipt+COMPLETE  OR  fail→PENDING/FAILED
  COMMIT
if eligible remain: requestWakeDrain()  // one successor
else STOP
```

---

## Claim order

```
CLAIM_ORDER=ORDER BY created_at ASC, id ASC
```

---

## Poison / MAX_ATTEMPTS

```
MAX_ATTEMPT_BEHAVIOR=
Soft fail: release to PENDING (attempt_count already incremented at claim);
last_error set; NOT yet FAILED. Same pass will not re-claim that id (touched set).
At ceiling: state=FAILED (terminal), audit, continue to next eligible.
No further automatic claim of FAILED rows.
```

No extra states. Poison does not deadlock the queue.

```
POISON_WORK_DOES_NOT_BLOCK_QUEUE=YES
```

---

## Lease recovery (honest, no timer)

| Case | Behavior |
|---|---|
| Soft eval failure/timeout inside eval | Immediate bounded fail; terminal → drain |
| CC process crash/hard hang | `PROCESS_CRASH_RECOVERY=on next Control Center startup` |
| Lease expired, healthy process, **no** drain/reconcile/producer event | `LEASE_EXPIRY_NO_NEW_EVENT_BEHAVIOR=CLAIMED remains until next drain event or restart; no clock-watcher` |

Reclaim eligibility checked **when a drain runs**. No setInterval lease poller.

```
CLAIM_LEASE_RECOVERY_SEMANTICS_DEFINED=YES
NO_POLLING_ADDED=YES
```

---

## RC3 tests (future implementation)

1. Three PENDING / one coalesced drain → A,B,C all progress.  
2. Coalesced drains; no stranded PENDING.  
3. A done; B already in SQLite → B without new projection.  
4. Reconcile zero rows + PENDING exist → drain still runs.  
5. Empty eligible → stop; no storm.  
6. MAX_DRAIN_PER_PASS / successor bound.  
7. 100-row queue: no unbounded sync recursion.  
8. Poison A does not block B.  
9. Max attempts → FAILED exact.  
10. Order `created_at ASC, id ASC`.  
11. Expired CLAIMED honest (no timer).  
12. Restart recovers reclaimable CLAIMED.  
13–14. Flag loss on crash ⇒ no durable loss.  
15. No setInterval/cron/hourly.  
16. MAX_ACTIVE=1 never exceeded.

---

## Sequence diagrams (RC3)

### THREE PENDING / ONE COALESCED DRAIN

```
A PENDING; B PENDING; C PENDING
  → requestWakeDrain ×3 coalesce → drainWakeIntentsOnce ×1
  → A claim/eval/fenced COMPLETE
  → B claim/eval/fenced COMPLETE
  → C claim/eval/fenced COMPLETE
  → STOP_EMPTY
```

### POISON A + HEALTHY B

```
claim A → fail → PENDING (attempt++) [touched]
  → claim B → COMPLETE
  … later: A retries until MAX → FAILED terminal; B already done; no global deadlock
```

### CLAIMED A / PROCESS CRASH

```
A CLAIMED → crash
  → startup reconcileOnce + drainOnce
  → reclaim if expired → new claim_token → fenced COMPLETE
```

### SATURATION (RC2 + RC3)

```
QUEUE_SATURATED → marker waits
  → later terminal → reconcile (may project) + drain (always)
  → projected intents drained under OPTION_A
```

---

## RC3 success conditions

```
PENDING_DRAIN_LIVENESS_DEFINED=YES
EXISTING_PENDING_DOES_NOT_REQUIRE_NEW_PROJECTION=YES
DRAIN_AND_RECONCILE_RESPONSIBILITIES_SEPARATED=YES
DRAIN_BOUNDED=YES
NO_PENDING_STRANDED_BY_COALESCING=YES
CLAIM_LEASE_RECOVERY_SEMANTICS_DEFINED=YES
POISON_WORK_DOES_NOT_BLOCK_QUEUE=YES
CLAIM_ORDER_DEFINED=YES
NO_POLLING_ADDED=YES
```

`ARCHITECTURE_DECISION_READY` (RC3 closed).

---

```
HANDOFF FILE: rick/reviews/control-center/RICK_HANDOFF__control-center__agent-wake-triggers__discovery__2026-09-28T20-45-36Z.md
HUMAN ATTENTION REQUIRED: YES
CURRENT STAGE: control-center / agent-wake-triggers / discovery REQUEST_CHANGES_3 repaired awaiting exact OpenAI review
NEXT ACTION: OpenAI Supervisor exact byte-binding review of PR #369 before implementation
```
