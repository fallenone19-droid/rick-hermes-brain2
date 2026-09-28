# RICK HANDOFF — Control Center Agent Wake Triggers — DISCOVERY ONLY (Roadmap Item #8)

```
STAGE_ID=control-center
RUN_ID=agent-wake-triggers-discovery
TIMESTAMP=2026-09-28T20-45-36Z
ROADMAP_ITEM=8
RESULT=PASS
OPENAI_REVIEW=REQUEST_CHANGES_2_ADDRESSED
HUMAN_ATTENTION_REQUIRED=YES
BASE_COMMIT=af46aa966bc3a826fe08e5a8fc896b1154fe1234
BRANCH=cursor/agent-wake-triggers-discovery-12f1
PR_NUMBER=369
FINAL_REMOTE_HEAD=e003bd72bac836329571bf15be31e1ed136b1970
FINAL_DIFF_HASH=5f000e29ca378627ffca1b89f19338eb39befe5c2f02649acee3a53f805e312c
NOTE=FINAL_* above = pre-annotation content tip (REQUEST_CHANGES_2). Post-annotation COMPLETE tip + COMPLETE diff hash are in the agent STOP packet.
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
TENANT_BIND_IN_DURABLE_MARKER=YES
RESTART_RECONSTRUCTS_EXACT_TENANT_BIND=YES
CLAIM_FENCED_RESULT_PUBLICATION=YES
SATURATION_RECOVERY_TRIGGER_DEFINED=YES
LOST_WAKE_CRASH_WINDOW_CLOSED=YES
CROSS_PROCESS_OPPORTUNITY_STORE_LOCKING=PRE_EXISTING_ARCHITECTURE_NOT_EXPANDED_BY_ITEM7
```

**Mode:** MAXIMUM-DETAIL / FIRST-PASS-COMPLETE ENGINEERING DISCOVERY  
**Scope:** Discovery docs only. No production JS/TS/PowerShell/schema/config changes.  
**Repairs:** OpenAI `REQUEST_CHANGES_1` + `REQUEST_CHANGES_2`. Prior tips are **not** approvals.

---

## A. WHAT CAN CURRENTLY WAKE OR START RICK?

No dedicated Item #8 wake-trigger module at `af46aa9`.

### A1. Dev orchestrator (live “wake” path — NOT Slice-1 owner)

| Symbol | File | Notes |
|---|---|---|
| `recordWake` / `loadLastWake` | `src/lib/rick-dev-orchestrator/wake-ledger.ts` | WAKE_LEDGER.jsonl + LAST_WAKE.json; 120s idempotency |
| `runAutomationLoop` | `…/automation-loop.ts` | Cursor Automation / CLI oneshot |
| `main` | `scripts/rick-dev-orchestrator-automation.ts` | CLI entry |
| `decideResumeAction` / `decideCursorSpawn` | resume-engine / cursor-spawn-policy | decisions inside loop |
| `tryWakeAutoApproval` / `trySafeAutoProgression` | safe-progression.ts | ordinary only |
| `advanceAfterPass` | continuous-controller.ts | AUTONOMOUS_CONTROLLER.json |

### A2. Night Shift

`session-controller.ts`, `bootResumeNightShiftFromDurableState`, `claimContinuationTrigger` — restart adapters **`armed: false`**. Do not arm for Item #8.

### A3. Control Center HTTP

| Path | Symbols | Notes |
|---|---|---|
| `POST /api/chat` | `claimOrGetChatRequest` | claim lifecycle analog |
| opportunity intake | `createOpportunityIntake` | **data only today — no wake** |
| scan / task create | `runOpportunityScan`, `createTaskFromOpportunity` | **forbidden as wake side effects** |
| Boot | `server.js:169-172` | migrations + `reconcileStaleRunningChatRequests` only |

No CC `setInterval` agent spawn. `HOURLY_UNATTENDED_POLLING=OFF`.

### A4–A6

Scout/control-deck schedulers = smoke only. Electron `startBackend` → WSL CC Node. No public webhook wake.

---

## B. PROCESS / RUNTIME MAP + Slice-1 ownership

