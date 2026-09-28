# OpenAI Supervisor Packet — Roadmap Item #8 Agent Wake Triggers (DISCOVERY ONLY)

**Task:** `control_center_agent_wake_triggers_discovery`  
**Roadmap item:** `8`  
**Mode:** DISCOVERY ONLY — no implementation  
**Result:** `PASS`  
**OPENAI_REVIEW:** `REQUEST_CHANGES_2_ADDRESSED`  
**Agent:** Cursor Cloud (Composer)  
**BASE_COMMIT:** `af46aa966bc3a826fe08e5a8fc896b1154fe1234`  
**BRANCH:** `cursor/agent-wake-triggers-discovery-12f1`  
**PR_NUMBER:** `369`  
**MERGED:** `NO`  
**DO_NOT_MERGE:** `YES`  
**AWAITING_OPENAI_RE_REVIEW:** `YES`

Canonical handoff (updated in place):

`rick/reviews/control-center/RICK_HANDOFF__control-center__agent-wake-triggers__discovery__2026-09-28T20-45-36Z.md`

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
ARBITRARY_SHELL_ADDED=NO
ARBITRARY_POWERSHELL_ADDED=NO
AUTO_MERGE_ADDED=NO
MERGED=NO
PRE_ITEM8_INTAKE_WAKES=NO
```

PR #369 still changes **only** `openai.md` + the one discovery handoff.

---

## Retained direction (RC1 + Slice-1)

```
EVENT_NAME=OPPORTUNITY_INTAKE_CREATED
WAKE_AUTHORITY=NONE
CONSUMER_PROCESS_OWNER=Control Center Node process
WAKE_TARGET=cc.wake.opportunity_intake_evaluator.v1
WAKE_TARGET_AUTHORITY=NONE
EXISTING_SAFE_OPPORTUNITY_EVALUATOR=NO
CURSOR_CLOUD_REQUIRED=NO
HOURLY_UNATTENDED_POLLING=OFF
AUTHORITY_EXPANSION=NO
CROSS_PROCESS_OPPORTUNITY_STORE_LOCKING=PRE_EXISTING_ARCHITECTURE_NOT_EXPANDED_BY_ITEM7
```

Forbidden: spend, publish, task create, live research, shell, PowerShell, merge, Decision D, BOG, security policy, destructive external, polling/timer/daemon, custom FS lock revival.

---

## REQUEST_CHANGES_2 — three remaining blockers resolved

### Blocker 1 — Recovery-safe tenant bind in durable marker

**RC1 gap:** tenant_bind_key applied only at SQLite projection from live HTTP → crash before projection loses tenant forever.

**Revised property:** every field needed to reconstruct the wake intent after the producer/outbox crash window is durable in the **same** `mutateOpportunityStore` mutation as the Item #8 marker — including `tenantBindKey`.

```
HTTP requireAuth → bindCcRequestTenant → c5Opts(req)
  → tenantBindKeyFromOpts(c5Opts(req))   // trusted opaque bind ONLY
  → createOpportunityIntake({
       ...formFields,                    // NEVER include tenant from form
       wakeContext: { tenantBindKey }    // opaque, server-validated
     })
  → mutateOpportunityStore writes project + intake.wakeEvent IN ONE mutation
```

**Minimum durable marker:**

```
intake.wakeEvent = {
  schemaVersion: 1,
  item8WakeEnabled: true,
  eventId,                              // stable uuid
  eventType: "OPPORTUNITY_INTAKE_CREATED",
  targetKey: "cc.wake.opportunity_intake_evaluator.v1",  // code constant, NOT form text
  tenantBindKey,                        // copy of trusted opaque bind
  createdAt
}
```

| Rule | Value |
|---|---|
| Tenant source | Trusted C5 only (`tenantBindKeyFromOpts`); never body/query/form |
| targetKey | Code constant at producer; never intake text |
| MULTI missing/invalid bind | **FAIL CLOSED** before JSON mutation |
| SINGLE_OPERATOR | `LEGACY_UNBOUND:` allowed (proven current C5 policy) |
| Reconciler | **copies** `wakeEvent.tenantBindKey` into `wake_intents.tenant_bind_key` — never invents, never empties, never substitutes current caller tenant |
| Wrong/mutated marker bind | fail closed on reconcile/project |

```
TENANT_BIND_IN_DURABLE_MARKER=YES
RESTART_RECONSTRUCTS_EXACT_TENANT_BIND=YES
MULTI_TENANT_MISSING_BIND_FAIL_CLOSED=YES
LOST_WAKE_CRASH_WINDOW_CLOSED=YES
TENANT_BINDING_DEFINED=YES
```

Engine receives only an opaque string bind for wake provenance — **no** raw HTTP/session objects.

---

### Blocker 2 — Claim-fenced result publication

**RC1 gap:** evaluate → INSERT receipt → COMPLETE left a window where stale Worker A could INSERT `wake_evaluation_results` after losing the lease.

**Revised property:** a stale worker cannot create, replace, or finalize the authoritative evaluation receipt. Receipt publication + wake completion are bound to **current claim ownership** in one SQLite transaction.

```
PREFERRED:
  compute evaluation IN MEMORY (outside write TX — do not hold SQLite lock across eval)

