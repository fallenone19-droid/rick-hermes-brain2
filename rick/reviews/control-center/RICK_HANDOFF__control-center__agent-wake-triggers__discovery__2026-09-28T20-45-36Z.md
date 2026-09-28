# RICK HANDOFF — Control Center Agent Wake Triggers — DISCOVERY ONLY (Roadmap Item #8)

```
STAGE_ID=control-center
RUN_ID=agent-wake-triggers-discovery
TIMESTAMP=2026-09-28T20-45-36Z
ROADMAP_ITEM=8
RESULT=PASS
HUMAN_ATTENTION_REQUIRED=YES
BASE_COMMIT=af46aa966bc3a826fe08e5a8fc896b1154fe1234
BRANCH=cursor/agent-wake-triggers-discovery-12f1
FINAL_REMOTE_HEAD=224aff623f734a45fd860abb4ced5dea77fe499f
FINAL_DIFF_HASH=a4cce6ab85bb16bcc90953ae88020294ac90805199625400ddd4eee593cd0373
PR_NUMBER=PENDING_AFTER_OPEN
PRODUCTION_CODE_CHANGES=0
NOTE=FINAL_* above = pre-annotation content tip (discovery docs). Post-annotation COMPLETE tip + COMPLETE diff hash are in the agent STOP packet.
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
CROSS_PROCESS_OPPORTUNITY_STORE_LOCKING=PRE_EXISTING_ARCHITECTURE_NOT_EXPANDED_BY_ITEM7
```

**Mode:** MAXIMUM-DETAIL / FIRST-PASS-COMPLETE ENGINEERING DISCOVERY  
**Scope:** Discovery docs only. No production JS/TS/PowerShell/schema/config changes.

---

## A. WHAT CAN CURRENTLY WAKE OR START RICK?

No dedicated Item #8 wake-trigger module exists at `af46aa9`. Existing initiation surfaces:

### A1. Dev orchestrator automation loop (primary live “wake” path)

| Symbol | File | Process | Durable | Initiator | Restart | Dup | Immediate exec |
|---|---|---|---|---|---|---|---|
| `recordWake` / `loadLastWake` | `src/lib/rick-dev-orchestrator/wake-ledger.ts` | Hermes/Node | YES — `.hermes/development/WAKE_LEDGER.jsonl` + `LAST_WAKE.json` | any caller | YES | YES — 120s idempotency window suppresses | record only |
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

Inventory (DISARMED): `cursor_subscribe_timer`, `cursor_cloud_agent_spawn_api`, `github_origin_workflow`, `hermes_windows_daemon`, `control_center_launcher`, `fixture_file_trigger`.

### A3. Control Center HTTP (request/response — not a wake daemon)

| Path | Symbols | Durable | Notes |
|---|---|---|---|
| `POST /api/chat` | `server.js`, `sendRickChat`, `claimOrGetChatRequest` | YES `chat_requests` | human; claim once; immediate route |
| `GET /api/chat/request/:id` | client `pollUntilTerminal` | read | **observation only** — no re-exec |
| `POST /api/chat/session-open` | Stage 1 READ-ONLY probes | YES | cooldown; no agent loop |
| local-actions / local-diagnostics | `executeLocalAction`, `invokeLocalDiagnosticTool` | audit | wall-bound; Decision D NOT_AUTHORIZED |
| tasks / inbox / transitions | `createTask`, `transitionTask`, task-command | YES | human status lifecycle; no unrestricted shell |
| opportunity intake | `createOpportunityIntake` | YES JSON store | **data only — NO agent wake** |
| opportunity scan/task/disposition | `runOpportunityScan`, `createTaskFromOpportunity`, `setOpportunityDisposition` | YES | scan heuristic / task create / disposition — not wake loop |
| approvals | `recordApprovalDecision`, `approveBound` | YES | decision/mark; orchestrator wake separate |

`control-center/server.js` has **no** `setInterval`/`cron` agent spawn. Browser `public/live-refresh.js` 20s polls `/api/live` (JSON read only).

### A4. Schedulers (library only — not CC boot)

- `src/lib/rick-scout/scheduler.ts` `startSafeScheduler` — smoke/tests
- `src/lib/rick-control-deck-analytics/scheduler.ts` — smoke/tests

### A5. Electron / Windows / CI

- `desktop/.../main.js` `startBackend` → WSL CC HTTP only
- `scripts/start-control-center.ps1`, `scripts/sync-hermes.ps1` — start/sync; no wake
- `.github/workflows/*` — CI/pages; no agent wake

### A6. Explicit non-mechanisms

