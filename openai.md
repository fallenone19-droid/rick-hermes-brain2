# OpenAI Supervisor Packet — Roadmap Item #8 Agent Wake Triggers (DISCOVERY ONLY)

**Task:** `control_center_agent_wake_triggers_discovery`  
**Roadmap item:** `8`  
**Mode:** DISCOVERY ONLY — no implementation  
**Result:** `PASS`  
**OPENAI_REVIEW:** `REQUEST_CHANGES_4_ADDRESSED`  
**Agent:** Cursor Cloud (Composer)  
**BASE_COMMIT:** `af46aa966bc3a826fe08e5a8fc896b1154fe1234`  
**BRANCH:** `cursor/agent-wake-triggers-discovery-12f1`  
**PR_NUMBER:** `369`  
**MERGED:** `NO`  
**DO_NOT_MERGE:** `YES`  
**AWAITING_OPENAI_BYTE_BINDING_REVIEW:** `YES`

Canonical handoff:

`rick/reviews/control-center/RICK_HANDOFF__control-center__agent-wake-triggers__discovery__2026-09-28T20-45-36Z.md`

Exact review artifact (outside repo; not committed): see STOP packet `EXACT_DIFF_ARTIFACT_*`.

---

## Discovery-only status

```
PRODUCTION_CODE_CHANGES=0
AUTHORITY_EXPANSION=NO
HOURLY_UNATTENDED_POLLING=OFF
BUSINESS_OPERATIONS_GATE=CLOSED
LIVE_AUTHORITY_DECISION_D=NOT_AUTHORIZED
ROADMAP_ITEM_4_STARTED=NO
ROADMAP_ITEM_9_STARTED=NO
ROADMAP_ITEM_10_STARTED=NO
ROADMAP_ITEM_11_STARTED=NO
NO_POLLING_ADDED=YES
MERGED=NO
PRE_ITEM8_INTAKE_WAKES=NO
```

---

## Retained (RC1–RC3)

```
EVENT_NAME=OPPORTUNITY_INTAKE_CREATED
WAKE_AUTHORITY=NONE
CONSUMER_PROCESS_OWNER=Control Center Node process
WAKE_TARGET=cc.wake.opportunity_intake_evaluator.v1
WAKE_TARGET_AUTHORITY=NONE
EXISTING_SAFE_OPPORTUNITY_EVALUATOR=NO
TENANT_BIND_IN_DURABLE_MARKER=YES
CLAIM_FENCED_RESULT_PUBLICATION=YES
SATURATION_RECOVERY_TRIGGER_DEFINED=YES
LOST_WAKE_CRASH_WINDOW_CLOSED=YES
DRAIN_CONTRACT=OPTION_A bounded drain + terminal always requestWakeDrain
MAX_DRAIN_PER_PASS=100
MAX_ACTIVE=1
PENDING_DRAIN_LIVENESS_DEFINED=YES
DRAIN_AND_RECONCILE_RESPONSIBILITIES_SEPARATED=YES
NO_PENDING_STRANDED_BY_COALESCING=YES
CLAIM_ORDER=ORDER BY created_at ASC, id ASC
CROSS_PROCESS_OPPORTUNITY_STORE_LOCKING=PRE_EXISTING_ARCHITECTURE_NOT_EXPANDED_BY_ITEM7
```

---

## REQUEST_CHANGES_4 — Drain reentrancy + restart claim recovery

### Blocker 1 — Drain / reconcile single-flight + MAX_ACTIVE

**Gap:** RC3 cleared `drainScheduled` at drain start with no `drainRunning`. An async-yielding evaluator could allow a second overlapping `drainWakeIntentsOnce`, violating `MAX_ACTIVE=1`.

**Property:** Never two concurrent `drainWakeIntentsOnce` executions in one CC Node process — even if evaluator/DB yields, producers fire, terminals fire, reconcile projects, or callbacks duplicate. Do **not** rely on JS “usually sync.”

**Process-local state (NOT durability):**

```
drainRunning, drainRequested, drainScheduled
reconcileRunning, reconcileRequested, reconcileScheduled
```

Durability remains: Item8 marker + `wake_intents` + `wake_evaluation_results`.