THEN:
BEGIN IMMEDIATE;
  1. Verify wake_intents: id=? AND state='CLAIMED' AND claim_token=?
     AND claim_expires_at still valid (policy: reject if expired)
  2. SELECT wake_evaluation_results WHERE event_id=?
  3A. No receipt + claim current → INSERT receipt (event_id, tenant_bind_key, target, result_json, …)
  3B. Receipt exists → validate same event/tenant/target contract; reuse
  4. UPDATE wake_intents SET state='COMPLETED', result_ref=…
       WHERE id=? AND state='CLAIMED' AND claim_token=?
  If step 1 or 4 fails → ROLLBACK; no receipt insert (or no new insert); CLAIM_LOST
COMMIT;
```

| Interleaving | Outcome |
|---|---|
| A loses lease; B reclaims; A publishes | A INSERT rejected / absent (`CLAIM_LOST`) |
| B publishes result+completion | succeeds |
| A late COMPLETE | `CLAIM_LOST` |
| COMMIT then lost response | retry sees COMPLETED + same `result_ref`; no re-eval |
| Tenant mismatch | cannot publish receipt |

```
CLAIM_FENCED_RESULT_PUBLICATION=YES
STALE_WORKER_RESULT_INSERT_REJECTED=YES
RESULT_AND_COMPLETION_TRANSACTION_DEFINED=YES
RESULT_IDEMPOTENCY_DEFINED=YES
```

---

### Blocker 3 — Saturation recovery is event-driven

**RC1 gap:** QUEUE_SATURATED marker could wait until next CC restart even after capacity frees in-session.

**Revised property:** when capacity may open, a **bounded event-driven** path reconsiders unprojected Item #8 markers. No polling / setInterval / cron / busy loop / unlimited self-reschedule.

```
wake terminal transition (COMPLETED | FAILED | STALE)
  → requestWakeReconcile()          // coalesced; ≤1 queued setImmediate/queueMicrotask
  → reconcileItem8WakeMarkersOnce(MAX_RECONCILE_PER_PASS)
  → if any new rows projected → requestWakeDrain()
  → STOP                            // does NOT auto-reschedule itself forever
```

Also: startup once; after producer projection failure once.

Process-local flags `reconcileScheduled` / `drainScheduled` = reentrancy coalescing only — **not** durability.

**Backlog > MAX_RECONCILE_PER_PASS:** audit `WAKE_RECONCILE_BACKLOG`; stop pass; next terminal event / new intake / startup may request another pass. Honest liveness:

```
DELIVERY_SEMANTICS=
durable eventual delivery under bounded event-driven reconciliation,
subject to queue capacity and available future reconciliation events;
at-least-once wake delivery + effectively-once evaluation result publication
via stable event/dedupe identity + claim-token fencing + claim-fenced result transaction
+ durable Item8 marker reconciliation
```

**Not** “immediate guaranteed delivery.” **Not** exactly-once transport.

```
SATURATION_RECOVERY_TRIGGER_DEFINED=YES
CAPACITY_FREED_RECONCILE_EVENT_DRIVEN=YES
RECONCILE_REQUEST_COALESCED=YES
RECONCILIATION_BOUNDED=YES
QUEUE_CAPACITY_BEHAVIOR_DEFINED=YES
```

Constants (unchanged proposal): `MAX_PENDING=100`, `MAX_ACTIVE=1`, `MAX_ATTEMPTS=5`, `LEASE_DURATION_MS=120000`, `MAX_PAYLOAD_BYTES=8192`, `MAX_RECONCILE_PER_PASS=50`. Saturated: keep opportunity + marker; no rollback.

---

## Revised declarations (YES only after RC2)

```
LOST_WAKE_CRASH_WINDOW_CLOSED=YES
TENANT_BINDING_DEFINED=YES
TENANT_BIND_IN_DURABLE_MARKER=YES
RESTART_RECONSTRUCTS_EXACT_TENANT_BIND=YES
RESULT_IDEMPOTENCY_DEFINED=YES
CLAIM_FENCED_RESULT_PUBLICATION=YES
QUEUE_CAPACITY_BEHAVIOR_DEFINED=YES
SATURATION_RECOVERY_TRIGGER_DEFINED=YES
```

---

## Architecture map

```
Electron startBackend → CC Node server.js + app.db
  createOpportunityIntake(wakeContext.tenantBindKey)
    → JSON marker (eventId + tenantBindKey + targetKey) atomic with opportunity
    → project → wake_intents
    → requestWakeDrain → drainWakeIntentsOnce
    → claim (claim_token)
    → evaluate in memory
    → BEGIN IMMEDIATE: fence + INSERT receipt + COMPLETE
    → on terminal: requestWakeReconcile (coalesced) → maybe drain
  startup: reconcileOnce → drainOnce
