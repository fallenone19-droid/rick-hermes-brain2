# OpenAI Supervisor Packet — Roadmap Item #8 Agent Wake Triggers (DISCOVERY ONLY)

**Task:** `control_center_agent_wake_triggers_discovery`  
**Roadmap item:** `8`  
**Mode:** DISCOVERY ONLY — no implementation  
**Result:** `PASS`  
**OPENAI_REVIEW:** `REQUEST_CHANGES_3_ADDRESSED`  
**Agent:** Cursor Cloud (Composer)  
**BASE_COMMIT:** `af46aa966bc3a826fe08e5a8fc896b1154fe1234`  
**BRANCH:** `cursor/agent-wake-triggers-discovery-12f1`  
**PR_NUMBER:** `369`  
**MERGED:** `NO`  
**DO_NOT_MERGE:** `YES`  
**AWAITING_OPENAI_RE_REVIEW:** `YES`

Canonical handoff:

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
NO_POLLING_ADDED=YES
```

PR #369 still changes **only** `openai.md` + the one discovery handoff.

---

## Retained (RC1 + RC2)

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
CURSOR_CLOUD_REQUIRED=NO
CROSS_PROCESS_OPPORTUNITY_STORE_LOCKING=PRE_EXISTING_ARCHITECTURE_NOT_EXPANDED_BY_ITEM7
```

---

## REQUEST_CHANGES_3 — DRAIN LIVENESS CONTRACT

### Chosen design: OPTION A — BOUNDED DRAIN PASS (+ terminal successor drain)

```
DRAIN_CONTRACT=
OPTION_A bounded drainWakeIntentsOnce: claim/evaluate/finalize ≤ MAX_DRAIN_PER_PASS
eligible rows serially (MAX_ACTIVE=1); hard stop conditions; if eligible remain
after pass → one coalesced successor requestWakeDrain; every wake terminal also
requestWakeDrain (coalesced) so existing PENDING never depends on new projection
```

```
MAX_DRAIN_PER_PASS=100
MAX_PENDING=100
MAX_ACTIVE=1
MAX_ATTEMPTS=5
```

`MAX_DRAIN_PER_PASS=MAX_PENDING` so one healthy drain invocation can clear the entire capacity-bound queue. Successor drain covers rows that become eligible mid-pass (new projections / reclamations) without an unbounded loop: at most one successor schedule per completed pass.

### Exact failure case (A,B,C PENDING; coalesced drain) — RESOLVED

```
T0 A,B,C PENDING
T1 three requestWakeDrain coalesce → one drainWakeIntentsOnce
T2–T4 pass claims A → eval → fenced COMPLETE; then B; then C (same pass, serial)
T5 no eligible → STOP (no reschedule)
```

B does **not** wait for reconcile. B is consumed by **DRAIN**, not RECONCILE.

### Invariant (must stay distinct)

```
RECONCILE_DISCOVERS_MISSING_INTENTS   // marker → missing wake_intents row
DRAIN_CONSUMES_EXISTING_INTENTS       // PENDING / reclaimable CLAIMED → claim/eval/finalize
```

Existing SQLite PENDING **must not** depend on reconciliation creating another row.

### RC2 terminal wording — REVISED

```
wake terminal (COMPLETED | FAILED | STALE)
  → requestWakeReconcile()   // markers only; may project new rows
  → requestWakeDrain()       // ALWAYS — progresses existing PENDING (RC3 fix)
```

If reconcile projects zero while B,C already PENDING: drain still runs (coalesced) and consumes them.

```
EXISTING_PENDING_DOES_NOT_REQUIRE_NEW_PROJECTION=YES
NO_PENDING_STRANDED_BY_COALESCING=YES
PENDING_DRAIN_LIVENESS_DEFINED=YES
```

---

### Scheduler matrix

| Symbol | Owner | Max work | Coalesce flag | Durable state | Stop | Schedules it | May schedule after |
|---|---|---|---|---|---|---|---|
| `requestWakeDrain` | CC Node | schedules ≤1 async one-shot | `drainScheduled` | none (flag only) | already scheduled | producer project OK; terminal; drain successor; reconcile if projected>0; startup | → `drainWakeIntentsOnce` |
| `drainWakeIntentsOnce` | CC Node | ≤`MAX_DRAIN_PER_PASS` full claim lifecycles | clears `drainScheduled` at start | wake_intents / receipts | no eligible; pass max; shutdown; circuit breaker | via `requestWakeDrain` microtask | if eligible remain → one `requestWakeDrain`; does **not** call reconcile by default |
| `requestWakeReconcile` | CC Node | schedules ≤1 async one-shot | `reconcileScheduled` | none (flag only) | already scheduled | terminal; projection failure; startup | → `reconcileItem8WakeMarkersOnce` |
| `reconcileItem8WakeMarkersOnce` | CC Node | ≤`MAX_RECONCILE_PER_PASS` marker→INSERT OR IGNORE | clears flag at start | markers + wake_intents | pass max / no missing | via `requestWakeReconcile` | if projected>0 → `requestWakeDrain`; backlog audited; **no** self-reschedule forever |

