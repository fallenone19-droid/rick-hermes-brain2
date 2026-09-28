# RICK HANDOFF — Control Center Agent Wake Triggers — DISCOVERY ONLY (Roadmap Item #8)

```
STAGE_ID=control-center
RUN_ID=agent-wake-triggers-discovery
TIMESTAMP=2026-09-28T20-45-36Z
ROADMAP_ITEM=8
RESULT=PASS
OPENAI_REVIEW=REQUEST_CHANGES_4_ADDRESSED
HUMAN_ATTENTION_REQUIRED=YES
BASE_COMMIT=af46aa966bc3a826fe08e5a8fc896b1154fe1234
BRANCH=cursor/agent-wake-triggers-discovery-12f1
PR_NUMBER=369
FINAL_REMOTE_HEAD=a6e982d00ae4ab3567901a62927a2e40263e6836
FINAL_DIFF_HASH=f39b35c1b1eefbc85df32d7e44e355874c8882263a892c4bb6e19b539c584f51
NOTE=FINAL_* above = pre-annotation content tip (REQUEST_CHANGES_4). COMPLETE tip + COMPLETE artifact hash are in the agent STOP packet. Canonicalization: sha256 of `git diff --binary --full-index af46aa9...CONTENT_TIP`.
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
DRAIN_AND_RECONCILE_RESPONSIBILITIES_SEPARATED=YES
NO_PENDING_STRANDED_BY_COALESCING=YES
DRAIN_SINGLE_FLIGHT_DEFINED=YES
RECONCILE_SINGLE_FLIGHT_DEFINED=YES
MAX_ACTIVE_ENFORCED_PROCESS_LEVEL=YES
MAX_ACTIVE_ENFORCED_CLAIM_LEVEL=YES
OVERLAPPING_DRAIN_PREVENTED=YES
PROCESS_CRASH_RECOVERY_DEFINED=YES
QUICK_RESTART_BEFORE_LEASE_EXPIRY_DEFINED=YES
CONSUMER_INSTANCE_OWNERSHIP_DEFINED=YES
CLAIM_OWNER_FIELD=claim_owner_instance_id
CLAIM_TOKEN_REQUIRED=YES
CROSS_PROCESS_OPPORTUNITY_STORE_LOCKING=PRE_EXISTING_ARCHITECTURE_NOT_EXPANDED_BY_ITEM7
```

**Mode:** DISCOVERY ONLY. No production JS/TS/PowerShell/schema/config.  
**Repairs:** RC1 + RC2 + RC3 + **RC4** (drain reentrancy + restart claim recovery). Prior tips ≠ approval.

Exact base→tip review artifact is generated **outside** the repo (see STOP / openai.md). Not committed.

---

## Slice-1 retained summary (RC1–RC3)

- **Trigger:** `OPPORTUNITY_INTAKE_CREATED` with immutable `intake.wakeEvent` including `tenantBindKey` + `targetKey` + `eventId` in same JSON mutation.
- **Owner:** Control Center Node (Electron/`start-control-center.ps1`); not CLI/Cursor Cloud.
- **Projection:** SQLite `wake_intents`; reconcile discovers missing intents; drain consumes existing.
- **Drain:** OPTION_A `MAX_DRAIN_PER_PASS=100`; terminal always `requestWakeDrain`; order `created_at ASC, id ASC`.
- **Result:** claim-fenced receipt+COMPLETE TX; stale token rejected.
- **Evaluator:** `EXISTING_SAFE_OPPORTUNITY_EVALUATOR=NO` → `cc.wake.opportunity_intake_evaluator.v1` authority NONE.
- **Poison:** PENDING retry until `MAX_ATTEMPTS=5` → FAILED terminal; touched-set; does not block queue.
- **Walls:** BOG CLOSED; Decision D NOT_AUTHORIZED; HOURLY OFF; Items 4/9/10/11 not started.
- **Debt:** opportunity dual-writer locking unchanged / not solved.

Constants: `MAX_PENDING=100`, `MAX_ACTIVE=1`, `MAX_ATTEMPTS=5`, `LEASE_DURATION_MS=120000`, `MAX_PAYLOAD_BYTES=8192`, `MAX_RECONCILE_PER_PASS=50`, `MAX_DRAIN_PER_PASS=100`.

---

# REQUEST_CHANGES_4

## Blocker 1 — Drain reentrancy / MAX_ACTIVE=1

### Gap

RC3 set `drainScheduled=false` at drain start with no exclusive `drainRunning`. If evaluation yields asynchronously, another `requestWakeDrain` could schedule a second overlapping `drainWakeIntentsOnce`, violating `MAX_ACTIVE=1`.

### Required property

Never two concurrent `drainWakeIntentsOnce()` executions in one CC Node process — even under async eval, DB yield, producer/terminal/reconcile storms, duplicate callbacks. **Do not** rely on JavaScript synchrony.

