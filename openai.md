# OpenAI Supervisor Packet — Roadmap Item #8 Agent Wake Triggers (DISCOVERY ONLY)

**Task:** `control_center_agent_wake_triggers_discovery`  
**Roadmap item:** `8`  
**Mode:** DISCOVERY ONLY — no implementation  
**Result:** `PASS`  
**OPENAI_REVIEW:** `REQUEST_CHANGES_1_ADDRESSED`  
**Generated content tip:** `2026-09-28T20-45-36Z` handoff (same path; repair appended)  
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

This PR still changes **only** `openai.md` + the one discovery handoff. No runtime/schema/config/package changes.

---

## Retained bounded direction

```
EVENT_NAME=OPPORTUNITY_INTAKE_CREATED
WAKE_AUTHORITY=NONE
FIRST_TRIGGER=new manually-created opportunity (Item #8 marker only)
FIRST_TARGET=bounded opportunity evaluation only
FORBIDDEN=spend|publish|task create|live research|shell|PowerShell|merge|Decision D|BOG|security policy|destructive external
HOURLY_UNATTENDED_POLLING=OFF
AUTHORITY_EXPANSION=NO
CROSS_PROCESS_OPPORTUNITY_STORE_LOCKING=PRE_EXISTING_ARCHITECTURE_NOT_EXPANDED_BY_ITEM7
```

Do **not** revive custom filesystem locking. Opportunity JSON dual-writer locking ≠ producer→outbox atomicity (different problems).

---

## REQUEST_CHANGES_1 — resolved conclusions

### 1. Production process owner (Blocker B)

```
CONSUMER_PROCESS_OWNER=Control Center Node process
PACKAGE/RUNTIME=node --no-warnings control-center/server.js
STARTED_BY=Electron desktop/rick-control-center/src/main.js startBackend → WSL buildBackendStartCommand
ALTERNATE=scripts/start-control-center.ps1 (foreground)
CURSOR_CLOUD_REQUIRED=NO
```

Slice-1 delivery is owned by the **always-running-while-desktop-open** CC Node process already installed on Michael’s machine. Not CLI. Not Cursor Automation. Not a new daemon.

**Invocation after enqueue:**

| Field | Value |
|---|---|
| PROCESS | Control Center Node |
| FUNCTION | `requestWakeDrain()` → `setImmediate`/`queueMicrotask` → `drainWakeIntentsOnce()` |
| CALLER | HTTP route / projection helper after successful `wake_intents` INSERT |
| SYNC OR ASYNC | async one-shot (after response path / after projection) |
| FAILURE | projection/drain errors audited; resource+marker remain; startup reconcile recovers |

**Startup recovery:**

```
loadEnvFile → runMigrations → reconcileStaleRunningChatRequests (existing)
  → reconcileItem8WakeMarkersOnce()   // NEW once-per-boot, bounded
  → drainWakeIntentsOnce()            // NEW once-per-boot, not a timer
  → listen(PORT)
```

No `setInterval`. No cron. No hourly task. No hidden repeated timer.

---

### 2. Producer / outbox crash window (Blocker A)

**Problem:** opportunity JSON save and SQLite `wake_intents` INSERT are two stores — not atomic.

**Solution:** immutable Item #8 producer marker written in the **same** `mutateOpportunityStore` mutation that creates the opportunity, then SQLite as delivery projection.

```
ITEM8_MARKER_STRATEGY=
intake.wakeEvent = {
  schemaVersion: 1,
  item8WakeEnabled: true,
  eventId: <stable uuid minted with opportunity id>,
  eventType: "OPPORTUNITY_INTAKE_CREATED",
  createdAt: <ISO>
}
```

- Marker created only for **new** Item #8-era intakes (code path that writes the marker).
- Pre-Item #7/#8 records without marker = `PRE_ITEM8_INTAKE` → **never** auto-wake; do not mutate old records.
- Marker is **immutable provenance** — never removed after processing.
- After JSON save succeeds: project `wakeEvent` → `wake_intents` (`INSERT OR IGNORE` by `dedupe_key`).
- Crash after JSON / before SQLite: marker survives → `reconcileItem8WakeMarkersOnce` reconstructs missing PENDING intent.
- `LOST_WAKE_CRASH_WINDOW_CLOSED=YES` via marker + bounded reconcile (not pretend single-tx atomicity across stores).

---

### 3. Claim fencing (Blocker C)

```
CLAIM_TOKEN_REQUIRED=YES
claim_token TEXT          -- opaque; new on every successful claim/reclaim
claim_expires_at TEXT     -- ISO lease deadline
```

Transaction:

```
BEGIN IMMEDIATE
  SELECT eligible PENDING or CLAIMED-with-expired-lease
  UPDATE ... SET state='CLAIMED', claim_token=<new>, claim_expires_at=..., attempt_count=attempt_count+1
    WHERE id=? AND (state='PENDING' OR (state='CLAIMED' AND claim_expires_at < now))
COMMIT
```

All `markStarted` / `markCompleted` / `markFailed` / `extendLease`:

```
UPDATE ... WHERE id=? AND state=? AND claim_token=?
```

