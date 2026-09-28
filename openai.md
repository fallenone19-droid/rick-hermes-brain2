# OpenAI Supervisor Packet — Roadmap Item #8 Agent Wake Triggers (DISCOVERY ONLY)

**Task:** `control_center_agent_wake_triggers_discovery`  
**Roadmap item:** `8`  
**Mode:** DISCOVERY ONLY — no implementation  
**Result:** `PASS`  
**Generated:** `2026-09-28T20-45-36Z`  
**Agent:** Cursor Cloud (Composer)  
**BASE_COMMIT:** `af46aa966bc3a826fe08e5a8fc896b1154fe1234`  
**BRANCH:** `cursor/agent-wake-triggers-discovery-12f1`  
**PR:** (see STOP packet for actual number)  
**MERGED:** `NO`  
**Content tip (pre hash-annotation):** `224aff623f734a45fd860abb4ced5dea77fe499f`  
**Diff hash (base..content tip):** `a4cce6ab85bb16bcc90953ae88020294ac90805199625400ddd4eee593cd0373`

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
DO_NOT_MERGE=YES
AWAITING_OPENAI_REVIEW=YES
```

This PR changes **only** `openai.md` + one discovery handoff. No runtime/schema/config/package changes.

---

## Architecture map (verified at base)

```
Electron → WSL Control Center Node (server.js + app.db + rickRoot/.hermes)
        → Hermes/Rick libs (src/lib/rick-*)
             → WAKE_LEDGER.jsonl / LAST_WAKE.json (dev orchestrator)
             → AUTONOMOUS_CONTROLLER.json
             → Night Shift continuation (restart triggers DISARMED)
             → runAutomationLoop (Cursor Automation / CLI oneshot)
```

**No CC server daemon / setInterval agent wake.** Browser live-refresh is read-only JSON poll. Scout/control-deck schedulers are library/smoke only.

Item #7 intake (`createOpportunityIntake` / `POST /opportunities/intake`) persists NEW/IDEA_ONLY and audits — **no agent wake**.

---

## Existing wake / event infrastructure

| Mechanism | Location | Reuse |
|---|---|---|
| `recordWake` / WakeReason / idempotency window | `src/lib/rick-dev-orchestrator/wake-ledger.ts` | YES pattern (orchestrator domain) |
| `runAutomationLoop` | `automation-loop.ts` + `scripts/rick-dev-orchestrator-automation.ts` | YES as oneshot consumer culture |
| Night Shift continuation + claim receipts | `continuation-trigger.ts` | YES pattern; adapters DISARMED — do not arm |
| `chat_requests` claim lifecycle | mig 008 + `chat-request-lifecycle.js` | YES schema analog for CC intents |
| `activity_events` / `audit_events` | activity.js / audit.js | provenance; not claim queues |
| Opportunity JSON store | dual CC↔Hermes writers | **NO** for wake outbox |

---

## Recommended bounded design

```
EVENT → durable WAKE INTENT (authority NONE)
     → oneshot CLAIM (no setInterval)
     → registered BOUNDED EVALUATOR
     → existing authority/approval gates
     → action only if already authorized