### Process-local state machine (not durable)

```
drainRunning, drainRequested, drainScheduled
reconcileRunning, reconcileRequested, reconcileScheduled
```

Flags are reentrancy only. Durability = marker + `wake_intents` + `wake_evaluation_results`.

```
requestWakeDrain():
  if drainRunning: drainRequested=true; return
  if drainScheduled: return
  drainScheduled=true
  queue one async startDrain

startDrain():
  drainScheduled=false
  if drainRunning: drainRequested=true; return
  drainRunning=true
  try:
    run/await one bounded drainWakeIntentsOnce()
  finally:
    drainRunning=false
    if drainRequested:
      drainRequested=false
      requestWakeDrain()
    else if eligible remain:
      requestWakeDrain()
```

**Reconcile:** identical single-flight with `reconcileRunning` / `reconcileRequested` / `reconcileScheduled`. No concurrent `reconcileItem8WakeMarkersOnce` in one process. SQLite UNIQUE remains defense-in-depth only.

```
DRAIN_SINGLE_FLIGHT_DEFINED=YES
RECONCILE_SINGLE_FLIGHT_DEFINED=YES
OVERLAPPING_DRAIN_PREVENTED=YES
MAX_ACTIVE_ENFORCED_PROCESS_LEVEL=YES
```

### MAX_ACTIVE=1 claim-level (durable)

In claim `BEGIN IMMEDIATE`:

```
COUNT CLAIMED WHERE claim_expires_at >= now
  AND target_key='cc.wake.opportunity_intake_evaluator.v1'
IF count >= 1 → refuse claim (ACTIVE_SLOT_HELD)
ELSE claim next eligible (PENDING or expired-CLAIMED; attempt_count < MAX)
     ORDER BY created_at ASC, id ASC
     SET claim_token, claim_owner_instance_id=<current>, claim_expires_at, attempt_count+1
```

Protects against accidental dual callers / races without distributed locks.

```
MAX_ACTIVE_ENFORCED_CLAIM_LEVEL=YES
```

---

## Blocker 2 — Process restart before claim lease expiry

### Gap

CLAIMED `claim_expires_at=T0+120s`, crash T0+10s, restart T0+15s → lease still valid → startup cannot reclaim under “expires only” rule → RC3 `PROCESS_CRASH_RECOVERY=on next startup` overclaimed.

### Single-live-consumer evidence

| Source | Finding |
|---|---|
| `main.js` `requestSingleInstanceLock` | One Electron shell; `!gotTheLock` → quit |
| `port.js` FREE / CANONICAL_HEALTHY→ATTACH / CONFLICT | One intended listener on 8788; ATTACH reuses healthy backend; never kill foreign |
| `server.js` `listen(127.0.0.1,8788)` | Second same-port bind fails |
| `start-control-center.ps1` | Independent Node start possible |
| `env.js` `CONTROL_CENTER_DATA_DIR` | Overrideable; misconfigured multi-PORT + shared dataDir possible |
| No app.db exclusive flock | Not a hard multi-writer proof |

**Product intent:** one active CC backend for canonical localhost:8788 + dataDir. **Not** absolute proof against misconfiguration. Orphan reclaim therefore **requires exclusive listen ownership for this boot**.

```
CONSUMER_INSTANCE_OWNERSHIP_DEFINED=YES
CLAIM_OWNER_FIELD=claim_owner_instance_id
```

### Startup sequence (exact)

```
new CC Node boot
  → generate consumer_instance_id (opaque UUID, process memory)
  → loadEnvFile + runMigrations
  → create HTTP server; listen(HOST,PORT)
       SUCCESS = exclusive ownership for this wake consumer
       FAIL / ATTACH-to-foreign = NOT wake owner → no orphan reclaim; exit wake-consumer arming
  → (on listen success)
       reconcileItem8WakeMarkersOnce()
       orphanReclaimPriorInstanceClaims()
         // CLAIMED where claim_owner_instance_id != current (or invalid owner under fail-closed)
         // new claim_token + claim_owner_instance_id; attempt_count++; no wait for lease wall-clock
       drainWakeIntentsOnce()  // single-flight
  → serve requests
```

Listen ownership **before** orphan reclaim. Prefer reclaim+drain in listen-success path.

### Recovery declarations

```
PROCESS_CRASH_RECOVERY=
after exclusive listen ownership on new boot: orphan-reclaim prior claim_owner_instance_id
CLAIMED rows immediately, then drainOnce

QUICK_RESTART_BEHAVIOR=
same — no wait for old claim_expires_at

PROCESS_CRASH_RECOVERY_DEFINED=YES
QUICK_RESTART_BEFORE_LEASE_EXPIRY_DEFINED=YES
```