```
Electron startBackend → WSL Control Center Node (server.js + app.db + rickRoot/.hermes)
  → mutateOpportunityStore: opportunity + Item8 wakeEvent (incl. tenantBindKey)
  → project → wake_intents
  → requestWakeDrain / requestWakeReconcile (coalesced one-shot microtasks)
  → claim → in-memory evaluate → claim-fenced receipt+COMPLETE TX
```

| Role | Owner |
|---|---|
| Produce + durable marker | `createOpportunityIntake` with opaque `wakeContext.tenantBindKey` from route |
| Persist wake intent | CC SQLite projection / reconcile copies marker fields |
| Consume / drain | **Control Center Node** — not CLI, not Cursor Cloud |
| Evaluation | in-process `evaluateOpportunityIntakeWake` (authority NONE) |
| Finalize | claim-fenced INSERT receipt + COMPLETE in one TX |

`CURSOR_CLOUD_REQUIRED=NO`.

---

## C–D. SEARCH + DURABLE MECHANISMS

Reuse: `chat_requests` + `BEGIN IMMEDIATE` claim culture; Night Shift lease pattern (do not arm); audit/activity for provenance.

**Preference:** JSON hosts immutable Item #8 marker (recovery source of truth for eventId + tenantBindKey + targetKey); SQLite `wake_intents` = delivery/claim; `wake_evaluation_results` = claim-fenced receipt.

Do **not** use opportunity JSON as outbox alone; do **not** store wake queue only in process memory.

---

## E. WHAT “WAKE” MEANS

```
EVENT → PRODUCER MARKER (atomic with resource; includes tenantBindKey)
  → WAKE INTENT projection
  → BOUNDED EVALUATION (registered target)
  → EXISTING AUTHORITY / APPROVAL GATES
  → OPTIONAL ACTION only if already authorized
```

Wake ≠ approval / BOG / Decision D / spend / publish / merge / shell.

---

## F. EVENT SOURCE TRUST

| Source | Class |
|---|---|
| Item #8 marker intake | TRUSTED_INTERNAL / AUTHORITY_NEUTRAL |
| Pre-Item #8 without marker | NOT awakened |
| Chat / Discord / webhook / model “wake me” | NOT_SUITABLE / FORBIDDEN |

---

## G. MINIMUM TRIGGER SET

| Field | Value |
|---|---|
| EVENT_NAME | `OPPORTUNITY_INTAKE_CREATED` |
| PRODUCER | intake + durable marker (tenantBindKey inside marker) |
| CONSUMER | CC Node `drainWakeIntentsOnce` |
| DEDUPE_KEY | `OPPORTUNITY_INTAKE_CREATED:opportunity:{id}` |
| AUTHORITY | NONE |
| EXPECTED_AGENT | `cc.wake.opportunity_intake_evaluator.v1` |
| FORBIDDEN | scan, task create, spend, publish, shell, BOG/D, storm |

---

## H. DELIVERY SEMANTICS (RC2 wording)

```
DELIVERY_SEMANTICS=
durable eventual delivery under bounded event-driven reconciliation,
subject to queue capacity and available future reconciliation events;
at-least-once wake delivery + effectively-once evaluation result publication
via stable event/dedupe identity + claim-token fencing + claim-fenced result transaction
+ durable Item8 marker reconciliation
```

Not exactly-once transport. Not “immediate guaranteed delivery.”

---

## I–K. DEDUPE / CONCURRENCY / BACKPRESSURE

Dedupe: UNIQUE `dedupe_key`. Fencing: `claim_token` + `claim_expires_at`. Slice-1 concurrency: `MAX_ACTIVE=1`.

```
MAX_PENDING=100
MAX_ACTIVE=1
MAX_ATTEMPTS=5
LEASE_DURATION_MS=120000
MAX_PAYLOAD_BYTES=8192
MAX_RECONCILE_PER_PASS=50
```

Saturated: keep opportunity + marker; `QUEUE_SATURATED` / `WAKE_DELIVERY_DEGRADED`; later capacity → event-driven `requestWakeReconcile` (see RC2 Blocker 3).

---

## L. RESTART / RECOVERY