```

**Minimum Slice-1 trigger:** `OPPORTUNITY_INTAKE_CREATED`  
**Producer:** after durable intake save  
**Store:** new CC SQLite `wake_intents` (chat_requests-style claim) — migration only in a future implementation PR  
**Consumer:** CLI / Cursor Automation oneshot claim — **not** hourly poll, **not** Night Shift timer arming  
**Target:** registered `opportunity_evaluator` (evaluation/annotate only)  
**Forbidden:** auto research, task create, spend, publish, shell, BOG/Decision D, wake=execute  

`ARCHITECTURE_DECISION_READY` (not blocked).

---

## Concurrency / recovery / backpressure

- Delivery: at-least-once + effectively-once via dedupe_key + claim  
- Dedupe: `event_type + resource_type + resource_id`  
- Per-resource coalesce; Slice-1 concurrency = 1 agent  
- Crash: PENDING survives in app.db; CLAIMED reclaim after lease TTL  
- Storm: max depth, attempt ceiling, circuit breaker (design only)  

---

## Authority analysis

```
TRIGGER AUTHORITY = trusted internal / human-bound producer
WAKE AUTHORITY = NONE
AGENT EVALUATION AUTHORITY = read/annotate only (Slice-1)
ACTION AUTHORITY = existing gates only
APPROVAL REQUIRED = unchanged (wake never substitutes)
```

Walls must remain: BOG CLOSED; Decision D NOT_AUTHORIZED; HOURLY OFF; no spend/publish/shell/auto-merge.

---

## Security analysis

- No public unauthenticated wake webhook  
- Payload is DATA not authority  
- Reject unknown/malformed/oversized events  
- Tenant: carry `tenant_bind_key` (chat_requests pattern)  
- Chat/Discord text not privileged wake sources  

---

## Proposed future files/functions (implementation PR later)

| Path | Change |
|---|---|
| `control-center/migrations/index.js` | add `wake_intents` |
| `control-center/lib/wake-intents.js` | enqueue/claim/complete |
| `control-center/lib/opportunity-engine.js` `createOpportunityIntake` | enqueue after durable save |
| oneshot claim script / automation entry | consumer without setInterval |
| audit/activity | provenance |

Do **not** modify: BOG/Decision D walls, local-actions, Night Shift arming, opportunity dual-writer lock revival, Items #4/#9/#10/#11.

---

## Deterministic future test plan (summary)

Allowed wake once; duplicate safe; authority NONE; BOG/D walls; no spend/publish/shell; restart recovery; stale/concurrent/storm; invalid payload reject; tenant bind; provenance; tests=0 cannot PASS; HOURLY OFF; Items 4/9/10/11 not started.

Full list: handoff Section S.

---

## Unresolved technical debt

```
CROSS_PROCESS_OPPORTUNITY_STORE_LOCKING=
PRE_EXISTING_ARCHITECTURE_NOT_EXPANDED_BY_ITEM7
```

**Item #8 does not require solving this** if wake intents live in CC `app.db`. Do not revive custom filesystem locking.

---

## Blockers

None for discovery. Implementation must not arm DISARMED Night Shift restart timers or introduce polling.

---

## Permanent walls

```
BUSINESS_OPERATIONS_GATE=CLOSED
LIVE_AUTHORITY_DECISION_D=NOT_AUTHORIZED
AUTHORITY_EXPANSION=NO
LIVE_SECRET_ROTATION=NO
LIVE_SPEND_EXECUTION=NO
LIVE_PUBLISH_EXECUTION=NO
NIGHT_SHIFT_AUTONOMOUS_MERGE_CAPABILITY=PARKED_HUMAN
HOURLY_UNATTENDED_POLLING=OFF
DISCORD_AUTO_UPDATE=NO
```

---

## Machine-readable summary

```
TASK=control_center_agent_wake_triggers_discovery
ROADMAP_ITEM=8
RESULT=PASS
MODE=DISCOVERY_ONLY
BASE_COMMIT=af46aa966bc3a826fe08e5a8fc896b1154fe1234
BRANCH=cursor/agent-wake-triggers-discovery-12f1
PRODUCTION_CODE_CHANGES=0
DISCOVERY_ARCHITECTURE_MAPPED=YES
EXISTING_WAKE_PATHS_IDENTIFIED=YES
DURABLE_EVENT_MECHANISM_IDENTIFIED=YES
RECOMMENDED_MINIMUM_TRIGGER_SET=OPPORTUNITY_INTAKE_CREATED→opportunity_evaluator
RECOMMENDED_WAKE_TARGET=registered_opportunity_evaluator_eval_only
AUTHORITY_BOUNDARY_DEFINED=YES
HOURLY_UNATTENDED_POLLING=OFF
CROSS_PROCESS_OPPORTUNITY_STORE_LOCKING=PRE_EXISTING_ARCHITECTURE_NOT_EXPANDED_BY_ITEM7
OPENAI_MD_COMPLETE=YES
MERGED=NO
READY_FOR_OPENAI_SUPERVISOR=YES
```

```
FINAL_REMOTE_HEAD=224aff623f734a45fd860abb4ced5dea77fe499f
FINAL_DIFF_HASH=a4cce6ab85bb16bcc90953ae88020294ac90805199625400ddd4eee593cd0373
```

Content tip (pre hash-annotation) above. Post-annotation COMPLETE tip + COMPLETE diff hash + actual `PR_NUMBER` are in the agent STOP packet after the hash-fill commit lands.

**STOP. DO NOT IMPLEMENT ITEM #8 YET. DO NOT MERGE.**