Same-process hung claim (owner still alive): still needs lease expiry **observed by a drain** (no timer). `LEASE_EXPIRY_NO_NEW_EVENT` dormancy remains for that narrower case only.

### Failure cases

1. Hard crash + quick restart → orphan reclaim after bind.  
2. Graceful shutdown mid-claim → next exclusive boot orphan-reclaims.  
3. Machine reboot → (1).  
4. WSL backend killed → respawned backend new instance → orphan reclaim after bind.  
5. Duplicate Electron → second quits; ATTACH/CONFLICT — no second reclaiming consumer.  
6. Old process still alive → bind fails / ATTACH → **no** orphan reclaim by new process.  
7. Crash after orphan reclaim before eval → next boot reclaim again; attempt++.  
8. Repeated crashes → attempt ceiling → FAILED.  
9. Stale worker after reclaim → dead under bind gate; token fence rejects publish.  
10. Missing/invalid owner metadata → fail closed: orphan reclaim **only** if this process holds exclusive listen; else dormant until lease+drain.

Fencing unchanged: `BEGIN IMMEDIATE` verify claim_token (+ owner) + tenant → INSERT receipt → COMPLETE.

### Schema (discovery only)

Add `claim_owner_instance_id TEXT` on `wake_intents` (set every claim/reclaim). No migration in this PR.

---

## Revised DELIVERY_SEMANTICS

```
DELIVERY_SEMANTICS=
DURABILITY: Item8 marker (tenantBindKey) + wake_intents + claim-fenced receipts.
DELIVERY ATTEMPTS: at-least-once wake; effectively-once result publication via dedupe
  + claim_token + claim_owner_instance_id + claim-fenced result+COMPLETE TX.
IN_SESSION_PROGRESS: exclusive-listen CC Node + PENDING ⇒ OPTION_A single-flight drain
  (drainRunning/drainRequested); terminal always requestWakeDrain; MAX_ACTIVE=1 at
  process + claim levels.
PROCESS-CRASH / QUICK RESTART: exclusive HOST:PORT ownership on new boot → orphan-reclaim
  prior claim_owner_instance_id CLAIMED (no lease wait) → drainOnce.
SAME-PROCESS LEASE EXPIRY: reclaimable when a drain sees claim_expires_at < now; no timer;
  dormant without a drain event.
ATTACH / BIND-FAIL: not wake owner — no orphan reclaim.
SATURATION: durable eventual; not exactly-once transport; no polling/cron/hourly.
```

---

## RC4 tests (future)

1. Drain running + producer `requestWakeDrain` → no second concurrent drain.  
2. Drain running + terminal request → successor recorded, no overlap.  
3. Drain running + reconcile projects → no overlapping drain.  
4. 50× `requestWakeDrain` → MAX_ACTIVE stays 1.  
5. Pass exits → exactly one successor if requested/eligible.  
6. No successor → stop.  
7. Reconcile single-flight under multi `requestWakeReconcile`.  
8. Accidental dual drain callers → process guard.  
9. DB claim refuses second active Slice-1 CLAIMED.  
10–12. Crash 10s into 120s lease; immediate restart orphan-reclaims once.  
13–14. New claim_token; stale cannot publish.  
15–16. Repeated crash attempt_count; max → FAILED.  
17. Duplicate launch cannot create two wake consumers under exclusive-listen gate.  
18. Malformed owner metadata fail-closed / documented.  
19. No timer/polling for lease.  
20. tests=0 cannot PASS.

---

## Existing wake inventory (brief; unchanged)

Orchestrator wake-ledger / automation-loop; Night Shift DISARMED; CC HTTP; chat_requests claim analog; no CC wake outbox today; intake data-only; HOURLY OFF.

---

## Future files (unchanged list + RC4)

| Path | Change |
|---|---|
| `wake-intents.js` **NEW** | single-flight flags; claim with owner+MAX_ACTIVE; orphan reclaim |
| `opportunity-engine.js` | marker + wakeContext.tenantBindKey |
| `server.js` | boot listen→reconcile→orphan→drain; route project+drain |
| `wake-opportunity-evaluator.js` **NEW** | eval only |
| migrations | wake_intents (+ claim_owner_instance_id) + wake_evaluation_results |

Do not modify BOG/Decision D, Night Shift arming, custom FS lock, Items 4/9/10/11.

---

```
HANDOFF FILE: rick/reviews/control-center/RICK_HANDOFF__control-center__agent-wake-triggers__discovery__2026-09-28T20-45-36Z.md
HUMAN ATTENTION REQUIRED: YES
CURRENT STAGE: control-center / agent-wake-triggers / discovery REQUEST_CHANGES_4 repaired awaiting exact OpenAI byte-binding review
NEXT ACTION: Provide PR369-final-exact.diff to OpenAI Supervisor for exact review
```
