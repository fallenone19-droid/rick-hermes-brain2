# RICK HANDOFF — Control Center Agent Wake Triggers — DISCOVERY ONLY (Roadmap Item #8)

```
STAGE_ID=control-center
RUN_ID=agent-wake-triggers-discovery
TIMESTAMP=2026-09-28T20-45-36Z
ROADMAP_ITEM=8
RESULT=PASS
OPENAI_REVIEW=REQUEST_CHANGES_1_ADDRESSED
HUMAN_ATTENTION_REQUIRED=YES
BASE_COMMIT=af46aa966bc3a826fe08e5a8fc896b1154fe1234
BRANCH=cursor/agent-wake-triggers-discovery-12f1
PR_NUMBER=369
FINAL_REMOTE_HEAD=410495c31cf4753985fe76fabed4838a4231b33e
FINAL_DIFF_HASH=68a0594c4bfff155a9648faf48b972036de85102e26a024afb60e952351ea090
NOTE=FINAL_* above = pre-annotation content tip (REQUEST_CHANGES_1 repair). Post-annotation COMPLETE tip + COMPLETE diff hash are in the agent STOP packet.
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
CROSS_PROCESS_OPPORTUNITY_STORE_LOCKING=PRE_EXISTING_ARCHITECTURE_NOT_EXPANDED_BY_ITEM7
```

**Mode:** MAXIMUM-DETAIL / FIRST-PASS-COMPLETE ENGINEERING DISCOVERY  
**Scope:** Discovery docs only. No production JS/TS/PowerShell/schema/config changes.  
**Repair:** OpenAI `REQUEST_CHANGES_1` — delivery boundaries hardened below. Prior tip `f99b974…` is **not** an approval.

---

## A. WHAT CAN CURRENTLY WAKE OR START RICK?

No dedicated Item #8 wake-trigger module exists at `af46aa9`. Existing initiation surfaces:

### A1. Dev orchestrator automation loop (primary live “wake” path)

| Symbol | File | Process | Durable | Initiator | Restart | Dup | Immediate exec |
|---|---|---|---|---|---|---|---|
| `recordWake` / `loadLastWake` | `src/lib/rick-dev-orchestrator/wake-ledger.ts` | Hermes/Node | YES — `.hermes/development/WAKE_LEDGER.jsonl` + `LAST_WAKE.json` | any caller | YES | YES — 120s idempotency window | record only |
| `runAutomationLoop` | `src/lib/rick-dev-orchestrator/automation-loop.ts` | Cursor Automation / CLI | YES | Cursor Automation, `npm run` CLI | YES | suppress spawn via policy | YES if work decided |
| `main` | `scripts/rick-dev-orchestrator-automation.ts` | Node oneshot | via loop | human/npm/`dev-orchestrator:wake` | oneshot | YES | YES |
| `decideResumeAction` | `…/resume-engine.ts` | inside loop | reads durable | wake | N/A | N/A | decision |
| `decideCursorSpawn` | `…/cursor-spawn-policy.ts` | inside loop | no | wake | N/A | dup → no new spawn | decision |
| `tryWakeAutoApproval` / `trySafeAutoProgression` | `…/safe-progression.ts` | inside loop | YES | wake | YES | gated | may approve+start **ordinary** only |
| `runOrchestrator` | `…/stage-runner.ts` | CLI | YES | `dev-orchestrator:run` | YES | YES | approved work |
| `advanceAfterPass` | `src/lib/rick-development-supervisor/continuous-controller.ts` | Node post-merge/CLI | YES — `AUTONOMOUS_CONTROLLER.json` | event: PASS closeout | YES | `duplicateKeys` | auto-start ordinary only |

`WakeReason` enum (`wake-ledger.ts`): `SCHEDULED|MANUAL_CLI|CURSOR_AUTOMATION|POST_MERGE|QUOTA_RESUME|APPROVAL_CONSUME|REVIEW_RESUME|SOAK|ACCEPTANCE_FIXTURE|UNKNOWN`.

### A2. Night Shift (event-driven; hourly OFF; restart triggers DISARMED)