**Drain single-flight (conceptual):**

```
requestWakeDrain():
  if drainRunning: drainRequested=true; return
  if drainScheduled: return
  drainScheduled=true
  queueMicrotask/setImmediate(startDrain)

startDrain():
  drainScheduled=false
  if drainRunning: drainRequested=true; return
  drainRunning=true
  try:
    await/run one bounded drainWakeIntentsOnce()
  finally:
    drainRunning=false
    if drainRequested:
      drainRequested=false
      requestWakeDrain()
    else if eligible work remains:
      requestWakeDrain()
```

**Reconcile single-flight:** same pattern with `reconcileRunning` / `reconcileRequested` / `reconcileScheduled`. No two concurrent `reconcileItem8WakeMarkersOnce` in one process. UNIQUE dedupe is defense-in-depth, not the sole concurrency control.

```
DRAIN_SINGLE_FLIGHT_DEFINED=YES
RECONCILE_SINGLE_FLIGHT_DEFINED=YES
OVERLAPPING_DRAIN_PREVENTED=YES
MAX_ACTIVE_ENFORCED_PROCESS_LEVEL=YES
```

**MAX_ACTIVE=1 at claim level (durable):**

Inside claim `BEGIN IMMEDIATE`:

```
SELECT COUNT(*) FROM wake_intents
 WHERE state='CLAIMED'
   AND claim_expires_at >= now
   AND target_key = 'cc.wake.opportunity_intake_evaluator.v1'
IF count >= 1 → refuse claim (ACTIVE_SLOT_HELD)
ELSE claim next eligible ORDER BY created_at ASC, id ASC
     SET claim_token, claim_owner_instance_id, claim_expires_at, attempt_count+1
```

Guards accidental dual callers, startup races, duplicate callbacks. Not distributed locking — local SQLite transaction on one `app.db`.

```
MAX_ACTIVE_ENFORCED_CLAIM_LEVEL=YES
```

---

### Blocker 2 — Quick restart before lease expiry

**Gap:** CLAIMED with `claim_expires_at = T0+120s`, crash at T0+10s, restart at T0+15s → lease still valid → startup drain cannot reclaim → “on next startup” was overclaimed.

**Source evidence (single-live-consumer analysis):**

| Mechanism | Evidence | Implication |
|---|---|---|
| Electron `app.requestSingleInstanceLock()` | `desktop/.../main.js` | One Electron shell; second quits |
| Port 8788 classify | `port.js` FREE / CANONICAL_HEALTHY→ATTACH / CONFLICT | Intended one listener; ATTACH reuses healthy backend |
| `server.listen(HOST,PORT)` | `server.js` default `127.0.0.1:8788` | Second bind on same port fails (EADDRINUSE) |
| PS1 launcher | `scripts/start-control-center.ps1` | Can start Node independently of Electron |
| `CONTROL_CENTER_DATA_DIR` | `env.js` | Overrideable; multi-port same dataDir is possible if misconfigured |
| No exclusive app.db flock | — | NOT a hard multi-writer lock |

**Conclusion:** Product **intends** one active CC backend for the canonical localhost:8788 + default dataDir. Not a cryptographic exclusivity proof against misconfigured multi-PORT sharing. Slice-1 orphan reclaim is therefore **gated on proven exclusive listen ownership for this boot**.

```
CONSUMER_INSTANCE_OWNERSHIP_DEFINED=YES
  (canonical listen-owner model; orphan reclaim only after exclusive bind success)
```

**Chosen restart contract:**

```
CLAIM_OWNER_FIELD=claim_owner_instance_id
```

On each CC Node boot that will run the wake consumer:

1. Generate fresh opaque `consumer_instance_id` (boot UUID).
2. Run migrations.
3. **Bind** `HOST:PORT` first (or equivalent exclusive ownership proof). If bind fails (EADDRINUSE / attach-to-foreign): this process is **not** the wake consumer owner — do **not** orphan-reclaim; ATTACH mode leaves existing backend as sole consumer.
4. After exclusive listen ownership established: `reconcileItem8WakeMarkersOnce`.
5. **Startup orphan reclaim:** CLAIMED rows where `claim_owner_instance_id != current consumer_instance_id` (or missing/invalid owner under fail-closed policy) → reclaim eligible: new `claim_token`, new `claim_owner_instance_id`, `attempt_count++`, preserve provenance. **Do not wait** for wall-clock lease expiry.
6. `drainWakeIntentsOnce` once (single-flight).
7. Continue serving (listen already held).