CC / Electron / WSL restart: markers in JSON + rows in `app.db` survive. Startup: `reconcileItem8WakeMarkersOnce` → `drainWakeIntentsOnce` (once each, not timers).

---

## M. ROUTING

`OPPORTUNITY_INTAKE_CREATED` → code-constant `targetKey` written into marker at produce time → registry validates on claim. User text cannot select target.

---

## N. AUTHORITY

TRIGGER=human-bound CC · WAKE=NONE · EVAL=NONE · ACTION=existing gates · APPROVAL unchanged. Walls CLOSED / NOT_AUTHORIZED / OFF.

---

## O–R. AUDIT / UI / SECURITY / TENANT

Lifecycle audits: MARKER_WRITTEN, PROJECTED, SATURATED, CLAIMED, COMPLETED, FAILED, STALE, CLAIM_LOST, RECONCILE_PASS, RECONCILE_BACKLOG, DELIVERY_DEGRADED, RESULT_PUBLISH_REJECTED.

Slice-1 UI optional later. Security: no public webhook; payload DATA; reject unknown/malformed/oversized; exact tenant match.

**Tenant (RC2):** bind is durable **inside** marker; reconciler copies exact value. See Blocker 1 below.

---

## S. TESTS

RC1 matrix (29) + RC2 additions (tenant recovery, claim-fenced receipt, saturation event-driven) — see REQUEST_CHANGES_2 § tests.

---

## T. FUTURE FILE INVENTORY

| PATH | PROPOSED CHANGE | RISK |
|---|---|---|
| `opportunity-engine.js` `createOpportunityIntake` | accept opaque `wakeContext.tenantBindKey`; write full marker atomically | MED |
| `server.js` intake route | compute bind via `tenantBindKeyFromOpts(c5Opts(req))`; pass wakeContext; project; drain | MED |
| `server.js` boot | reconcileOnce + drainOnce after migrations | MED |
| **NEW** `wake-intents.js` | project/claim/fence/reconcile/drain/coalesce flags | MED |
| **NEW** `wake-opportunity-evaluator.js` | in-memory eval only; no scan/task | MED |
| migrations | `wake_intents` + `wake_evaluation_results` | MED |
| audit/activity | lifecycle events | LOW |

**Do not modify:** BOG/Decision D, local-actions walls, Night Shift arming, custom FS lock, Items #4/#9/#10/#11.

Engine must **not** receive raw HTTP/session objects — only opaque validated bind string.

---

## U. SCHEMA (discovery only — no migration)

### `wake_intents`

id, event_id, event_type, resource_type, resource_id, dedupe_key (UNIQUE), payload, tenant_bind_key, target_key, state, attempt_count, claim_token, claim_expires_at, coalesce_count, created_at, claimed_at, completed_at, last_error, result_ref.

### `wake_evaluation_results`

event_id PK, wake_intent_id, result_json, completed_at, tenant_bind_key, target_key — inserted only inside claim-fenced TX.

---

## V–Y. DEPS / SHAPE / PHASES / DEBT

Zero new deps. Hard requirements: marker with tenantBindKey; CC Node drain; claim-fenced result TX; coalesced reconcile on capacity; walls; PRE_ITEM8 never wakes. Slices A schema/fence → B marker+project → C reconcile+drain+evaluator → D proofs → E optional UI.

```
CROSS_PROCESS_OPPORTUNITY_STORE_LOCKING=
PRE_EXISTING_ARCHITECTURE_NOT_EXPANDED_BY_ITEM7
```

≠ `PRODUCER_TO_WAKE_OUTBOX_ATOMICITY` (closed by marker+tenant+reconcile). Do not revive FS locks.

---

## Z. NO PRODUCTION IMPLEMENTATION

`PRODUCTION_CODE_CHANGES=0` — this PR: handoff + `openai.md` only.

---

# REQUEST_CHANGES_1 — RETAINED (summary)