| Symbol | File | Notes |
|---|---|---|
| `startTask` / `completeTask` / `advanceOnEvent` / `reconcileActiveSession` | `src/lib/rick-night-shift/session-controller.ts` | durable session; lease/fingerprint |
| `bootResumeNightShiftFromDurableState` | `src/lib/rick-night-shift/status.ts` + `scripts/rick-night-shift-boot-resume.ts` | human/CLI oneshot; **no daemon relaunch** |
| `claimContinuationTrigger` + inventory | `src/lib/rick-night-shift/continuation-trigger.ts` | receipts; **all restart mechanisms `armed: false`** |

### A3. Control Center HTTP (request/response — not a wake daemon)

| Path | Symbols | Durable | Notes |
|---|---|---|---|
| `POST /api/chat` | `server.js`, `sendRickChat`, `claimOrGetChatRequest` | YES `chat_requests` | human; claim once; immediate route |
| `GET /api/chat/request/:id` | client `pollUntilTerminal` | read | **observation only** — no re-exec |
| `POST /api/chat/session-open` | Stage 1 READ-ONLY probes | YES | cooldown; no agent loop |
| local-actions / local-diagnostics | `executeLocalAction`, `invokeLocalDiagnosticTool` | audit | wall-bound; Decision D NOT_AUTHORIZED |
| tasks / inbox / transitions | `createTask`, `transitionTask`, task-command | YES | human status lifecycle; no unrestricted shell |
| opportunity intake | `createOpportunityIntake` | YES JSON store | **data only — NO agent wake today** |
| opportunity scan/task/disposition | `runOpportunityScan`, `createTaskFromOpportunity`, `setOpportunityDisposition` | YES | **forbidden as automatic wake side effects** |
| approvals | `recordApprovalDecision`, `approveBound` | YES | decision/mark; orchestrator wake separate |

`control-center/server.js` has **no** `setInterval`/`cron` agent spawn. Boot today (`server.js:169-172`): `loadEnvFile` → `runMigrations` → `reconcileStaleRunningChatRequests` → `insertSystemEvent("BOOT",…)`. Browser `public/live-refresh.js` 20s polls `/api/live` (JSON read only).

### A4–A6

Scout/control-deck schedulers = library/smoke only. Electron `startBackend` → WSL CC HTTP only. `HOURLY_UNATTENDED_POLLING=OFF`. Intake → agent wake: **NO**. Night Shift restart triggers: **DISARMED**.

---

## B. PROCESS / RUNTIME MAP

```
Electron (startBackend → buildBackendStartCommand)
  → WSL Control Center Node (server.js + {dataDir}/app.db + rickRoot()/.hermes)
       → SQLite: tasks, chat_requests, audit_events, activity_events, approvals, …
       → JSON: rick-opportunity.json (dual-writer with Hermes — Item #7 debt)
       → local-actions / local-diagnostics (wall-bound)
  → Hermes / Rick libs (src/lib/rick-*)
       → .hermes/development/WAKE_LEDGER.jsonl + LAST_WAKE.json
       → AUTONOMOUS_CONTROLLER.json
       → Night Shift session + continuation (DISARMED restart adapters)
       → runAutomationLoop (Cursor Automation / CLI oneshot) — NOT Slice-1 owner
```

### Slice-1 ownership (REQUEST_CHANGES_1)

| Role | Owner |
|---|---|
| Produce trigger | CC HTTP `POST /opportunities/intake` + `createOpportunityIntake` |
| Persist producer marker | **same** `mutateOpportunityStore` mutation as opportunity create |
| Persist wake intent (projection) | CC SQLite `wake_intents` via route/projection helper |
| Observe/consume / initiate wake | **Control Center Node** `requestWakeDrain` → `drainWakeIntentsOnce` |
| Agent evaluation | in-process `evaluateOpportunityIntakeWake` (new; authority NONE) |
| Record completion | `wake_evaluation_results` + conditional wake state UPDATE + audit |

**CURSOR_CLOUD_REQUIRED=NO** for local wake delivery.

---

## C. SEARCH RESULTS (concepts)

| Concept | Where | Item #8 relevance |
|---|---|---|
| wake / WakeReason / recordWake | `wake-ledger.ts`, `automation-loop.ts` | orchestrator pattern; not CC Slice-1 owner |
| continuation / claimContinuationTrigger | Night Shift | pattern; DISARMED — do not arm |
| chat_requests claim lifecycle | `chat-request-lifecycle.js`, mig 008 | **strongest CC SQLite analog** (`BEGIN IMMEDIATE`) |
| activity_events / audit_events | `activity.js`, `audit.js` | provenance; not claim queues |
| setInterval | live-refresh (browser), schedulers | **forbidden** as Item #8 delivery |
| opportunity intake | `opportunity-engine.js` | producer; no wake today |
| assessCandidateFromResearch | `src/lib/rick-opportunity/assessment.ts` | research-run dependent; **not** Slice-1 wake target |