**Order note:** Ownership bind / listen must precede orphan reclaim so instance-mismatch reclaim is safe. Prefer: migrations → create server → `listen` success → reconcile → orphan reclaim → drain. (If listen is callback-async, reclaim+drain run in listen success callback before accepting that wake consumer is armed.)

**Why orphan reclaim is safe under this gate:** prior process cannot still hold the same HOST:PORT; ATTACH path does not reclaim; fencing still rejects stale `claim_token`.

**Misconfiguration (two Node processes, different PORT, shared dataDir):** unsupported for Item #8 orphan reclaim; document as operator error; UNIQUE/claim fencing still limit damage; do not claim safety.

```
PROCESS_CRASH_RECOVERY_DEFINED=YES
QUICK_RESTART_BEFORE_LEASE_EXPIRY_DEFINED=YES
PROCESS_CRASH_RECOVERY=
after exclusive listen ownership on new boot: orphan-reclaim prior claim_owner_instance_id CLAIMED rows immediately, then drainOnce
QUICK_RESTART_BEHAVIOR=
same as PROCESS_CRASH_RECOVERY — no wait for old claim_expires_at
```

**Lease still used for:** soft hung evaluator while **same** process remains alive (in-session reclaim only when a drain runs and `claim_expires_at < now`). No timer.

**LEASE_EXPIRY_NO_NEW_EVENT (same process, no drain event):** still dormant until next drain event — unchanged honesty from RC3, for same-instance hung claims only.

---

### Failure cases

| Case | Behavior |
|---|---|
| 1 Hard crash, quick restart before lease expiry | New instance binds → orphan reclaim → drain |
| 2 Graceful shutdown with active claim | Leave CLAIMED; next exclusive boot orphan-reclaims |
| 3 Machine reboot | Same as (1) |
| 4 WSL backend killed; Electron remains | Electron may respawn backend (new instance) → orphan reclaim after bind |
| 5 Duplicate CC launch | Electron second-instance quits; port ATTACH or CONFLICT — no second reclaiming consumer |
| 6 Old process still alive during new launch | Bind fails / ATTACH — new process does **not** orphan-reclaim |
| 7 Startup crashes after orphan reclaim before eval | Row CLAIMED by new instance; next boot orphan-reclaims again; attempt_count++ |
| 8 Claim owner changes across repeated crashes | Each reclaim new token + instance id; attempt ceiling → FAILED |
| 9 Stale old worker returns after reclaim | Dead under exclusive-bind gate; if somehow alive, claim_token fence rejects publish |
| 10 CLAIMED missing/invalid owner metadata | Fail closed: treat as orphan **only** when this process holds exclusive listen; else leave dormant until lease expiry + drain event |

Fencing TX still: verify `claim_token` (+ owner match) + tenant → INSERT receipt → COMPLETE.

---

### Schema discovery add (no migration yet)

```
wake_intents.claim_owner_instance_id TEXT  -- set on every successful claim/reclaim
```

Retained: `claim_token`, `claim_expires_at`. Process boot holds `consumer_instance_id` in memory only.

---

### Revised DELIVERY_SEMANTICS

```
DELIVERY_SEMANTICS=
DURABILITY: Item8 marker (tenantBindKey) + wake_intents + claim-fenced receipts.
DELIVERY ATTEMPTS: at-least-once wake; effectively-once result publication via dedupe
  + claim_token + claim_owner_instance_id + claim-fenced result+COMPLETE TX.
IN_SESSION_PROGRESS: healthy exclusive-listen CC Node + PENDING ⇒ OPTION_A single-flight
  drain (drainRunning/drainRequested); terminal always requestWakeDrain; MAX_ACTIVE=1
  process+claim enforced.
PROCESS-CRASH / QUICK RESTART: new boot after exclusive HOST:PORT ownership → orphan-reclaim
  CLAIMED rows with prior claim_owner_instance_id (no wait for lease wall-clock) → drainOnce.
SAME-PROCESS LEASE EXPIRY: reclaimable on next drain when claim_expires_at < now; no timer;
  dormant if no drain event.
ATTACH / BIND-FAIL: this process is not wake owner — no orphan reclaim.
SATURATION: durable eventual via bounded reconcile+drain; not exactly-once transport; no polling.
```