Stale worker with old token → `CLAIM_LOST` — **must not** mutate wake state (`STALE_WORKER_ACK_REJECTED=YES`).

Delivery: **at-least-once** + **effectively-once** via dedupe + fencing + evaluation receipt. Not exactly-once transport.

---

### 4. Exact wake target (Blocker D)

```
EXISTING_SAFE_OPPORTUNITY_EVALUATOR=NO
WAKE_TARGET=cc.wake.opportunity_intake_evaluator.v1
WAKE_TARGET_AUTHORITY=NONE
```

**Evidence:** No CC/Hermes function is a registered eval-only wake target. Closest Hermes `assessCandidateFromResearch` requires a `ResearchRun` + candidates — not intake IDEA_ONLY and not safe to auto-chain from wake. `runOpportunityScan` / `createTaskFromOpportunity` are **forbidden** from wake.

**Smallest future evaluator (implementation later):**

| Field | Value |
|---|---|
| PATH | `control-center/lib/wake-opportunity-evaluator.js` (new) |
| SYMBOL | `evaluateOpportunityIntakeWake({ intent, claimToken })` |
| PROCESS | Control Center Node (in-process; no shell) |
| INPUT | wake intent row + claim_token; load opportunity by id (read) |
| OUTPUT | durable `wake_evaluation_results` receipt + audit |
| READS | opportunity id, seedQuestion/description, intake metadata, researchStatus, disposition |
| WRITES | `wake_evaluation_results` + `writeAudit` / `recordActivity` only |
| NETWORK | NO (Slice-1) |
| MODEL_CALL | NO (Slice-1 — deterministic local recommendation text only) |
| SIDE_EFFECTS | none on opportunity JSON; no scan/task/spend/publish/shell/BOG/Decision D |

User-controlled intake text is **DATA** in the result summary, never a wake-target selector or authority instruction.

---

### 5. Tenant binding (Blocker E)

Trace (source-verified):

```
requireAuth → bindCcRequestTenant (c5-tenant-context.js)
  → POST /opportunities/intake (server.js)
  → createOpportunityIntake({description,...})  // TODAY: NO tenant param
  → writeAudit(... tenantContext: c5Context(req))  // audit only
```

`createOpportunityIntake` currently receives **no** tenant. Opportunity JSON stores **no** `tenant_bind_key`.

**Item #8 policy:**

| Layer | Binding |
|---|---|
| Marker in engine | HTTP-agnostic; no tenant required on marker |
| Projection to `wake_intents` | **service/route layer** after intake returns — `tenantBindKeyFromOpts(c5Opts(req))` |
| Claim / evaluate / audit | exact `tenant_bind_key` match (chat_requests pattern) |

Prefer **B (authenticated HTTP route / projection helper)** for enqueue so engine stays free of HTTP context.

- `SINGLE_OPERATOR`: `LEGACY_UNBOUND:` is valid (`tenantBindKeyFromOpts`).
- `MULTI_TENANT_ENFORCEMENT`: missing bind → **FAIL CLOSED** (no empty-string silent bind).
- Direct/internal callers without sealed tenant: SO → explicit LEGACY_UNBOUND only; MULTI → reject.

---

### 6. Queue capacity (Blocker F)

Proposed constants (implementation later):

```
MAX_PENDING=100
MAX_ACTIVE=1
MAX_ATTEMPTS=5
LEASE_DURATION_MS=120000
MAX_PAYLOAD_BYTES=8192
MAX_RECONCILE_PER_PASS=50
```

**Saturated queue after opportunity save:** do **not** roll back the human opportunity. Marker remains. Projection returns `QUEUE_SATURATED` / audit `WAKE_DELIVERY_DEGRADED`. Bounded future reconcile recovers. No unbounded retry loop.

---

### 7. Result idempotency (Blocker I)

```
wake_evaluation_results (
  event_id TEXT PRIMARY KEY,   -- = marker.eventId
  wake_intent_id TEXT NOT NULL,
  result_json TEXT NOT NULL,
  completed_at TEXT NOT NULL,
  tenant_bind_key TEXT NOT NULL
)
```

Before evaluation: if receipt exists for `event_id` → ACK wake COMPLETED with existing receipt; **no second evaluation**. Survives crash after result / before wake ACK.

---

### 8. Revised schema (discovery only — no migration)

`wake_intents` retained fields:

| Field | Why |
|---|---|
| id | primary key |
| event_id | stable marker eventId; ties to receipt |
| event_type | `OPPORTUNITY_INTAKE_CREATED` |
| resource_type / resource_id | opportunity / id |
| dedupe_key | UNIQUE — `OPPORTUNITY_INTAKE_CREATED:opportunity:{id}` |
| payload | bounded JSON ≤ MAX_PAYLOAD_BYTES |
| tenant_bind_key | C5 fence |
| target_key | registry key `cc.wake.opportunity_intake_evaluator.v1` |
| state | PENDING\|CLAIMED\|COMPLETED\|FAILED\|STALE |
| attempt_count | reclaim / fail ceiling |
| claim_token / claim_expires_at | fencing |
| coalesce_count | counter (not a state) |
| created_at / claimed_at / completed_at | provenance |
| last_error / result_ref | failure + receipt pointer |