- `HOURLY_UNATTENDED_POLLING=OFF` (`control-center/lib/multi-agent.js:23`, local-diagnostics walls, Night Shift)
- Intake → agent wake: **NO**
- Approval Approve/Deny → execute: **NO**
- Night Shift process-restart triggers: **DISARMED**
- CC server-side agent daemon: **none**

---

## B. PROCESS / RUNTIME MAP

```
Electron (startBackend)
  → WSL Control Center Node (server.js + {dataDir}/app.db + rickRoot()/.hermes)
       → SQLite: tasks, chat_requests, audit_events, activity_events, approvals, …
       → JSON: rick-opportunity.json (dual-writer with Hermes — Item #7 debt)
       → local-actions / local-diagnostics (wall-bound)
  → Hermes / Rick libs (src/lib/rick-*)
       → .hermes/development/WAKE_LEDGER.jsonl + LAST_WAKE.json
       → AUTONOMOUS_CONTROLLER.json
       → Night Shift session + continuation (DISARMED restart adapters)
       → runAutomationLoop (Cursor Automation / CLI oneshot)
```

| Role | Likely owner for Item #8 |
|---|---|
| Produce trigger | Control Center (e.g. intake / task / approval transition) |
| Persist wake intent | Prefer **CC SQLite** (app.db) — not opportunity JSON |
| Observe/consume | Bounded oneshot consumer (CLI / Cursor Automation) or explicit claim API — **not** setInterval |
| Initiate wake | Consumer claims intent → registered target |
| Agent evaluation | Bounded registered agent/workflow (zero new authority) |
| Record completion | SQLite state + `writeAudit` / activity |

---

## C. SEARCH RESULTS (concepts)

Found and classified:

| Concept | Where | Item #8 relevance |
|---|---|---|
| wake / WakeReason / recordWake | `wake-ledger.ts`, `automation-loop.ts` | **Reuse pattern** for orchestrator domain |
| continuation event / claimContinuationTrigger | Night Shift `continuation-trigger.ts` | **Reuse pattern** (DISARMED adapters) |
| chat_requests claim lifecycle | `chat-request-lifecycle.js`, mig 008 | **Strongest CC SQLite analog** |
| activity_events / audit_events | `activity.js`, `audit.js` | append-only; **not** claim queues |
| queue/enqueue (team/workers) | permanent-agent-team, workers | in-process / fixtures; not CC outbox |
| setInterval | live-refresh (browser), scout/control-deck schedulers | **forbidden** as Item #8 delivery |
| HOURLY / poll | walls OFF; client poll = observation | keep OFF |
| opportunity intake | `opportunity-engine.js` | producer candidate; **no wake today** |

No in-repo `wake_intents` table, no CC outbox consumer daemon, no public webhook wake endpoint.

---

## D. DURABLE EVENT MECHANISMS (reuse ranking)

| Candidate | Semantics | Reuse for wake intent |
|---|---|---|
| `.hermes/development/WAKE_LEDGER.jsonl` + `LAST_WAKE.json` | append + last pointer; idempotent suppress | **YES** for orchestrator wakes; limited for CC product events |
| Night Shift continuation + receipts | event + claim; DISARMED | **YES pattern** / NO product restart arming |
| `chat_requests` | idempotent claim lifecycle | **MAYBE / preferred schema analog** for new CC table |
| `activity_events` | append feed | MAYBE notify-only (no claim/ACK) |
| `audit_events` | append audit | NO as queue |
| `approval_consumptions` | once-consume ledger | MAYBE after action; not pending queue |
| `tasks` / transitions | mutable work | Producer; NO as wake outbox |
| `rick-opportunity.json` | mutable dual-writer | **NO** — Item #7 debt |
| receipts / system_events | verify / boot crumbs | NO |

**Preference:** new smallest CC SQLite `wake_intents` table modeled on `chat_requests` claim semantics, **or** extend wake-ledger only if consumer stays in orchestrator domain. Do **not** store wake intents in opportunity JSON.

---

## E. WHAT “WAKE” SHOULD MEAN (exact proposal)

```
EVENT (trusted internal state transition)
  → WAKE INTENT (durable, authority-neutral)
  → BOUNDED AGENT EVALUATION (registered target only)
  → EXISTING AUTHORITY / APPROVAL / SAFETY GATES
  → OPTIONAL ACTION only if already authorized by those gates
```

**Wake =** “a trusted internal event notifies a registered bounded Rick agent/workflow that there is state worth evaluating.”

**Wake ≠** approval, BOG open, Decision D, spend, publish, merge, shell, policy change, or execution grant.