- **Consumer owner:** Control Center Node; `requestWakeDrain` → one-shot `setImmediate`/`queueMicrotask`; startup reconcile+drain once; no Cursor Cloud.
- **Marker + projection:** Item8 `intake.wakeEvent`; SQLite delivery; PRE_ITEM8 never wakes; marker immutable.
- **Claim fencing:** `claim_token` + `claim_expires_at`; conditional UPDATEs; stale → CLAIM_LOST.
- **Evaluator:** `EXISTING_SAFE_OPPORTUNITY_EVALUATOR=NO`; future `cc.wake.opportunity_intake_evaluator.v1`; no LLM/network/scan/task in Slice-1.
- **State machine:** PENDING→CLAIMED→COMPLETED|FAILED; expired reclaim with new token; STALE; COALESCED=counter not state; illegal COMPLETED→CLAIMED etc.

---

# REQUEST_CHANGES_2 — BLOCKER RESOLUTIONS

## Blocker 1 — TENANT BIND IN DURABLE MARKER

### Gap in RC1

```
T0 authenticated request has correct tenant
T1 opportunity JSON + wakeEvent durable (WITHOUT tenantBindKey)
T2 crash before SQLite projection
→ restart reconcile cannot reconstruct tenant (HTTP gone)
```

That contradicted `LOST_WAKE_CRASH_WINDOW_CLOSED` + `TENANT_BINDING_DEFINED`.

### Required property

Every field needed to reconstruct the wake intent after the producer/outbox crash window is durable in the **same** resource mutation as the producer marker. Reconciler never invents or guesses tenant identity.

### Revised design

```
HTTP requireAuth
  → bindCcRequestTenant (c5-tenant-context.js)
  → tenantBindKeyFromOpts(c5Opts(req))     // trusted opaque ONLY
  → createOpportunityIntake({
       description, title, source, notes, category, priority,  // form DATA
       wakeContext: { tenantBindKey }                          // NOT from form
     })
  → MULTI: missing/invalid bind → FAIL CLOSED before mutate
  → SINGLE_OPERATOR: LEGACY_UNBOUND: allowed (proven C5 policy)
  → mutateOpportunityStore ONE mutation:
       project + intake.wakeEvent = {
         schemaVersion: 1,
         item8WakeEnabled: true,
         eventId,
         eventType: "OPPORTUNITY_INTAKE_CREATED",
         targetKey: "cc.wake.opportunity_intake_evaluator.v1",  // code constant
         tenantBindKey,   // copy of trusted opaque bind
         createdAt
       }
  → after save: projectWakeIntent copies marker.tenantBindKey → wake_intents.tenant_bind_key
  → claim / evaluate / receipt / audit all carry same bind
```

| Must not | |
|---|---|
| Put raw HTTP/session into opportunity-engine | |
| Let form fields / intake text choose tenantBindKey or targetKey | |
| Reconciler replace bind with `""` or current caller tenant | |
| Mutate old intakes to add markers | |

**Restart:** `reconcileItem8WakeMarkersOnce` reads marker → INSERT OR IGNORE with **exact** `wakeEvent.tenantBindKey`. Wrong/mutated marker bind → fail closed + audit.

```
TENANT_BIND_IN_DURABLE_MARKER=YES
RESTART_RECONSTRUCTS_EXACT_TENANT_BIND=YES
MULTI_TENANT_MISSING_BIND_FAIL_CLOSED=YES
LOST_WAKE_CRASH_WINDOW_CLOSED=YES
TENANT_BINDING_DEFINED=YES
```

### Added tests

1. Marker saved; SQLite never inserted; HTTP gone; restart reconcile → exact original `tenant_bind_key`.  
2. Wrong/mutated tenant on marker → fail closed.

---

## Blocker 2 — CLAIM-FENCED RESULT PUBLICATION

### Gap in RC1

```
Worker A token A evaluates slowly
lease expires → Worker B token B
stale A INSERTs wake_evaluation_results
A COMPLETE → CLAIM_LOST
B sees receipt as authoritative
→ lost-claim worker published durable result  // FORBIDDEN
```

### Required property

Stale worker cannot create, replace, or finalize authoritative evaluation receipt. Receipt publication + wake completion bound to current claim ownership.

### Revised transaction