**No cyclic unlimited scheduler.** Allowed causal chain:

```
terminal → reconcile (once) + drain (once)
drain pass incomplete → successor drain (once)
reconcile projected>0 → drain (once)
```

Each edge is coalesced one-shot async (`setImmediate`/`queueMicrotask`). Never same-stack recursion. Finite PENDING ≤ MAX_PENDING ⇒ finite scheduled work.

```
DRAIN_BOUNDED=YES
DRAIN_AND_RECONCILE_RESPONSIBILITIES_SEPARATED=YES
```

---

### Claim order (Slice-1)

```
CLAIM_ORDER=ORDER BY created_at ASC, id ASC
```

Eligible rows:

- `state='PENDING' AND attempt_count < MAX_ATTEMPTS`
- OR `state='CLAIMED' AND claim_expires_at < now AND attempt_count < MAX_ATTEMPTS` (reclaim)

Within one `drainWakeIntentsOnce` pass: each `id` claimed **at most once** (process-local touched set) so a soft-failed poison cannot spin the same pass.

---

### Poison / MAX_ATTEMPTS

```
MAX_ATTEMPT_BEHAVIOR=
On soft evaluator failure: release to PENDING with attempt_count already
incremented at claim, last_error set; FAILED is NOT used yet.
When attempt_count would exceed MAX_ATTEMPTS (claim finds attempt_count >= MAX
or fail path reaches ceiling): set state=FAILED (terminal), audit, continue
drain to next eligible row. No further automatic claim of that row.
```

No extra states (`FAILED_RETRYABLE` represented as PENDING + attempt_count). Poison A cannot block healthy B: same pass continues after A’s fail/terminal; ordering still serves B.

```
POISON_WORK_DOES_NOT_BLOCK_QUEUE=YES
```

---

### Claim-lease recovery (honest, no timer)

| Case | Behavior |
|---|---|
| Soft evaluator failure / timeout **inside eval call** | Immediate bounded fail → PENDING or FAILED; terminal → `requestWakeDrain` |
| Process crash / hard hang of CC Node | `PROCESS_CRASH_RECOVERY=on next Control Center startup` (reconcileOnce + drainOnce; expired CLAIMED reclaimable) |
| Lease expired, process healthy, **no** new drain/reconcile/producer event | `LEASE_EXPIRY_NO_NEW_EVENT_BEHAVIOR=CLAIMED row remains until next drain invocation or restart; no clock-watcher; no timer` |

Expired CLAIMED becomes reclaimable when a **drain** selects eligibility (`claim_expires_at < now`). Events that start such a drain: producer project, wake terminal, drain successor, startup, reconcile that projected>0. **No** setInterval lease poller.

```
CLAIM_LEASE_RECOVERY_SEMANTICS_DEFINED=YES
PROCESS_CRASH_RECOVERY=on next Control Center startup
LEASE_EXPIRY_NO_NEW_EVENT_BEHAVIOR=dormant until next drain event or restart
```

---

### Drain pass algorithm (precise)

```
drainWakeIntentsOnce():
  drainScheduled = false
  touched = ∅
  for i in 1..MAX_DRAIN_PER_PASS:
    BEGIN IMMEDIATE claim next eligible NOT IN touched
      ORDER BY created_at ASC, id ASC
      (PENDING or expired-CLAIMED; attempt_count < MAX; MAX_ACTIVE=1)
    if none: return STOP_EMPTY
    touched.add(id)
    COMMIT claim
    evaluate IN MEMORY (bounded eval timeout → soft fail; no SQLite held)
    BEGIN IMMEDIATE claim-fenced receipt+COMPLETE  OR  soft→PENDING/FAILED
    COMMIT
  if eligible remain: requestWakeDrain()  // one successor
  else: STOP
```

Not a busy loop: hard max iterations; each iteration one durable claim lifecycle; async boundary only via coalesced schedule.

---

### Revised DELIVERY_SEMANTICS