This separation fits: intake already creates durable data without authority; orchestrator already separates wake record from spawn policy; approvals already separate mark from execute.

---

## F. EVENT SOURCE TRUST MODEL

| Source | Class | Why |
|---|---|---|
| Control Center opportunity intake create | TRUSTED_INTERNAL / AUTHORITY_NEUTRAL | Human form; durable; no exec today |
| CC task status transition (human) | TRUSTED_INTERNAL / HUMAN_BOUND | Human-driven lifecycle |
| Bound approval decision recorded | TRUSTED_INTERNAL / AUTHORITY_NEUTRAL | Decision ≠ execute |
| Dev orchestrator PASS / approval-consume | TRUSTED_INTERNAL | Existing wake reasons |
| Night Shift continuation kinds | TRUSTED_BUT park restart arms | DISARMED; Item #8 must not arm |
| Chat user message | HUMAN_BOUND / NOT_SUITABLE as privileged wake | Untrusted free text |
| Discord receipt | EXTERNAL_UNTRUSTED / NOT_SUITABLE | Must not authorize |
| Public webhook | EXTERNAL_UNTRUSTED / FORBIDDEN | No unauth wake |
| Model-generated “wake me” | NOT_SUITABLE | No free-form target |

---

## G. MINIMUM ITEM #8 TRIGGER SET (recommended)

**ONE end-to-end path first** (not a universal bus):

### Recommended Slice-1 trigger

| Field | Value |
|---|---|
| EVENT_NAME | `OPPORTUNITY_INTAKE_CREATED` |
| PRODUCER | `createOpportunityIntake` / `POST /opportunities/intake` (after durable save) |
| CONSUMER | Bounded claim worker invoked by **existing oneshot** entry (CLI or Cursor Automation) — **not** setInterval |
| PAYLOAD | `{ opportunityId, stage, researchStatus, dedupeKey, createdAt }` — DATA only |
| DURABILITY | CC SQLite `wake_intents` (preferred) |
| DEDUPE_KEY | `OPPORTUNITY_INTAKE_CREATED` + `opportunityId` |
| AUTHORITY | **NONE** — evaluation only |
| EXPECTED_AGENT | registered `opportunity_evaluator` (read/annotate/queue for human) |
| EXPECTED_RESULT | wake claimed → bounded evaluation record / optional activity note |
| FORBIDDEN_RESULT | auto research, task create, spend, publish, shell, BOG/Decision D change, agent storm |

Optional later (out of Slice-1): `APPROVAL_RESOLVED` → originating workflow evaluate; `TASK_READY` (only if a precise READY enum exists and is human-bound).

---

## H. DELIVERY SEMANTICS

**Contract:** at-least-once delivery of wake intents + **effectively-once** side effects via idempotent claim + dedupe key.

| Failure | Behavior |
|---|---|
| Event persisted, crash before wake | Intent remains PENDING; next consumer claim recovers |
| Claimed, agent crashes | Intent stays CLAIMED/IN_PROGRESS with attempt_count; reclaim after lease TTL |
| Complete but ACK fails | Re-claim must see completed work via dedupe / result receipt — no second harmful action |
| Duplicate emit | Same dedupe_key → coalesce / DUPLICATE_IGNORED |
| Restart | PENDING intents remain; no hourly poll required |

Do **not** claim exactly-once transport.

---

## I. DEDUPLICATION / IDEMPOTENCY

Reuse existing conventions:

- `chat_requests.client_request_id` unique claim
- `wake-ledger` hash(reason|stage|commit|window)
- Night Shift `idempotencyKey` on continuation events

**Proposed Item #8 key:** `event_type + resource_type + resource_id` (+ optional resource_version if available). Opportunity: `OPPORTUNITY_INTAKE_CREATED:opportunity:{id}`.

---

## J. CONCURRENCY

| Interleaving | Required behavior |
|---|---|
| Two identical events | One claim; second coalesced |
| Two events same agent | Per-agent concurrency limit (recommend 1 for Slice-1) |
| Event while agent processing same resource | Coalesce into active wake; no second critical section |
| Finish while duplicate queued | Drain as DUPLICATE/STALE |
| Restart mid claim | Lease expiry → reclaim |
| Stale (resource state changed) | Validate resource state at claim; mark STALE |
| Ordering A/B | Slice-1: no cross-event ordering required |
| Storm | Bounded queue depth + coalesce + max concurrent wakes |

Need: per-resource dedupe, per-agent serialization for Slice-1, stale validation, bounded concurrency.