No in-repo `wake_intents` table, no CC outbox consumer daemon, no public webhook wake endpoint, no `setImmediate`/`requestWakeDrain` in CC today.

---

## D. DURABLE EVENT MECHANISMS (reuse ranking)

| Candidate | Semantics | Reuse |
|---|---|---|
| `chat_requests` | idempotent claim lifecycle | **preferred schema/fencing analog** |
| Night Shift lease/continuation | lease + claim receipts | pattern only; do not arm |
| WAKE_LEDGER.jsonl | orchestrator wakes | NOT Slice-1 product path |
| `activity_events` / `audit_events` | append | provenance only |
| `rick-opportunity.json` | mutable dual-writer | **NO as outbox**; YES as **immutable producer marker host** |
| receipts | verify | NO as queue |

**Preference:** opportunity JSON hosts immutable Item #8 `intake.wakeEvent` marker; CC SQLite `wake_intents` is delivery/claim projection; `wake_evaluation_results` is idempotent receipt.

---

## E. WHAT “WAKE” SHOULD MEAN

```
EVENT (trusted internal state transition)
  → PRODUCER MARKER (atomic with resource, authority-neutral)
  → WAKE INTENT projection (durable, authority-neutral)
  → BOUNDED AGENT EVALUATION (registered target only)
  → EXISTING AUTHORITY / APPROVAL / SAFETY GATES
  → OPTIONAL ACTION only if already authorized by those gates
```

**Wake ≠** approval, BOG open, Decision D, spend, publish, merge, shell, policy change, or execution grant.

---

## F. EVENT SOURCE TRUST MODEL