```

---

## Authority / walls

```
TRIGGER=human-bound authenticated CC intake
WAKE=NONE
EVALUATION=NONE (read + claim-fenced receipt)
ACTION=existing gates only
```

BOG CLOSED · Decision D NOT_AUTHORIZED · HOURLY OFF · Items #4/#9/#10/#11 not started.

---

## Expanded future tests (RC2 additions)

**Tenant recovery:** marker saved, SQLite never inserted, HTTP gone → restart reconcile reproduces **exact** original `tenant_bind_key`; wrong/mutated marker bind fails closed.

**Claim-fenced receipt:** A loses lease → A result INSERT rejected; B publishes OK; A late COMPLETE = CLAIM_LOST; lost response after COMMIT → COMPLETED + same result_ref, no re-eval; tenant mismatch cannot publish.

**Saturation:** queue full → marker persists; reconcile while full stops bounded; one COMPLETE frees slot → exactly one reconcile request; saturated marker projects; drain requested; multi-completions coalesce; no setInterval/cron/hourly; backlog > pass audits and stops.

Plus prior RC1 matrix (29) retained.

---

## Crash diagrams (summary)

**A Normal:** HTTP C5 bind → opaque wakeContext → JSON marker with tenantBindKey → project → drain → claim → in-memory eval → fenced receipt+COMPLETE TX → audit.

**B Crash after JSON / before SQLite:** restart reconcile copies marker.eventId + marker.tenantBindKey exactly → project → drain.

**C Stale after reclaim:** A cannot INSERT receipt; CLAIM_LOST.

**D Result publication:** receipt + COMPLETED one fenced TX under current claim_token.

**E Saturation:** marker waits; terminal event → one coalesced reconcile → project → drain.

---

## Unresolved debt (unchanged)

```
CROSS_PROCESS_OPPORTUNITY_STORE_LOCKING=
PRE_EXISTING_ARCHITECTURE_NOT_EXPANDED_BY_ITEM7
```

≠ producer/outbox atomicity (closed by marker+tenant+reconcile). Do not revive FS locks.

---

## Machine-readable summary

```
TASK=control_center_agent_wake_triggers_discovery
ROADMAP_ITEM=8
RESULT=PASS
OPENAI_REVIEW=REQUEST_CHANGES_2_ADDRESSED
MODE=DISCOVERY_ONLY
BASE_COMMIT=af46aa966bc3a826fe08e5a8fc896b1154fe1234
BRANCH=cursor/agent-wake-triggers-discovery-12f1
PR_NUMBER=369
PRODUCTION_CODE_CHANGES=0
TENANT_BIND_IN_DURABLE_MARKER=YES
RESTART_RECONSTRUCTS_EXACT_TENANT_BIND=YES
CLAIM_FENCED_RESULT_PUBLICATION=YES
SATURATION_RECOVERY_TRIGGER_DEFINED=YES
LOST_WAKE_CRASH_WINDOW_CLOSED=YES
DELIVERY_SEMANTICS=durable eventual under bounded event-driven reconcile; at-least-once wake + effectively-once claim-fenced result publication
CONSUMER_PROCESS_OWNER=Control Center Node process
WAKE_TARGET=cc.wake.opportunity_intake_evaluator.v1
WAKE_TARGET_AUTHORITY=NONE
EXISTING_SAFE_OPPORTUNITY_EVALUATOR=NO
PRE_ITEM8_INTAKE_WAKES=NO
HOURLY_UNATTENDED_POLLING=OFF
CROSS_PROCESS_OPPORTUNITY_STORE_LOCKING=PRE_EXISTING_ARCHITECTURE_NOT_EXPANDED_BY_ITEM7
OPENAI_MD_COMPLETE=YES
MERGED=NO
READY_FOR_OPENAI_SUPERVISOR=YES
```

```
FINAL_REMOTE_HEAD=e003bd72bac836329571bf15be31e1ed136b1970
FINAL_DIFF_HASH=5f000e29ca378627ffca1b89f19338eb39befe5c2f02649acee3a53f805e312c
PR_NUMBER=369
```

Content tip (pre hash-annotation) above. Post-annotation COMPLETE tip + COMPLETE diff hash are in the agent STOP packet after the hash-fill commit lands.

**STOP. DO NOT IMPLEMENT ITEM #8. DO NOT MERGE PR #369.**