```
// Evaluation compute OUTSIDE write TX (preferred — do not hold SQLite lock across eval)
const result = evaluateOpportunityIntakeWakeInMemory(...)

BEGIN IMMEDIATE;
  // 1. Ownership + lease check
  row = SELECT * FROM wake_intents WHERE id=? AND state='CLAIMED' AND claim_token=?
  if !row OR claim_expires_at < now → ROLLBACK; return CLAIM_LOST

  // 2. Existing receipt?
  receipt = SELECT * FROM wake_evaluation_results WHERE event_id=?

  // 3A. No receipt
  if !receipt:
    INSERT wake_evaluation_results (event_id, wake_intent_id, tenant_bind_key, target_key, result_json, completed_at)
    -- tenant_bind_key must equal wake_intents.tenant_bind_key / marker bind

  // 3B. Receipt exists
  else:
    validate same event_id + tenant_bind_key + target_key contract
    if mismatch → ROLLBACK; fail closed

  // 4. Complete under same claim
  UPDATE wake_intents SET state='COMPLETED', result_ref=..., completed_at=...
    WHERE id=? AND state='CLAIMED' AND claim_token=?
  if changes=0 → ROLLBACK; CLAIM_LOST   // also rolls back receipt insert in same TX

COMMIT;
```

If claim not current at step 1: **no receipt insert**. Stale A cannot publish.

**Crash after COMMIT / lost response:** retry observes `state=COMPLETED` + same `result_ref` → no re-evaluation.

```
CLAIM_FENCED_RESULT_PUBLICATION=YES
STALE_WORKER_RESULT_INSERT_REJECTED=YES
RESULT_AND_COMPLETION_TRANSACTION_DEFINED=YES
RESULT_IDEMPOTENCY_DEFINED=YES
```

Effectively-once **result publication** is defined only with this fenced TX (not with unfenced INSERT-then-COMPLETE).

### Added tests

1. A loses lease; B reclaims; A result publish → rejected/absent.  
2. B publishes result+completion → succeeds.  
3. A late completion → CLAIM_LOST.  
4. Lost response after COMMIT → COMPLETED + same result_ref; no re-eval.  
5. Tenant mismatch cannot publish receipt.

---

## Blocker 3 — SATURATION RECOVERY EVENT-DRIVEN

### Gap in RC1

QUEUE_SATURATED marker could remain unprojected until next CC **restart** even after in-session capacity frees.

### Required property

Capacity becoming available has a bounded **event-driven** path to reconsider durable unprojected Item #8 markers. No polling / setInterval / cron / busy loop / unlimited self-reschedule.

### Revised design

```
wake terminal transition (COMPLETED | FAILED | STALE)
  → requestWakeReconcile()
       // process-local coalesce: if reconcileScheduled skip; else set flag + queueMicrotask/setImmediate once
  → reconcileItem8WakeMarkersOnce(MAX_RECONCILE_PER_PASS)
  → clear reconcileScheduled
  → if new rows projected → requestWakeDrain()  // similarly coalesced via drainScheduled
  → STOP
```

Also allowed: startup one pass; producer projection failure one pass.

`reconcileScheduled` / `drainScheduled` are **reentrancy optimizations only** — durability remains marker + SQLite.

### Backlog > one pass

If eligible markers remain after `MAX_RECONCILE_PER_PASS`:

- audit `WAKE_RECONCILE_BACKLOG`
- stop pass (no infinite loop)
- later terminal event / new intake / startup may request another pass

**Liveness (honest):** durable eventual delivery under bounded event-driven reconciliation, subject to queue capacity and available future reconciliation events. Not immediate guaranteed delivery.

Finite chain bound: one terminal event → ≤1 reconcile pass → ≤1 drain pass (coalesced). No self-rescheduling loop.

```
SATURATION_RECOVERY_TRIGGER_DEFINED=YES
CAPACITY_FREED_RECONCILE_EVENT_DRIVEN=YES
RECONCILE_REQUEST_COALESCED=YES
RECONCILIATION_BOUNDED=YES
QUEUE_CAPACITY_BEHAVIOR_DEFINED=YES
```

### Added tests

1. Queue full → marker persists; no opportunity rollback.  
2. Immediate reconcile while still full → bounded stop.  
3. One wake completes / frees slot → exactly one reconciliation request.  
4. Saturated marker projects after capacity opens.  
5. Projected marker causes bounded drain request.  
6. Multiple simultaneous completions coalesce reconcile request.  
7. Reconcile never uses setInterval/cron/hourly.  
8. `>MAX_RECONCILE_PER_PASS` backlog reports honestly and stops within bound.