---

### RC4 future tests (additions)

1–8: drain/reconcile single-flight (running + producer/terminal/reconcile/50× request; successor exact; no overlap).  
9: SQLite claim refuses second active Slice-1 CLAIMED.  
10–12: crash 10s into 120s lease; immediate restart orphan-reclaims once.  
13–14: new claim_token on reclaim; stale token cannot publish.  
15–16: repeated crash attempt_count; max → FAILED.  
17: duplicate launch cannot create two wake consumers under exclusive-listen gate.  
18: malformed owner metadata fail-closed / documented policy.  
19: no timer/polling for lease.  
20: tests=0 cannot PASS.

---

## RC4 success flags

```
DRAIN_SINGLE_FLIGHT_DEFINED=YES
RECONCILE_SINGLE_FLIGHT_DEFINED=YES
MAX_ACTIVE_ENFORCED_PROCESS_LEVEL=YES
MAX_ACTIVE_ENFORCED_CLAIM_LEVEL=YES
OVERLAPPING_DRAIN_PREVENTED=YES
PROCESS_CRASH_RECOVERY_DEFINED=YES
QUICK_RESTART_BEFORE_LEASE_EXPIRY_DEFINED=YES
CONSUMER_INSTANCE_OWNERSHIP_DEFINED=YES
```

`ARCHITECTURE_DECISION_READY` (RC4 closed).

---

## Machine-readable summary

```
TASK=control_center_agent_wake_triggers_discovery
ROADMAP_ITEM=8
RESULT=PASS
OPENAI_REVIEW=REQUEST_CHANGES_4_ADDRESSED
MODE=DISCOVERY_ONLY
BASE_COMMIT=af46aa966bc3a826fe08e5a8fc896b1154fe1234
BRANCH=cursor/agent-wake-triggers-discovery-12f1
PR_NUMBER=369
PRODUCTION_CODE_CHANGES=0
CLAIM_OWNER_FIELD=claim_owner_instance_id
CLAIM_TOKEN_REQUIRED=YES
DRAIN_CONTRACT=OPTION_A + single-flight drainRunning/drainRequested
MAX_DRAIN_PER_PASS=100
MAX_ACTIVE=1
PROCESS_CRASH_RECOVERY=exclusive-listen boot orphan-reclaim then drainOnce
QUICK_RESTART_BEHAVIOR=orphan-reclaim without waiting for lease expiry
CONSUMER_PROCESS_OWNER=Control Center Node process
WAKE_TARGET=cc.wake.opportunity_intake_evaluator.v1
WAKE_TARGET_AUTHORITY=NONE
PRE_ITEM8_INTAKE_WAKES=NO
HOURLY_UNATTENDED_POLLING=OFF
CROSS_PROCESS_OPPORTUNITY_STORE_LOCKING=PRE_EXISTING_ARCHITECTURE_NOT_EXPANDED_BY_ITEM7
OPENAI_MD_COMPLETE=YES
MERGED=NO
READY_FOR_OPENAI_SUPERVISOR=YES
```

```
FINAL_REMOTE_HEAD=a6e982d00ae4ab3567901a62927a2e40263e6836
FINAL_DIFF_HASH=f39b35c1b1eefbc85df32d7e44e355874c8882263a892c4bb6e19b539c584f51
PR_NUMBER=369
FINAL_DIFF_HASH_CANONICALIZATION=sha256(git diff --binary --full-index af46aa966bc3a826fe08e5a8fc896b1154fe1234...CONTENT_TIP)
```

Content tip (pre hash-annotation) above. Post-annotation COMPLETE tip + exact outside-repo diff artifact SHA256 are in the agent STOP packet.

**STOP. DO NOT IMPLEMENT ITEM #8. DO NOT MERGE PR #369.**