---

## K. BACKPRESSURE / EVENT STORMS

Propose (implementation later):

- max PENDING depth
- coalesce by dedupe_key
- one active wake per resource
- max concurrent agent wakes (1 initially)
- attempt_count ceiling → FAILED visible
- optional circuit breaker after N failures
- no setInterval retry storms

---

## L. RESTART / RECOVERY

| Restart | Wake intents in CC SQLite |
|---|---|
| CC / Electron / WSL | Survive in `app.db` |
| Hermes | Independent; do not require opportunity JSON lock |
| Windows | Survive if dataDir persisted |

Ephemeral wakes (in-memory only) are **not** acceptable for Slice-1 intake trigger.

---

## M. AGENT ROUTING

Reuse:

- `control-center/lib/multi-agent.js` registry (`listPermanentAgents`, snapshot)
- `src/lib/rick-workers/{registry,router}.ts` `routeWorkerTask`
- team `enqueueTask` / `assignTask` with `authority: []`

**Preferred:** `trigger_type → registered_wake_target` table/map (code constant in Slice-1).  
**Forbidden:** model selects arbitrary executable / argv / shell.

Chat route classifiers (`classifyChatRouteIntent`) are for chat Q&A — not privileged wake routing.

---

## N. AUTHORITY BOUNDARY

| Layer | Authority |
|---|---|
| TRIGGER | Trusted internal / human-bound producer |
| WAKE | **NONE** — persistence + claim only |
| AGENT EVALUATION | Read/annotate only for Slice-1 |
| ACTION | Existing gates only (approvals, BOG, SAFE_* ) |
| APPROVAL REQUIRED | Unchanged — wake never substitutes |

Walls verified CLOSED / NOT_AUTHORIZED / OFF — must remain.

**Blockers if scoped wrong:** auto-calling `runOpportunityScan` / `createTaskFromOpportunity` from wake; flipping BOG/Decision D; treating wake as approval consume for unrelated tools.

---

## O. AUDIT / PROVENANCE

Fit existing `writeAudit` + optional activity. Proposed lifecycle states:

`WAKE_REQUESTED → WAKE_COALESCED → WAKE_CLAIMED → WAKE_STARTED → WAKE_COMPLETED | WAKE_FAILED | WAKE_STALE | WAKE_CANCELLED`

Every wake must record: why, event, resource, producer process, when, target agent, authority=NONE, outcome, whether any action occurred (must be none for Slice-1 eval).

---

## P. USER VISIBILITY

Slice-1: audit/activity sufficient; **no new UI required**.  
Future: pending wakes, last wake reason, coalesce count, failures on Opportunities or Multi-Agent walls page.

---

## Q. SECURITY

- No public webhook
- Payload = DATA (sanitize size; no instruction authority)
- Reject unknown event types / malformed / oversized
- Tenant bind when tenant context present (`audit_events` pattern; `activity_events` lacks tenant_id — prefer wake table with `tenant_bind_key`)
- Replay: dedupe_key + claim
- Spoofing: only in-process producers; no unauthenticated HTTP wake POST in Slice-1

---

## R. TENANT / DATA BOUNDARIES

Carry `tenant_bind_key` (chat_requests style) through producer→intent→claim→audit. Do not change tenant architecture. If binding missing for a producer, fail closed for multi-tenant paths.

---

## S. DETERMINISTIC FUTURE TEST PLAN (pre-implementation)

1. Allowed event → exactly one successful claim/wake evaluation  
2. Duplicate event → no duplicate harmful work  
3. Wake grants zero additional authority  
4–8. BOG CLOSED; Decision D NOT_AUTHORIZED; no spend/publish/shell  
9. Restart recovery of PENDING  
10. Stale event handling  
11. Same-resource concurrent triggers coalesce  
12. Agent already active → no second critical section  
13–15. Failures before claim / after claim / after complete before ACK  
16. Event storm / backpressure caps  
17–19. Invalid / malformed / oversized rejected  
20. Tenant binding preserved  
21. Audit provenance produced  
22. tests=0 ⇒ cannot PASS  
23. HOURLY_UNATTENDED_POLLING remains OFF  
24–25. Items #4/#9/#10/#11 NOT STARTED  

---

## T. FILE / FUNCTION INVENTORY (likely implementation)