---

## REVISED SEQUENCE DIAGRAMS (RC2)

### A. NORMAL PATH (tenant bind durable in marker)

```
HUMAN SUBMITS OPPORTUNITY
  → POST /opportunities/intake (CSRF + requireAuth + C5)
  → tenantBindKeyFromOpts(c5Opts(req))
  → createOpportunityIntake({ fields, wakeContext: { tenantBindKey } })
  → mutateOpportunityStore: project + wakeEvent{eventId, tenantBindKey, targetKey, …}
  → durable JSON save
  → projectWakeIntent → wake_intents.tenant_bind_key = marker.tenantBindKey
  → requestWakeDrain
  → claim (new claim_token)
  → evaluate IN MEMORY
  → BEGIN IMMEDIATE: verify claim → INSERT receipt → COMPLETE → COMMIT
  → writeAudit / recordActivity
```

### B. CRASH AFTER JSON MARKER / BEFORE SQLITE

```
marker durable with eventId + tenantBindKey
  → CC restart
  → reconcileItem8WakeMarkersOnce
  → INSERT wake_intents copying EXACT marker.tenantBindKey (+ eventId, targetKey)
  → drainWakeIntentsOnce → claim → fenced result TX
```

### C. STALE WORKER AFTER RECLAIM

```
A claim_token expired; B new token
  → A BEGIN IMMEDIATE verify claim fails → ROLLBACK → no receipt → CLAIM_LOST
  → B fenced publish succeeds
```

### D. RESULT PUBLICATION FENCED

```
in-memory result
  → single TX: ownership check + INSERT receipt + COMPLETE under claim_token
  → lost response after COMMIT → retry sees COMPLETED + result_ref; no re-eval
```

### E. QUEUE SATURATION → CAPACITY FREED

```
project → QUEUE_SATURATED; marker remains; opportunity kept
  → (optional immediate reconcile while full → bounded stop, still saturated)
  → later: another wake COMPLETED/FAILED/STALE
  → requestWakeReconcile (coalesced one-shot)
  → reconcile projects previously saturated marker(s) up to pass limit
  → requestWakeDrain → claim → evaluate → fenced complete
```

### Other retained paths

Duplicate producer → UNIQUE dedupe / coalesce_count. Tenant mismatch on claim/evaluate/publish → fail closed. Pre-Item8 no marker → never awakened.

---

## REVISED YES DECLARATIONS

```
LOST_WAKE_CRASH_WINDOW_CLOSED=YES
TENANT_BINDING_DEFINED=YES
TENANT_BIND_IN_DURABLE_MARKER=YES
RESTART_RECONSTRUCTS_EXACT_TENANT_BIND=YES
MULTI_TENANT_MISSING_BIND_FAIL_CLOSED=YES
RESULT_IDEMPOTENCY_DEFINED=YES
CLAIM_FENCED_RESULT_PUBLICATION=YES
STALE_WORKER_RESULT_INSERT_REJECTED=YES
RESULT_AND_COMPLETION_TRANSACTION_DEFINED=YES
QUEUE_CAPACITY_BEHAVIOR_DEFINED=YES
SATURATION_RECOVERY_TRIGGER_DEFINED=YES
CAPACITY_FREED_RECONCILE_EVENT_DRIVEN=YES
RECONCILE_REQUEST_COALESCED=YES
RECONCILIATION_BOUNDED=YES
```

`ARCHITECTURE_DECISION_READY` (RC2 hardened).

---

```
HANDOFF FILE: rick/reviews/control-center/RICK_HANDOFF__control-center__agent-wake-triggers__discovery__2026-09-28T20-45-36Z.md
HUMAN ATTENTION REQUIRED: YES
CURRENT STAGE: control-center / agent-wake-triggers / discovery REQUEST_CHANGES_2 repaired awaiting OpenAI re-review
NEXT ACTION: OpenAI Supervisor exact discovery review before any Item #8 implementation
```