| Source | Class | Why |
|---|---|---|
| CC opportunity intake create (Item #8 marker) | TRUSTED_INTERNAL / AUTHORITY_NEUTRAL | Human form; durable; no exec |
| Pre-Item #8 opportunity without marker | NOT_SUITABLE_FOR_ITEM8 wake | Must not auto-wake historical intakes |
| CC task / approval transitions | TRUSTED — later slices | Out of Slice-1 |
| Chat / Discord / public webhook / model “wake me” | NOT_SUITABLE / FORBIDDEN | Untrusted / external |

---

## G. MINIMUM ITEM #8 TRIGGER SET

| Field | Value |
|---|---|
| EVENT_NAME | `OPPORTUNITY_INTAKE_CREATED` |
| PRODUCER | `createOpportunityIntake` writes marker; route projects + signals drain |
| CONSUMER | **Control Center Node** `drainWakeIntentsOnce` |
| PAYLOAD | `{ opportunityId, eventId, stage, researchStatus, createdAt }` — DATA only |
| DURABILITY | marker in JSON + row in `wake_intents` |
| DEDUPE_KEY | `OPPORTUNITY_INTAKE_CREATED:opportunity:{id}` |
| AUTHORITY | **NONE** |
| EXPECTED_AGENT | `cc.wake.opportunity_intake_evaluator.v1` |
| EXPECTED_RESULT | evaluation receipt + COMPLETED |
| FORBIDDEN_RESULT | auto research, task create, spend, publish, shell, BOG/Decision D, storm |

---

## H–L. DELIVERY / DEDUPE / CONCURRENCY / BACKPRESSURE / RESTART

See REQUEST_CHANGES_1 sections below (Blockers A–C, F–I) for hardened contracts.

**Contract:** at-least-once delivery + effectively-once evaluation via UNIQUE dedupe + claim_token fencing + `wake_evaluation_results` PK.

Ephemeral in-memory-only wakes are **not** acceptable for Slice-1.

---

## M. AGENT ROUTING

```
trigger event_type → code-constant registry target_key
  OPPORTUNITY_INTAKE_CREATED → cc.wake.opportunity_intake_evaluator.v1
```

Forbidden: model selects executable/argv/shell; user intake text selects target.

Existing registries (`listPermanentAgents`, workers router) are **not** required for Slice-1; use a tiny wake-target registry map in `wake-intents.js`.

---

## N. AUTHORITY BOUNDARY

| Layer | Authority |
|---|---|
| TRIGGER | Human-bound authenticated CC intake |
| WAKE | **NONE** |
| AGENT EVALUATION | **NONE** — read + receipt only |
| ACTION | Existing gates only |
| APPROVAL REQUIRED | Unchanged |

Walls must remain CLOSED / NOT_AUTHORIZED / OFF.

---

## O. AUDIT / PROVENANCE

Lifecycle events (examples): `WAKE_MARKER_WRITTEN`, `WAKE_PROJECTED`, `WAKE_PROJECTION_SATURATED`, `WAKE_COALESCED`, `WAKE_CLAIMED`, `WAKE_STARTED`, `WAKE_COMPLETED`, `WAKE_FAILED`, `WAKE_STALE`, `WAKE_CLAIM_LOST`, `WAKE_RECONCILE_PASS`, `WAKE_RECONCILE_BACKLOG`, `WAKE_DELIVERY_DEGRADED`.

Traceability: why / what event / resource / process / when / agent / authority NONE / outcome / any action=no.

---

## P. USER VISIBILITY

Slice-1: existing audit/activity adequate. Optional later: pending wakes / last wake reason. No UI in discovery.

---

## Q. SECURITY

Trigger spoofing blocked by authenticated CC producer only. Payload DATA. Reject unknown type/target/malformed/oversized. Tenant exact match. No public webhook. Intake text ≠ target/authority. Replay → UNIQUE dedupe + receipt.

---

## R. TENANT / DATA BOUNDARIES

See Blocker E. Carry `tenant_bind_key` on wake intent + receipt + audit. Opportunity JSON may remain unbound in Slice-1; wake path must still fence.

---

## S / J-expanded. TEST DESIGN

See Blocker J (29 deterministic future tests).

---

## T. FILE / FUNCTION INVENTORY (future implementation)

| PATH | SYMBOL | CURRENT | PROPOSED ITEM8 | RISK |
|---|---|---|---|---|
| `control-center/lib/opportunity-engine.js` | `createOpportunityIntake` / `mutateOpportunityStore` | durable intake | write immutable `intake.wakeEvent` marker on create | MED |
| `control-center/server.js` | `POST /opportunities/intake` | create + audit | after create: project + `requestWakeDrain`; boot: reconcile+drain once | MED |
| `control-center/lib/wake-intents.js` | **NEW** enqueue/claim/complete/reconcile/drain | — | claim fencing + projection | MED |
| `control-center/lib/wake-opportunity-evaluator.js` | **NEW** `evaluateOpportunityIntakeWake` | — | authority NONE eval | MED |
| `control-center/migrations/index.js` | migrations | schema | add `wake_intents` + `wake_evaluation_results` | MED |
| `control-center/lib/chat-request-lifecycle.js` | claim patterns | chat | **reuse pattern only** — do not overload | LOW |
| `control-center/lib/c5-tenant-context.js` / `tenantBindKeyFromOpts` | bind | C5 | supply bind key at projection | LOW |
| `control-center/lib/audit.js` / `activity.js` | writeAudit / recordActivity | provenance | wake lifecycle events | LOW |

**SHOULD NOT modify:** BOG/Decision D walls, local-actions authority, Night Shift arming, opportunity dual-writer custom lock revival, Items #4/#9/#10/#11, Hermes `assessCandidateFromResearch` as wake target.

---

## U. SCHEMA / MIGRATION ANALYSIS

New tables justified (implementation later — **no migration in this PR**):

### `wake_intents`

| Field | Why retained |
|---|---|
| id | PK |
| event_id | = marker.eventId; links receipt |
| event_type | typed trigger |
| resource_type, resource_id | opportunity identity |
| dedupe_key | UNIQUE coalesce |
| payload | bounded DATA |
| tenant_bind_key | C5 fence |
| target_key | registered evaluator |
| state | PENDING\|CLAIMED\|COMPLETED\|FAILED\|STALE |
| attempt_count | reclaim / max attempts |
| claim_token, claim_expires_at | fencing |
| coalesce_count | duplicate producer counter (not a state) |
| created_at, claimed_at, completed_at | provenance |
| last_error, result_ref | failure + receipt id |

### `wake_evaluation_results`

| Field | Why |
|---|---|
| event_id PK | idempotent evaluation boundary |
| wake_intent_id, result_json, completed_at, tenant_bind_key | receipt |

---

## V. DEPENDENCY ANALYSIS

**ZERO** new third-party dependencies. Use existing `better-sqlite3` / CC db helpers.

---

## W. RECOMMENDED IMPLEMENTATION SHAPE

```
HARD REQUIREMENTS:
  - Item8 immutable producer marker atomic with opportunity JSON create
  - CC SQLite wake_intents projection + claim_token fencing
  - Control Center Node owns drain (setImmediate one-shot + startup once)
  - EXISTING_SAFE_OPPORTUNITY_EVALUATOR=NO → new eval-only in-process target
  - WAKE_AUTHORITY=NONE; walls unchanged; no polling/timer/daemon
  - PRE_ITEM8 intakes never wake

RECOMMENDED DESIGN: marker + projector + in-process drain + fence + receipt

OPTIONAL FUTURE: UI, more triggers, LLM-assisted eval (separate authority review)

FORBIDDEN SHORTCUTS: setInterval/hourly/busy loop; shell/PowerShell; auto-merge;
  public webhook; wake=execute; custom FS lock; second opportunity store;
  Cursor Cloud as required local consumer; mutate old intakes to add markers
```

`ARCHITECTURE_DECISION_READY` (hardened).

---

## X. IMPLEMENTATION PHASE PLAN

| Slice | Content |
|---|---|
| A | Schema + wake-intents claim/fence/receipt APIs + tests |
| B | Marker in `createOpportunityIntake` + route projection + `requestWakeDrain` |
| C | Startup reconcileOnce + drainOnce + evaluator v1 (no LLM) |
| D | Provenance + crash/recovery proofs |
| E | Optional CC visibility |

First implementation PR: **A+B+C** one end-to-end path.

---

## Y. CROSS-PROCESS OPPORTUNITY STORE vs PRODUCER/OUTBOX

```
CROSS_PROCESS_OPPORTUNITY_STORE_LOCKING=
PRE_EXISTING_ARCHITECTURE_NOT_EXPANDED_BY_ITEM7
```

**Different problem** from:

```
PRODUCER_TO_WAKE_OUTBOX_ATOMICITY=
SOLVED_BY_DESIGN via immutable Item8 marker + SQLite projection + bounded reconcile
```

Leaving lock debt alone does **not** close the producer/outbox crash window; the marker strategy does. Do not revive custom filesystem locking.

---

## Z. NO PRODUCTION IMPLEMENTATION

```
PRODUCTION_CODE_CHANGES=0
```

This PR contains only: this handoff + `openai.md`.

---

# REQUEST_CHANGES_1 — BLOCKER RESOLUTIONS

## Blocker A — PRODUCER → WAKE-INTENT ATOMICITY

### Crash window

```
T0 POST /opportunities/intake
T1 opportunity JSON durable save succeeds (with Item8 marker)
T2 process crashes BEFORE wake_intents INSERT
→ opportunity exists; wake intent missing; no polling → without reconcile, agent never wakes
```

### Solution (not pretend-atomic across stores)

1. In the **same** `mutateOpportunityStore` mutator that pushes the new project, write:

```
intake.wakeEvent = {
  schemaVersion: 1,
  item8WakeEnabled: true,
  eventId: <stable uuid>,
  eventType: "OPPORTUNITY_INTAKE_CREATED",
  createdAt: <ISO>
}
```

2. After JSON save returns success: project marker → `wake_intents` (`INSERT OR IGNORE` by `dedupe_key`).
3. Signal `requestWakeDrain()`.
4. If crash before projection: marker remains; `reconcileItem8WakeMarkersOnce` reconstructs PENDING intent.
5. **Never remove** marker after processing (immutable provenance).
6. Records **without** marker = `PRE_ITEM8_INTAKE` → never awakened; do not mutate old records.

`LOST_WAKE_CRASH_WINDOW_CLOSED=YES` (via marker+reconcile, not cross-store single TX).

Rejected alternatives: filesystem locks; polling timer; second opportunity store; silent best-effort with no reconcile.

---

## Blocker B — WHAT ACTUALLY STARTS THE CONSUMER?

### Normal path after INSERT commits

| Field | Value |
|---|---|
| PROCESS | Control Center Node (`control-center/server.js`) |
| FUNCTION | `requestWakeDrain()` schedules `drainWakeIntentsOnce()` via `setImmediate` or `queueMicrotask` (one shot) |
| CALLER | projection helper invoked from `POST /opportunities/intake` after successful enqueue |
| PACKAGE/RUNTIME | Node already launched by Electron `startBackend` / `start-control-center.ps1` |
| SYNC OR ASYNC | async one-shot after projection (may continue after HTTP response) |
| FAILURE BEHAVIOR | log/audit; marker+intent remain; startup reconcile+drain recovers |

### Startup recovery (exactly one recovery pass — not a scheduler)

```
runMigrations()
reconcileStaleRunningChatRequests()          // existing
reconcileItem8WakeMarkersOnce()              // NEW — bounded
drainWakeIntentsOnce()                       // NEW — once
server.listen(...)
```

No setInterval. No cron. No hourly. No generic shell. No arbitrary argv. No Cursor Cloud dependency.

**Why CC Node:** it is the process already resident when the user runs Control Center; it already owns opportunity intake HTTP and `app.db`; packaging already WSL+Electron.

---

## Blocker C — LEASE / CLAIM FENCING

```
claim_token TEXT
claim_expires_at TEXT
```

### Claim / reclaim

```
BEGIN IMMEDIATE;
  -- select eligible: PENDING OR (CLAIMED AND claim_expires_at < now AND attempt_count < MAX)
  UPDATE wake_intents
    SET state='CLAIMED',
        claim_token=<new opaque>,
        claim_expires_at=<now+LEASE>,
        claimed_at=<now>,
        attempt_count=attempt_count+1
    WHERE id=? AND (...eligibility...);
COMMIT;
```

### Complete / fail / extend

```
UPDATE ... SET state='COMPLETED'|..., result_ref=...
 WHERE id=? AND state='CLAIMED' AND claim_token=?;
```

Rows changed = 0 → `CLAIM_LOST` — stale Worker A must not overwrite Worker B.

Reclaim requires expired lease, atomically installs **new** claim_token, increments attempt_count, preserves provenance.

Interleaving Worker A slow → lease expire → Worker B completes → Worker A COMPLETED with old token: **REJECTED**.

---

## Blocker D — EXACT WAKE TARGET

```
EXISTING_SAFE_OPPORTUNITY_EVALUATOR=NO
WAKE_TARGET=cc.wake.opportunity_intake_evaluator.v1
WAKE_TARGET_AUTHORITY=NONE
```

### Evidence

- `createOpportunityIntake` — data only; no eval.
- `runOpportunityScan` / `createTaskFromOpportunity` — **forbidden** wake side effects.
- `setOpportunityDisposition` — human disposition; not auto-eval.
- `assessCandidateFromResearch` — requires `ResearchRun` + candidates; not intake IDEA_ONLY; not registered CC wake target.
- No symbol `opportunity_evaluator` / `opportunity_intake_evaluator` in repo.

### Smallest future evaluator

| Field | Value |
|---|---|
| PATH | `control-center/lib/wake-opportunity-evaluator.js` |
| SYMBOL | `evaluateOpportunityIntakeWake` |
| PROCESS | Control Center Node in-process |
| INPUT | claimed intent + claim_token |
| OUTPUT | `wake_evaluation_results` + audit |
| READS | opportunity id, description/seedQuestion, intake metadata, researchStatus, disposition |
| WRITES | evaluation receipt + audit/activity **only** |
| NETWORK | NO |
| MODEL_CALL | NO (Slice-1) |
| SIDE_EFFECTS | must not call scan/task create/spend/publish/shell/BOG/Decision D; must not mutate opportunity stages |

**Evaluation means:** produce a bounded, local, deterministic assessment/recommendation text from already-stored intake fields (e.g. “IDEA_ONLY; priority=X; awaiting human review”) and persist as receipt. Intake text remains DATA.

---

## Blocker E — TENANT BINDING (concrete)

### Today (source)

```
bindCcRequestTenant (c5-tenant-context.js)
  → requireAuth sets req.rickC5
  → POST /opportunities/intake
  → createOpportunityIntake({ description, title, ... })  // NO tenant args
  → writeAudit({ ..., tenantContext: c5Context(req), allowLegacyUnbound: c5AllowLegacy(req) })
```

`tenantBindKeyFromOpts` (`chat-request-lifecycle.js:118`) formats `${binding}:${tenantId}`.

### Item #8 placement

**Prefer B:** projection at authenticated HTTP / service layer after engine returns.

| Step | Binding |
|---|---|
| Marker write in engine | no HTTP/tenant dependency |
| `projectWakeIntent(marker, { tenantBindKey })` | from `tenantBindKeyFromOpts(c5Opts(req))` |
| claim / evaluate / receipt | exact match on `tenant_bind_key` |

| Mode | Missing bind |
|---|---|
| SINGLE_OPERATOR | `LEGACY_UNBOUND:` allowed |
| MULTI_TENANT_ENFORCEMENT | **FAIL CLOSED** — do not coerce to `""` |

Direct internal callers without sealed tenant: SO → explicit LEGACY_UNBOUND policy; MULTI → reject.

---

## Blocker F — BACKPRESSURE FAILURE SEMANTICS

```
MAX_PENDING=100
MAX_ACTIVE=1
MAX_ATTEMPTS=5
LEASE_DURATION_MS=120000
MAX_PAYLOAD_BYTES=8192
MAX_RECONCILE_PER_PASS=50
```

**Opportunity save succeeds; wake queue at capacity:**

- Do **not** fail/rollback the human opportunity.
- Marker remains durable (`item8WakeEnabled`).
- Projection returns `QUEUE_SATURATED`; audit `WAKE_DELIVERY_DEGRADED`.
- Bounded reconcile later recovers when depth allows.
- No unbounded retry loop / event storm.

Oversized payload / malformed marker: fail closed on projection (opportunity may still exist with bad marker → reconcile rejects + audits; human opportunity not destroyed).

---

## Blocker G — RECONCILIATION BOUNDS

```
WHEN:
  1) once on CC startup (after migrations)
  2) optionally once immediately after a producer projection failure
NEVER: setInterval / cron / hourly / startup busy loop

WHAT:
  scan opportunity store for intake.wakeEvent.item8WakeEnabled===true
  AND eventType===OPPORTUNITY_INTAKE_CREATED
  AND no wake_intents row for dedupe_key
  INSERT OR IGNORE (bounded ≤ MAX_RECONCILE_PER_PASS)

IF more eligible than pass limit:
  audit WAKE_RECONCILE_BACKLOG
  stop pass
  next startup (or next explicit post-failure reconcile) continues
  NO infinite loop
```

Pre-Item8 records without marker: ignored.

---

## Blocker H — CLAIM STATE MACHINE

### Legal

```
PENDING → CLAIMED
CLAIMED → COMPLETED
CLAIMED → FAILED
CLAIMED (lease expired, attempts < MAX) → CLAIMED (new token, attempt++)
PENDING|CLAIMED → STALE (resource validation fails)
duplicate producer → same row + coalesce_count++  (not a new state)
```

### Illegal (FORBIDDEN)

```
COMPLETED → CLAIMED
STALE → CLAIMED
FAILED (attempt_count >= MAX_ATTEMPTS) → CLAIMED
COMPLETED → FAILED
any transition with wrong claim_token
```

`COALESCED` is a **counter / audit event**, not a terminal state.

---

## Blocker I — IDEMPOTENT EVALUATION RESULT

```
wake_evaluation_results.event_id PRIMARY KEY = marker.eventId
```

Flow:

1. Claim intent.
2. SELECT receipt by event_id.
3. If present → conditional COMPLETE wake with `result_ref`; skip re-eval.
4. Else evaluate → INSERT receipt → conditional COMPLETE with claim_token.

Crash after result INSERT / before wake ACK: next claimant sees receipt → effectively-once. No model memory. No activity-log parsing.

Slice-1 evaluator has **no harmful side effects** beyond receipt+audit.

---

## Blocker J — EXPANDED CONCURRENCY TESTS (future implementation)

1. JSON saved, die before wake_intent → restart reconcile → exactly one intent.  
2. Double SQLite projection → UNIQUE dedupe → one wake.  
3. Two consumers claim same PENDING → one valid claim_token.  
4. A lease expires; B reclaims; A late COMPLETE with old token → rejected.  
5. Completion persists; lost response; retry sees receipt; no second eval.  
6. Die after claim before evaluator → lease recovery works.  
7. Die after result before ACK → idempotent receipt.  
8. Queue at capacity → opportunity durable; degraded wake honest.  
9. Startup reconcile: no timer; bounded.  
10. Pre-Item8 no marker → NOT awakened.  
11. Item8 marker → recovered after restart.  
12. Malformed marker → reject/fail closed.  
13. Unknown target_key → rejected.  
14. Stale claim_token cannot mutate.  
15. COMPLETED cannot be reclaimed.  
16. Tenant mismatch cannot claim/evaluate.  
17. Missing required tenant bind → fail closed (MULTI).  
18. User text cannot select wake target.  
19. Evaluator cannot call forbidden actions.  
20. No `runOpportunityScan` from wake.  
21. No `createTaskFromOpportunity` from wake.  
22. BOG CLOSED.  
23. Decision D NOT_AUTHORIZED.  
24. No spend.  
25. No publish.  
26. No arbitrary shell/PowerShell.  
27. HOURLY_UNATTENDED_POLLING OFF.  
28. tests=0 cannot PASS.  
29. Items #4/#9/#10/#11 NOT STARTED.

---

## SEQUENCE DIAGRAMS

### NORMAL PATH

```
HUMAN SUBMITS OPPORTUNITY
  → POST /opportunities/intake (CSRF + requireAuth + C5 bind)
  → createOpportunityIntake
  → mutateOpportunityStore: create project + intake.wakeEvent marker (atomic JSON)
  → durable rick-opportunity.json save
  → route: tenantBindKeyFromOpts(c5Opts(req))
  → projectWakeIntent → INSERT OR IGNORE wake_intents PENDING
  → requestWakeDrain (setImmediate one-shot)
  → drainWakeIntentsOnce
  → BEGIN IMMEDIATE claim (new claim_token)
  → evaluateOpportunityIntakeWake (registry target)
  → INSERT wake_evaluation_results
  → UPDATE wake_intents COMPLETED WHERE claim_token matches
  → writeAudit / recordActivity
```

### CRASH BETWEEN RESOURCE SAVE AND PROJECTION

```
marker durable in JSON; no wake_intents row
  → CC restart → reconcileItem8WakeMarkersOnce INSERT OR IGNORE
  → drainWakeIntentsOnce → claim → evaluate → complete
```

### CRASH AFTER PROJECTION BEFORE SIGNAL

```
PENDING row exists; drain never ran
  → CC restart → drainWakeIntentsOnce (startup) → claim → evaluate → complete
```

### CRASH AFTER CLAIM

```
CLAIMED with claim_token + claim_expires_at
  → lease expires → reclaim with NEW token OR same worker resumes if lease valid
  → evaluate (or receipt short-circuit) → complete with matching token
```

### CRASH AFTER RESULT BEFORE ACK

```
wake_evaluation_results exists; wake still CLAIMED
  → reclaim/retry → sees receipt → COMPLETE without re-eval
```

### RESTART WITH PENDING WORK

```
boot → reconcileOnce (markers) → drainOnce → process PENDING/reclaimable CLAIMED
```

### DUPLICATE PRODUCER

```
second create same opportunity → duplicate suppressed (no new marker)
OR second projection same dedupe_key → INSERT OR IGNORE / coalesce_count++
→ single evaluation
```

### STALE WORKER AFTER RECLAIM

```
Worker A old claim_token COMPLETE → 0 rows → CLAIM_LOST (no overwrite)
```

### TENANT MISMATCH

```
claim/evaluate with wrong tenant_bind_key → reject / fail closed
```

---

## PRODUCTION PROCESS OWNERSHIP (final)

```
CONSUMER_PROCESS_OWNER=Control Center Node process
PROOF=desktop Electron startBackend + scripts/start-control-center.ps1 already run server.js
PACKAGING=no new service; no Cursor Cloud required for local wake
```

---

```
HANDOFF FILE: rick/reviews/control-center/RICK_HANDOFF__control-center__agent-wake-triggers__discovery__2026-09-28T20-45-36Z.md
HUMAN ATTENTION REQUIRED: YES
CURRENT STAGE: control-center / agent-wake-triggers / discovery REQUEST_CHANGES_1 repaired awaiting OpenAI re-review
NEXT ACTION: OpenAI Supervisor exact review before Item #8 production implementation
```