| Path | Symbol | Current | Proposed Item #8 | Risk |
|---|---|---|---|---|
| `control-center/migrations/index.js` | new migration | schema | add `wake_intents` | med |
| `control-center/lib/wake-intents.js` (new) | enqueue/claim/complete | — | primitive | med |
| `control-center/lib/opportunity-engine.js` | `createOpportunityIntake` | persist+audit | after save: enqueue wake intent (authority NONE) | med |
| `control-center/server.js` | intake route | HTTP | unchanged aside from engine | low |
| `scripts/rick-wake-intents-claim.ts` (new) or automation entry | claim loop oneshot | — | consumer without setInterval | med |
| `src/lib/rick-dev-orchestrator/wake-ledger.ts` | `recordWake` | orchestrator | optional mirror / leave alone Slice-1 | low |
| `control-center/lib/audit.js` / `activity.js` | writeAudit/recordActivity | existing | provenance | low |

**Should NOT modify:** BOG gate-state, Decision D walls, local-actions/diagnostics walls, opportunity JSON lock (removed), Night Shift arming inventory, Discord gateway, Items #4/#9/#10/#11 surfaces.

---

## U. SCHEMA / MIGRATION ANALYSIS

**Preferred new table** (if implementation proceeds) — smallest:

```
wake_intents(
  id TEXT PK,
  event_type TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  dedupe_key TEXT NOT NULL UNIQUE,
  payload TEXT NOT NULL,
  tenant_bind_key TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL,           -- PENDING|CLAIMED|COMPLETED|FAILED|STALE|COALESCED
  target_agent TEXT,
  attempt_count INTEGER DEFAULT 0,
  created_at TEXT NOT NULL,
  claimed_at TEXT,
  completed_at TEXT,
  last_error TEXT
)
```

**Do not create migration in this discovery PR.**

Alternative: append-only JSONL under `.hermes/memory/` with claim files — weaker than SQLite claim for CC server.

---

## V. DEPENDENCY ANALYSIS

**ZERO new third-party dependencies required.** Reuse Node SQLite (`node:sqlite` already in CC), fs, existing audit.

---

## W. RECOMMENDED IMPLEMENTATION SHAPE

### HARD REQUIREMENTS
- Event-driven (no setInterval / hourly poll)
- Wake grants zero authority
- Durable intents + crash recovery
- Dedupe / coalesce
- Bounded concurrency / backpressure
- Audit provenance
- Walls unchanged

### RECOMMENDED DESIGN
1. CC SQLite `wake_intents` (chat_requests claim pattern)  
2. Producer: `OPPORTUNITY_INTAKE_CREATED` after durable intake  
3. Consumer: oneshot claim via CLI/Cursor Automation entry (reuse automation culture; **do not** arm Night Shift timers)  
4. Target: registered `opportunity_evaluator` evaluation-only  
5. Provenance via `writeAudit`

### OPTIONAL FUTURE
- Approval-resolved / task-ready producers  
- UI pending wakes  
- Multi-agent fan-out  

### FORBIDDEN SHORTCUTS
All 22 items in the task brief (polling, shell, auto-merge, public webhook, wake=execute, custom FS lock revival, etc.)

### Decision
`ARCHITECTURE_DECISION_READY` — recommended bounded direction above. Not blocked.

---

## X. IMPLEMENTATION PHASE PLAN

| Slice | Content |
|---|---|
| A | Durable `wake_intents` primitive + claim/complete APIs + tests |
| B | One producer: opportunity intake created |
| C | One consumer oneshot + registered evaluator (authority NONE) |
| D | Provenance + restart recovery proofs |
| E | Optional CC visibility |

First implementation PR should prove **A+B+C** end-to-end, not a universal bus.

---

## Y. CROSS-PROCESS OPPORTUNITY STORE TECHNICAL DEBT

```
CROSS_PROCESS_OPPORTUNITY_STORE_LOCKING=
PRE_EXISTING_ARCHITECTURE_NOT_EXPANDED_BY_ITEM7
```

**Item #8 does NOT require solving it** if wake intents live in CC `app.db` (or a dedicated wake store), not in `rick-opportunity.json`.

Document only: dual-writer opportunity JSON remains pre-existing debt. **Do not** revive custom filesystem locking inside Item #8.

---

## Z. NO PRODUCTION IMPLEMENTATION

```
PRODUCTION_CODE_CHANGES=0
```

This PR contains only: this handoff + `openai.md`.

```
HANDOFF FILE: rick/reviews/control-center/RICK_HANDOFF__control-center__agent-wake-triggers__discovery__2026-09-28T20-45-36Z.md
HUMAN ATTENTION REQUIRED: YES
CURRENT STAGE: control-center / agent-wake-triggers / discovery awaiting OpenAI review
NEXT ACTION: OpenAI Supervisor review discovery before any implementation
```