UNIQUE(`dedupe_key`). UNIQUE optional on (`event_id`) if 1:1 with marker.

---

### 9. Delivery semantics

```
DELIVERY_SEMANTICS=at-least-once wake intent delivery + effectively-once evaluation via (dedupe_key UNIQUE + claim_token fencing + wake_evaluation_results PRIMARY KEY event_id)
```

---

## Architecture map (verified)

```
Electron startBackend
  → WSL Control Center Node (server.js + app.db + rickRoot/.hermes)
       → mutateOpportunityStore (JSON) + Item8 wakeEvent marker
       → project → wake_intents (SQLite)
       → requestWakeDrain → drainWakeIntentsOnce (in-process)
       → evaluateOpportunityIntakeWake (authority NONE)
  → Hermes libs remain separate; WAKE_LEDGER is orchestrator domain only
```

---

## Authority / walls

```
TRIGGER AUTHORITY = human-bound CC intake (authenticated)
WAKE AUTHORITY = NONE
AGENT EVALUATION AUTHORITY = NONE (read + result receipt only)
ACTION AUTHORITY = existing gates only (wake never grants)
APPROVAL REQUIRED = unchanged
```

Walls unchanged: BOG CLOSED; Decision D NOT_AUTHORIZED; HOURLY OFF; no spend/publish/shell/auto-merge; Items #4/#9/#10/#11 not started.

---

## Security

- No public wake webhook
- Payload DATA ≠ authority / target selection
- Reject unknown `event_type` / `target_key` / malformed / oversized marker
- Tenant mismatch cannot claim/evaluate
- Intake text cannot select wake target
- Evaluator cannot call `runOpportunityScan` / `createTaskFromOpportunity`

---

## Deterministic future test matrix (expanded)

Includes REQUEST_CHANGES_1 items 1–29: crash before projection; double projection; concurrent claim; lease reclaim + stale ACK reject; result-before-ACK; post-claim crash; queue saturated; bounded startup reconcile; pre-Item8 no wake; Item8 marker recover; malformed marker; unknown target; stale token; completed unreclaimable; tenant mismatch; missing tenant fail-closed; text cannot select target; evaluator forbidden actions; no scan/task; BOG/D walls; no spend/publish/shell; HOURLY OFF; tests=0 cannot PASS; Items 4/9/10/11 not started.

Full matrix: handoff REQUEST_CHANGES_1 § Blocker J.

---

## Unresolved technical debt (unchanged, not solved here)

```
CROSS_PROCESS_OPPORTUNITY_STORE_LOCKING=
PRE_EXISTING_ARCHITECTURE_NOT_EXPANDED_BY_ITEM7
```

Distinct from `PRODUCER_TO_WAKE_OUTBOX_ATOMICITY` (solved by marker+projection+reconcile design). Item #8 does **not** solve dual-writer JSON locking.

---

## Blockers remaining for implementation?

None for discovery architecture decision. Implementation must not arm Night Shift DISARMED adapters or introduce polling.

`ARCHITECTURE_DECISION_READY` (hardened).

---

## Machine-readable summary

```
TASK=control_center_agent_wake_triggers_discovery
ROADMAP_ITEM=8
RESULT=PASS
OPENAI_REVIEW=REQUEST_CHANGES_1_ADDRESSED
MODE=DISCOVERY_ONLY
BASE_COMMIT=af46aa966bc3a826fe08e5a8fc896b1154fe1234
BRANCH=cursor/agent-wake-triggers-discovery-12f1
PR_NUMBER=369
PRODUCTION_CODE_CHANGES=0
CONSUMER_PROCESS_OWNER=Control Center Node process
EXISTING_SAFE_OPPORTUNITY_EVALUATOR=NO
WAKE_TARGET=cc.wake.opportunity_intake_evaluator.v1
WAKE_TARGET_AUTHORITY=NONE
ITEM8_MARKER_STRATEGY=intake.wakeEvent schemaVersion=1 immutable
PRE_ITEM8_INTAKE_WAKES=NO
DELIVERY_SEMANTICS=at-least-once+effectively-once(dedupe+fence+receipt)
HOURLY_UNATTENDED_POLLING=OFF
CROSS_PROCESS_OPPORTUNITY_STORE_LOCKING=PRE_EXISTING_ARCHITECTURE_NOT_EXPANDED_BY_ITEM7
OPENAI_MD_COMPLETE=YES
MERGED=NO
READY_FOR_OPENAI_SUPERVISOR=YES
```

```
FINAL_REMOTE_HEAD=410495c31cf4753985fe76fabed4838a4231b33e
FINAL_DIFF_HASH=68a0594c4bfff155a9648faf48b972036de85102e26a024afb60e952351ea090
PR_NUMBER=369
```

Content tip (pre hash-annotation) above. Post-annotation COMPLETE tip + COMPLETE diff hash are in the agent STOP packet after the hash-fill commit lands.

**STOP. DO NOT IMPLEMENT ITEM #8. DO NOT MERGE PR #369.**