```
DELIVERY_SEMANTICS=
DURABILITY: Item8 marker (incl. tenantBindKey) + wake_intents + claim-fenced receipts.
DELIVERY ATTEMPTS: at-least-once wake intent delivery; effectively-once result publication
  via dedupe + claim_token + claim-fenced result+COMPLETE TX.
IN_SESSION_PROGRESS: healthy CC Node + durable PENDING ⇒ bounded event-driven drain
  (coalesced requestWakeDrain → drainWakeIntentsOnce ≤ MAX_DRAIN_PER_PASS serial
  lifecycles; terminal always requests drain; successor if pass saturated).
  Existing PENDING does not require new marker projection.
PROCESS-CRASH RECOVERY: next CC startup reconcileOnce + drainOnce.
LEASE-EXPIRY RECOVERY: reclaimable on next drain eligibility check or startup;
  no timer; dormant if no drain event while process healthy.
SATURATION: durable eventual via capacity-freed reconcile + drain; not immediate
  guaranteed delivery; not exactly-once transport; no polling/cron/hourly.
```

```
NO_POLLING_ADDED=YES
HOURLY_UNATTENDED_POLLING=OFF
```

---

### RC3 future tests (additions)

1. Three PENDING before one coalesced drain → A then B then C per contract; all progress.  
2. Multiple `requestWakeDrain` while scheduled coalesce; no durable PENDING stranded.  
3. A completes; B already in SQLite → B starts without new projection.  
4. Reconcile projects zero while PENDING exists → drain path still runs.  
5. Drain finds no eligible → stop; no reschedule storm.  
6. `MAX_DRAIN_PER_PASS` / successor bound respected.  
7. 100-row queue ⇒ no unbounded sync recursion.  
8. Poison A does not block healthy B.  
9. Max attempts → FAILED terminal exact.  
10. Claim order deterministic `created_at ASC, id ASC`.  
11. Expired CLAIMED recovery honest (no timer).  
12. Restart recovers reclaimable CLAIMED.  
13. `drainScheduled` lost on crash ⇒ no durable work loss.  
14. `reconcileScheduled` lost on crash ⇒ no durable marker loss.  
15. No setInterval/cron/hourly.  
16. `MAX_ACTIVE=1` never exceeded.

---

### Sequence diagrams (RC3)

**THREE PENDING / ONE COALESCED DRAIN**

```
A,B,C PENDING → 3× requestWakeDrain coalesce → 1× drainWakeIntentsOnce
  → claim A → eval → fenced COMPLETE
  → claim B → eval → fenced COMPLETE
  → claim C → eval → fenced COMPLETE
  → no eligible → STOP
```

**POISON A + HEALTHY B**

```
claim A → eval fails → attempt < MAX → PENDING+error; continue pass
  → claim B → success COMPLETE
  … later passes may retry A until MAX → FAILED terminal; queue not deadlocked
```

**CLAIMED A / PROCESS CRASH**

```
A CLAIMED → process crash
  → startup reconcileOnce + drainOnce
  → A eligible if lease expired (or still reclaimable per policy)
  → new claim_token → fenced completion
```

---

## RC3 success flags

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

`ARCHITECTURE_DECISION_READY` (RC3 drain-liveness closed).

---

## Machine-readable summary

```
TASK=control_center_agent_wake_triggers_discovery
ROADMAP_ITEM=8
RESULT=PASS
OPENAI_REVIEW=REQUEST_CHANGES_3_ADDRESSED
MODE=DISCOVERY_ONLY
BASE_COMMIT=af46aa966bc3a826fe08e5a8fc896b1154fe1234
BRANCH=cursor/agent-wake-triggers-discovery-12f1
PR_NUMBER=369
PRODUCTION_CODE_CHANGES=0
DRAIN_CONTRACT=OPTION_A_bounded_drain_pass_plus_terminal_successor_drain
MAX_DRAIN_PER_PASS=100
MAX_ACTIVE=1
PENDING_DRAIN_LIVENESS_DEFINED=YES
EXISTING_PENDING_DOES_NOT_REQUIRE_NEW_PROJECTION=YES
CLAIM_ORDER=created_at ASC, id ASC
PROCESS_CRASH_RECOVERY=on next Control Center startup
LEASE_EXPIRY_NO_NEW_EVENT_BEHAVIOR=dormant until next drain event or restart
MAX_ATTEMPT_BEHAVIOR=PENDING retry until MAX then FAILED terminal
DELIVERY_SEMANTICS=see section above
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
FINAL_REMOTE_HEAD=97e3f109d6a1dbd02ad68b013492cf6517c508ec
FINAL_DIFF_HASH=2cd301b8193028fd123336733f516f49a8fbf9d1784b1d06111592f7927cd9cf
PR_NUMBER=369
```

Content tip (pre hash-annotation) above. Post-annotation COMPLETE tip + COMPLETE diff hash are in the agent STOP packet after the hash-fill commit lands.

**STOP. DO NOT IMPLEMENT ITEM #8. DO NOT MERGE PR #369.**
